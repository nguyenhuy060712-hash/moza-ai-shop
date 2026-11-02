'use strict';

/**
 * F-134: mọi dòng nhật ký máy chủ (console.log / warn / error) ghi thêm ra `data/nhat-ky/AAAA-MM-NN.log` (ngày giờ Việt Nam),
 * giữ 14 ngày — có dấu vết để tìm nguyên nhân khi lỗi giữa buổi live. Cửa sổ đen vẫn in như cũ.
 * Không ghi số điện thoại / CCCD (che như bài học AI), không ghi khóa bí mật (anKhoa).
 */

const fs = require('node:fs');
const path = require('node:path');
const util = require('node:util');

const GIU_NGAY = 14;

function cheSo(s) {
  return String(s ?? '').replace(/(?:\+?84|0)[\s.-]*[35789](?:[\s.-]*\d){8}/g, '[số điện thoại]').replace(/(?<!\d)\d{12}(?!\d)/g, '[số CCCD]');
}

/** Ngày giờ Việt Nam (UTC+7). */
function ngayVN(luc = new Date()) {
  return new Date(luc.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
}

/** Xóa tệp nhật ký cũ hơn `giuNgay` ngày (theo tên tệp). Trả số tệp đã xóa. */
function donCu(thuMuc, { giuNgay = GIU_NGAY, bayGio = new Date() } = {}) {
  const moc = ngayVN(new Date(bayGio.getTime() - giuNgay * 86400e3));
  let xoa = 0;
  let ds = [];
  try { ds = fs.readdirSync(thuMuc); } catch { return 0; }
  for (const t of ds) {
    const m = /^(\d{4}-\d{2}-\d{2})\.log$/.exec(t);
    if (m && m[1] < moc) { try { fs.unlinkSync(path.join(thuMuc, t)); xoa++; } catch { /* đang mở */ } }
  }
  return xoa;
}

/**
 * Gắn ghi tệp vào console. Trả `{ ghi(dong), go() }` — `go` gỡ ra (test).
 * @param {{ thuMuc: string, bayGio?: () => Date, anKhoa?: (s:string) => string }} o
 */
function ganNhatKyTep({ thuMuc, bayGio = () => new Date(), anKhoa = (s) => s }) {
  fs.mkdirSync(thuMuc, { recursive: true });
  donCu(thuMuc, { bayGio: bayGio() });
  let ngay = null;
  const ghi = (muc, args) => {
    try {
      const luc = bayGio();
      const n = ngayVN(luc);
      if (n !== ngay) { if (ngay) donCu(thuMuc, { bayGio: luc }); ngay = n; } // sang ngày mới: tệp mới, dọn tệp quá hạn
      const gioVN = new Date(luc.getTime() + 7 * 3600e3).toISOString().slice(11, 19);
      const chu = cheSo(anKhoa(util.format(...args)));
      fs.appendFileSync(path.join(thuMuc, `${n}.log`), `${gioVN} ${muc} ${chu}\n`);
    } catch { /* ổ đầy / không ghi được: cửa sổ đen vẫn in */ }
  };
  const goc = { log: console.log, warn: console.warn, error: console.error };
  console.log = (...a) => { goc.log(...a); ghi('   ', a); };
  console.warn = (...a) => { goc.warn(...a); ghi('CẢNH', a); };
  console.error = (...a) => { goc.error(...a); ghi('LỖI', a); };
  return { ghi: (...a) => ghi('   ', a), go: () => Object.assign(console, goc) };
}

module.exports = { ganNhatKyTep, donCu, cheSo, ngayVN, GIU_NGAY };
