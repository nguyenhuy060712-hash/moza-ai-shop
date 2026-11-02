'use strict';

/**
 * Nháp kịch bản — "Soạn kịch bản cùng Mai" (SPEC.md F-144, docs/14 mục 4.2, 4.3).
 *
 * Nháp KHÔNG phải kịch bản chính thức: không hiện ở ô chọn kịch bản khi live (`GET /kich-ban` chỉ đọc bảng `kich_ban`). Chỉ khi người
 * bấm Duyệt (không còn lỗi đỏ) nháp mới thành kịch bản chính thức; bản chính thức cũ bị thay thì cất vào `kich_ban_cu` (5 bản).
 * Mỗi lần ghi tăng `phien_ban`; ghi kèm số cũ → XUNG_DOT (hai cửa sổ cùng sửa). Mỗi thay đổi đoạn / dàn ý cất bản trước vào
 * `lich_su` (20 bản) để Hoàn tác. Nháp không chứa thông tin khách (chỉ thẻ sản phẩm, số liệu gộp).
 *
 * Đoạn của nháp: { ma, san_pham_id, loai: 'mo_dau'|'mon'|'chen'|'ket_thuc', loi_nhac, ghim, ai_doi_luc, truoc } — `loi_nhac` cùng
 * định dạng chữ của kịch bản chính thức (M2), `ma` cố định để AI chỉ sửa đúng đoạn, `truoc` = chữ trước lần AI sửa gần nhất (xem đổi gì).
 */

const crypto = require('node:crypto');
const { csdl, giaoDich } = require('../db/ket-noi');
const { LoiNghiepVu, taoId, gio, kiemChu } = require('./chung');
const kichBan = require('./kich-ban');
const sp = require('./san-pham');

const LICH_SU_TOI_DA = 20;
const TIN_TOI_DA = 200;
const BAN_CU_TOI_DA = 5;
const NGAY_GIU = 30;
const BUOC = ['ban_y', 'nhap', 'sua'];
const KIEU = ['mai', 'doi', 'radio'];
// R11: chỗ chèn theo kiểu dẫn — kiểu Mai không có tiết mục nên chỉ có giao lưu.
const CHEN_THEO_KIEU = {
  mai: ['giao_luu'],
  doi: ['giao_luu', 'phoi_do', 'so_ke', 'do_vui'],
  radio: ['giao_luu', 'phoi_do', 'so_ke', 'do_vui', 'loi_nhan', 'alo'],
};
const CHEN_TAT_CA = CHEN_THEO_KIEU.radio;

const maMoi = () => `d${crypto.randomBytes(3).toString('hex')}`;
const docJson = (s, macDinh) => { try { return s ? JSON.parse(s) : macDinh; } catch { return macDinh; } };

function tongGiongMacDinh() {
  try { return require('./tong-giong').dangChon().ma; } catch { return 'mc_vua'; }
}

/** Các mã tông giọng chọn được (F-127). */
function dsGiong() {
  try { return require('./tong-giong').danhSach().map((t) => t.ma); } catch { return ['mc_vua']; }
}

/** Dàn ý mặc định: mọi món Đang bán theo số, Mai cùng dẫn, 40 phút. */
function danYMacDinh() {
  return {
    kieu: 'mai', phut: 40, khach: '', giong: tongGiongMacDinh(), moc_cau: '',
    mon: sp.mucLucDangBan().map((x) => ({ so: x.so, y: '', phut: 0 })), chen: [], mong_muon: [],
  };
}

/**
 * Làm sạch dàn ý (AI hoặc người gửi): chỉ món Đang bán, không lặp; chỗ chèn hợp kiểu và nằm sau món có trong dàn ý; tông giọng trong
 * danh sách. Ô thiếu lấy từ `cu`. Món rỗng hết (AI quên) → giữ món cũ.
 */
