'use strict';

const express = require('express');
const kichBan = require('../nghiep-vu/kich-ban');

const r = express.Router();

r.get('/kich-ban', (req, res) => {
  res.json({ kich_ban: kichBan.danhSachKichBan() });
});

r.post('/kich-ban', (req, res) => {
  res.status(201).json({ kich_ban: kichBan.taoKichBan(req.body) });
});

// Đặt trước /kich-ban/:id để "tao-nhanh" không bị hiểu là một id.
r.post('/kich-ban/tao-nhanh', (req, res) => {
  res.status(201).json({ kich_ban: kichBan.taoNhanh() });
});

// KB1 (F-144): giao diện không còn nút gọi đường này (soạn qua nháp ở /kich-ban/nhap); giữ cho tương thích.
// AI soạn kịch bản từ các tin Còn tuyển (bản 2.5, F-37): mỗi đoạn có lời dẫn cho người dẫn và câu Mai nói.
// Bản 2.9 (F-45): `kieu: "doi"` — kịch bản Đội AI dẫn (thoại của cả đội nhân vật AI).
// Bản 2.10 (F-49): `kieu: "radio"` — Radio Việc làm Bắc Ninh (đội AI dẫn kiểu đài phát thanh, có bài hát).
r.post('/kich-ban/soan-ai', async (req, res) => {
  const { soanKichBan } = require('../agent/agents/soan-kich-ban');
  const { LoiNghiepVu } = require('../nghiep-vu/chung');
  const kq = await soanKichBan({ kieu: ['doi', 'radio'].includes(req.body?.kieu) ? req.body.kieu : 'mai' });
  if (!kq.ok) {
    const ma = kq.loi?.ma || 'AI_LOI';
    const thongDiep = ma === 'PHIEU_SAI' ? 'AI soạn chưa đủ đoạn cho các tin. Bấm thử lại; chi tiết ở Cài đặt → Trợ lý AI → Nhật ký.'
      : kq.loi?.thong_diep || 'AI chưa soạn được kịch bản. Thử lại sau.';
    throw new LoiNghiepVu(ma, thongDiep, ma === 'TIN_KHONG_DUNG_DUOC' ? 400 : ma === 'KHAN_CAP_DANG_BAT' ? 409 : 502);
  }
  res.status(201).json({ kich_ban: kq.kichBan, run_id: kq.runId, model: kq.model });
});

/* ===== KB1 "Soạn kịch bản cùng Mai" (F-144, docs/14 mục 4.6). R6: mọi đường /kich-ban/nhap… khai báo TRƯỚC /kich-ban/:id. ===== */
const nhapKb = () => require('../nghiep-vu/nhap-kich-ban');
const banKb = () => require('../agent/agents/ban-kich-ban');
const pb = (req) => (req.body?.phien_ban == null ? null : Number(req.body.phien_ban));

r.get('/kich-ban/nhap', (req, res) => {
  res.json({ nhap: nhapKb().danhSachNhap() });
});

// Tạo nháp: 'moi' (Mai mở lời bằng đề xuất — một lượt AI), 'trong' (không AI), 'buoi_sau' (BH12: dàn ý từ đề xuất trình duyệt đã có — R8),
// hoặc `kich_ban_id` (sửa bản chính thức qua nháp — Q3, không AI).
r.post('/kich-ban/nhap', async (req, res) => {
  const b = req.body || {};
  if (b.kich_ban_id) return res.status(201).json({ nhap: nhapKb().nhapTuKichBan(String(b.kich_ban_id)) });
  const nguon = ['trong', 'buoi_sau'].includes(b.nguon) ? b.nguon : 'moi';
  res.status(201).json({ nhap: await banKb().taoVaMoDau({ nguon, phienId: b.phien_id ? String(b.phien_id) : null, deXuat: b.de_xuat || null, mau: b.mau ? String(b.mau).slice(0, 80) : '' }) });
});

r.get('/kich-ban/nhap/:id', (req, res) => {
  res.json({ nhap: nhapKb().layNhapKiem(req.params.id) });
});

// Sửa tay / kéo thả / ghim / đổi tên / quay lại bước ① — giao diện tự lưu sau 1,5 giây ngừng gõ.
r.put('/kich-ban/nhap/:id', (req, res) => {
  const b = req.body || {};
  const thay = {};
  for (const k of ['ten', 'dan_y', 'doan']) if (b[k] !== undefined) thay[k] = b[k];
  if (b.buoc === 'ban_y' || b.buoc === 'sua') thay.buoc = b.buoc;
  const lyDo = b.buoc === 'ban_y' ? 'Quay lại bàn dàn ý' : b.ly_do ? String(b.ly_do).slice(0, 60) : 'Sửa tay';
  res.json({ nhap: nhapKb().ghiNhap(req.params.id, pb(req), thay, { lyDo }) });
});

