'use strict';

/**
 * Kịch bản live (SPEC.md F-37, #31).
 *
 * Cố ý đơn giản: tên + danh sách đoạn; mỗi đoạn chỉ có sản phẩm (không bắt buộc, đoạn chung để trống) và lời nhắc.
 * Không thêm ô nào khác — chủ dự án dặn thiết kế ít trường.
 */

const { csdl, giaoDich } = require('../db/ket-noi');
const { LoiNghiepVu, taoId, gio, kiemChu } = require('./chung');
const sp = require('./san-pham');

const TOI_DA_DOAN = 50;

function kiemDoan(doan, db) {
  if (!Array.isArray(doan) || doan.length === 0) {
    throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Kịch bản cần ít nhất một đoạn.');
  }
  if (doan.length > TOI_DA_DOAN) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', `Kịch bản tối đa ${TOI_DA_DOAN} đoạn.`);
  return doan.map((d, i) => {
    const sanPhamId = d?.san_pham_id || null;
    if (sanPhamId && !db.prepare('SELECT 1 FROM san_pham WHERE id = ?').get(sanPhamId)) {
      throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', `Đoạn ${i + 1}: không tìm thấy sản phẩm đã chọn.`);
    }
    const loiNhac = kiemChu(d?.loi_nhac ?? '', { ten: `Lời nhắc đoạn ${i + 1}`, toiDa: 4000 }); // bản 2.9: thoại của đội AI dài hơn
    if (!sanPhamId && !loiNhac) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', `Đoạn ${i + 1} trống: chọn sản phẩm hoặc ghi lời nhắc.`);
    return { san_pham_id: sanPhamId, loi_nhac: loiNhac };
  });
}

function doc(r) {
  // KB1 (R13): dàn ý lúc duyệt lưu dạng chữ JSON — giao diện nhận đối tượng (kịch bản cũ: null).
  let danY = null;
  try { danY = r.dan_y ? JSON.parse(r.dan_y) : null; } catch { /* hỏng thì coi như không có */ }
  return { ...r, doan: JSON.parse(r.doan), dan_y: danY };
}

/**
 * Gợi ý cách Mai nói (bản 2.8, #48): ngoặc tròn ở đầu câu "Mai:" — "(hào hứng, nhanh) Tới áo số 12 rồi…". Tách ra để
 * miệng làm theo mà không đọc thành lời. Nhiều ngoặc liền nhau ở đầu câu thì gộp lại.
 */
function tachCachNoi(cau = '') {
  let loi = String(cau ?? '').trim();
  const goiY = [];
  for (let m = /^\(([^()\n]{1,80})\)\s*/u.exec(loi); m; m = /^\(([^()\n]{1,80})\)\s*/u.exec(loi)) {
    if (m[1].trim()) goiY.push(m[1].trim());
    loi = loi.slice(m[0].length);
  }
  return { cachNoi: [...new Set(goiY)].join(', '), loi };
}

/**
 * Dòng hình (F-152, docs/16 4.6 + 4.14 R1–R4): "Hình: bảng size" · "Hình (sau 30 giây): video mặc thử" — lời dặn MÀN HÌNH, không phải lời nói.
 * Đầu dòng là "Hình" rồi (tùy) ngoặc mốc giờ rồi dấu hai chấm. "Hình như…" (không có dấu hai chấm ngay sau) là lời thường.
 */
const DONG_HINH = /^\s*(?:🎬\s*)?h[iì]nh\s*(?:\(([^()\n]{0,30})\))?\s*:\s*(.*)$/iu;
// TV1 (docs/18 5.9 R5): nâng chung 2 → 4 — kịch bản theo mẫu cần chứng minh nhiều góc; phiên live chỉ chụp {ten, doan} nên không tách theo mẫu được.
const TOI_DA_HINH = 4;
/**
 * Dòng nhịp (TV1, docs/18 4.4 + 5.9 R3/R4): "Nhịp: chung_minh" — nhãn khung mẫu do MÃ in ra, không phải lời nói, không bao giờ đọc lên.
 * Không có giờ (tránh cacSo báo số lạ). Mã: moc, hom_nay_co_gi, gioi_thieu, chung_minh, hop_voi_toi, go_ban_khoan, cach_dat, chot,
 * nhac_nguoi_moi, tuong_tac, cam_on_hen.
 */
const DONG_NHIP = /^\s*nh[iị]p\s*:\s*([a-z_]+)\s*$/iu;

const laDongHinh = (dong) => DONG_HINH.test(String(dong ?? ''));
/** Dòng máy (Hình / Nhịp): lời dặn cho máy — một chỗ gốc cho mọi bộ lọc lời nói (5.9 R4). */
const laDongMay = (dong) => DONG_HINH.test(String(dong ?? '')) || DONG_NHIP.test(String(dong ?? ''));