function chuanDanY(x = {}, cu = danYMacDinh()) {
  const kieu = KIEU.includes(x.kieu) ? x.kieu : (KIEU.includes(cu.kieu) ? cu.kieu : 'mai');
  const dangBan = new Set(sp.mucLucDangBan().map((t) => t.so));
  const mon = [];
  for (const m of Array.isArray(x.mon) ? x.mon : []) {
    const so = Number(m?.so);
    if (!dangBan.has(so) || mon.some((t) => t.so === so)) continue;
    const phut = Number.isInteger(m?.phut) && m.phut > 0 && m.phut <= 60 ? m.phut : 0;
    mon.push({ so, y: String(m?.y ?? '').trim().slice(0, 200), phut });
  }
  const monCuoi = mon.length || !Array.isArray(cu.mon) ? mon : cu.mon;
  const coSo = new Set(monCuoi.map((m) => m.so));
  const chen = (Array.isArray(x.chen) ? x.chen : cu.chen || [])
    .filter((c) => CHEN_THEO_KIEU[kieu].includes(c?.loai) && coSo.has(Number(c?.sau_so)))
    .map((c) => ({ sau_so: Number(c.sau_so), loai: c.loai, y: String(c.y ?? '').trim().slice(0, 200) }))
    .slice(0, 20);
  const giong = dsGiong().includes(x.giong) ? x.giong : (cu.giong || tongGiongMacDinh());
  // TV1 R2: mẫu 5 phút → mức dưới 5 (trước là 10).
  const phut = Number.isInteger(Number(x.phut)) && Number(x.phut) >= 5 && Number(x.phut) <= 180 ? Number(x.phut) : (cu.phut || 40);
  const mongMuon = (Array.isArray(x.mong_muon) ? x.mong_muon : cu.mong_muon || [])
    .map((t) => String(t ?? '').trim().slice(0, 120)).filter(Boolean).slice(0, 10);
  // TV1 R1: mã mẫu đã chọn — giữ qua mọi lần ghi (AI không gửi trường này; chỉ chủ shop chọn). Mã không có thật → rỗng.
  const mau = Object.hasOwn(x, 'mau') ? kiemMaMau(x.mau) : (cu.mau || '');
  return {
    kieu, phut, giong, mon: monCuoi, chen, mong_muon: mongMuon,
    khach: String(x.khach ?? cu.khach ?? '').trim().slice(0, 120),
    moc_cau: String(x.moc_cau ?? cu.moc_cau ?? '').trim().slice(0, 300),
    mau,
  };
}

function kiemMaMau(ma) {
  const s = String(ma ?? '').trim();
  if (!s) return '';
  try { return require('./mau-kich-ban').layMau(s) ? s : ''; } catch { return ''; }
}

/** Làm sạch danh sách đoạn: giữ mã cũ, đặt mã mới cho đoạn chưa có; loại đoạn theo vị trí khi thiếu. */
function chuanDoan(ds) {
  if (!Array.isArray(ds)) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Danh sách đoạn không hợp lệ.');
  if (ds.length > 50) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Kịch bản tối đa 50 đoạn.');
  const daCo = new Set();
  return ds.map((d, i) => {
    let ma = typeof d?.ma === 'string' && /^d[0-9a-f]{6}$/.test(d.ma) && !daCo.has(d.ma) ? d.ma : maMoi();
    while (daCo.has(ma)) ma = maMoi();
    daCo.add(ma);
    const sanPhamId = d?.san_pham_id || null;
    const loai = sanPhamId ? 'mon' : (['mo_dau', 'ket_thuc', 'chen'].includes(d?.loai) ? d.loai
      : i === 0 ? 'mo_dau' : i === ds.length - 1 ? 'ket_thuc' : 'chen');
    return {
      ma, san_pham_id: sanPhamId, loai,
      loi_nhac: kiemChu(d?.loi_nhac ?? '', { ten: `Lời đoạn ${i + 1}`, toiDa: 4000 }),
      ghim: !!d?.ghim, ai_doi_luc: d?.ai_doi_luc || null, truoc: typeof d?.truoc === 'string' ? d.truoc.slice(0, 4000) : null,
    };
  });
}