/** Nút "Dừng" của màn soạn: trình duyệt hủy yêu cầu → dừng lượt AI đang chạy (không tính là lỗi của nhà cung cấp). */
function tinHieuDung(res) {
  const dk = new AbortController();
  res.on('close', () => { if (!res.writableEnded) dk.abort(); });
  return dk.signal;
}

r.post('/kich-ban/nhap/:id/noi', async (req, res) => {
  res.json({ nhap: await banKb().noi(req.params.id, { cau: req.body?.cau, phienBan: pb(req), tinHieu: tinHieuDung(res) }) });
});

// Viết nháp theo dàn ý: tiến độ qua /ws `kich_ban.viet {nhap_id, doan, tong, lan}`.
r.post('/kich-ban/nhap/:id/viet', async (req, res) => {
  res.json({ nhap: await banKb().vietNhap(req.params.id, { phienBan: pb(req), tinHieu: tinHieuDung(res) }) });
});

r.post('/kich-ban/nhap/:id/hoan-tac', (req, res) => {
  res.json({ nhap: nhapKb().hoanTac(req.params.id, pb(req)) });
});

r.post('/kich-ban/nhap/:id/duyet', (req, res) => {
  res.json({ kich_ban: nhapKb().duyet(req.params.id, pb(req)) });
});

r.delete('/kich-ban/nhap/:id', (req, res) => {
  res.json(nhapKb().xoaNhap(req.params.id));
});

// Bản chính thức cũ (5 bản) — mở lại một bản thành nháp để duyệt lại.
r.post('/kich-ban/ban-cu/:id/mo', (req, res) => {
  res.status(201).json({ nhap: nhapKb().nhapTuBanCu(req.params.id) });
});

r.get('/kich-ban/:id/ban-cu', (req, res) => {
  res.json({ ban_cu: nhapKb().banCu(req.params.id) });
});

/* ===== TV1 "Thư viện mẫu kịch bản" (SPEC.md #172, #173; docs/18 mục 4.6). ===== */
const mauKb = () => require('../nghiep-vu/mau-kich-ban');

r.get('/mau-kich-ban', (req, res) => {
  const q = req.query || {};
  res.json({ mau: mauKb().danhSach({ kieu: q.kieu || '', phut: q.phut || '', linhVuc: q.linh_vuc || '', gio: q.gio || '', nguon: q.nguon || '', caTat: q.ca_tat === '1' }),
    kieu: mauKb().KIEU, linh_vuc: mauKb().LINH_VUC });
});

// Bước 0 "Chọn kiểu buổi": 3 thẻ gợi ý theo món Đang bán + giờ hiện tại + kiểu mấy buổi gần đây (tính bằng mã, không gọi AI).
r.get('/mau-kich-ban/goi-y', (req, res) => {
  const sp = require('../nghiep-vu/san-pham');
  const sanPham = sp.mucLucDangBan().map((t) => sp.laySanPham(t.id));
  const kieuGanDay = kichBan.danhSachKichBan().slice(0, 3).map((k) => mauKb().layMau(k.dan_y?.mau || '')?.kieu).filter(Boolean);
  res.json({ goi_y: mauKb().goiYMau({ sanPham, gio: req.query?.gio ? String(req.query.gio) : null, kieuGanDay }) });
});

r.get('/mau-kich-ban/:ma', (req, res) => {
  const m = mauKb().layMau(req.params.ma);
  if (!m) throw new (require('../nghiep-vu/chung').LoiNghiepVu)('KHONG_TIM_THAY', 'Không có mẫu này.', 404);
  res.json({ mau: { ...mauKb().tomTat(m), noi_dung: m.noi_dung, luat: m.luat } });
});

r.put('/mau-kich-ban/:ma', (req, res) => {
  res.json({ mau: mauKb().batTatMauShop(req.params.ma, req.body?.bat !== false) });
});

// "Lưu làm mẫu": rút khung từ một kịch bản đã duyệt thành mẫu của shop.
r.post('/kich-ban/:id/luu-mau', (req, res) => {
  res.status(201).json({ mau: mauKb().luuMauShop(req.params.id, { ten: req.body?.ten ? String(req.body.ten) : '' }) });
});

r.get('/kich-ban/:id', (req, res) => {
  res.json({ kich_ban: kichBan.layKichBan(req.params.id) });
});

r.put('/kich-ban/:id', (req, res) => {
  res.json({ kich_ban: kichBan.suaKichBan(req.params.id, req.body) });
});

module.exports = r;
