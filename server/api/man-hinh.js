'use strict';

/**
 * Màn hình sản phẩm, chuyển cảnh lên sóng và nối OBS (SPEC.md #90).
 * Mật khẩu OBS chỉ ghi vào .env (OBS_MAT_KHAU); trình duyệt chỉ nhận "đã có / chưa có".
 */

const express = require('express');
const khoa = require('../khoa');
const caiDat = require('../nghiep-vu/cai-dat');
const { dichVu } = require('../dich-vu');
const { LoiNghiepVu } = require('../nghiep-vu/chung');

const r = express.Router();
const mh = () => dichVu().manHinh;

const caiDatObs = () => {
  const c = caiDat.doc('obs', {}) || {};
  return { bat: !!c.bat, cong: c.cong || 4455, co_mat_khau: !!khoa.layObs(), khung: c.khung === 'ngang' ? 'ngang' : 'doc',
    // "Trên sóng" (HT1): phụ đề, bình luận khách lên sóng mặc định bật (#164); tiếng "ting" khi chốt tắt mặc định (Q5).
    phu_de: c.phu_de !== false, binh_luan_len_song: c.binh_luan_len_song !== false, ting: c.ting === true,
    // HT2 (docs/16 4.11): nguồn nhạc / micro (F-154, #167), đếm ngược Sắp bắt đầu (Q2 — 60 giây), cảnh Cảm ơn (20 giây), cách Lên sóng.
    nguon_nhac: c.nguon_nhac || null, nguon_noi: c.nguon_noi || null, dem_nguoc_giay: Number(c.dem_nguoc_giay) || 60, cam_on_giay: Number(c.cam_on_giay) || 20,
    cach_len_song: ['a', 'b'].includes(c.cach_len_song) ? c.cach_len_song : 'tu_dong' };
};

r.get('/man-hinh', (req, res) => {
  res.json({ ...mh().trangThai(), obs_cai_dat: caiDatObs() });
});

// Chiếu một nội dung (người dẫn bấm ô trên Màn hình người dẫn): người dẫn luôn thắng AI.
r.post('/man-hinh/chieu', (req, res) => {
  const b = req.body || {};
  const kq = mh().chieu({ mau: b.mau, so: Number(b.so) || null, mau_sac: b.mau_sac || null, loai: b.loai || null, chieu_cao: Number(b.chieu_cao) || null, can_nang: Number(b.can_nang) || null, so_phoi: Number(b.so_phoi) || null }, { boi: 'nguoi' });
  res.json(kq);
});

// F-86: 🗳 Bình chọn màu của món đang nói (2–3 màu, 60 giây, tối đa 2 lần mỗi buổi).
r.post('/binh-chon', (req, res) => res.json(require('../dich-vu').dichVu().binhChon.mo({ mau: Array.isArray((req.body || {}).mau) ? req.body.mau : [] })));
r.get('/binh-chon', (req, res) => res.json(require('../dich-vu').dichVu().binhChon.trangThai()));

// F-83: nút 🙏 Cảm ơn — dòng cảm ơn người chốt chạy ngang đáy Thanh chữ.
r.post('/man-hinh/cam-on', (req, res) => res.json(mh().camOn()));
// F-149: người dẫn bấm "Ẩn" thẻ đang hiện trên sóng (bình luận khách…).
r.post('/man-hinh/an-the', (req, res) => res.json(dichVu().daoDien.anThe(String((req.body || {}).loai || '*'))));

r.post('/canh/chuyen', async (req, res) => {
  res.json(await mh().chuyenCanh((req.body || {}).canh, { boi: 'nguoi' }));
});

r.post('/canh/bo-goi-y', (req, res) => {
  mh().canh.goi_y = null;
  mh().baoCanh();
  res.json({ ok: true });
});

