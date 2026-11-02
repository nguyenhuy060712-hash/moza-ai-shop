'use strict';

/**
 * F-136: mã PIN mở phần mềm. `/khoa-mo/*` đi được cả khi đang khóa; `/pin` (đặt, tắt) phải mở khóa trước.
 */

const express = require('express');
const khoaMo = require('../khoa-mo');

const r = express.Router();

r.get('/khoa-mo', (req, res) => {
  res.json(khoaMo.trangThai(req));
});

r.post('/khoa-mo/mo', (req, res) => {
  const ma = khoaMo.moKhoa(req.body?.pin);
  res.setHeader('Set-Cookie', khoaMo.cookie(ma));
  res.json({ da_mo: true });
});

r.post('/khoa-mo/khoa', (req, res) => {
  khoaMo.khoa(khoaMo.layMa(req));
  res.setHeader('Set-Cookie', khoaMo.xoaCookie());
  res.json({ da_mo: false, bat: khoaMo.dangBat() });
});

// Giao diện báo "người dùng vẫn đang dùng" (chuột, phím) — tối đa một lần mỗi phút.
r.post('/khoa-mo/con-day', (req, res) => {
  khoaMo.conDay(khoaMo.layMa(req));
  res.json({ ok: true });
});

r.put('/pin', (req, res) => {
  const ma = khoaMo.datPin(req.body?.pin);
  res.setHeader('Set-Cookie', khoaMo.cookie(ma));
  res.json({ bat: true });
});

r.delete('/pin', (req, res) => {
  khoaMo.tatPin();
  res.json({ bat: false });
});

module.exports = r;
