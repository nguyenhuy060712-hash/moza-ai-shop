'use strict';

/**
 * F-136 (C6) — mã PIN mở phần mềm. Mặc định tắt.
 *
 * - PIN 4–6 số, băm scrypt (có muối) lưu ở cài đặt `pin`; không bao giờ lưu PIN thật.
 * - Mở khóa → cookie phiên `moza_phien` (HttpOnly, SameSite=Strict); phiên giữ trong bộ nhớ: khởi động lại là phải nhập lại.
 * - Khi khóa: `/api` trả 401 `CAN_PIN`, `/ws` chỉ nhận kênh OBS (`?kenh=obs`, chỉ nghe sự kiện `mhsp.*`).
 *   Trang OBS (Màn hình sản phẩm, Thanh chữ) vẫn chạy: `GET /api/man-hinh`, ảnh, video sản phẩm không cần PIN.
 * - Tự khóa sau 15 phút không chạm (giao diện báo "còn dùng" khi có chuột / phím); **không khóa khi có phiên `dang_live`**.
 * - Quên PIN: tạo tệp `data/dat-lai-pin` (tệp rỗng, tên gì bên trong cũng được) → lần gọi kế tiếp MOZA tắt PIN và xóa tệp.
 * - Nhập sai 5 lần → chờ 30 giây.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { LoiNghiepVu, gio } = require('./nghiep-vu/chung');

const TU_KHOA_MS = 15 * 60 * 1000;
const TEN_COOKIE = 'moza_phien';
const SAI_TOI_DA = 5;
const CHO_SAI_MS = 30 * 1000;

const caiDat = () => require('./nghiep-vu/cai-dat');
const phien = new Map(); // mã phiên → { cuoi: ms }
let sai = { lan: 0, tu: 0 };

function dangLive() {
  try { return require('./nghiep-vu/live').phienDangMo()?.trang_thai === 'dang_live'; } catch { return false; }
}

const cauHinh = () => caiDat().doc('pin') || { bat: false };
const dangBat = () => !!cauHinh().bat;

function bam(pin, muoi) {
  return crypto.scryptSync(String(pin), Buffer.from(muoi, 'hex'), 32).toString('hex');
}

function moiPhien(bayGio = Date.now()) {
  const ma = crypto.randomBytes(24).toString('hex');
  phien.set(ma, { cuoi: bayGio });
  return ma;
}

/** Bật PIN (hoặc đổi PIN). Trả mã phiên mới cho người vừa đặt để họ không bị khóa ngay. */
function datPin(pin) {
  if (!/^\d{4,6}$/.test(String(pin ?? ''))) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Mã PIN là 4 đến 6 chữ số.');
  const muoi = crypto.randomBytes(16).toString('hex');
  caiDat().ghi('pin', { bat: true, muoi, bam: bam(pin, muoi), luc: gio() });
  phien.clear();
  return moiPhien();
}

function tatPin() {
  caiDat().ghi('pin', { bat: false, luc: gio() });
  phien.clear();
}

/** Có tệp `data/dat-lai-pin` thì tắt PIN, xóa tệp. */
function kiemTepDatLai() {
  let du;
  try { du = require('./db/ket-noi').thuMucDuLieu(); } catch { return false; }
  if (!du) return false;
  const tep = path.join(du, 'dat-lai-pin');
  if (!fs.existsSync(tep)) return false;
  try { fs.rmSync(tep, { force: true }); } catch { /* xóa sau */ }
  try {
    if (dangBat()) { tatPin(); console.log('  [mã PIN] thấy tệp data\\dat-lai-pin — đã tắt mã PIN'); }
  } catch { return false; }
  return true;
}

/** Thử mở khóa. Đúng → mã phiên; sai → lỗi. */
function moKhoa(pin, bayGio = Date.now()) {
  const c = cauHinh();
  if (!c.bat) return moiPhien(bayGio);
  if (sai.lan >= SAI_TOI_DA && bayGio - sai.tu < CHO_SAI_MS) {
    throw new LoiNghiepVu('CHO_THU_LAI', `Nhập sai ${SAI_TOI_DA} lần — đợi ${Math.ceil((CHO_SAI_MS - (bayGio - sai.tu)) / 1000)} giây rồi thử lại.`, 429);
  }
  const dung = /^\d{4,6}$/.test(String(pin ?? ''))
    && crypto.timingSafeEqual(Buffer.from(bam(pin, c.muoi), 'hex'), Buffer.from(c.bam, 'hex'));
  if (!dung) {
    sai = { lan: sai.lan >= SAI_TOI_DA ? 1 : sai.lan + 1, tu: bayGio };
    throw new LoiNghiepVu('SAI_PIN', 'Mã PIN không đúng.', 401);
  }
  sai = { lan: 0, tu: 0 };
  return moiPhien(bayGio);
}

