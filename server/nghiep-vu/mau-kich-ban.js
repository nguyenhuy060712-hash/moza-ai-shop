'use strict';

/**
 * Thư viện mẫu kịch bản (TV1, SPEC.md #172 #173, docs/18 mục 4).
 *
 * Mẫu = KHUNG NHỊP theo hành trình mua hàng, không phải lời cứng. Mỗi mẫu gốc là một thư mục theo chuẩn mở Agent Skills:
 *   server/cau-hinh/mau-kich-ban/<mã>/SKILL.md      (30 mẫu: 10 kiểu × 5 / 15 / 30 phút)
 *   server/cau-hinh/mau-kich-ban/_linh-vuc/<mã>/SKILL.md   (điểm nhấn lĩnh vực, ghép vào khi soạn)
 * SKILL.md = phần đầu YAML (name, description, metadata — bảng chữ → chữ, đúng chuẩn) + Markdown:
 *   ## Nhịp 2 · gioi_thieu · 1:30 · mỗi món
 *   Hình: camera
 *   Hình (sau 25 giây): trình chiếu
 *   Mục đích: …   Mời khách: …   Bắt buộc: …   Tránh: …
 *   ## Luật riêng
 *   - …
 * "mỗi món": nhịp lặp cho từng món (nằm trong đoạn của món); nhịp không lặp trước nhịp lặp đầu tiên → đoạn mở đầu, sau nhịp lặp cuối → đoạn kết.
 * Mẫu của shop ("Lưu làm mẫu") cùng định dạng, lưu ở bảng mau_kich_ban_shop (nâng cấp 027). Thêm mẫu gốc = thêm thư mục, không sửa mã.
 * Đọc phần đầu bằng mã nhỏ (không thêm thư viện YAML): chỉ "khóa: giá trị" và khối "metadata:" thụt lề.
 */

const fs = require('node:fs');
const path = require('node:path');
const { DONG_HINH } = require('./kich-ban');

const THU_MUC = path.join(__dirname, '..', 'cau-hinh', 'mau-kich-ban');
const LOAI_NHIP = {
  moc: 'Móc mở đầu', hom_nay_co_gi: 'Hôm nay có gì', gioi_thieu: 'Giới thiệu', chung_minh: 'Chứng minh', hop_voi_toi: 'Hợp với tôi không',
  go_ban_khoan: 'Gỡ băn khoăn', cach_dat: 'Cách đặt', chot: 'Chốt', nhac_nguoi_moi: 'Nhắc người mới', tuong_tac: 'Tương tác', cam_on_hen: 'Cảm ơn & hẹn',
};
const KIEU = {
  mot_mon_chuyen_sau: 'Một món chuyên sâu', luot_nhanh: 'Lướt nhanh nhiều món', ra_mat_bst: 'Ra mắt bộ sưu tập', phoi_do_combo: 'Phối đồ / combo',
  hoi_dap: 'Hỏi gì đáp nấy', so_sanh: 'So sánh để chọn', mo_hop: 'Mở hộp hàng về', cho_sang: 'Chợ sáng', toi_thu_gian: 'Buổi tối thư giãn',
  tri_an_khach_cu: 'Tri ân khách cũ',
};
const LINH_VUC = { thoi_trang: 'Thời trang', giay_the_thao: 'Giày & đồ thể thao', tui_phu_kien: 'Túi & phụ kiện', thuc_pham_tuoi: 'Thực phẩm tươi', gia_dung: 'Gia dụng' };
const GIO = { sang: 'Sáng', trua: 'Trưa', chieu: 'Chiều', toi: 'Tối', khuya: 'Khuya' };
const NGUOI_DAN = { mai: 'Mai dẫn chính', nguoi_that_mai_phu: 'Người thật dẫn + Mai', doi_ai: 'Đội AI' };
// Nhịp bắt buộc (bộ kiểm trải nghiệm mua hàng, docs/18 4.5): mỗi món có giới thiệu + chứng minh + (cách đặt hoặc chốt); cả buổi có gỡ băn khoăn,
// kết bằng cảm ơn & hẹn.
const NHIP_MOI_MON = ['gioi_thieu', 'chung_minh'];
// Câu hình mẫu được dùng — đúng ngữ pháp docLenh của Màn hình sản phẩm (5.9 Y7). "ảnh màu" để AI điền tên màu thật lúc viết.
const HINH_DUOC = /^(camera|cả hai|cận cảnh|giới thiệu|bảng size|chi tiết|chất liệu|trình chiếu|phối đồ|danh sách|ảnh khách mặc|ảnh màu khác|video(?: (?:mặc thử|cận chất liệu|xoay 360|so màu))?)$/iu;

