'use strict';

/**
 * TV2 "Live cả ngày" (SPEC.md #172, #173; docs/18 mục 5, 5.9): lịch các phiên của một ngày (bảng `lich_ngay`, nâng cấp 028).
 *  - `xepNgay`: xếp chuỗi phiên BẰNG MÃ (0 đồng) — mẫu theo giờ, món xoay vòng (món lâu chưa lên sóng trước, món bán chậm dồn tối, không lặp
 *    món / kiểu ở hai phiên liền nhau, chỉ món Đang bán còn hàng), cách dẫn theo buổi.
 *  - `soanCaNgay`: lần lượt từng phiên → nháp `nguon 'lich:<id>'` dàn ý dựng bằng mã (không gọi AI bàn ý — Y2) → Mai viết (KB1) với khóa nhớ tạm
 *    cấp ngày `soan:<ngày>` (Y1), "câu đã dùng hôm nay" (chống lặp), câu hẹn phiên sau để chỗ trống {phien_sau}.
 *  - `duyetCaNgay` → `dienPhienSau`: MOZA điền câu hẹn phiên sau vào kịch bản (R6) — đổi giờ / hủy phiên thì điền lại.
 *  - Tới giờ: thẻ "5 phút trước" + Lên sóng là MỘT CHẠM CỦA NGƯỜI (Q1) — MOZA không bao giờ tự phát; quá 15 phút → `bo_lo`.
 *  - "Đăng lịch lên Page" (Q2, ngoại lệ có kiểm soát của #117 / #163): hẹn giờ buổi live sau khi người xác nhận; vẫn không tự phát.
 */

const { csdl, giaoDich } = require('../db/ket-noi');
const { LoiNghiepVu, taoId, gio: bayGioIso } = require('./chung');
const mauKb = require('./mau-kich-ban');

const CHE_DO = { mai_dan: 'Mai dẫn', doi_ai: 'Đội AI dẫn', nguoi_that: 'Người thật dẫn + Mai' };
const DANG_CHAY = ['de_xuat', 'da_soan', 'da_duyet', 'da_dang_fb']; // chưa lên sóng
const BO_LO_PHUT = 15;
const TRUOC_PHUT = 5;
const VN_MS = 7 * 3600e3;

const ngayVN = (t = Date.now()) => new Date(new Date(t).getTime() + VN_MS).toISOString().slice(0, 10);
const lucCua = (ngay, gio) => new Date(`${ngay}T${gio}:00+07:00`).getTime();
const docDong = (r) => (r ? { ...r, mon: JSON.parse(r.mon || '[]') } : null);

function kiemNgay(ngay) {
  const n = String(ngay || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(n)) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Chọn ngày dạng YYYY-MM-DD.');
  return n;
}

function kiemGio(g) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(g || '').trim());
  const p = m ? Number(m[1]) * 60 + Number(m[2]) : -1;
  if (!m || Number(m[2]) > 59 || p < 360 || p > 1425) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Giờ phiên từ 06:00 tới 23:45.');
  return `${String(Math.floor(p / 60)).padStart(2, '0')}:${m[2]}`;
}

function layDong(id) {
  const r = docDong(csdl().prepare('SELECT * FROM lich_ngay WHERE id = ?').get(id));
  if (!r) throw new LoiNghiepVu('KHONG_TIM_THAY', 'Không có phiên này trong lịch.', 404);
  return r;
}

function ghi(id, thay) {
  const k = Object.keys(thay);
  const v = k.map((x) => (x === 'mon' ? JSON.stringify(thay[x]) : thay[x]));
  csdl().prepare(`UPDATE lich_ngay SET ${k.map((x) => `${x} = ?`).join(', ')}, sua_luc = ? WHERE id = ?`).run(...v, bayGioIso(), id);
  return layDong(id);
}

/** Quá giờ 15 phút mà chưa lên sóng → bỏ lỡ (tính lúc đọc — không có hẹn giờ chạy nền, không bao giờ tự phát). */
function danhDauBoLo(bayGio = Date.now()) {
  const ds = csdl().prepare(`SELECT id, ngay, gio FROM lich_ngay WHERE trang_thai IN (${DANG_CHAY.map(() => '?').join(',')}) AND phien_id IS NULL`).all(...DANG_CHAY);
  for (const r of ds) if (lucCua(r.ngay, r.gio) + BO_LO_PHUT * 60e3 < bayGio) ghi(r.id, { trang_thai: 'bo_lo', ly_do: `Quá giờ ${BO_LO_PHUT} phút chưa bấm Lên sóng.` });
}

