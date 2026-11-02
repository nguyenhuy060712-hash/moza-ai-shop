'use strict';

/**
 * Tệp nén .zip tự viết (F-135) — chỉ dùng thư viện có sẵn của Node 26 (`zlib.deflateRaw`, `zlib.crc32`), không cài thêm gói.
 * Chọn .zip vì Windows mở được bằng cách bấm đúp (chủ shop tự xem được bản sao lưu có gì).
 *
 * - Tên tệp trong zip dùng "/" và UTF-8 (cờ 0x0800). Ảnh, video, MP3 đã nén sẵn → cất nguyên (cách 0); còn lại nén (cách 8).
 * - Không hỗ trợ ZIP64: tổng > 4 GB hoặc > 65 535 tệp thì báo lỗi (dữ liệu một shop hiện ~200 MB).
 * - Ghi ra tệp `.tam` rồi mới đổi tên → không bao giờ để lại tệp .zip dở.
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');

const nen = promisify(zlib.deflateRaw);
const giaiNen = promisify(zlib.inflateRaw);
const DA_NEN_SAN = /\.(jpe?g|png|webp|gif|mp4|webm|mov|mp3|m4a|ogg|opus|zip|gz)$/i;
const GIOI_HAN = 0xffffffff;

function gioDos(d) {
  const nam = Math.max(1980, d.getFullYear());
  return {
    gio: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    ngay: ((nam - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/**
 * Ghi tệp zip.
 * @param {string} dich  đường dẫn tệp .zip
 * @param {Array<{ten: string, tep?: string, duLieu?: Buffer, luc?: Date}>} cacMuc  `ten` dạng "anh/sp_1/a.jpg"; lấy nội dung từ `tep` hoặc `duLieu`
 * @returns {Promise<{so_tep: number, kich_thuoc: number}>}
 */
async function ghiZip(dich, cacMuc) {
  if (cacMuc.length > 0xffff) throw new Error('Quá nhiều tệp cho một bản sao lưu (tối đa 65 535).');
  const tam = `${dich}.tam`;
  const fh = await fs.promises.open(tam, 'w');
  const trungTam = [];
  let viTri = 0;
  try {
    for (const m of cacMuc) {
      const goc = m.duLieu ?? await fs.promises.readFile(m.tep);
      const luc = m.luc ?? (m.tep ? (await fs.promises.stat(m.tep)).mtime : new Date());
      let cach = 0;
      let du = goc;
      if (!DA_NEN_SAN.test(m.ten) && goc.length > 0) {
        const n = await nen(goc);
        if (n.length < goc.length) { cach = 8; du = n; }
      }
      const crc = zlib.crc32(goc) >>> 0;
      const ten = Buffer.from(m.ten, 'utf8');
      const { gio, ngay } = gioDos(luc);
      if (viTri + 30 + ten.length + du.length > GIOI_HAN) throw new Error('Bản sao lưu vượt 4 GB — không ghi được dạng .zip.');
      const dau = Buffer.alloc(30);
      dau.writeUInt32LE(0x04034b50, 0);
      dau.writeUInt16LE(20, 4);
      dau.writeUInt16LE(0x0800, 6);
      dau.writeUInt16LE(cach, 8);
      dau.writeUInt16LE(gio, 10);
      dau.writeUInt16LE(ngay, 12);
      dau.writeUInt32LE(crc, 14);
      dau.writeUInt32LE(du.length, 18);
      dau.writeUInt32LE(goc.length, 22);
      dau.writeUInt16LE(ten.length, 26);
      dau.writeUInt16LE(0, 28);
      await fh.write(Buffer.concat([dau, ten]));
      await fh.write(du);
      trungTam.push({ ten, cach, gio, ngay, crc, nen: du.length, goc: goc.length, viTri });
      viTri += 30 + ten.length + du.length;
    }
    const batDauTT = viTri;
    for (const t of trungTam) {
      const b = Buffer.alloc(46);
      b.writeUInt32LE(0x02014b50, 0);
      b.writeUInt16LE(20, 4);
      b.writeUInt16LE(20, 6);
      b.writeUInt16LE(0x0800, 8);
      b.writeUInt16LE(t.cach, 10);
      b.writeUInt16LE(t.gio, 12);
      b.writeUInt16LE(t.ngay, 14);
      b.writeUInt32LE(t.crc, 16);
      b.writeUInt32LE(t.nen, 20);
      b.writeUInt32LE(t.goc, 24);
      b.writeUInt16LE(t.ten.length, 28);
      b.writeUInt32LE(t.viTri, 42);
      await fh.write(Buffer.concat([b, t.ten]));
      viTri += 46 + t.ten.length;
    }
    if (viTri > GIOI_HAN) throw new Error('Bản sao lưu vượt 4 GB — không ghi được dạng .zip.');
    const cuoi = Buffer.alloc(22);
    cuoi.writeUInt32LE(0x06054b50, 0);
    cuoi.writeUInt16LE(trungTam.length, 8);
    cuoi.writeUInt16LE(trungTam.length, 10);
    cuoi.writeUInt32LE(viTri - batDauTT, 12);
    cuoi.writeUInt32LE(batDauTT, 16);
    await fh.write(cuoi);
    await fh.sync();
  } catch (e) {
    await fh.close();
    await fs.promises.rm(tam, { force: true });
    throw e;
  }
  await fh.close();
  await fs.promises.rename(tam, dich);
  return { so_tep: trungTam.length, kich_thuoc: viTri + 22 };
}