/** Thứ tự món của dàn ý theo thứ tự đoạn (bước ② ③: người kéo đoạn, bỏ đoạn → dàn ý theo). Giữ ý, số phút của món. */
function dongBoMon(danY, doan) {
  const theoSo = new Map((danY.mon || []).map((m) => [m.so, m]));
  const soCua = new Map(sp.mucLucDangBan().map((t) => [t.id, t.so]));
  const mon = [];
  for (const d of doan) {
    if (!d.san_pham_id) continue;
    let so = soCua.get(d.san_pham_id);
    if (so == null) { try { so = sp.laySanPham(d.san_pham_id).so; } catch { continue; } }
    if (!mon.some((m) => m.so === so)) mon.push(theoSo.get(so) || { so, y: '', phut: 0 });
  }
  const coSo = new Set(mon.map((m) => m.so));
  return { ...danY, mon, chen: (danY.chen || []).filter((c) => coSo.has(c.sau_so)) };
}

function doc(r) {
  return {
    id: r.id, ten: r.ten, buoc: r.buoc, nguon: r.nguon, kich_ban_id: r.kich_ban_id,
    dan_y: docJson(r.dan_y, {}), doan: docJson(r.doan, []), tin_nhan: docJson(r.tin_nhan, []),
    so_lich_su: docJson(r.lich_su, []).length, phien_ban: r.phien_ban, tao_luc: r.tao_luc, sua_luc: r.sua_luc,
  };
}

function docTho(id, db = csdl()) {
  const r = db.prepare('SELECT * FROM nhap_kich_ban WHERE id = ?').get(id);
  if (!r) throw new LoiNghiepVu('KHONG_TIM_THAY', 'Không tìm thấy nháp này (có thể đã duyệt hoặc đã bỏ).', 404);
  return r;
}

/** Nháp kèm thông tin món của từng đoạn (số, tên, ảnh) để màn hình hiện. */
function layNhap(id) {
  const n = doc(docTho(id));
  return { ...n, doan: kichBan.kemSanPham({ doan: n.doan }).doan };
}

/** Nháp kèm kết quả máy kiểm (tính lại mỗi lần đọc — món có thể vừa đổi giá, ngừng bán). */
function layNhapKiem(id) {
  const n = layNhap(id);
  // Bước ① chưa có bài viết: chưa kiểm (không báo "thiếu đoạn" cho từng món của dàn ý).
  const kiem = n.buoc === 'ban_y' ? { doan: {}, chung: [], so_do: 0, so_vang: 0, phut_uoc: null } : require('../agent/agents/soan-kich-ban').kiemNhap(n);
  const mau = n.dan_y.mau ? require('./mau-kich-ban').layMau(n.dan_y.mau) : null; // TV1: tên mẫu cho chip "Theo mẫu"
  return { ...n, kiem, ...(mau ? { mau: { ma: mau.ma, ten: mau.ten, so_mon: mau.so_mon } } : {}) };
}

/** Danh sách nháp đang bàn (mới sửa trước). Dọn nháp không đụng tới quá 30 ngày. */
function danhSachNhap() {
  donNhapCu();
  return csdl().prepare('SELECT id, ten, buoc, nguon, kich_ban_id, phien_ban, sua_luc, tao_luc FROM nhap_kich_ban ORDER BY sua_luc DESC').all();
}

function donNhapCu(bayGio = new Date()) {
  const moc = new Date(bayGio.getTime() - NGAY_GIU * 86400000).toISOString();
  return csdl().prepare('DELETE FROM nhap_kich_ban WHERE sua_luc < ?').run(moc).changes;
}

/**
 * Tạo nháp. @param {object} o
 * @param {'moi'|'trong'|'buoi_sau'|'sua'} o.loai   nguồn
 * @param {string} [o.ten] @param {object} [o.dan_y] @param {object[]} [o.doan] @param {object[]} [o.tin_nhan] @param {string} [o.buoc]
 * @param {string} [o.nguon]  ghi đè chuỗi nguồn ('buoi_sau:<phien>', 'sua:<kb>')
 */
function taoNhap({ ten = '', dan_y: danY = null, doan = [], tin_nhan: tinNhan = [], buoc = 'ban_y', nguon = 'moi', kich_ban_id: kbId = null } = {}) {
  if (!BUOC.includes(buoc)) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Bước của nháp không hợp lệ.');
  const luc = gio();
  const id = taoId('nkb');
  const tenGon = kiemChu(ten || `Nháp ${luc.slice(8, 10)}/${luc.slice(5, 7)}`, { ten: 'Tên kịch bản', toiDa: 100, motDong: true });
  const dy = chuanDanY(danY || {}, danYMacDinh());
  csdl().prepare(`INSERT INTO nhap_kich_ban (id, ten, buoc, nguon, kich_ban_id, dan_y, doan, tin_nhan, lich_su, phien_ban, tao_luc, sua_luc)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', 1, ?, ?)`)
    .run(id, tenGon, buoc, nguon, kbId, JSON.stringify(dy), JSON.stringify(chuanDoan(doan)), JSON.stringify(tinNhan.slice(-TIN_TOI_DA)), luc, luc);
  return layNhapKiem(id);
}