// Cài đặt OBS: cổng, bật / tắt tự nối, mật khẩu WebSocket (ghi .env).
r.put('/obs', (req, res) => {
  const b = req.body || {};
  const c = caiDat.doc('obs', {}) || {};
  if (b.cong !== undefined) {
    const cong = Number(b.cong);
    if (!Number.isInteger(cong) || cong < 1 || cong > 65535) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Cổng OBS là số từ 1 tới 65535 (mặc định 4455).');
    c.cong = cong;
  }
  const doiCong = b.cong !== undefined && Number(b.cong) !== (caiDat.doc('obs', {})?.cong || 4455);
  if (b.bat !== undefined) c.bat = !!b.bat;
  for (const k of ['phu_de', 'binh_luan_len_song', 'ting']) if (b[k] !== undefined) c[k] = !!b[k];
  for (const k of ['nguon_nhac', 'nguon_noi']) if (b[k] !== undefined) c[k] = b[k] ? String(b[k]).slice(0, 200) : null;
  for (const [k, tu, den] of [['dem_nguoc_giay', 0, 300], ['cam_on_giay', 5, 120]]) {
    if (b[k] === undefined) continue;
    const n = Number(b[k]);
    if (!Number.isInteger(n) || n < tu || n > den) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', `Số giây từ ${tu} tới ${den}.`);
    c[k] = n;
  }
  if (b.cach_len_song !== undefined) {
    if (!['tu_dong', 'a', 'b'].includes(b.cach_len_song)) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Cách lên sóng: tự động, A (MOZA tạo live) hoặc B (khóa dán sẵn trong OBS).');
    c.cach_len_song = b.cach_len_song;
  }
  const doiKhung = b.khung !== undefined && b.khung !== (c.khung || 'doc');
  if (b.khung !== undefined) {
    if (!['doc', 'ngang'].includes(b.khung)) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Khung hình chọn Dọc 9:16 hoặc Ngang 16:9.');
    c.khung = b.khung;
  }
  caiDat.ghi('obs', c);
  // Màn hình sản phẩm, Thanh chữ, khung xem trước đổi bố cục ngay (không cần tải lại trang).
  if (doiKhung) require('../ws').phat('mhsp.khung', { khung: c.khung });
  if (b.mat_khau !== undefined) {
    const kq = khoa.datObs(b.mat_khau);
    if (kq.loi) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', kq.loi);
  }
  if (b.ting !== undefined) require('../ws').phat('mhsp.cai_dat', { ting: !!c.ting });
  // Y1: chỉ ngắt OBS khi đổi cổng / mật khẩu — bật tắt phụ đề giữa live không được làm rớt OBS.
  if (doiCong || b.mat_khau !== undefined) mh().obs.dong();
  res.json(caiDatObs());
});

const loiObs = (e) => new LoiNghiepVu(e.ma || 'OBS_LOI', e.message, 502);

r.post('/obs/kiem-tra', async (req, res) => {
  try {
    const st = await mh().obs.noi();
    const c = caiDat.doc('obs', {}) || {};
    caiDat.ghi('obs', { ...c, bat: true });
    mh().baoCanh();
    res.json({ ok: true, obs: st });
  } catch (e) { throw loiObs(e); }
});

r.post('/obs/tao-canh', async (req, res) => {
  try {
    const cd = caiDatObs();
    const kq = await mh().obs.taoCanhMoza(mh().congMoza, cd.khung, { nguon_nhac: cd.nguon_nhac, nguon_noi: cd.nguon_noi });
    const c = caiDat.doc('obs', {}) || {};
    caiDat.ghi('obs', { ...c, bat: true });
    mh().baoCanh();
    res.json({ ok: true, ...kq });
  } catch (e) { throw loiObs(e); }
});

// F-154 (#167): danh sách nguồn âm thanh của OBS cho ô chọn "Nguồn nhạc" / "Micro người nói" (MOZA đoán sẵn).
r.get('/obs/nguon-am-thanh', async (req, res) => {
  try { res.json(await mh().obs.nguonAmThanh()); } catch (e) { throw loiObs(e); }
});

// F-153: kiểm trước khi lên sóng (nút ở khối Lên sóng và Cài đặt → OBS). Không bao giờ trả khóa luồng.
r.get('/obs/kiem-tra-truoc-live', async (req, res) => {
  res.json(await dichVu().songObs.kiem());
});

// F-153: sức khỏe luồng hiện tại (đèn OBS 3 màu).
r.get('/obs/suc-khoe', (req, res) => res.json(dichVu().songObs.sucKhoe()));

module.exports = r;