/** Mục lục tệp zip: [{ten, cach, crc, nen, goc, viTri}]. Tệp hỏng / không phải zip → lỗi. */
async function docMucLuc(tep) {
  const fh = await fs.promises.open(tep, 'r');
  try {
    const { size } = await fh.stat();
    if (size < 22) throw new Error('Tệp sao lưu hỏng (quá nhỏ).');
    // Không ghi chú cuối tệp: bản ghi kết thúc nằm đúng 22 byte cuối; vẫn dò lùi phòng tệp do chương trình khác nén lại.
    const doc = Math.min(size, 22 + 0xffff);
    const duoi = Buffer.alloc(doc);
    await fh.read(duoi, 0, doc, size - doc);
    let k = -1;
    for (let i = doc - 22; i >= 0; i--) if (duoi.readUInt32LE(i) === 0x06054b50) { k = i; break; }
    if (k < 0) throw new Error('Tệp sao lưu hỏng (không thấy mục lục).');
    const soTep = duoi.readUInt16LE(k + 10);
    const coTT = duoi.readUInt32LE(k + 12);
    const viTriTT = duoi.readUInt32LE(k + 16);
    const tt = Buffer.alloc(coTT);
    await fh.read(tt, 0, coTT, viTriTT);
    const ds = [];
    let p = 0;
    for (let i = 0; i < soTep; i++) {
      if (tt.readUInt32LE(p) !== 0x02014b50) throw new Error('Tệp sao lưu hỏng (mục lục lệch).');
      const dTen = tt.readUInt16LE(p + 28);
      const dPhu = tt.readUInt16LE(p + 30);
      const dGhi = tt.readUInt16LE(p + 32);
      ds.push({
        cach: tt.readUInt16LE(p + 10),
        crc: tt.readUInt32LE(p + 16),
        nen: tt.readUInt32LE(p + 20),
        goc: tt.readUInt32LE(p + 24),
        viTri: tt.readUInt32LE(p + 42),
        ten: tt.subarray(p + 46, p + 46 + dTen).toString('utf8'),
      });
      p += 46 + dTen + dPhu + dGhi;
    }
    return ds;
  } finally {
    await fh.close();
  }
}

/** Tên an toàn để giải nén: tương đối, không "..", không ký tự ổ đĩa. */
function tenAnToan(ten) {
  if (!ten || ten.endsWith('/')) return false;
  if (/^[\\/]|^[a-zA-Z]:|\\/.test(ten)) return false;
  return ten.split('/').every((x) => x && x !== '.' && x !== '..');
}

/**
 * Giải nén vào `thuMuc`. `nhan(ten)` trả false để bỏ qua tệp. Kiểm CRC từng tệp — sai là báo lỗi, không giải tiếp.
 * @returns {Promise<number>} số tệp đã giải
 */
async function giaiNenZip(tep, thuMuc, nhan = () => true) {
  const ds = await docMucLuc(tep);
  const fh = await fs.promises.open(tep, 'r');
  let so = 0;
  try {
    for (const m of ds) {
      if (m.ten.endsWith('/')) continue;
      if (!tenAnToan(m.ten)) throw new Error(`Tên tệp lạ trong bản sao lưu: ${m.ten}`);
      if (!nhan(m.ten)) continue;
      const dau = Buffer.alloc(30);
      await fh.read(dau, 0, 30, m.viTri);
      if (dau.readUInt32LE(0) !== 0x04034b50) throw new Error(`Tệp sao lưu hỏng ở ${m.ten}.`);
      const batDau = m.viTri + 30 + dau.readUInt16LE(26) + dau.readUInt16LE(28);
      const du = Buffer.alloc(m.nen);
      await fh.read(du, 0, m.nen, batDau);
      let goc;
      if (m.cach === 0) goc = du;
      else if (m.cach === 8) goc = await giaiNen(du);
      else throw new Error(`Bản sao lưu dùng cách nén lạ (${m.cach}) ở ${m.ten}.`);
      if (goc.length !== m.goc || (zlib.crc32(goc) >>> 0) !== m.crc) throw new Error(`Tệp ${m.ten} trong bản sao lưu bị hỏng (sai mã kiểm).`);
      const dich = path.join(thuMuc, ...m.ten.split('/'));
      await fs.promises.mkdir(path.dirname(dich), { recursive: true });
      await fs.promises.writeFile(dich, goc);
      so++;
    }
  } finally {
    await fh.close();
  }
  return so;
}

/** Đọc riêng một tệp trong zip (Buffer) hoặc null nếu không có. */
async function docMot(tep, ten) {
  const ds = await docMucLuc(tep);
  const m = ds.find((x) => x.ten === ten);
  if (!m) return null;
  const fh = await fs.promises.open(tep, 'r');
  try {
    const dau = Buffer.alloc(30);
    await fh.read(dau, 0, 30, m.viTri);
    const du = Buffer.alloc(m.nen);
    await fh.read(du, 0, m.nen, m.viTri + 30 + dau.readUInt16LE(26) + dau.readUInt16LE(28));
    return m.cach === 8 ? giaiNen(du) : du;
  } finally {
    await fh.close();
  }
}

module.exports = { ghiZip, docMucLuc, giaiNenZip, docMot, tenAnToan };
