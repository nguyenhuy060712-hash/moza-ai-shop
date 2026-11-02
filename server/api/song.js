'use strict';

/**
 * Nút "Lên sóng" / "Kết thúc" (HT2 — F-155, #163, #170; docs/16 mục 4.10). Luôn một bước người xác nhận:
 *  - POST /song/kiem        kiểm trước live; đạt → mã xác nhận một lần (10 giây). Nút đổi thành "Phát ngay — bấm lần nữa".
 *  - POST /song/len         { xac_nhan } — thiếu / sai / hết hạn / dùng lại → 409 SONG_CHUA_XAC_NHAN. Không đường nào khác tới StartStream.
 *  - POST /song/ket-thuc    { giu_ms } — giữ nút 2 giây (không hộp thoại che màn khi live).
 *  - GET  /song             trạng thái (không bao giờ có khóa luồng).
 */

const express = require('express');
const { dichVu } = require('../dich-vu');

const r = express.Router();
const so = () => dichVu().songObs;

r.get('/song', (req, res) => res.json(so().trangThai()));
r.post('/song/kiem', async (req, res) => res.json(await so().kiemLen()));
r.post('/song/len', (req, res) => res.json(so().len({ xac_nhan: (req.body || {}).xac_nhan })));
r.post('/song/ket-thuc', (req, res) => res.json(so().ketThuc({ giu_ms: (req.body || {}).giu_ms })));

module.exports = r;
