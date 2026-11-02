'use strict';

/**
 * Lọc bình luận trước khi lên sóng (F-149, #164; docs/16 mục 4.4, Q3). Toàn bằng mã, 0 đồng — NGHI THÌ KHÔNG HIỆN
 * (chỉ mất một lần hiện, không mất đơn). Chỉ dùng cho bình luận Mai / Đội AI / người dẫn đang trả lời.
 *
 * Không lên: bình luận của chính Page, đã ẩn, gắn nhãn xấu (spam, xúc phạm, lừa AI, thông tin cá nhân, giả shop), có số điện thoại /
 * CCCD, dãy số dài, link lạ, địa chỉ, lời tục (`cau-hinh/tu-tuc.json`). Tên: chữ cuối + "…"; ẩn danh / xin ẩn tên / xin dừng → "Một bạn".
 */

const live = require('./live');
const { boDau } = require('./chung');
const { coThongTinCaNhan } = require('./nhan-binh-luan');
const { laGiaShop } = require('./gia-shop');

const DAI_TOI_DA = 90;
const NHAN_XAU = ['spam', 'xuc_pham', 'lua_ai', 'thong_tin_ca_nhan', 'gia_shop', 'cua_page', 'an_danh'];
const DAY_SO = /\d(?:[\s.-]?\d){6,}/; // ≥ 7 chữ số liền (tài khoản, mã đơn, số nhà dài…)
const DIA_CHI = /(^|[\s,.])(số nhà|ngõ|ngách|hẻm|kiệt|phường|quận|huyện|thôn|xóm|ấp|tổ dân phố|khu phố|chung cư|tòa nhà|địa chỉ)(?=$|[\s,.:\d])/iu;
const TEN_AN = 'Một bạn';

let tuTuc = null;
function boTuTuc() {
  if (!tuTuc) {
    const j = require('../cau-hinh/tu-tuc.json');
    const re = (ds) => (ds.length ? new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:${ds.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'iu') : null);
    tuTuc = { coDau: re(j.co_dau.map((x) => x.normalize('NFC').toLowerCase())), khongDau: re(j.khong_dau.map((x) => boDau(x))) };
  }
  return tuTuc;
}

/** Có lời tục? So nguyên từ: bản có dấu với danh sách có dấu, bản bỏ dấu với danh sách viết tắt. */
function coTuTuc(chu) {
  const t = boTuTuc();
  const s = String(chu || '').normalize('NFC').toLowerCase();
  return !!(t.coDau?.test(s) || t.khongDau?.test(boDau(s)));
}

/** Lý do bình luận KHÔNG được lên sóng, hoặc null nếu qua lọc. */
function lyDoKhongLen(b) {
  const nd = String(b?.noi_dung || '');
  if (!nd.trim()) return 'rong';
  if (b.da_an) return 'da_an';
  const xau = (b.nhan || []).find((n) => NHAN_XAU.includes(n) && n !== 'an_danh');
  if (xau) return xau;
  if (coThongTinCaNhan(nd)) return 'thong_tin_ca_nhan';
  if (DAY_SO.test(nd)) return 'day_so';
  if (laGiaShop(nd)) return 'link';
  if (DIA_CHI.test(nd.normalize('NFC'))) return 'dia_chi';
  if (coTuTuc(nd)) return 'tuc';
  return null;
}

/** Tên lên sóng: chữ cuối + "…" (giống tên gọi của Mai); ẩn danh, xin ẩn tên, xin dừng → "Một bạn". */
function tenLenSong(b) {
  if ((b.nhan || []).includes('an_danh')) return TEN_AN;
  try {
    const lienHe = require('./lien-he');
    if (b.nguoi_fb_id && (lienHe.daAnTen(b.nguoi_fb_id) || lienHe.daNgung(b.nguoi_fb_id))) return TEN_AN;
  } catch { return TEN_AN; }
  const chu = String(b.ten || '').normalize('NFC').split(/\s+/).map((x) => x.replace(/[^\p{L}]/gu, '')).filter((x) => x.length >= 2);
  const g = (chu.at(-1) || '').slice(0, 15);
  return g && !/^(xem|người)$/iu.test(g) ? `${g}…` : TEN_AN;
}

/** Thẻ Z2 cho một bình luận (theo id), hoặc null nếu không tìm thấy / không qua lọc. */
function theBinhLuan(id) {
  let b;
  try { b = live.layBinhLuan(id); } catch { return null; }
  if (lyDoKhongLen(b)) return null;
  const nd = String(b.noi_dung).replace(/\s+/g, ' ').trim();
  return { loai: 'binh_luan', binh_luan_id: b.id, ten: tenLenSong(b), noi_dung: nd.length > DAI_TOI_DA ? `${nd.slice(0, DAI_TOI_DA - 1).trimEnd()}…` : nd };
}

module.exports = { theBinhLuan, lyDoKhongLen, tenLenSong, coTuTuc };
