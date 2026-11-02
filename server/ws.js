'use strict';

/**
 * WebSocket `/ws` (SPEC.md mục 8): máy chủ đẩy sự kiện thời gian thực lên mọi màn hình đang mở,
 * ví dụ công tắc "Dừng mọi thứ" vừa bật thì mọi tab đều thấy ngay. Chiều ngược lại chỉ có tiếng micro
 * của Màn hình người dẫn (chép lời người dẫn, F-21); mọi lệnh khác đi bằng HTTP.
 *
 * Chỉ nhận kết nối từ chính giao diện MOZA (kiểm Origin): trình duyệt cho mọi trang web mở
 * WebSocket tới 127.0.0.1, nên một trang lạ đang mở trong trình duyệt cũng có thể thử kết nối.
 */

const { EventEmitter } = require('node:events');
const { WebSocketServer } = require('ws');

// Kênh nội bộ: dịch vụ trong máy chủ nghe cùng sự kiện đẩy lên màn hình (màn hình sản phẩm theo đoạn, người chốt, kho — #90).
const bus = new EventEmitter();
bus.setMaxListeners(50);

let wss = null;
// Nơi xử lý tin trình duyệt gửi lên (tiếng micro của Màn hình người dẫn — F-21). Chưa đặt thì bỏ qua.
let xuLy = null;
// F-136: kiểm mã PIN khi nối — trả 'day_du' | 'obs' | false. Chưa đặt thì luôn đầy đủ.
let kiemKetNoi = () => 'day_du';

function datKiemKetNoi(fn) {
  kiemKetNoi = fn || (() => 'day_du');
}

/** @param {{ nhan(ws, duLieu, laNhiPhan): void, dong(ws): void }} x */
function datXuLy(x) {
  xuLy = x;
}

function moWs(server, nguonHopLe) {
  wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 1024 * 1024,
    verifyClient: ({ origin, req }) => nguonHopLe().includes(origin) && !!kiemKetNoi(req),
  });
  wss.on('connection', (ws, req) => {
    // Đang khóa PIN: chỉ trang OBS (?kenh=obs) được nối, và chỉ nghe sự kiện màn hình sản phẩm (mhsp.*), không gửi lên.
    ws.chiObs = kiemKetNoi(req) === 'obs';
    ws.maPhien = require('./khoa-mo').layMa(req);
    ws.send(JSON.stringify({ type: 'xin_chao' }));
    ws.on('message', (duLieu, laNhiPhan) => {
      if (ws.chiObs) return;
      try {
        xuLy?.nhan(ws, duLieu, laNhiPhan);
      } catch (e) {
        console.error('  [ws] xử lý tin gửi lên lỗi: ' + e.message);
      }
    });
    ws.on('close', () => xuLy?.dong(ws));
  });
}

/** Gửi một sự kiện tới mọi màn hình đang mở. */
function phat(type, duLieu = {}) {
  try { bus.emit('su_kien', type, duLieu); } catch (e) { console.error(`  [ws] nghe nội bộ lỗi: ${e.message}`); }
  if (!wss) return;
  const tin = JSON.stringify({ type, ...duLieu });
  const obs = type.startsWith('mhsp.');
  for (const c of wss.clients) if (c.readyState === 1 && (obs || !c.chiObs)) c.send(tin);
}

function cacKetNoi() {
  return wss ? [...wss.clients] : [];
}

function dongWs() {
  if (!wss) return;
  for (const c of wss.clients) c.terminate();
  wss.close();
  wss = null;
}

module.exports = { moWs, phat, dongWs, datXuLy, bus, datKiemKetNoi, cacKetNoi };