/** Loại đoạn theo vị trí của một kịch bản chính thức: đoạn chung đầu = mở đầu, cuối = kết, còn lại = chèn. */
function doanTuKichBan(kb) {
  const ds = kb.doan || [];
  return ds.map((d, i) => ({
    ma: maMoi(), san_pham_id: d.san_pham_id || null, loi_nhac: d.loi_nhac || '', ghim: false, ai_doi_luc: null, truoc: null,
    loai: d.san_pham_id ? 'mon' : i === 0 ? 'mo_dau' : i === ds.length - 1 ? 'ket_thuc' : 'chen',
  }));
}

/** Dàn ý dựng lại từ danh sách đoạn (kịch bản cũ không có dàn ý — docs/14 mục 6.6). */
function danYTuKichBan(kb) {
  if (kb.dan_y && typeof kb.dan_y === 'object') return chuanDanY(kb.dan_y);
  const doiAi = require('./doi-ai');
  const kieu = doiAi.laKichBanRadio(kb) ? 'radio' : doiAi.laKichBanDoi(kb) ? 'doi' : 'mai';
  const mon = (kb.doan || []).filter((d) => d.san_pham?.so != null).map((d) => ({ so: d.san_pham.so, y: '', phut: 0 }));
  return chuanDanY({ kieu, mon });
}

/**
 * Sửa một kịch bản chính thức qua nháp (Q3): mở thẳng bước ③, không gọi AI. Bản chính thức giữ nguyên tới khi duyệt.
 * Đã có nháp đang sửa đúng kịch bản này thì mở lại nháp đó (không tạo thêm).
 */
function nhapTuKichBan(kbId) {
  const kb = kichBan.layKichBan(kbId);
  const co = csdl().prepare("SELECT id FROM nhap_kich_ban WHERE kich_ban_id = ? ORDER BY sua_luc DESC LIMIT 1").get(kb.id);
  if (co) return layNhapKiem(co.id);
  const dy = danYTuKichBan(kb);
  return taoNhap({
    ten: kb.ten, buoc: 'sua', nguon: `sua:${kb.id}`, kich_ban_id: kb.id, dan_y: dy, doan: doanTuKichBan(kb),
    tin_nhan: [{ vai: 'may', chu: `Đang sửa kịch bản chính thức "${kb.ten}". Bản chính thức giữ nguyên tới khi bạn bấm Duyệt.`, luc: gio() }],
  });
}

function kiemPhienBan(r, phienBan) {
  if (phienBan != null && Number(phienBan) !== r.phien_ban) {
    throw new LoiNghiepVu('XUNG_DOT', 'Nháp vừa đổi ở cửa sổ khác — tải lại trang rồi sửa tiếp.', 409);
  }
}

/**
 * Ghi thay đổi vào nháp (sửa tay, kéo thả, ghim, kết quả AI). Có đổi dàn ý / đoạn / tên / bước thì cất bản trước vào lịch sử.
 * @param {string} id
 * @param {number|null} phienBan  số phiên bản giao diện đang giữ (null = việc của máy chủ, không kiểm)
 * @param {{ten?:string, dan_y?:object, doan?:object[], buoc?:string, tin?:object[]}} thay  `tin`: tin nhắn thêm vào cuộc trò chuyện
 * @param {{lyDo?:string, dongBo?:boolean}} [o]  dongBo: thứ tự món của dàn ý theo thứ tự đoạn (bước ② ③)
 */