/** Các phiên của một ngày (kèm tên mẫu, tên món, nháp / kịch bản). */
function layNgay(ngay, { bayGio = Date.now() } = {}) {
  kiemNgay(ngay);
  danhDauBoLo(bayGio);
  const sp = require('./san-pham');
  const tenMon = new Map(sp.mucLucDangBan().map((t) => [t.so, t.ten]));
  return csdl().prepare('SELECT * FROM lich_ngay WHERE ngay = ? ORDER BY gio, tao_luc').all(ngay).map(docDong).map((r) => {
    const m = mauKb.layMau(r.mau);
    return { ...r, luc: new Date(lucCua(r.ngay, r.gio)).toISOString(), ten_mau: m?.ten || r.mau, ten_kieu: m ? mauKb.KIEU[m.kieu] : '', ten_che_do: CHE_DO[r.che_do] || r.che_do,
      mon_ten: r.mon.map((so) => ({ so, ten: tenMon.get(so) || '(không còn Đang bán)' })) };
  });
}

/** Giờ các buổi của ngày theo lịch tuần (nút "Lấy giờ từ lịch tuần"). */
function gioTuLichTuan(ngay) {
  kiemNgay(ngay);
  const ll = require('./lich-live');
  return ll.cacBuoi(`${ngay}T00:00:00+07:00`, `${ngay}T23:59:59+07:00`, { boQuaLichNgay: true }).map((b) => b.gio);
}

/* ================= Xếp ngày (bằng mã) ================= */

/** Mẫu theo buổi (docs/18 5.2): tối xoay vòng theo ngày giữa ba kiểu thuyết phục kỹ. */
function kieuTheoBuoi(buoi, ngay, coThucPham) {
  if (buoi === 'sang') return [coThucPham ? 'cho_sang' : 'luot_nhanh', 15];
  if (buoi === 'trua') return ['luot_nhanh', 15];
  if (buoi === 'chieu') return ['hoi_dap', 15];
  if (buoi === 'khuya') return ['hoi_dap', 15];
  const xoay = ['mot_mon_chuyen_sau', 'phoi_do_combo', 'so_sanh'];
  const thu = Math.floor(new Date(`${ngay}T12:00:00Z`).getTime() / 86400e3);
  return [xoay[thu % 3], 30];
}

function mauCua(kieu, phut) {
  const ds = mauKb.danhSach({ kieu, phut }).filter((m) => m.nguon === 'goc');
  return ds[0] || mauKb.danhSach({ kieu })[0] || null;
}

/** Lần cuối mỗi món lên sóng (phiên thật hoặc tập) — món chưa lên sóng bao giờ đứng trước. */
function lanCuoiLenSong() {
  const kq = new Map();
  try {
    for (const r of csdl().prepare(`SELECT x.san_pham_id AS id, MAX(p.tao_luc) AS luc FROM phien_live_san_pham x JOIN phien_live p ON p.id = x.phien_id GROUP BY x.san_pham_id`).all()) kq.set(r.id, r.luc);
  } catch { /* chưa có phiên */ }
  return kq;
}

/**
 * Xếp lịch một ngày. Thay các phiên còn "đề xuất" của ngày (phiên đã soạn / duyệt / đăng giữ nguyên).
 * @param {{ngay:string, khung:string[], bayGio?:number}} o  khung: các giờ "HH:MM"
 */