/* ---------------- đọc SKILL.md ---------------- */

const boNhay = (s) => String(s ?? '').trim().replace(/^["']|["']$/g, '').trim();
const dsChu = (s) => String(s ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/** Phần đầu YAML tối giản → {name, description, metadata{}}, phần thân. */
function docSkill(chu) {
  const s = String(chu ?? '').replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(s);
  if (!m) return { dau: {}, metadata: {}, than: s, loi: ['thiếu phần đầu "---"'] };
  const dau = {};
  const metadata = {};
  let trongMeta = false;
  for (const dong of m[1].split('\n')) {
    if (!dong.trim() || dong.trim().startsWith('#')) continue;
    const thut = /^\s+/.test(dong);
    const kv = /^\s*([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(dong);
    if (!kv) continue;
    if (!thut) { trongMeta = kv[1] === 'metadata' && !kv[2].trim(); if (!trongMeta) dau[kv[1]] = boNhay(kv[2]); continue; }
    if (trongMeta) metadata[kv[1]] = boNhay(kv[2]);
  }
  return { dau, metadata, than: m[2], loi: [] };
}

const giayTu = (mmss) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(mmss).trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/**
 * Một tệp SKILL.md → mẫu. Không ném lỗi: trả `loi[]` (bộ đọc bỏ qua mẫu có lỗi và ghi nhật ký; test chặn trước khi phát hành).
 */
function docMau(chu, { nguon = 'goc', ma: maGoi = null } = {}) {
  const { dau, metadata: md, than, loi } = docSkill(chu);
  const ma = maGoi || dau.name || '';
  const nhip = [];
  const luat = [];
  let dang = null;
  let trongLuat = false;
  for (const dong of String(than).split('\n')) {
    const h = /^##\s+Nhịp\s+(\d+)\s*·\s*([a-z_]+)\s*·\s*(\d{1,2}:\d{2})(?:\s*·\s*(mỗi món))?\s*$/iu.exec(dong.trim());
    if (h) {
      trongLuat = false;
      dang = { so: Number(h[1]), loai: h[2].toLowerCase(), giay: giayTu(h[3]), lap: !!h[4], hinh: [], muc_dich: '', moi_khach: '', bat_buoc: '', tranh: '' };
      nhip.push(dang);
      continue;
    }
    if (/^##\s+/u.test(dong.trim())) { dang = null; trongLuat = /^##\s+Luật/iu.test(dong.trim()); continue; }
    if (trongLuat) { const b = /^\s*-\s+(.+)$/.exec(dong); if (b) luat.push(b[1].trim()); continue; }
    if (!dang) continue;
    const hm = DONG_HINH.exec(dong);
    if (hm) {
      const moc = /sau\s*(\d{1,3})\s*(?:giây|giay|s)?/iu.exec(hm[1] || '');
      dang.hinh.push({ sau_giay: moc ? Number(moc[1]) : 0, cau: hm[2].trim() });
      continue;
    }
    const tr = /^\s*(Mục đích|Mời khách|Bắt buộc|Tránh)\s*:\s*(.+)$/iu.exec(dong);
    if (tr) dang[{ 'mục đích': 'muc_dich', 'mời khách': 'moi_khach', 'bắt buộc': 'bat_buoc', 'tránh': 'tranh' }[tr[1].toLowerCase()]] = tr[2].trim();
  }
  const [soMin, soMax] = String(md.so_mon || '1-6').split('-').map((x) => Number(x));
  const mau = {
    ma, nguon, ten: md.ten || dau.name || ma, mo_ta: dau.description || '',
    kieu: md.kieu || 'khac', phut: Number(md.phut) || 0,
    so_mon: [Number.isFinite(soMin) ? soMin : 1, Number.isFinite(soMax) ? soMax : (Number.isFinite(soMin) ? soMin : 6)],
    gio: dsChu(md.gio), nguoi_dan: dsChu(md.nguoi_dan), linh_vuc: dsChu(md.linh_vuc || 'tat_ca'),
    phien_ban: Number(md.phien_ban) || 1, tat: md.tat === 'co',
    nhip, luat, noi_dung: String(chu ?? ''), loi: [...loi],
  };
  mau.loi.push(...kiemMau(mau));
  return mau;
}

/** Bộ kiểm một mẫu (docs/18 4.1 + 5.9 R2 Y7 Y11). Trả danh sách lỗi; rỗng = dùng được. */
function kiemMau(m) {
  const loi = [];
  if (!/^[a-z0-9-]{3,60}$/.test(m.ma || '')) loi.push('name phải là chữ thường, số, gạch nối (3–60 ký tự)');
  if (!m.mo_ta) loi.push('thiếu description');
  if (!KIEU[m.kieu]) loi.push(`kiểu "${m.kieu}" không có trong danh sách`);
  if (!(m.phut >= 5 && m.phut <= 180)) loi.push('phut phải từ 5 tới 180');
  if (!m.nhip.length) loi.push('không có nhịp nào');
  for (const n of m.nhip) {
    if (!LOAI_NHIP[n.loai]) loi.push(`nhịp ${n.so}: loại "${n.loai}" không có`);
    if (!n.giay) loi.push(`nhịp ${n.so}: thời lượng phải dạng m:ss`);
    if (!n.muc_dich) loi.push(`nhịp ${n.so}: thiếu "Mục đích:"`);
    if (n.hinh.length > 4) loi.push(`nhịp ${n.so}: quá 4 dòng Hình`);
    for (const h of n.hinh) if (!HINH_DUOC.test(h.cau)) loi.push(`nhịp ${n.so}: "Hình: ${h.cau}" MOZA chưa hiểu`);
  }
  const lap = m.nhip.filter((n) => n.lap).map((n) => n.loai);
  for (const x of NHIP_MOI_MON) if (!lap.includes(x)) loi.push(`thiếu nhịp "${LOAI_NHIP[x]}" cho mỗi món`);
  if (!lap.includes('cach_dat') && !lap.includes('chot')) loi.push('mỗi món phải có nhịp "Cách đặt" hoặc "Chốt"');
  if (!m.nhip.some((n) => n.loai === 'go_ban_khoan')) loi.push('thiếu nhịp "Gỡ băn khoăn"');
  const cuoi = m.nhip[m.nhip.length - 1];
  if (!cuoi || cuoi.loai !== 'cam_on_hen' || cuoi.lap) loi.push('nhịp cuối phải là "Cảm ơn & hẹn" (không lặp)');
  // Tổng thời lượng ≈ phut (nhịp lặp tính theo số món trung bình của mẫu), lệch ≤ 30 %.
  const soMonTb = Math.max(1, (m.so_mon[0] + m.so_mon[1]) / 2);
  const tong = m.nhip.reduce((t, n) => t + n.giay * (n.lap ? soMonTb : 1), 0) / 60;
  if (m.phut && tong && Math.abs(tong - m.phut) / m.phut > 0.3) loi.push(`tổng các nhịp ~${Math.round(tong)} phút, lệch xa ${m.phut} phút`);
  return loi;
}

/* ---------------- nạp thư viện ---------------- */

let _goc = null; // {dauVet, mau: Map, linhVuc: Map, boQua: []}

function dauVet() {
  if (!fs.existsSync(THU_MUC)) return '';
  const ds = [];
  const duyet = (thu) => {
    for (const x of fs.readdirSync(thu, { withFileTypes: true })) {
      const p = path.join(thu, x.name);
      if (x.isDirectory()) duyet(p);
      else if (x.name === 'SKILL.md') ds.push(`${p}:${fs.statSync(p).mtimeMs}`);
    }
  };
  duyet(THU_MUC);
  return ds.sort().join('|');
}

/** Mẫu gốc + tệp lĩnh vực; đọc lại khi tệp đổi. Mẫu có lỗi bị bỏ qua (ghi vào `boQua`). */
function goc() {
  const dv = dauVet();
  if (_goc && _goc.dauVet === dv) return _goc;
  const mau = new Map();
  const linhVuc = new Map();
  const boQua = [];
  if (fs.existsSync(THU_MUC)) {
    for (const x of fs.readdirSync(THU_MUC, { withFileTypes: true })) {
      if (!x.isDirectory()) continue;
      if (x.name === '_linh-vuc') {
        for (const y of fs.readdirSync(path.join(THU_MUC, x.name), { withFileTypes: true })) {
          const p = path.join(THU_MUC, x.name, y.name, 'SKILL.md');
          if (!y.isDirectory() || !fs.existsSync(p)) continue;
          const { dau, metadata, than } = docSkill(fs.readFileSync(p, 'utf8'));
          const ma = metadata.linh_vuc || y.name.replace(/-/g, '_');
          linhVuc.set(ma, { ma, ten: metadata.ten || LINH_VUC[ma] || ma, mo_ta: dau.description || '', than: than.trim() });
        }
        continue;
      }
      const p = path.join(THU_MUC, x.name, 'SKILL.md');
      if (!fs.existsSync(p)) continue;
      const m = docMau(fs.readFileSync(p, 'utf8'), { nguon: 'goc' });
      if (m.ma !== x.name) m.loi.push(`name "${m.ma}" phải trùng tên thư mục "${x.name}"`);
      if (m.loi.length) { boQua.push({ ma: x.name, loi: m.loi }); continue; }
      mau.set(m.ma, m);
    }
  }
  if (boQua.length) console.warn(`  [mẫu kịch bản] bỏ qua ${boQua.length} mẫu có lỗi: ${boQua.map((b) => `${b.ma} (${b.loi[0]})`).join('; ')}`);
  _goc = { dauVet: dv, mau, linhVuc, boQua };
  return _goc;
}

/** Mẫu của shop (bảng 027) — đọc bằng cùng bộ đọc. Bảng chưa có (CSDL cũ / chưa mở) → []. */
function mauShop() {
  let rows = [];
  try { rows = require('../db/ket-noi').csdl().prepare('SELECT * FROM mau_kich_ban_shop ORDER BY sua_luc DESC').all(); } catch { return []; }
  return rows.map((r) => {
    const m = docMau(r.noi_dung, { nguon: 'shop', ma: r.ma });
    return { ...m, id: r.id, ten: r.ten || m.ten, tu_kich_ban_id: r.tu_kich_ban_id, so_lan_dung: r.so_lan_dung, tat: !r.bat };
  }).filter((m) => !m.loi.length);
}

/** Tóm tắt một mẫu cho danh sách / thẻ (không gửi cả nội dung). */
function tomTat(m) {
  return {
    ma: m.ma, nguon: m.nguon, id: m.id || null, ten: m.ten, mo_ta: m.mo_ta, kieu: m.kieu, ten_kieu: KIEU[m.kieu] || m.kieu, phut: m.phut,
    so_mon: m.so_mon, gio: m.gio, nguoi_dan: m.nguoi_dan, linh_vuc: m.linh_vuc, tat: !!m.tat, so_lan_dung: m.so_lan_dung || 0,
    nhip: m.nhip.map((n) => ({ loai: n.loai, ten: LOAI_NHIP[n.loai], giay: n.giay, lap: n.lap, hinh: n.hinh.map((h) => h.cau), muc_dich: n.muc_dich })),
    tom_tat_nhip: m.nhip.map((n) => LOAI_NHIP[n.loai] + (n.lap ? ' (mỗi món)' : '')).join(' → '),
  };
}

/** Danh sách mẫu (gốc + shop), lọc theo kiểu / độ dài / lĩnh vực / giờ. Mẫu tắt không hiện trừ khi xin `caTat`. */
function danhSach({ kieu, phut, linhVuc, gio, nguon, caTat = false } = {}) {
  const ds = [...goc().mau.values(), ...mauShop()];
  return ds.filter((m) => (caTat || !m.tat)
    && (!kieu || m.kieu === kieu)
    && (!phut || m.phut === Number(phut))
    && (!linhVuc || m.linh_vuc.includes('tat_ca') || m.linh_vuc.includes(linhVuc))
    && (!gio || !m.gio.length || m.gio.includes(gio))
    && (!nguon || m.nguon === nguon)).map(tomTat);
}

/** Một mẫu đầy đủ theo mã (mẫu gốc trước, rồi mẫu shop). */
function layMau(ma) {
  return goc().mau.get(ma) || mauShop().find((m) => m.ma === ma) || null;
}

const linhVucCua = (danhMucKhoa) => {
  try { return require('../cau-hinh/danh-muc.json').danh_muc.find((d) => d.khoa === danhMucKhoa)?.linh_vuc || null; } catch { return null; }
};

/* ---------------- gợi ý 3 mẫu — chấm điểm bằng mã (docs/18 4.3) ---------------- */

/** Giờ "HH:MM" (hoặc mã buổi) → mã buổi. */
function buoiCua(gio) {
  if (GIO[gio]) return gio;
  const h = Number(String(gio || '').split(':')[0]);
  if (!Number.isFinite(h)) return null;
  if (h < 10) return 'sang';
  if (h < 14) return 'trua';
  if (h < 18) return 'chieu';
  if (h < 22) return 'toi';
  return 'khuya';
}

/**
 * Gợi ý mẫu hợp nhất.
 * @param {{sanPham:object[], gio?:string, kieuGanDay?:string[], soLuong?:number}} o  sanPham: thẻ món (gia, danh_muc, video[], mau[]…)
 * @returns {{ma, ten, phut, diem, ly_do, tom_tat_nhip}[]}
 */
function goiYMau({ sanPham = [], gio = null, kieuGanDay = [], soLuong = 3 } = {}) {
  const buoi = buoiCua(gio || `${new Date().getHours()}:00`);
  const soMon = sanPham.length;
  const linhVuc = [...new Set(sanPham.map((s) => linhVucCua(s.danh_muc)).filter(Boolean))];
  const giaTb = soMon ? sanPham.reduce((t, s) => t + (Number(s.gia) || 0), 0) / soMon : 0;
  const coVideo = sanPham.some((s) => (s.video || []).length);
  const nhieuMau = sanPham.some((s) => (s.mau || []).length >= 2);
  const ketQua = [];
  for (const m of [...goc().mau.values(), ...mauShop()]) {
    if (m.tat) continue;
    if (linhVuc.length && !m.linh_vuc.includes('tat_ca') && !linhVuc.some((x) => m.linh_vuc.includes(x))) continue;
    let diem = 0;
    const ly = [];
    if (soMon >= m.so_mon[0] && soMon <= m.so_mon[1]) { diem += 30; ly.push(`${soMon} món`); } else diem -= 20 * Math.min(3, Math.abs(soMon < m.so_mon[0] ? m.so_mon[0] - soMon : soMon - m.so_mon[1]));
    if (buoi && m.gio.includes(buoi)) { diem += 20; ly.push(`hợp buổi ${GIO[buoi].toLowerCase()}`); }
    // Độ dài: 1–2 món → 15', 3–5 → 15/30', ≥ 6 → 30'.
    const phutHop = soMon <= 2 ? 15 : soMon <= 5 ? (buoi === 'trua' ? 15 : 30) : 30;
    if (m.phut === phutHop) diem += 15; else if (m.phut === 5) diem -= 10;
    if (giaTb >= 500000 && m.kieu === 'mot_mon_chuyen_sau') { diem += 15; ly.push('giá cao, cần thuyết phục kỹ'); }
    if (coVideo && m.nhip.some((n) => n.hinh.some((h) => /^video/iu.test(h.cau)))) { diem += 8; ly.push('có video'); }
    if (nhieuMau && m.kieu === 'so_sanh') { diem += 8; ly.push('nhiều màu để so'); }
    if (linhVuc.includes('thuc_pham_tuoi') && m.kieu === 'cho_sang') { diem += 15; ly.push('thực phẩm tươi'); }
    if (linhVuc.includes('thoi_trang') && soMon >= 2 && m.kieu === 'phoi_do_combo') { diem += 8; ly.push('phối được nhiều món'); }
    if (kieuGanDay.includes(m.kieu)) { diem -= 25; } // khán giả không chán: tránh kiểu 2 buổi gần nhất
    if (m.nguon === 'shop') diem += 5;
    ketQua.push({ ma: m.ma, nguon: m.nguon, ten: m.ten, phut: m.phut, ten_kieu: KIEU[m.kieu], diem,
      ly_do: ly.length ? `${ly.slice(0, 3).join(', ')} → ${KIEU[m.kieu].toLowerCase()}` : m.mo_ta.slice(0, 90), tom_tat_nhip: tomTat(m).tom_tat_nhip });
  }
  ketQua.sort((a, b) => b.diem - a.diem || a.phut - b.phut);
  // Không gợi ý 3 bản cùng một kiểu: mỗi kiểu một thẻ.
  const daKieu = new Set();
  return ketQua.filter((x) => { const k = layMau(x.ma)?.kieu; if (daKieu.has(k)) return false; daKieu.add(k); return true; }).slice(0, soLuong);
}

/* ---------------- khối mẫu cho lời nhắc AI (cố định suốt một nháp — nhớ tạm được) ---------------- */

function khoiChoAi(ma, linhVucDs = []) {
  const m = layMau(ma);
  if (!m) return '';
  const dong = [`## Mẫu kịch bản đã chọn: ${m.ten} (${m.ma})`, m.mo_ta, '',
    'Viết kịch bản theo ĐÚNG các nhịp dưới đây, theo thứ tự. Nhịp "mỗi món" lặp trong đoạn của từng món; nhịp không lặp trước nhịp lặp đầu tiên nằm ở đoạn mở đầu, sau nhịp lặp cuối nằm ở đoạn kết.',
    'Mỗi đoạn ghi các nhịp của đoạn đó vào ô "nhip" theo thứ tự: loai = mã nhịp, tu_cau = câu người dẫn (hoặc lượt thoại) thứ mấy mở nhịp đó. Mỗi nhịp có ít nhất một câu riêng. Thời lượng là gợi ý để chia ý; "(sau N giây)" của Hình tính từ đầu đoạn.'];
  for (const n of m.nhip) {
    dong.push(`- Nhịp ${n.so} · ${n.loai} (${LOAI_NHIP[n.loai]}) · ~${Math.round(n.giay / 6) / 10} phút${n.lap ? ' · mỗi món' : ''}: ${n.muc_dich}`
      + (n.moi_khach ? ` Mời khách: ${n.moi_khach}` : '') + (n.bat_buoc ? ` Bắt buộc: ${n.bat_buoc}` : '') + (n.tranh ? ` Tránh: ${n.tranh}` : '')
      + (n.hinh.length ? ` Hình gợi ý: ${n.hinh.map((h) => (h.sau_giay ? `(sau ${h.sau_giay} giây) ` : '') + h.cau).join('; ')}.` : ''));
  }
  if (m.luat.length) dong.push('Luật riêng của mẫu:', ...m.luat.map((x) => `- ${x}`));
  for (const lv of [...new Set(linhVucDs)]) {
    const t = goc().linhVuc.get(lv);
    if (t) dong.push('', `## Điểm nhấn lĩnh vực: ${t.ten}`, t.than);
  }
  return dong.join('\n');
}

/* ---------------- "Lưu làm mẫu" — rút khung bằng mã (docs/18 4.2) ---------------- */

const mmss = (giay) => `${Math.floor(giay / 60)}:${String(Math.round(giay % 60)).padStart(2, '0')}`;
const ghiChu = (s) => `"${String(s).replace(/"/g, "'")}"`;

/**
 * Kịch bản đã duyệt (có dòng Nhịp) → nội dung SKILL.md của mẫu shop. Lời riêng món bị bỏ, giữ loại nhịp + dòng Hình + "Mục đích" chung.
 * @param {{ten:string, doan:{san_pham_id,loi_nhac}[], dan_y?:object}} kb
 */
function rutKhung(kb, { ma, ten }) {
  const { tachHinh } = require('./kich-ban');
  const mauGoc = kb.dan_y?.mau ? layMau(kb.dan_y.mau) : null;
  const mucDich = (loai) => mauGoc?.nhip.find((n) => n.loai === loai)?.muc_dich || `${LOAI_NHIP[loai]} cho khách.`;
  const doanMon = kb.doan.filter((d) => d.san_pham_id);
  const soMon = Math.max(1, doanMon.length);
  const phut = Math.max(5, Math.min(180, Number(kb.dan_y?.phut) || 15));
  // Gom nhịp trước, rồi chia giờ cho khớp độ dài buổi (nhịp mỗi món tính theo số món trung bình của mẫu = soMon + 1).
  const nhom = [];
  const coNhip = kb.doan.some((d) => tachHinh(d.loi_nhac).nhip.length);
  const themDoan = (d, lap) => {
    const t = tachHinh(d.loi_nhac);
    // Kịch bản cũ chưa có dòng Nhịp: khung phễu mua hàng mặc định theo vị trí đoạn (mở đầu / món / kết).
    const macDinh = lap ? ['gioi_thieu', 'chung_minh', 'chot'] : d === kb.doan[kb.doan.length - 1] ? ['go_ban_khoan', 'nhac_nguoi_moi', 'cam_on_hen'] : ['moc', 'hom_nay_co_gi'];
    const ds = t.nhip.length ? t.nhip : coNhip ? [macDinh[0]] : macDinh;
    ds.forEach((loai, k) => nhom.push({ loai, lap, hinh: k === 0 ? t.hinh : [] }));
  };
  const dauMon = kb.doan.findIndex((d) => d.san_pham_id);
  kb.doan.slice(0, Math.max(0, dauMon)).forEach((d) => themDoan(d, false));
  if (doanMon[0]) themDoan(doanMon[0], true); // khung "mỗi món" lấy từ đoạn món đầu (các món dùng chung khung)
  const cuoiMon = kb.doan.map((d) => !!d.san_pham_id).lastIndexOf(true);
  kb.doan.slice(cuoiMon + 1).forEach((d) => themDoan(d, false));
  const phan = nhom.reduce((t, n) => t + (n.lap ? soMon + 1 : 1), 0) || 1;
  const moiNhip = Math.max(10, Math.round((phut * 60) / phan / 10) * 10);
  const khoi = [];
  nhom.forEach((n, i) => {
    khoi.push(`## Nhịp ${i + 1} · ${n.loai} · ${mmss(moiNhip)}${n.lap ? ' · mỗi món' : ''}`);
    for (const h of n.hinh) if (HINH_DUOC.test(h.cau.replace(/^ảnh màu .+$/iu, 'ảnh màu khác'))) khoi.push(`Hình${h.sau_giay ? ` (sau ${h.sau_giay} giây)` : ''}: ${h.cau.replace(/^ảnh màu .+$/iu, 'ảnh màu khác')}`);
    khoi.push(`Mục đích: ${mucDich(n.loai)}`, '');
  });
  const kieu = mauGoc?.kieu || (soMon <= 2 ? 'mot_mon_chuyen_sau' : 'luot_nhanh');
  return ['---', `name: ${ma}`, `description: ${ghiChu(`Mẫu của shop rút từ kịch bản "${kb.ten}".`)}`, 'metadata:',
    `  ten: ${ghiChu(ten)}`, `  kieu: "${kieu}"`, `  phut: "${phut}"`, `  so_mon: "${soMon}-${soMon + 2}"`,
    `  gio: "${(mauGoc?.gio || []).join(',')}"`, `  nguoi_dan: "${(mauGoc?.nguoi_dan || ['mai', 'nguoi_that_mai_phu']).join(',')}"`,
    `  linh_vuc: "${(mauGoc?.linh_vuc || ['tat_ca']).join(',')}"`, '  phien_ban: "1"', '---', `# ${ten}`, '', ...khoi].join('\n');
}


/* ---------------- Mẫu của shop: lưu / bật tắt / đếm lần dùng (bảng mau_kich_ban_shop, nâng cấp 027) ---------------- */

/**
 * "Lưu làm mẫu" từ một kịch bản đã duyệt. Khung rút bằng mã (không gọi AI); khung không qua bộ kiểm thì báo rõ thiếu gì, không lưu.
 * @returns {object} tóm tắt mẫu vừa lưu
 */
function luuMauShop(kichBanId, { ten = '' } = {}) {
  const { LoiNghiepVu, gio, taoId } = require('./chung');
  const kb = require('./kich-ban').layKichBan(kichBanId);
  const tenMau = String(ten || `Mẫu của shop · ${kb.ten}`).replace(/\s+/g, ' ').trim().slice(0, 80);
  const id = taoId('mks');
  const ma = `shop-${id.replace(/[^a-z0-9]/gi, '').toLowerCase().slice(-10)}`;
  const noiDung = rutKhung({ ...kb, dan_y: kb.dan_y || null }, { ma, ten: tenMau });
  const m = docMau(noiDung, { nguon: 'shop', ma });
  if (m.loi.length) {
    throw new LoiNghiepVu('MAU_CHUA_DU', `Kịch bản này chưa rút được thành mẫu: ${m.loi.slice(0, 3).join('; ')}. Kịch bản soạn theo mẫu (có dòng Nhịp) rút khung đầy đủ nhất.`, 409);
  }
  const luc = gio();
  require('../db/ket-noi').csdl().prepare(`INSERT INTO mau_kich_ban_shop (id, ma, ten, noi_dung, tu_kich_ban_id, so_lan_dung, bat, tao_luc, sua_luc)
    VALUES (?, ?, ?, ?, ?, 0, 1, ?, ?)`).run(id, ma, tenMau, noiDung, kichBanId, luc, luc);
  return tomTat(layMau(ma));
}

/** Ẩn / hiện một mẫu của shop (không xóa). Mẫu gốc không tắt ở đây (sửa tệp SKILL.md: metadata tat). */
function batTatMauShop(ma, bat) {
  const { LoiNghiepVu, gio } = require('./chung');
  const r = require('../db/ket-noi').csdl().prepare('UPDATE mau_kich_ban_shop SET bat = ?, sua_luc = ? WHERE ma = ?').run(bat ? 1 : 0, gio(), ma);
  if (!r.changes) throw new LoiNghiepVu('KHONG_TIM_THAY', 'Không có mẫu của shop này.', 404);
  return tomTat(mauShop().find((m) => m.ma === ma));
}

/** Một nháp theo mẫu shop được Duyệt → +1 lần dùng (mẫu gốc không đếm — không có bảng). */
function demDung(ma, db = null) {
  if (!ma || !String(ma).startsWith('shop-')) return;
  try { (db || require('../db/ket-noi').csdl()).prepare('UPDATE mau_kich_ban_shop SET so_lan_dung = so_lan_dung + 1 WHERE ma = ?').run(ma); } catch { /* chưa nâng cấp 027 */ }
}
module.exports = {
  docSkill, docMau, kiemMau, goc, mauShop, danhSach, layMau, tomTat, goiYMau, buoiCua, khoiChoAi, rutKhung, linhVucCua, luuMauShop, batTatMauShop, demDung,
  LOAI_NHIP, KIEU, LINH_VUC, GIO, NGUOI_DAN, HINH_DUOC, THU_MUC,
  /** Test: quên bộ nhớ đệm thư viện. */
  _xoaDem: () => { _goc = null; },
};