/**
 * Tách dòng hình khỏi lời nhắc. Lời nhắc sạch dùng ở mọi chỗ hiện chữ thô; các hàm đọc lời (tachLoiNhac, doi-ai.tachThoai)
 * tự bỏ dòng hình nên mọi nơi gọi đều sạch (R1).
 * @returns {{hinh:{sau_giay:number, cau:string, goc:string}[], nhip:string[], thua:string[], loi_nhac_sach:string}}  thua: dòng hình quá
 *   giới hạn / không có nội dung; nhip: mã nhịp theo thứ tự (TV1) — lời nhắc sạch bỏ cả dòng nhịp
 */
function tachHinh(loiNhac = '') {
  const hinh = [];
  const nhip = [];
  const thua = [];
  const sach = [];
  for (const dong of String(loiNhac ?? '').split('\n')) {
    const n = DONG_NHIP.exec(dong);
    if (n) { nhip.push(n[1].toLowerCase()); continue; }
    const m = DONG_HINH.exec(dong);
    if (!m) { sach.push(dong); continue; }
    const cau = m[2].trim();
    // "(sau 30 giây)" cắt TRƯỚC khi hiểu lệnh — không thì "30" thành món số 30 (R4).
    const moc = /sau\s*(\d{1,3})\s*(?:giây|giay|s)?/iu.exec(m[1] || '');
    if (!cau || hinh.length >= TOI_DA_HINH) { thua.push(dong.trim()); continue; }
    hinh.push({ sau_giay: moc ? Math.min(600, Number(moc[1])) : 0, cau, goc: dong.trim() });
  }
  return { hinh, nhip, thua, loi_nhac_sach: sach.join('\n').replace(/\n{3,}/g, '\n\n').trim() };
}

/**
 * Tách lời nhắc thành phần người dẫn nói và phần Mai nói (bản 2.5): dòng bắt đầu bằng "Mai:" là câu Mai nói,
 * các dòng sau nó cũng của Mai cho tới dòng "Người dẫn:". Phần còn lại cho người dẫn (bỏ nhãn "Người dẫn:").
 * Lời nhắc không có nhãn thì toàn bộ là của người dẫn — kịch bản cũ vẫn hiện như trước.
 * Bản 2.8: gợi ý cách nói ở đầu phần "Mai:" trả riêng (`cachNoi`), `mai` chỉ còn lời.
 */
function tachLoiNhac(loiNhac = '') {
  const phan = { nguoi_dan: [], mai: [] };
  let dang = 'nguoi_dan';
  for (const dong of String(loiNhac ?? '').split('\n')) {
    if (laDongMay(dong)) continue; // F-152 R1 + TV1 R4: dòng Hình / Nhịp không bao giờ thành lời người dẫn / Mai
    const m = /^\s*(người dẫn|nguoi dan|mai)\s*:\s*(.*)$/iu.exec(dong);
    if (m) {
      dang = /^mai$/iu.test(m[1].trim()) ? 'mai' : 'nguoi_dan';
      if (m[2].trim()) phan[dang].push(m[2].trim());
    } else if (dong.trim()) phan[dang].push(dong.trim());
  }
  const { cachNoi, loi } = tachCachNoi(phan.mai.join(' '));
  return { nguoiDan: phan.nguoi_dan.join('\n'), mai: loi, cachNoi };
}

/**
 * Gắn số, tên, giá, trạng thái, ảnh đại diện của sản phẩm vào từng đoạn để màn hình hiện được. Tên gọi trên sóng theo #60:
 * "áo số 12, Sơ mi linen".
 */
function kemSanPham(kb) {
  const ganSp = (id) => {
    const r = csdl().prepare('SELECT id FROM san_pham WHERE id = ?').get(id);
    if (!r) return null;
    const s = sp.laySanPham(id);
    return {
      id: s.id, so: s.so, ten: s.ten, trang_thai: s.trang_thai, phien_ban: s.phien_ban, gia: s.gia, danh_muc: s.danh_muc,
      ten_goi: sp.tenGoi(s), ten_day_du: sp.tenDayDu(s), anh_dai_dien: s.anh[0]?.tep || null, ten_goi_khac: s.ten_goi_khac,
    };
  };
  return {
    ...kb,
    doan: kb.doan.map((d) => ({ ...d, san_pham: d.san_pham_id ? ganSp(d.san_pham_id) : null })),
  };
}