function ghiNhap(id, phienBan, thay = {}, { lyDo = 'Sửa tay', dongBo = true } = {}) {
  giaoDich((db) => {
    const r = docTho(id, db);
    kiemPhienBan(r, phienBan);
    const cu = doc(r);
    const moi = { ten: cu.ten, buoc: cu.buoc, dan_y: cu.dan_y, doan: cu.doan };
    if (thay.ten !== undefined) moi.ten = kiemChu(thay.ten, { ten: 'Tên kịch bản', batBuoc: true, toiDa: 100, motDong: true });
    if (thay.buoc !== undefined) {
      if (!BUOC.includes(thay.buoc)) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Bước của nháp không hợp lệ.');
      moi.buoc = thay.buoc;
    }
    if (thay.dan_y !== undefined) moi.dan_y = chuanDanY(thay.dan_y, cu.dan_y);
    if (thay.doan !== undefined) moi.doan = chuanDoan(thay.doan);
    if (thay.doan !== undefined && dongBo && moi.buoc !== 'ban_y') moi.dan_y = dongBoMon(moi.dan_y, moi.doan);
    const doi = ['ten', 'buoc', 'dan_y', 'doan'].some((k) => JSON.stringify(moi[k]) !== JSON.stringify(cu[k]));
    const lichSu = docJson(r.lich_su, []);
    if (doi) {
      lichSu.push({ luc: gio(), ly_do: lyDo, ten: cu.ten, buoc: cu.buoc, dan_y: cu.dan_y, doan: cu.doan });
      while (lichSu.length > LICH_SU_TOI_DA) lichSu.shift();
    }
    const tin = [...cu.tin_nhan, ...(thay.tin || []).map((t) => ({ luc: gio(), ...t }))].slice(-TIN_TOI_DA);
    db.prepare(`UPDATE nhap_kich_ban SET ten = ?, buoc = ?, dan_y = ?, doan = ?, tin_nhan = ?, lich_su = ?, phien_ban = phien_ban + 1, sua_luc = ?
      WHERE id = ?`).run(moi.ten, moi.buoc, JSON.stringify(moi.dan_y), JSON.stringify(moi.doan), JSON.stringify(tin), JSON.stringify(lichSu), gio(), id);
  });
  return layNhapKiem(id);
}

/** Lùi một bản (tối đa 20 lần). Không đụng cuộc trò chuyện. */
function hoanTac(id, phienBan = null) {
  giaoDich((db) => {
    const r = docTho(id, db);
    kiemPhienBan(r, phienBan);
    const lichSu = docJson(r.lich_su, []);
    const b = lichSu.pop();
    if (!b) throw new LoiNghiepVu('KHONG_CON_GI', 'Không còn gì để hoàn tác.', 409);
    const tin = [...docJson(r.tin_nhan, []), { vai: 'may', chu: `Đã hoàn tác: ${b.ly_do}.`, luc: gio() }].slice(-TIN_TOI_DA);
    db.prepare(`UPDATE nhap_kich_ban SET ten = ?, buoc = ?, dan_y = ?, doan = ?, tin_nhan = ?, lich_su = ?, phien_ban = phien_ban + 1, sua_luc = ?
      WHERE id = ?`).run(b.ten, b.buoc, JSON.stringify(b.dan_y), JSON.stringify(b.doan), JSON.stringify(tin), JSON.stringify(lichSu), gio(), id);
  });
  return layNhapKiem(id);
}

/**
 * Duyệt: máy kiểm (còn đỏ → từ chối) → lưu thành kịch bản chính thức (mới, hoặc đè bản đang sửa và cất bản cũ vào `kich_ban_cu`,
 * giữ 5 bản) → xóa nháp. Một giao dịch (R2). Buổi live đang chạy không ảnh hưởng: phiên đã chụp kịch bản lúc bắt đầu (M10).
 */