function xepNgay({ ngay, khung = [], bayGio = Date.now() } = {}) {
  kiemNgay(ngay);
  const gioDs = [...new Set((Array.isArray(khung) ? khung : []).map(kiemGio))].sort();
  if (!gioDs.length) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Chọn ít nhất một giờ phiên (hoặc bấm "Lấy giờ từ lịch tuần").');
  if (gioDs.length > 8) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Một ngày tối đa 8 phiên.');
  if (ngay < ngayVN(bayGio) || lucCua(ngay, '00:00') > bayGio + 7 * 86400e3) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Xếp lịch cho hôm nay tới 7 ngày tới.');
  const sp = require('./san-pham');
  const conHang = sp.mucLucDangBan().filter((t) => t.con_ban_duoc > 0);
  if (!conHang.length) throw new LoiNghiepVu('SP_KHONG_BAN_DUOC', 'Chưa có món Đang bán nào còn hàng.');
  const giu = csdl().prepare("SELECT * FROM lich_ngay WHERE ngay = ? AND trang_thai NOT IN ('de_xuat', 'huy', 'bo_lo')").all(ngay).map(docDong);
  const gioGiu = new Set(giu.map((r) => r.gio));

  const lanCuoi = lanCuoiLenSong();
  let banCham = new Map();
  try {
    const tu = new Date(bayGio - 7 * 86400e3).toISOString();
    banCham = new Map(require('./bao-cao').theoSanPham({ tu }).map((x) => [x.id, x.so_chiec]));
  } catch { /* chưa có đơn */ }
  const coThucPham = conHang.some((t) => mauKb.linhVucCua(t.danh_muc) === 'thuc_pham_tuoi');
  // Thứ tự xoay: món chưa lên sóng / lâu nhất trước; số lần dùng trong ngày tăng dần để chia đều.
  const dungTrongNgay = new Map();
  const thuTuMon = (buoi) => [...conHang].sort((a, b) => (dungTrongNgay.get(a.so) || 0) - (dungTrongNgay.get(b.so) || 0)
    || (buoi === 'toi' ? (banCham.get(a.id) || 0) - (banCham.get(b.id) || 0) : 0)
    || String(lanCuoi.get(a.id) || '').localeCompare(String(lanCuoi.get(b.id) || '')) || a.so - b.so);

  const moi = [];
  let truoc = null; // phiên liền trước (mới xếp hoặc giữ lại)
  const tatCa = [...gioDs.filter((g) => !gioGiu.has(g)).map((g) => ({ gio: g, moi: true })), ...giu.map((r) => ({ gio: r.gio, giu: r }))].sort((a, b) => a.gio.localeCompare(b.gio));
  for (const k of tatCa) {
    if (k.giu) { truoc = k.giu; for (const so of k.giu.mon) dungTrongNgay.set(so, (dungTrongNgay.get(so) || 0) + 1); continue; }
    const buoi = mauKb.buoiCua(k.gio);
    const [kieu0, phut0] = kieuTheoBuoi(buoi, ngay, coThucPham);
    const cam = new Set(truoc?.mon || []);
    const kieuTruoc = truoc ? mauKb.layMau(truoc.mau)?.kieu : null;
    // Mẫu ưu tiên theo giờ, rồi các kiểu dự phòng; bỏ kiểu trùng phiên liền trước và mẫu không đủ món HỢP LĨNH VỰC (phối đồ không xếp rau).
    const thu = [[kieu0, phut0], ...['mot_mon_chuyen_sau', 'phoi_do_combo', 'so_sanh', 'luot_nhanh', 'hoi_dap', 'mo_hop'].map((x) => [x, phut0])];
    let m = null;
    let hop = [];
    for (const [kieu, phut] of thu) {
      const x = mauCua(kieu, phut);
      if (!x || x.kieu === kieuTruoc) continue;
      const hopLv = (t) => x.linh_vuc.includes('tat_ca') || x.linh_vuc.includes(mauKb.linhVucCua(t.danh_muc));
      const dsHop = thuTuMon(buoi).filter(hopLv);
      if (dsHop.length < x.so_mon[0]) continue;
      m = x;
      hop = dsHop;
      break;
    }
    if (!m) { m = mauCua(kieu0, phut0); hop = thuTuMon(buoi); } // shop quá ít món: giữ mẫu theo giờ
    if (!m) throw new LoiNghiepVu('KHONG_TIM_THAY', 'Thư viện mẫu trống — không xếp được.', 409);
    const soMon = Math.max(1, Math.min(hop.length, m.phut >= 30 ? Math.round((m.so_mon[0] + m.so_mon[1]) / 2) : m.so_mon[0]));
    let ds = hop.filter((t) => !cam.has(t.so));
    // Không lặp món hai phiên liền nhau: bớt món (không dưới số món tối thiểu của mẫu) trước; ít món quá mới đành lặp.
    const lay = ds.length >= m.so_mon[0] ? Math.min(soMon, ds.length) : soMon;
    if (ds.length < lay) ds = [...ds, ...hop.filter((t) => cam.has(t.so))];
    const mon = ds.slice(0, lay).map((t) => t.so);
    for (const so of mon) dungTrongNgay.set(so, (dungTrongNgay.get(so) || 0) + 1);
    const cheDo = buoi === 'toi' ? 'nguoi_that' : 'mai_dan';
    const dong = { id: taoId('lng'), ngay, gio: k.gio, phut: m.phut, mau: m.ma, che_do: cheDo, mon, trang_thai: 'de_xuat' };
    moi.push(dong);
    truoc = dong;
  }
  const luc = bayGioIso();
  giaoDich((db) => {
    db.prepare("DELETE FROM lich_ngay WHERE ngay = ? AND trang_thai IN ('de_xuat', 'huy', 'bo_lo') AND nhap_id IS NULL AND fb_live_id IS NULL").run(ngay);
    const them = db.prepare(`INSERT INTO lich_ngay (id, ngay, gio, phut, mau, che_do, mon, trang_thai, tao_luc, sua_luc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const d of moi) them.run(d.id, d.ngay, d.gio, d.phut, d.mau, d.che_do, JSON.stringify(d.mon), d.trang_thai, luc, luc);
  });
  return layNgay(ngay, { bayGio });
}

/* ================= Sửa một phiên ================= */

/**
 * Đổi mẫu / món / cách dẫn / giờ, hoặc hủy. Đã có nháp hay kịch bản mà đổi mẫu / món / cách dẫn → bỏ liên kết, quay về "đề xuất" (soạn lại).
 * Đổi giờ / hủy phiên đã đăng Page → dời / hủy buổi hẹn trên Facebook. Đổi giờ / hủy → điền lại câu hẹn của phiên liền trước.
 */
async function suaPhien(id, thay = {}, { layFb = null } = {}) {
  const r = layDong(id);
  if (['dang_live', 'xong'].includes(r.trang_thai)) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Phiên đã lên sóng — không sửa lịch được nữa.', 409);
  const moi = {};
  if (thay.huy) {
    if (r.fb_live_id) await (layFb || fbThat)().huyLiveHen(r.fb_live_id);
    ghi(id, { trang_thai: 'huy', fb_live_id: null, ly_do: 'Chủ shop hủy.' });
    dienPhienSau(r.ngay);
    return layNgay(r.ngay).find((x) => x.id === id);
  }
  if (thay.gio != null && kiemGio(thay.gio) !== r.gio) {
    moi.gio = kiemGio(thay.gio);
    if (r.fb_live_id) await (layFb || fbThat)().doiGioLive(r.fb_live_id, new Date(lucCua(r.ngay, moi.gio)).toISOString());
  }
  let soanLai = false;
  if (thay.mau != null && thay.mau !== r.mau) {
    const m = mauKb.layMau(String(thay.mau));
    if (!m || m.tat) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Mẫu này không có hoặc đang tắt.');
    Object.assign(moi, { mau: m.ma, phut: m.phut });
    soanLai = true;
  }
  if (thay.che_do != null && thay.che_do !== r.che_do) {
    if (!CHE_DO[thay.che_do]) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Cách dẫn chọn từ danh sách.');
    moi.che_do = thay.che_do;
    soanLai = true;
  }
  if (Array.isArray(thay.mon)) {
    const dangBan = new Set(require('./san-pham').mucLucDangBan().map((t) => t.so));
    const mon = [...new Set(thay.mon.map(Number))].filter((so) => dangBan.has(so));
    if (!mon.length) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Phiên cần ít nhất một món Đang bán.');
    if (JSON.stringify(mon) !== JSON.stringify(r.mon)) { moi.mon = mon; soanLai = true; }
  }
  if (soanLai && (r.nhap_id || r.kich_ban_id)) {
    if (r.nhap_id) { try { require('./nhap-kich-ban').xoaNhap(r.nhap_id); } catch { /* nháp đã mất */ } }
    Object.assign(moi, { nhap_id: null, kich_ban_id: null, phien_sau_chu: null, trang_thai: 'de_xuat', ly_do: 'Đổi mẫu / món / cách dẫn — soạn lại phiên này.' });
  }
  if (!Object.keys(moi).length) return layNgay(r.ngay).find((x) => x.id === id);
  ghi(id, moi);
  if (moi.gio) dienPhienSau(r.ngay);
  return layNgay(r.ngay).find((x) => x.id === id);
}

/* ================= Soạn cả ngày ================= */

const dangSoan = new Set(); // khóa cấp ngày (Y2): bấm "Soạn cả ngày" hai lần không chạy hai lần

const kieuDanCua = (cheDo) => (cheDo === 'doi_ai' ? 'doi' : 'mai');

/** "Câu đã dùng hôm nay" (chống lặp, 5.3): đoạn đầu + đoạn cuối của các phiên trước trong ngày + tối đa 30 câu AI đã nói hôm nay. */
function cauDaDung(ngay, truocGio) {
  const cau = [];
  const nk = require('./nhap-kich-ban');
  const kb = require('./kich-ban');
  for (const r of csdl().prepare('SELECT * FROM lich_ngay WHERE ngay = ? AND gio < ? ORDER BY gio').all(ngay, truocGio).map(docDong)) {
    let doan = [];
    try { doan = r.kich_ban_id ? kb.layKichBan(r.kich_ban_id).doan : r.nhap_id ? nk.layNhap(r.nhap_id).doan : []; } catch { doan = []; }
    for (const d of [doan[0], doan.at(-1)].filter(Boolean)) {
      const t = kb.tachLoiNhac(d.loi_nhac || '');
      cau.push(...String(t.nguoiDan || '').split('\n').map((x) => x.replace(/^[-•\s]+/, '').trim()).filter((x) => x.length > 12).slice(0, 2));
    }
  }
  try {
    const tu = new Date(`${ngay}T00:00:00+07:00`).toISOString();
    for (const r of csdl().prepare("SELECT noi_dung FROM nhat_ky_song WHERE luc >= ? AND loai IN ('mai', 'doi_ai') ORDER BY luc DESC LIMIT 30").all(tu)) cau.push(String(r.noi_dung).slice(0, 160));
  } catch { /* bảng / cột khác — bỏ */ }
  return [...new Set(cau)].slice(0, 40);
}

/**
 * Soạn lần lượt các phiên "đề xuất" của ngày (chạy nền ở API; tiến độ /ws `lich_ngay.soan`). Lỗi một phiên không chặn phiên khác.
 * @returns {Promise<{xong:number, loi:{id:string, gio:string, ly_do:string}[]}>}
 */
async function soanCaNgay(ngay, { nhaCungCap = null, phat = null } = {}) {
  kiemNgay(ngay);
  if (dangSoan.has(ngay)) throw new LoiNghiepVu('DANG_LAM', 'Mai đang soạn lịch ngày này — chờ xong.', 409);
  dangSoan.add(ngay);
  const bao = phat || (() => {});
  try {
    const ds = layNgay(ngay).filter((r) => r.trang_thai === 'de_xuat');
    const kq = { xong: 0, loi: [] };
    const nk = require('./nhap-kich-ban');
    const bkb = require('../agent/agents/ban-kich-ban');
    for (const [i, r] of ds.entries()) {
      bao('lich_ngay.soan', { ngay, phien: i + 1, tong: ds.length, gio: r.gio });
      try {
        const m = mauKb.layMau(r.mau);
        const n = nk.taoNhap({
          ten: `${r.gio} · ${m?.ten || r.mau}`.slice(0, 100), buoc: 'ban_y', nguon: `lich:${r.id}`,
          dan_y: { kieu: kieuDanCua(r.che_do), phut: r.phut, mau: r.mau, mon: r.mon.map((so) => ({ so, y: '', phut: 0 })), chen: [], mong_muon: [] },
          tin_nhan: [{ vai: 'may', chu: `Phiên ${r.gio} của lịch ngày ${ngay}: dàn ý dựng theo lịch (mẫu, món, cách dẫn).`, luc: bayGioIso() }],
        });
        ghi(r.id, { nhap_id: n.id, ly_do: null });
        // Y1: khóa đệm cấp ngày; KHÔNG giữ '12h' — tài liệu OpenAI (tra 01/11/2026): ghi đệm 12h = 2,5 × giá vào, 30 phút mặc định = 1,25 ×; soạn cả ngày chạy liền vài phút.
        const viet = await bkb.vietNhap(n.id, { nhaCungCap, khoaDem: `soan:${ngay}`, cauDaDung: cauDaDung(ngay, r.gio), lich: true });
        if (viet.buoc !== 'sua') {
          const loi = [...(viet.tin_nhan || [])].reverse().find((t) => t.vai === 'may')?.chu || 'Mai chưa viết được.';
          ghi(r.id, { trang_thai: 'de_xuat', ly_do: loi.slice(0, 300) });
          kq.loi.push({ id: r.id, gio: r.gio, ly_do: loi });
          if (/credit|hết tiền|quota|insufficient/i.test(loi)) break; // hết tiền → dừng, không thử tiếp các phiên sau
          continue;
        }
        ghi(r.id, { trang_thai: 'da_soan' });
        kq.xong += 1;
      } catch (e) {
        ghi(r.id, { trang_thai: 'de_xuat', ly_do: String(e.message || e).slice(0, 300) });
        kq.loi.push({ id: r.id, gio: r.gio, ly_do: e.message });
      }
    }
    bao('lich_ngay.soan', { ngay, xong: true, ...kq });
    return kq;
  } finally {
    dangSoan.delete(ngay);
  }
}

/* ================= Duyệt cả ngày + câu hẹn phiên sau ================= */

/** Gọi trong giao dịch `nhap-kich-ban.duyet` (Y4): nháp của lịch thành kịch bản → dòng lịch trỏ sang kịch bản. */
function khiDuyetNhap(db, nhap, kb) {
  const m = /^lich:(.+)$/.exec(nhap.nguon || '');
  if (!m) return;
  db.prepare("UPDATE lich_ngay SET kich_ban_id = ?, nhap_id = NULL, trang_thai = CASE WHEN fb_live_id IS NULL THEN 'da_duyet' ELSE 'da_dang_fb' END, ly_do = NULL, sua_luc = ? WHERE id = ?")
    .run(kb.id, bayGioIso(), m[1]);
}

/** Sau khi duyệt một nháp của lịch (lẻ hoặc cả ngày): điền câu hẹn phiên sau cho ngày đó. */
function sauDuyetNhap(nhap) {
  const m = /^lich:(.+)$/.exec(nhap?.nguon || '');
  if (!m) return;
  try { dienPhienSau(layDong(m[1]).ngay); } catch (e) { console.error(`  [lịch ngày] điền câu hẹn: ${e.message}`); }
}

function duyetCaNgay(ngay) {
  const nk = require('./nhap-kich-ban');
  const kq = { duyet: 0, giu: [] };
  for (const r of layNgay(ngay).filter((x) => x.nhap_id && x.trang_thai === 'da_soan')) {
    try {
      const n = nk.layNhapKiem(r.nhap_id);
      if (n.kiem.so_do) { kq.giu.push({ id: r.id, gio: r.gio, ly_do: `Còn ${n.kiem.so_do} lỗi đỏ — mở nháp sửa rồi duyệt.` }); continue; }
      nk.duyet(r.nhap_id, n.phien_ban);
      kq.duyet += 1;
    } catch (e) { kq.giu.push({ id: r.id, gio: r.gio, ly_do: e.message }); }
  }
  dienPhienSau(ngay);
  return { ...kq, phien: layNgay(ngay) };
}

const CHO_TRONG = '{phien_sau}';

/** "20 giờ tối nay" / "12 giờ 30 trưa mai" — giờ đọc tự nhiên. */
function gioDoc(ngay, gio, ngayGoc) {
  const [h, p] = gio.split(':').map(Number);
  const buoi = h < 11 ? 'sáng' : h < 14 ? 'trưa' : h < 18 ? 'chiều' : 'tối';
  const hom = ngay === ngayGoc ? 'nay' : 'mai';
  // 24 giờ ("20 giờ tối nay"): số trùng giờ trong dòng "Lịch live hôm nay: 20:00" của nguồn → soát số (#52) không bỏ câu hẹn.
  return `${h} giờ${p ? ` ${p}` : ''} ${buoi} ${hom}`;
}

/** Câu hẹn phiên sau của một phiên (MOZA viết, không để AI nghĩ giờ — R6). */
function cauPhienSau(r, dsNgay) {
  const sau = dsNgay.find((x) => x.gio > r.gio && DANG_CHAY.includes(x.trang_thai));
  if (sau) {
    const ten = sau.mon_ten.slice(0, 2).map((x) => x.ten).join(', ');
    return `${gioDoc(sau.ngay, sau.gio, r.ngay)} shop live tiếp${ten ? ` với ${ten}` : ''}`;
  }
  try {
    const ke = require('./lich-live').buoiKe(lucCua(r.ngay, r.gio) + (r.phut || 15) * 60e3);
    if (ke && ke.ngay !== r.ngay) return `${gioDoc(ke.ngay, ke.gio, r.ngay)} shop live tiếp`;
  } catch { /* không có lịch tuần */ }
  return 'buổi sau — lịch shop báo trên Page';
}

/** Điền / điền lại câu hẹn phiên sau vào kịch bản đã duyệt của mọi phiên trong ngày (đổi giờ / hủy → câu mới thay câu cũ). */
function dienPhienSau(ngay) {
  const ds = layNgay(ngay);
  const kbMod = require('./kich-ban');
  const doi = [];
  for (const r of ds.filter((x) => x.kich_ban_id && DANG_CHAY.includes(x.trang_thai))) {
    let kb;
    try { kb = kbMod.layKichBan(r.kich_ban_id); } catch { continue; }
    const cau = cauPhienSau(r, ds);
    if (cau === r.phien_sau_chu) continue;
    const cu = [CHO_TRONG, r.phien_sau_chu].filter(Boolean);
    let coDoi = false;
    const doan = kb.doan.map((d) => {
      let chu = String(d.loi_nhac || '');
      for (const c of cu) if (chu.includes(c)) { chu = chu.split(c).join(cau); coDoi = true; }
      return { san_pham_id: d.san_pham_id || null, loi_nhac: chu };
    });
    if (coDoi) kbMod.suaKichBan(kb.id, { ten: kb.ten, doan });
    ghi(r.id, { phien_sau_chu: cau });
    doi.push({ id: r.id, gio: r.gio, cau });
  }
  return doi;
}

/* ================= Tới giờ ================= */

/** Phiên sắp tới (≤ 5 phút nữa) hoặc vừa tới giờ (≤ 15 phút) — thẻ "Lên sóng" một chạm. Không tự phát. */
function sapToi(bayGio = Date.now()) {
  const ngay = ngayVN(bayGio);
  const ds = layNgay(ngay, { bayGio });
  const the = ds.find((r) => ['da_duyet', 'da_dang_fb'].includes(r.trang_thai) && !r.phien_id
    && lucCua(r.ngay, r.gio) - TRUOC_PHUT * 60e3 <= bayGio && bayGio <= lucCua(r.ngay, r.gio) + BO_LO_PHUT * 60e3);
  const ke = ds.find((r) => DANG_CHAY.includes(r.trang_thai) && lucCua(r.ngay, r.gio) > bayGio);
  return { the: the || null, ke: ke || null, hom_nay: ds };
}

/**
 * Người bấm "Lên sóng" trên thẻ: tạo phiên live THẬT đúng kịch bản + cách dẫn của lịch (R9: dien_tap false; mai_dan → 'dan', doi_ai → 'doi',
 * nguoi_that → 'noi'). Phiên trước còn mở → báo, không tự kết thúc. Việc phát tiếp do nút Lên sóng sẵn có (F-155, mã xác nhận một lần).
 */
function taoPhienTuLich(id, { dienTap = false } = {}) {
  const r = layDong(id);
  if (!r.kich_ban_id) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Phiên này chưa có kịch bản đã duyệt — bấm "Duyệt cả ngày" hoặc mở nháp để duyệt.', 409);
  if (!['da_duyet', 'da_dang_fb', 'bo_lo'].includes(r.trang_thai)) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Phiên này không ở trạng thái chờ lên sóng.', 409);
  const che = { mai_dan: 'dan', doi_ai: 'doi', nguoi_that: 'noi' }[r.che_do] || 'goi_y';
  const p = require('./live').taoPhien({ kich_ban_id: r.kich_ban_id, che_do_ai: che, dien_tap: dienTap });
  ghi(id, { phien_id: p.id, trang_thai: 'dang_live', ly_do: null });
  return { phien: p, lich: layDong(id) };
}

/** Buổi hẹn trên Page của một phiên live (Lên sóng dùng lại buổi đã hẹn — cờ tuLich, R7). */
function henCuaPhien(phienId) {
  try {
    const r = csdl().prepare('SELECT id, fb_live_id FROM lich_ngay WHERE phien_id = ? AND fb_live_id IS NOT NULL').get(phienId);
    return r ? { lich_id: r.id, fb_live_id: r.fb_live_id } : null;
  } catch { return null; }
}

/** Phiên live kết thúc → dòng lịch "xong". */
function khiKetThucPhien(phienId) {
  try { csdl().prepare("UPDATE lich_ngay SET trang_thai = 'xong', sua_luc = ? WHERE phien_id = ? AND trang_thai = 'dang_live'").run(bayGioIso(), phienId); } catch { /* chưa nâng cấp 028 */ }
}

/* ================= Đăng lịch lên Page (Q2) ================= */

function fbThat() {
  return require('../dich-vu').dichVu().layKetNoi({ dien_tap: false });
}

/** Tiêu đề / mô tả buổi hẹn — dựng bằng mã, KHÔNG ghi giá (Y8: hẹn trước tới 7 ngày, giá có thể đổi). */
function tieuDeHen(r) {
  const shop = require('./cai-dat').tenShop();
  return {
    tieu_de: `${shop} · ${r.gio} · ${r.ten_kieu || r.ten_mau}`.slice(0, 255),
    mo_ta: [`Live ${r.phut} phút: ${r.mon_ten.map((x) => `số ${x.so} ${x.ten}`).join(', ')}.`, 'Bấm "Nhắc tôi" để không lỡ. Đặt hàng: bình luận "chốt" + số món, màu, size.'].join('\n').slice(0, 5000),
  };
}

/** Danh sách sẽ đăng (để người xem trước rồi xác nhận). Chỉ phiên đã duyệt, chưa đăng, còn ở tương lai và trong 7 ngày. */
function seDang(ngay, bayGio = Date.now()) {
  return layNgay(ngay, { bayGio }).filter((r) => r.trang_thai === 'da_duyet' && !r.fb_live_id && lucCua(r.ngay, r.gio) > bayGio + 10 * 60e3
    && lucCua(r.ngay, r.gio) < bayGio + 7 * 86400e3).map((r) => ({ id: r.id, gio: r.gio, ...tieuDeHen(r) }));
}

/**
 * Đăng lịch lên Page — CHỈ khi người đã xem danh sách và bấm xác nhận (`xacNhan === true`). Hẹn giờ, không phát.
 * @returns {Promise<{dang:{id,gio,fb_live_id}[], loi:{id,gio,ly_do}[]}>}
 */
async function dangLenPage(ngay, { xacNhan = false, layFb = null, bayGio = Date.now() } = {}) {
  if (xacNhan !== true) throw new LoiNghiepVu('CHUA_XAC_NHAN', 'Xem danh sách buổi sẽ đăng rồi bấm "Đăng" để xác nhận.', 409);
  const fb = (layFb || fbThat)();
  const kq = { dang: [], loi: [] };
  for (const x of seDang(ngay, bayGio)) {
    try {
      const r = await fb.henLive({ tieu_de: x.tieu_de, mo_ta: x.mo_ta, bat_dau_luc: new Date(lucCua(ngay, x.gio)).toISOString() });
      ghi(x.id, { fb_live_id: r.id, trang_thai: 'da_dang_fb' });
      kq.dang.push({ id: x.id, gio: x.gio, fb_live_id: r.id });
    } catch (e) {
      const ly = e.ma === 'FB_THIEU_QUYEN' || /200|permission/i.test(e.message || '') ? 'Thiếu quyền pages_manage_posts — thêm quyền ở Cài đặt → Facebook.'
        : /follower|eligib/i.test(e.message || '') ? 'Page cần từ 100 người theo dõi mới hẹn giờ live được.' : e.message;
      kq.loi.push({ id: x.id, gio: x.gio, ly_do: ly });
      if (/quyền|100 người/.test(ly)) break; // lỗi chung của Page: dừng, không thử từng phiên
    }
  }
  return kq;
}

module.exports = {
  CHE_DO, layNgay, gioTuLichTuan, xepNgay, suaPhien, soanCaNgay, duyetCaNgay, dienPhienSau, cauPhienSau, khiDuyetNhap, sauDuyetNhap, sapToi, taoPhienTuLich,
  henCuaPhien, khiKetThucPhien, seDang, dangLenPage, cauDaDung, ngayVN, CHO_TRONG,
};