/** Tạo kịch bản trong một giao dịch đang mở (KB1 R2: Duyệt nháp gộp nhiều việc vào một giao dịch — BEGIN lồng sẽ lỗi). */
function taoKichBanTrong(db, duLieu = {}) {
  const ten = kiemChu(duLieu.ten, { ten: 'Tên kịch bản', batBuoc: true, toiDa: 100, motDong: true });
  const doan = kiemDoan(duLieu.doan, db);
  const luc = gio();
  const danY = duLieu.dan_y ? JSON.stringify(duLieu.dan_y) : null;
  const kb = { id: taoId('kb'), ten, doan, dan_y: duLieu.dan_y || null, tao_luc: luc, sua_luc: luc };
  db.prepare('INSERT INTO kich_ban (id, ten, doan, dan_y, tao_luc, sua_luc) VALUES (?, ?, ?, ?, ?, ?)')
    .run(kb.id, kb.ten, JSON.stringify(kb.doan), danY, luc, luc);
  return kemSanPham(kb);
}

function taoKichBan(duLieu = {}) {
  return giaoDich((db) => taoKichBanTrong(db, duLieu));
}

function layKichBan(id) {
  const r = csdl().prepare('SELECT * FROM kich_ban WHERE id = ?').get(id);
  if (!r) throw new LoiNghiepVu('KHONG_TIM_THAY', 'Không tìm thấy kịch bản này.', 404);
  return kemSanPham(doc(r));
}

/** Sửa kịch bản trong một giao dịch đang mở (KB1 R2). `dan_y` không truyền thì giữ dàn ý cũ. */
function suaKichBanTrong(db, id, duLieu = {}) {
  const cu = layKichBan(id);
  const ten = kiemChu(duLieu.ten ?? cu.ten, { ten: 'Tên kịch bản', batBuoc: true, toiDa: 100, motDong: true });
  const doan = kiemDoan(duLieu.doan ?? cu.doan, db);
  const danY = duLieu.dan_y !== undefined ? duLieu.dan_y : cu.dan_y;
  const luc = gio();
  db.prepare('UPDATE kich_ban SET ten = ?, doan = ?, dan_y = ?, sua_luc = ? WHERE id = ?')
    .run(ten, JSON.stringify(doan), danY ? JSON.stringify(danY) : null, luc, id);
  return kemSanPham({ ...cu, ten, doan, dan_y: danY || null, sua_luc: luc });
}

function suaKichBan(id, duLieu = {}) {
  return giaoDich((db) => suaKichBanTrong(db, id, duLieu));
}

function danhSachKichBan() {
  return csdl().prepare('SELECT * FROM kich_ban ORDER BY sua_luc DESC').all().map((r) => kemSanPham(doc(r)));
}

/**
 * Kịch bản do "Tạo nhanh" làm ra (khung trống, không AI): tên "Live ngày dd/mm", mọi đoạn sản phẩm chưa có lời nhắc.
 * KB1 (Q5): Phòng diễn tập dùng lại bản này thay vì tạo thêm mỗi lần thiếu kịch bản.
 */
function laTaoNhanh(kb) {
  return /^Live ngày \d{2}\/\d{2}$/.test(kb?.ten || '') && (kb.doan || []).some((d) => d.san_pham_id)
    && kb.doan.every((d) => !d.san_pham_id || !String(d.loi_nhac || '').trim());
}

/** Tạo nhanh (F-37): Mở đầu + mỗi sản phẩm Đang bán một đoạn + Kết thúc. */
function taoNhanh() {
  const dsSp = csdl().prepare("SELECT id FROM san_pham WHERE trang_thai = 'dang_ban' ORDER BY so").all();
  if (!dsSp.length) {
    throw new LoiNghiepVu('SP_KHONG_BAN_DUOC', 'Chưa có sản phẩm nào Đang bán. Chuyển ít nhất một sản phẩm sang Đang bán trước.');
  }
  const tenShop = require('./cai-dat').tenShop();
  const phan = Object.fromEntries(new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return taoKichBan({
    ten: `Live ngày ${phan.day}/${phan.month}`,
    doan: [
      { san_pham_id: null, loi_nhac: `Mở đầu: chào cả nhà, giới thiệu ${tenShop} và các mẫu hôm nay. Nhắc cách chốt: bình luận "chốt" + số áo + màu + size.` },
      ...dsSp.map((t) => ({ san_pham_id: t.id, loi_nhac: '' })),
      { san_pham_id: null, loi_nhac: 'Kết thúc: nhắc ai đã chốt mở tin nhắn của shop để xác nhận đơn; ai cần tư vấn size thì nhắn tin cho Page.' },
    ],
  });
}

module.exports = { taoKichBan, taoKichBanTrong, layKichBan, suaKichBan, suaKichBanTrong, laTaoNhanh, danhSachKichBan, taoNhanh, kemSanPham, tachLoiNhac, tachCachNoi, tachHinh, laDongHinh, laDongMay, DONG_HINH, DONG_NHIP, TOI_DA_HINH };