function duyet(id, phienBan = null) {
  const n = layNhapKiem(id);
  if (phienBan != null && Number(phienBan) !== n.phien_ban) {
    throw new LoiNghiepVu('XUNG_DOT', 'Nháp vừa đổi ở cửa sổ khác — tải lại trang rồi sửa tiếp.', 409);
  }
  if (n.buoc !== 'sua' || !n.doan.length) {
    throw new LoiNghiepVu('NHAP_CHUA_VIET', 'Nháp chưa có bài viết — chốt dàn ý cho Mai viết, hoặc thêm đoạn rồi mới duyệt được.', 409);
  }
  if (n.kiem.so_do) {
    throw new LoiNghiepVu('NHAP_CON_LOI', `Còn ${n.kiem.so_do} lỗi đỏ — sửa hết rồi mới duyệt được.`, 409);
  }
  const doan = n.doan.map((d) => ({ san_pham_id: d.san_pham_id, loi_nhac: d.loi_nhac }));
  const kbMoi = giaoDich((db) => {
    let kb;
    const coBan = n.kich_ban_id && db.prepare('SELECT * FROM kich_ban WHERE id = ?').get(n.kich_ban_id);
    if (coBan) {
      db.prepare('INSERT INTO kich_ban_cu (id, kich_ban_id, ten, doan, dan_y, luc) VALUES (?, ?, ?, ?, ?, ?)')
        .run(taoId('kbc'), coBan.id, coBan.ten, coBan.doan, coBan.dan_y, gio());
      const thua = db.prepare('SELECT id FROM kich_ban_cu WHERE kich_ban_id = ? ORDER BY luc DESC, rowid DESC').all(coBan.id).slice(BAN_CU_TOI_DA);
      for (const x of thua) db.prepare('DELETE FROM kich_ban_cu WHERE id = ?').run(x.id);
      kb = kichBan.suaKichBanTrong(db, coBan.id, { ten: n.ten, doan, dan_y: n.dan_y });
    } else {
      kb = kichBan.taoKichBanTrong(db, { ten: n.ten, doan, dan_y: n.dan_y });
    }
    require('./mau-kich-ban').demDung(n.dan_y?.mau, db); // TV1: mẫu của shop +1 lần dùng
    require('./lich-ngay').khiDuyetNhap(db, n, kb); // TV2 Y4: nháp của lịch ngày → dòng lịch trỏ sang kịch bản, cùng giao dịch
    db.prepare('DELETE FROM nhap_kich_ban WHERE id = ?').run(id);
    return kb;
  });
  require('./lich-ngay').sauDuyetNhap(n); // TV2 R6: điền câu hẹn phiên sau ({phien_sau}) cho cả ngày của phiên này
  return kbMoi;
}

function xoaNhap(id) {
  docTho(id);
  csdl().prepare('DELETE FROM nhap_kich_ban WHERE id = ?').run(id);
  return { da_xoa: true };
}

/** Các bản chính thức cũ của một kịch bản (mới trước). */
function banCu(kbId) {
  return csdl().prepare('SELECT id, ten, luc, doan FROM kich_ban_cu WHERE kich_ban_id = ? ORDER BY luc DESC, rowid DESC').all(kbId)
    .map((r) => ({ id: r.id, ten: r.ten, luc: r.luc, so_doan: docJson(r.doan, []).length }));
}

/** Mở lại một bản cũ thành nháp (bước ③) để xem và duyệt lại — quay lại được bản cũ. */
function nhapTuBanCu(banCuId) {
  const r = csdl().prepare('SELECT * FROM kich_ban_cu WHERE id = ?').get(banCuId);
  if (!r) throw new LoiNghiepVu('KHONG_TIM_THAY', 'Không tìm thấy bản cũ này.', 404);
  const kb = kichBan.kemSanPham({ ten: r.ten, doan: docJson(r.doan, []), dan_y: docJson(r.dan_y, null) });
  return taoNhap({
    ten: r.ten, buoc: 'sua', nguon: `sua:${r.kich_ban_id}`, kich_ban_id: r.kich_ban_id, dan_y: danYTuKichBan(kb), doan: doanTuKichBan(kb),
    tin_nhan: [{ vai: 'may', chu: `Mở lại bản cũ lúc ${r.luc.slice(0, 16).replace('T', ' ')}. Bấm Duyệt để dùng lại bản này.`, luc: gio() }],
  });
}

module.exports = {
  taoNhap, layNhap, layNhapKiem, danhSachNhap, donNhapCu, ghiNhap, hoanTac, duyet, xoaNhap, nhapTuKichBan, nhapTuBanCu, banCu,
  chuanDanY, chuanDoan, dongBoMon, danYMacDinh, danYTuKichBan, doanTuKichBan, maMoi, CHEN_THEO_KIEU, CHEN_TAT_CA, KIEU,
  LICH_SU_TOI_DA, BAN_CU_TOI_DA,
};