function layMa(req) {
  const c = String(req.headers.cookie || '');
  const m = c.match(new RegExp(`(?:^|;\\s*)${TEN_COOKIE}=([a-f0-9]+)`));
  return m ? m[1] : null;
}

/** Phiên còn mở? Đang live thì không hết hạn (và tính lại 15 phút từ lúc hết live). */
function phienHopLe(ma, bayGio = Date.now(), coLive = dangLive) {
  const p = ma && phien.get(ma);
  if (!p) return false;
  if (coLive()) { p.cuoi = bayGio; return true; }
  if (bayGio - p.cuoi > TU_KHOA_MS) { phien.delete(ma); return false; }
  return true;
}

function conDay(ma, bayGio = Date.now()) {
  const p = ma && phien.get(ma);
  if (p) p.cuoi = bayGio;
}

function khoa(ma) {
  if (ma) phien.delete(ma);
}

/** Yêu cầu này đang bị khóa không. */
function biKhoa(req) {
  kiemTepDatLai();
  if (!dangBat()) return false;
  return !phienHopLe(layMa(req));
}

// Đường được đi khi khóa: trang OBS (màn hình sản phẩm, thanh chữ) và chính cửa mở khóa.
const DUONG_MO = [/^\/khoa-mo(\/|$)/];
const DUONG_OBS = [/^\/man-hinh$/, /^\/anh\/[^/]+\/[^/]+$/, /^\/video\/[^/]+\/[^/]+$/];

/** Express: gắn trước `/api`. */
function chanApi(req, res, next) {
  if (DUONG_MO.some((r) => r.test(req.path))) return next();
  if (req.method === 'GET' && DUONG_OBS.some((r) => r.test(req.path))) return next();
  let khoaRoi;
  try { khoaRoi = biKhoa(req); } catch { khoaRoi = false; } // cơ sở dữ liệu chưa mở
  if (!khoaRoi) return next();
  res.status(401).json({ loi: { ma: 'CAN_PIN', thong_diep: 'MOZA đang khóa — nhập mã PIN để mở.' } });
}

/** WebSocket: 'day_du' | 'obs' | false. */
function kiemWs(req) {
  let khoaRoi;
  try { khoaRoi = biKhoa(req); } catch { khoaRoi = false; }
  if (!khoaRoi) return 'day_du';
  return new URL(req.url, 'http://x').searchParams.get('kenh') === 'obs' ? 'obs' : false;
}

/** Ngắt các kết nối /ws đầy đủ của phiên đã hết hạn (gọi định kỳ). */
function quetWs(cacKetNoi) {
  if (!dangBat()) return 0;
  let n = 0;
  for (const ws of cacKetNoi) {
    if (ws.chiObs) continue;
    if (!phienHopLe(ws.maPhien)) { ws.terminate(); n++; }
  }
  return n;
}

const cookie = (ma) => `${TEN_COOKIE}=${ma}; HttpOnly; SameSite=Strict; Path=/`;
const xoaCookie = () => `${TEN_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;

function trangThai(req) {
  kiemTepDatLai();
  const bat = dangBat();
  return { bat, da_mo: !bat || phienHopLe(layMa(req)), tu_khoa_phut: TU_KHOA_MS / 60000, dang_live: dangLive() };
}

/** Chỉ dùng trong test. */
function _datLai() {
  phien.clear();
  sai = { lan: 0, tu: 0 };
}

module.exports = {
  TU_KHOA_MS, TEN_COOKIE, datPin, tatPin, moKhoa, conDay, khoa, layMa, phienHopLe, chanApi, kiemWs, quetWs, cookie, xoaCookie, trangThai,
  kiemTepDatLai, dangBat, _datLai,
};
