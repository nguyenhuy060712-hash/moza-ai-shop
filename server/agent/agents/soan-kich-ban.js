'use strict';

/**
 * Soạn kịch bản live bán hàng bằng AI (SPEC.md F-37, F-45, F-49 bản bán hàng).
 *
 * Từ các sản phẩm Đang bán, AI viết đoạn mở đầu, mỗi sản phẩm một đoạn, đoạn kết thúc. Lời nhắc mỗi đoạn lưu dạng
 *   Người dẫn:
 *   - ý 1
 *   - ý 2
 *   Mai: câu Mai nói
 * để Màn hình người dẫn hiện tách hai phần và miệng của Mai nói phần "Mai:" khi người dẫn chuyển tới đoạn đó (F-22).
 * Trên sóng gọi món bằng "số + tên" (#60: "áo số 12, sơ mi linen"); cuối mỗi đoạn có lời mời chốt đúng cú pháp.
 * Thiếu sản phẩm, số lạ, đoạn sản phẩm thiếu lời mời chốt, có ghi số lượng còn, có câu kể đã mặc thử → phiếu bị trả lại
 * làm một lần nữa (A.8). Con số không thấy trong thẻ thì không chặn nhưng ghi thêm dòng "Kiểm lại" cho người dẫn.
 * Giọng có lên có xuống (#48): mỗi đoạn AI ghi gợi ý cách Mai nói, MOZA đặt trong ngoặc ở đầu câu "Mai:".
 * Kiểu "Đội AI dẫn" (#49, F-45): thoại của cả đội nhân vật AI như talk show, lời nhắc dạng "Tên: (cách nói) lời".
 * Kiểu "Radio {ten_shop}" (#74, F-49): cùng dạng thoại, tiết mục kiểu đài phát thanh (Điểm tin hàng mới, bản tin sản phẩm
 * kèm mẹo, Alo {ten_shop}, góc phối đồ, Lời nhắn gửi có "[Bài hát]").
 */

const { chayAgent } = require('../runtime');
const sp = require('../../nghiep-vu/san-pham');
const soTay = require('../../nghiep-vu/so-tay');
const kichBan = require('../../nghiep-vu/kich-ban');
const { tenAi, tenShop } = require('../../nghiep-vu/cai-dat');
const { boDau } = require('../../nghiep-vu/chung');
const { dongCaiDat } = require('../kiem-tra/kiem-tra');

const PHAN = {
  nguoi_dan: { type: 'array', items: { type: 'string' }, description: '3–5 câu người dẫn nói, câu nói tự nhiên có từ nối' },
  mai: { type: 'string', description: '1–2 câu Mai nói khi người dẫn chuyển sang đoạn này' },
  cach_noi: { type: 'string', description: 'Gợi ý cách Mai nói ở đoạn này, 2–6 chữ, ví dụ "hào hứng, nhanh", "chậm lại, rõ ràng", "vui, gần gũi"' },
};
const SO = { type: 'integer', description: 'Số sản phẩm của đoạn; 0 cho đoạn giao lưu' };
/**
 * F-152 (R2): hình trên sóng của đoạn — in ra thành dòng "Hình: …" trong lời nhắc (kịch bản lưu vẫn chỉ {san_pham_id, loi_nhac}).
 * Câu sau "Hình:" đọc bằng docLenh của Màn hình sản phẩm (cùng ngữ pháp người dẫn nói) — danh sách dưới là những câu hiểu được.
 */
const HINH_CHON = ['giới thiệu', 'bảng size', 'ảnh màu <tên màu>', 'chi tiết', 'trình chiếu', 'cận cảnh', 'camera', 'cả hai', 'video mặc thử', 'video cận chất liệu', 'video xoay 360', 'video so màu'];
const HINH = { type: 'array', items: { type: 'string' },
  description: `0–4 hình cho màn hình lúc nói đoạn này, chọn trong: ${HINH_CHON.map((x) => `"${x}"`).join(', ')}; muốn đổi giữa đoạn thì thêm mốc ở đầu, ví dụ "(sau 30 giây) video mặc thử". Chỉ ghi video có trong dòng "video:" của thẻ món; không cần đổi hình thì [].` };
const DOAN_CHUNG = { type: 'object', properties: PHAN, required: ['nguoi_dan', 'mai', 'cach_noi'], additionalProperties: false };
const LUOC_DO = {
  type: 'object',
  properties: {
    ten: { type: 'string', description: 'Tên ngắn cho kịch bản' },
    mo_dau: DOAN_CHUNG,
    doan: {
      type: 'array',
      items: { type: 'object', properties: { so: SO, ...PHAN, hinh: HINH }, required: ['so', 'nguoi_dan', 'mai', 'cach_noi', 'hinh'], additionalProperties: false },
    },
    ket_thuc: DOAN_CHUNG,
  },
  required: ['ten', 'mo_dau', 'doan', 'ket_thuc'],
  additionalProperties: false,
};

/**
 * TV1 (docs/18 R3): khi nháp theo mẫu, mỗi đoạn có ô `nhip` — mã in dòng "Nhịp: <loại>" (không đọc lên) ngay trước câu / lượt mở nhịp.
 * Dùng `tu_cau` (thứ tự câu người dẫn hoặc lượt thoại, từ 1) thay vì nhóm lời theo nhịp: giữ nguyên các ô đang có của ba kiểu dẫn.
 */
const LOAI_NHIP = Object.keys(require('../../nghiep-vu/mau-kich-ban').LOAI_NHIP);
const NHIP = { type: 'array', description: 'Các nhịp của mẫu nằm trong đoạn này, theo thứ tự: loai = mã nhịp, tu_cau = thứ tự (từ 1) của câu người dẫn / lượt thoại mở nhịp đó',
  items: { type: 'object', properties: { loai: { type: 'string', enum: LOAI_NHIP }, tu_cau: { type: 'integer' } }, required: ['loai', 'tu_cau'], additionalProperties: false } };

/** Lược đồ viết (Mai / Đội / Radio) thêm ô `nhip` cho mở đầu, từng đoạn, kết — chỉ khi nháp có mẫu. */
function themNhipLuocDo(luocDo) {
  const x = structuredClone(luocDo);
  for (const o of [x.properties.mo_dau, x.properties.doan.items, x.properties.ket_thuc]) {
    o.properties.nhip = NHIP;
    if (!o.required.includes('nhip')) o.required = [...o.required, 'nhip']; // mở đầu và kết dùng chung một khuôn (structuredClone giữ chung)
  }
  return x;
}

/** Ô `nhip` → {chỉ số câu (từ 0): ["Nhịp: …"]}; tu_cau lệch ra ngoài thì kẹp về câu đầu / cuối. */
function viTriNhip(nhip, soCau) {
  const kq = new Map();
  for (const n of Array.isArray(nhip) ? nhip : []) {
    if (!LOAI_NHIP.includes(n?.loai)) continue;
    const i = Math.max(0, Math.min(Math.max(0, soCau - 1), (Number(n.tu_cau) || 1) - 1));
    kq.set(i, [...(kq.get(i) || []), `Nhịp: ${n.loai}`]);
  }
  return kq;
}

/** F-152: lời dặn ô hinh (chung ba kiểu). */
const LUAT_HINH = '- hinh (đoạn có món): 0–4 hình MOZA chiếu lên sóng khi tới đoạn, chọn trong danh sách của ô hinh — ví dụ ["bảng size"], ["ảnh màu be", "(sau 30 giây) video mặc thử"]; chỉ dùng video món thật có (dòng "video:" của thẻ); không cần thì []. Đoạn giao lưu (so = 0): [] hoặc ["camera"]. Không viết chữ "Hình" vào lời nói.';

// "Ít nhé thôi" (chủ dự án, 24/9/2026): cả kịch bản tối đa chừng này chữ "nhé".
const NHE_TOI_DA = 3;

/** Các con số trong một đoạn chữ, bỏ dấu chấm, phẩy ngăn cách ("289.000" → "289000"). */
const cacSo = (s) => (String(s).match(/\d[\d.,]*\d|\d/g) || []).map((x) => x.replace(/[.,]/g, ''));

/** Tên AI đặt cho kịch bản, gọn một dòng: AI có lúc nhét ghi chú ("| Kiểm lại: …") vào tên (chạy thật 24/9/2026). */
const tenGon = (s) => String(s || '').split(/[|\n]|Kiểm lại/iu)[0].replace(/\s+/g, ' ').trim().slice(0, 60);

/** Ngày hôm nay theo giờ Việt Nam, dạng "thứ Năm, 24/09/2026". */
function homNay(luc = new Date()) {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }).format(luc);
}

/** Số chữ "nhé" trong mọi lời nói của kịch bản. */
function demNhe(phieu) {
  const cacDoan = [phieu.mo_dau, ...(phieu.doan || []), phieu.ket_thuc].filter(Boolean);
  const chu = cacDoan.map((d) => [...(d.nguoi_dan || []), d.mai || ''].join(' ')).join(' ').normalize('NFC');
  return (chu.match(/(?<!\p{L})nhé(?!\p{L})/giu) || []).length;
}

// F-45: kịch bản không ghi số lượng còn (đổi liên tục); không kể đã mặc thử như người thật (#52, #71).
const CON_SO = /(?<![a-z])(chi |con dung |con lai )?con\s+\d+\s*(chiec|cai|bo|mau|san pham|size)?(?![\d.,])/;
const MAC_THU = /(em|minh|toi|chi|anh|tui)\s+(da |tung |vua )?(mac thu|mac roi|mac di|mac len thay|mac no|thu roi)/;

/** Đoạn sản phẩm phải có lời mời chốt đúng số (F-45): "chốt 12". */
const coMoiChot = (chu, so) => new RegExp(`chot\\s*(so\\s*)?${so}(?!\\d)`).test(boDau(chu));

/** Lỗi chung của một đoạn sản phẩm (cả kiểu Mai lẫn đội): mời chốt, không ghi số còn, không kể mặc thử. */
function loiNoiDung(chu, ten, so) {
  const loi = [];
  const s = boDau(chu);
  if (so && !coMoiChot(chu, so)) loi.push(`${ten}: cuối đoạn cần lời mời chốt đúng cú pháp, ví dụ "chốt ${so} kèm màu, size".`);
  if (CON_SO.test(s)) loi.push(`${ten}: không ghi số lượng còn trong kịch bản (số còn đổi liên tục, chỉ nói trên sóng từ dữ liệu lúc đó).`);
  if (MAC_THU.test(s)) loi.push(`${ten}: không kể đã mặc thử, đã dùng như người thật — trợ lý AI chỉ nói theo thẻ sản phẩm.`);
  return loi;
}

/**
 * Lỗi buộc làm lại: số lạ, trùng, thiếu sản phẩm, đoạn trống, thiếu lời mời chốt, ghi số còn, kể mặc thử, quá nhiều đoạn
 * giao lưu. `kiemNhe`: thêm lỗi khi dùng "nhé" quá nhiều — chỉ bật ở lần kiểm đầu.
 */
function tichSai(phieu, spTheoSo, { kiemNhe = false } = {}) {
  const loi = [];
  const daCo = new Set();
  let giaoLuu = 0;
  for (const d of phieu.doan || []) {
    const so = Number(d.so) || 0;
    const chu = [...(d.nguoi_dan || []), d.mai || ''].join(' ');
    const coLoi = (d.nguoi_dan || []).some((y) => String(y).trim());
    if (!so) {
      giaoLuu += 1;
      if (!coLoi) loi.push('Đoạn giao lưu: chưa có lời cho người dẫn.');
      loi.push(...loiNoiDung(chu, 'Đoạn giao lưu', 0));
      continue;
    }
    if (!spTheoSo[so]) { loi.push(`Số ${d.so} không nằm trong danh sách sản phẩm được giao.`); continue; }
    if (daCo.has(so)) loi.push(`Sản phẩm số ${so} có hai đoạn; mỗi sản phẩm đúng một đoạn.`);
    daCo.add(so);
    if (!coLoi) loi.push(`Đoạn số ${so}: chưa có lời dẫn cho người dẫn.`);
    loi.push(...loiNoiDung(chu, `Đoạn số ${so}`, so));
  }
  for (const so of Object.keys(spTheoSo)) if (!daCo.has(Number(so))) loi.push(`Thiếu đoạn cho sản phẩm số ${so}.`);
  const toiDaGiaoLuu = Math.max(1, Math.ceil(Object.keys(spTheoSo).length / 3));
  if (giaoLuu > toiDaGiaoLuu) loi.push(`Có ${giaoLuu} đoạn giao lưu; tối đa ${toiDaGiaoLuu} — nghỉ ngắn thôi.`);
  if (kiemNhe) {
    const n = demNhe(phieu);
    if (n > NHE_TOI_DA) {
      loi.push(`Dùng chữ "nhé" ${n} lần; cả kịch bản tối đa ${NHE_TOI_DA} lần. Đổi cách kết câu cho giống người thật: câu mời thẳng, câu hỏi gợi mở, "đó", "luôn", "nè", hoặc không cần từ đệm.`);
    }
  }
  return loi;
}

/** Chữ thẻ sản phẩm dùng soát số (không kèm tồn kho — kịch bản không ghi số còn). */
const theKhongTon = (s) => sp.theChoAi(s, { tonKho: false });

/** Con số trong đoạn không thấy trong thẻ — ghi "Kiểm lại" cho người dẫn, không chặn. */
function soLa(d, s) {
  const nguon = cacSo(`${theKhongTon(s)} ${dongCaiDat().join(' ')}`);
  return [...new Set(cacSo([...(d.nguoi_dan || []), d.mai || ''].join(' ')).filter((x) => !nguon.includes(x)))];
}

/** Gợi ý cách nói gọn một dòng, bỏ ngoặc và dấu câu cuối (#48). */
function gonCachNoi(s) {
  return String(s ?? '').replace(/[()[\]\n]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[.;:!?,]+$/u, '').slice(0, 60).trim();
}

function loiNhac(d, canhBao = []) {
  // AI lỡ viết gợi ý vào đầu câu nói thì gộp với ô cach_noi, không để Mai đọc thành lời.
  const { cachNoi: trongCau, loi } = kichBan.tachCachNoi(String(d.mai || '').trim());
  const cach = [...new Set([gonCachNoi(d.cach_noi), gonCachNoi(trongCau)].join(',').split(',').map((x) => x.trim()).filter(Boolean))].join(', ');
  const cau = (d.nguoi_dan || []).map((y) => String(y).trim()).filter(Boolean);
  const nhip = viTriNhip(d.nhip, cau.length);
  const dong = [
    'Người dẫn:',
    ...cau.flatMap((y, i) => [...(nhip.get(i) || []), `- ${y.replace(/^[-•·]\s*/, '')}`]),
    ...(canhBao.length ? [`- Kiểm lại trước khi nói: số ${canhBao.join(', ')} không thấy trong thẻ sản phẩm.`] : []),
    `Mai: ${cach ? `(${cach}) ` : ''}${loi}`.trimEnd(),
  ];
  return dong.join('\n').slice(0, 4000); // TV1 Y3: đoạn nhiều nhịp — bằng giới hạn 4000 ký tự của đoạn nháp
}

/** Sản phẩm Đang bán kèm thẻ (không số còn) cho AI soạn. */
function dsSanPham() {
  return sp.mucLucDangBan().map((x) => sp.laySanPham(x.id));
}

const KHONG_CO_SP = { ok: false, loi: { ma: 'SP_KHONG_BAN_DUOC', thong_diep: 'Chưa có sản phẩm nào Đang bán. Chuyển ít nhất một sản phẩm sang Đang bán trước.' } };

/**
 * Lời việc của kiểu Mai cùng dẫn. `theoDanY` (KB1): viết theo dàn ý đã chốt — đúng các món, đúng thứ tự dàn ý (mã tự xếp lại
 * sau khi AI trả, R11), không tự "xếp món hấp dẫn trước".
 */
function viecMai(soSp, shop, ai, { theoDanY = false } = {}) {
  return [
    `Soạn kịch bản cho một buổi livestream bán quần áo khoảng 30–45 phút của ${shop}. Người dẫn cầm điện thoại live, giới thiệu hàng; ${ai} là trợ lý AI cùng dẫn, nói ra loa. Hai người như một cặp MC bán hàng ăn ý: nói qua lại, nối tiếp nhau, không ai đọc danh sách.`,
    'Gọi sản phẩm bằng số kèm tên, ví dụ "áo số 12, sơ mi linen" — khách chốt bằng số. Cách chốt: bình luận "chốt" + số + màu + size (ví dụ "chốt 12 đen M").',
    'Làm cho buổi live cuốn hút và liền mạch:',
    '- Mở đầu có "móc câu": món hot nhất hôm nay (điểm hút nhất theo thẻ) để người xem ở lại; nhắc cách chốt.',
    '- Mỗi đoạn một món: câu đầu nối từ đoạn trước, rồi điểm hút (chất liệu, form, dịp mặc — lấy từ Điểm nổi bật, Thông số), rồi giá, màu, size; cuối đoạn **luôn có lời mời chốt đúng số**, ví dụ "ưng thì chốt 12 kèm màu, size nha".',
    '- Có thể gợi ý phối với món trong mục "Phối cùng" của thẻ.',
    '- Lời người dẫn là câu nói tự nhiên có từ nối (mà, thêm nữa, đặc biệt, còn nếu…), không phải gạch đầu dòng khô.',
    `- Câu của ${ai} nói ĐẦU đoạn, ngay khi người dẫn chuyển sang: dẫn vào món của chính đoạn đó — một điểm hút nhất, có khi hỏi người dẫn một câu; không nói về món kế tiếp; không lặp y lời người dẫn.`,
    theoDanY
      ? `- Nghỉ ngắn: chèn đoạn giao lưu rất ngắn (so = 0, 2–3 câu) đúng chỗ dàn ý ghi: chào người mới, nhắc cách chốt, trả lời câu hay hỏi về size, ship (chỉ theo Sổ tay, Bán hàng); ${ai} tóm nhanh các món vừa nói.`
      : `- Nghỉ ngắn: sau mỗi 3–4 món chèn một đoạn giao lưu rất ngắn (so = 0, 2–3 câu): chào người mới, nhắc cách chốt, trả lời câu hay hỏi về size, ship (chỉ theo Sổ tay, Bán hàng); ${ai} tóm nhanh các món vừa nói.`,
    `- Câu ngắn xen câu dài, có cảm xúc — câu cảm thán, câu hỏi gợi mở. Cả kịch bản dùng chữ "nhé" tối đa ${NHE_TOI_DA} lần; không câu nào cũng "ạ" hay "nha".`,
    `- mo_dau: móc câu, chào, giới thiệu ${shop}, hôm nay có ${soSp ?? 'bao nhiêu'} mẫu${soSp == null ? ' (đếm món trong dàn ý)' : ''}, cách chốt; ${ai} tự giới thiệu là trợ lý AI của shop.`,
    theoDanY
      ? '- doan: mỗi món trong dàn ý đúng một đoạn, đủ các món, đúng thứ tự dàn ý; ô so ghi đúng số sản phẩm. Chèn đoạn giao lưu (so = 0) như trên.'
      : `- doan: mỗi sản phẩm đúng một đoạn, đủ ${soSp} món; ô so ghi đúng số sản phẩm. Xếp món hấp dẫn trước; chèn đoạn giao lưu (so = 0) như trên.`,
    '  nguoi_dan: 3–5 câu: điểm hút, chất liệu, form, dịp mặc, giá, màu, size, lời mời chốt.',
    `  mai: 1–2 câu ${ai} nói khi vào đoạn.`,
    LUAT_HINH,
    `- ket_thuc: tóm vài món nổi bật, nhắc ai đã chốt mở tin nhắn của shop để xác nhận đơn, cảm ơn; ${ai} chào tạm biệt.`,
    `- cach_noi (mọi đoạn): gợi ý ngắn cách ${ai} nói ở đoạn đó, 2–6 chữ, đổi theo nội dung (hào hứng ở điểm hút, chậm lại rõ ràng ở giá, vui ở giao lưu, ấm ở kết). Hai đoạn liền nhau không dùng cùng một cách nói.`,
    'Luật (quảng cáo, Luật Trí tuệ nhân tạo): giá chép đúng thẻ (giá riêng từng màu × cỡ nếu có); chỉ nói "giảm từ …" khi thẻ có Giá gốc; **không ghi số lượng còn** (số còn đổi liên tục — chỉ nói trên sóng từ dữ liệu lúc đó); không nói "sắp hết", "cuối cùng"; không hứa giảm giá, quà, miễn ship ngoài Bán hàng; không bịa chất liệu, xuất xứ, công dụng ngoài thẻ; dòng "(chưa xác nhận)" không nói như sự thật; không kể đã mặc thử, đã dùng như người thật; không chê hàng nơi khác.',
  ];
}

/**
 * Dựng phiếu AI trả về thành các đoạn (chữ, đúng định dạng đang dùng — `loiNhac` / `loiNhacDoi`). Đoạn món có số không thấy
 * trong thẻ thì kèm dòng "Kiểm lại". `loai` cho nháp KB1: mo_dau | mon | chen | ket_thuc.
 */
function dungDoan(p, spTheoSo, kieu = 'mai') {
  return [
    { loai: 'mo_dau', san_pham_id: null, loi_nhac: vietMotDoan(p.mo_dau, null, kieu, 'mo_dau') },
    ...(p.doan || []).map((d) => {
      const s = spTheoSo[Number(d.so)];
      if (!s) return { loai: 'chen', san_pham_id: null, loi_nhac: vietMotDoan(d, null, kieu, 'chen') }; // đoạn giao lưu, Lời nhắn gửi
      return { loai: 'mon', so: s.so, san_pham_id: s.id, loi_nhac: vietMotDoan(d, s, kieu, 'mon') };
    }),
    { loai: 'ket_thuc', san_pham_id: null, loi_nhac: vietMotDoan(p.ket_thuc, null, kieu, 'ket_thuc') },
  ];
}

/**
 * Chữ của một đoạn từ phần phiếu AI trả (KB1 dùng cả khi sửa một đoạn). Đoạn món: số không thấy trong thẻ → dòng "Kiểm lại".
 * Radio: mở đầu luôn là Điểm tin, cuối là Điểm lại (dấu nhận ra kịch bản Radio — F-49), dù AI ghi tiết mục khác.
 */
function vietMotDoan(d, s, kieu = 'mai', loai = 'mon') {
  return themDongHinh(vietLoiDoan(d, s, kieu, loai), d?.hinh);
}

/**
 * F-152 (R2): ô `hinh` của phiếu → tối đa 4 dòng (TV1 R5) "Hình: …" / "Hình (sau 30 giây): …" ở cuối đoạn (sau lời — để đầu đoạn vẫn là
 * "[Tiết mục]" / "Người dẫn:"). Mỗi dòng gọn một dòng, ≤ 80 ký tự.
 */
function dongHinh(hinh) {
  return (Array.isArray(hinh) ? hinh : []).map((x) => String(x ?? '').replace(/[\n\r]+/g, ' ').replace(/^\s*(?:🎬\s*)?h[iì]nh\s*:\s*/iu, '').trim())
    .filter(Boolean).slice(0, kichBan.TOI_DA_HINH).map((x) => {
      const m = /^\(\s*sau\s*(\d{1,3})\s*(?:giây|giay|s)?\s*\)\s*:?\s*(.+)$/iu.exec(x);
      return (m ? `Hình (sau ${m[1]} giây): ${m[2]}` : `Hình: ${x}`).slice(0, 80);
    });
}

function themDongHinh(chu, hinh) {
  const ds = dongHinh(hinh);
  return ds.length ? `${chu}\n${ds.join('\n')}` : chu;
}

function vietLoiDoan(d, s, kieu, loai) {
  if (kieu !== 'doi' && kieu !== 'radio') return loiNhac(d, s ? soLa(d, s) : []);
  const radio = kieu === 'radio';
  let x = d;
  if (radio && loai === 'mo_dau') x = { ...d, tiet_muc: 'diem_tin' };
  if (radio && loai === 'ket_thuc') x = { ...d, tiet_muc: 'diem_lai' };
  let canhBao = [];
  if (s) {
    const nguon = cacSo(`${theKhongTon(s)} ${dongCaiDat().join(' ')}`);
    canhBao = [...new Set(cacSo(loiCuaDoan(d)).filter((so) => !nguon.includes(so)))];
  }
  return loiNhacDoi(x, canhBao, { radio });
}

/**
 * AI soạn kịch bản từ các sản phẩm Đang bán rồi lưu thành kịch bản mới.
 * @param {object} [o]
 * @param {'mai'|'doi'|'radio'} [o.kieu]   'doi' = Đội AI dẫn (F-45); 'radio' = Radio {ten_shop} (F-49) — cũng do đội AI đọc
 * @param {object} [o.nhaCungCap]  nhà cung cấp giả (test)
 * @returns {Promise<{ok:boolean, kichBan?:object, loi?:object, runId?:string, model?:string}>}
 */
async function soanKichBan({ kieu = 'mai', nhaCungCap } = {}) {
  if (kieu === 'doi' || kieu === 'radio') return soanKichBanDoi({ nhaCungCap, radio: kieu === 'radio' });
  const ds = dsSanPham();
  if (!ds.length) return KHONG_CO_SP;
  const spTheoSo = Object.fromEntries(ds.map((s) => [s.so, s]));
  const gioiThieu = soTay.danhSachMuc().filter((m) => m.noi_dung.trim()).slice(0, 4);
  const ai = tenAi().split(' - ')[0] || 'Mai';
  const shop = tenShop();
  const tinDau = [
    `## Các sản phẩm Đang bán (${ds.length}) — thẻ sản phẩm`,
    ...ds.map((s) => `### ${theKhongTon(s)}`),
    dongCaiDat().length ? `## Bán hàng\n${dongCaiDat().join('\n')}` : '',
    gioiThieu.length ? `## Sổ tay ${shop}` : '',
    ...gioiThieu.map((m) => `### ${m.tieu_de}\n${m.noi_dung.trim()}`),
    '',
    '## Việc của bạn',
    ...viecMai(ds.length, shop, ai),
    `Hôm nay là ${homNay()}.`,
  ].filter((x) => x !== '').join('\n');

  let lanKiem = 0;
  const kq = await chayAgent({
    agentId: 'soan_kich_ban',
    kichHoat: `Soạn kịch bản live từ ${ds.length} sản phẩm Đang bán`,
    tinDau,
    luocDo: LUOC_DO,
    // Quá nhiều "nhé" chỉ bắt viết lại một lần; lần sau chỉ kiểm cấu trúc.
    kiemPhieuThem: (p) => { lanKiem += 1; return tichSai(p, spTheoSo, { kiemNhe: lanKiem === 1 }); },
    nguonDaDua: { san_pham: Object.fromEntries(ds.map((s) => [s.id, s.phien_ban])) },
    ...(nhaCungCap ? { nhaCungCap } : {}),
  });
  if (!kq.ok) return kq;

  const p = kq.ketQua;
  const doan = dungDoan(p, spTheoSo, 'mai').map(({ san_pham_id: id, loi_nhac: loi }) => ({ san_pham_id: id, loi_nhac: loi }));
  const gioPhut = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    .format(new Date());
  const ten = `Kịch bản AI · ${tenGon(p.ten) || 'Live bán hàng'} · ${gioPhut}`.slice(0, 100);
  return { ok: true, kichBan: kichBan.taoKichBan({ ten, doan }), runId: kq.runId, nha: kq.nha, model: kq.model };
}

/* ==================== Kiểu "Đội AI dẫn" (#49, F-45) ==================== */

// Tiết mục của talk show bán hàng (F-45). Tên hiện trong lời nhắc là dòng "[…]", không đọc lên sóng.
const TIET_MUC = {
  ban_tin: 'Bản tin hàng mới',
  hoi_dap: 'Hỏi nhanh – đáp gọn',
  so_ke: 'So kè hai mẫu',
  phoi_do: 'Gợi ý phối đồ',
  gioi_thieu: 'Giới thiệu sản phẩm',
  giai_dap: 'Giải đáp size, ship',
  do_vui: 'Đố vui',
  chot_vong: 'Chốt vòng',
};

// Tiết mục của Radio {ten_shop} (#74, F-49). "Điểm tin hàng mới", "Alo …", "Lời nhắn gửi" là dấu nhận ra kịch bản Radio
// (nghiep-vu/doi-ai.js laKichBanRadio) — đổi tên thì đổi cả ở đó.
function tietMucRadio() {
  return {
    diem_tin: 'Điểm tin hàng mới',
    ban_tin: 'Bản tin sản phẩm',
    alo: `Alo ${tenShop()}`,
    phoi_do: 'Góc phối đồ',
    do_vui: 'Đố vui',
    loi_nhan: 'Lời nhắn gửi',
    diem_lai: 'Điểm lại',
  };
}
// Khóa tiết mục Radio (lược đồ phiếu). Tên hiện thật lấy từ tietMucRadio() lúc soạn (có tên shop).
const TIET_MUC_RADIO = { diem_tin: '', ban_tin: '', alo: '', phoi_do: '', do_vui: '', loi_nhan: '', diem_lai: '' };

function luocDoDoi(tenAiDs, { radio = false } = {}) {
  const doan = {
    tiet_muc: { type: 'string', enum: Object.keys(radio ? TIET_MUC_RADIO : TIET_MUC) },
    thoai: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ai: { type: 'string', enum: tenAiDs, description: 'Nhân vật nói lượt này' },
          cach_noi: { type: 'string', description: 'Cách nói lượt này, 2–6 chữ, ví dụ "hào hứng, nhanh", "trêu, cười", "chậm lại, rõ ràng"' },
          loi: { type: 'string', description: 'Đúng câu nhân vật nói (được dùng <laugh>, <chuckle>, |ừ|, |thật á?|)' },
        },
        required: ['ai', 'cach_noi', 'loi'],
        additionalProperties: false,
      },
    },
    cho_sau_luot: { type: 'integer', description: 'Đố vui: số lượt nói trước khi dừng chờ người xem bình luận đáp án; không phải đố vui thì 0' },
    cho_giay: { type: 'integer', description: 'Đố vui: số giây chờ (10–30); không phải đố vui thì 0' },
    dap_an: { type: 'array', items: { type: 'string' }, description: 'Đố vui: các cách viết đáp án đúng (ví dụ "12", "số 12"); không phải đố vui thì []' },
    ...(radio ? { bai_hat_sau_luot: { type: 'integer', description: 'Lời nhắn gửi: số lượt nói trước khi phát bài hát; tiết mục khác thì 0' } } : {}),
  };
  const req = ['tiet_muc', 'thoai', 'cho_sau_luot', 'cho_giay', 'dap_an', ...(radio ? ['bai_hat_sau_luot'] : [])];
  const chung = { type: 'object', properties: doan, required: req, additionalProperties: false };
  return {
    type: 'object',
    properties: {
      ten: { type: 'string', description: 'Tên ngắn cho kịch bản' },
      mo_dau: chung,
      doan: {
        type: 'array',
        items: { type: 'object', properties: { so: SO, ...doan, hinh: HINH }, required: ['so', ...req, 'hinh'], additionalProperties: false },
      },
      ket_thuc: chung,
    },
    required: ['ten', 'mo_dau', 'doan', 'ket_thuc'],
    additionalProperties: false,
  };
}

const loiCuaDoan = (d) => (d?.thoai || []).map((l) => l.loi || '').join(' ');

function demNheDoi(phieu) {
  const chu = [phieu.mo_dau, ...(phieu.doan || []), phieu.ket_thuc].filter(Boolean).map(loiCuaDoan).join(' ').normalize('NFC');
  return (chu.match(/(?<!\p{L})nhé(?!\p{L})/giu) || []).length;
}

/**
 * Lỗi buộc làm lại của kịch bản đội: như kiểu Mai, thêm thoại phải có đủ lượt, mở đầu phải có hai nhân vật, có ít nhất
 * một đoạn so kè hoặc phối đồ (F-45). `radio`: đoạn Lời nhắn gửi có chỗ bài hát; ít nhất một, tối đa một cho mỗi 4 món.
 */
function tichSaiDoi(phieu, spTheoSo, tenAiDs, { kiemNhe = false, radio = false } = {}) {
  const loi = [];
  const daCo = new Set();
  let giaoLuu = 0;
  let loiNhan = 0;
  const kiemThoai = (d, ten, so = 0) => {
    const ds = (d?.thoai || []).filter((l) => String(l.loi || '').trim());
    if (ds.length < 2) loi.push(`${ten}: cần ít nhất 2 lượt nói.`);
    if (d?.tiet_muc === 'do_vui' && (!d.dap_an?.length || !(d.cho_sau_luot > 0 && d.cho_sau_luot < ds.length))) {
      loi.push(`${ten}: đố vui cần "dap_an" và "cho_sau_luot" nằm giữa câu hỏi và câu đáp.`);
    }
    if (radio && d?.tiet_muc === 'loi_nhan' && !(d.bai_hat_sau_luot > 0 && d.bai_hat_sau_luot < ds.length)) {
      loi.push(`${ten}: Lời nhắn gửi cần "bai_hat_sau_luot" nằm giữa lời mời nghe bài hát và lời quay lại với hàng.`);
    }
    loi.push(...loiNoiDung(loiCuaDoan(d), ten, so));
  };
  const nvMoDau = new Set((phieu.mo_dau?.thoai || []).map((l) => l.ai));
  if (nvMoDau.size < Math.min(2, tenAiDs.length)) loi.push('Mở đầu: mỗi nhân vật phải lên tiếng tự giới thiệu là trợ lý AI.');
  kiemThoai(phieu.mo_dau, 'Mở đầu');
  for (const d of phieu.doan || []) {
    const so = Number(d.so) || 0;
    if (!so) {
      if (radio && d.tiet_muc === 'loi_nhan') loiNhan += 1;
      else giaoLuu += 1;
      kiemThoai(d, radio && d.tiet_muc === 'loi_nhan' ? 'Đoạn Lời nhắn gửi' : 'Đoạn giao lưu');
      continue;
    }
    if (!spTheoSo[so]) { loi.push(`Số ${d.so} không nằm trong danh sách sản phẩm được giao.`); continue; }
    if (daCo.has(so)) loi.push(`Sản phẩm số ${so} có hai đoạn; mỗi sản phẩm đúng một đoạn.`);
    daCo.add(so);
    if (radio && d.tiet_muc === 'loi_nhan') loi.push(`Đoạn số ${so}: Lời nhắn gửi là đoạn riêng, so = 0.`);
    kiemThoai(d, `Đoạn số ${so}`, so);
  }
  for (const so of Object.keys(spTheoSo)) if (!daCo.has(Number(so))) loi.push(`Thiếu đoạn cho sản phẩm số ${so}.`);
  const soSp = Object.keys(spTheoSo).length;
  if (!radio && soSp >= 2 && !(phieu.doan || []).some((d) => ['so_ke', 'phoi_do'].includes(d.tiet_muc))) {
    loi.push('Cần ít nhất một đoạn "so_ke" (so kè hai mẫu) hoặc "phoi_do" (gợi ý phối đồ).');
  }
  const toiDaGiaoLuu = Math.max(1, Math.ceil(soSp / 3));
  if (giaoLuu > toiDaGiaoLuu) loi.push(`Có ${giaoLuu} đoạn giao lưu; tối đa ${toiDaGiaoLuu}.`);
  if (radio) {
    const toiDa = Math.max(1, Math.ceil(soSp / 4));
    if (!loiNhan) loi.push('Chưa có đoạn Lời nhắn gửi (tiet_muc loi_nhan, so = 0) nào.');
    if (loiNhan > toiDa) loi.push(`Có ${loiNhan} đoạn Lời nhắn gửi; tối đa ${toiDa} — mỗi 4–5 món một đoạn.`);
  }
  if (kiemNhe) {
    const n = demNheDoi(phieu);
    if (n > NHE_TOI_DA) loi.push(`Dùng chữ "nhé" ${n} lần; cả kịch bản tối đa ${NHE_TOI_DA} lần. Đổi cách kết câu cho giống người thật.`);
  }
  return loi;
}

/** Lời nhắc của một đoạn đội AI: "[Tiết mục]", "Tên: (cách nói) lời", chỗ chờ, đáp án, "[Bài hát]" (Radio), "Kiểm lại". */
function loiNhacDoi(d, canhBao = [], { radio = false } = {}) {
  const ten = radio ? tietMucRadio() : TIET_MUC;
  const dong = [`[${ten[d.tiet_muc] || (radio ? ten.ban_tin : TIET_MUC.gioi_thieu)}]`];
  const thoai = (d.thoai || []).filter((l) => String(l.loi || '').trim());
  const cho = d.tiet_muc === 'do_vui' && d.cho_sau_luot > 0 && d.cho_sau_luot < thoai.length ? d.cho_sau_luot : 0;
  const baiHat = radio && d.tiet_muc === 'loi_nhan' && d.bai_hat_sau_luot > 0 && d.bai_hat_sau_luot <= thoai.length ? d.bai_hat_sau_luot : 0;
  const nhip = viTriNhip(d.nhip, thoai.length);
  thoai.forEach((l, i) => {
    dong.push(...(nhip.get(i) || []));
    if (cho && i === cho) dong.push(`[Chờ bình luận ${Math.min(60, Math.max(10, Number(d.cho_giay) || 20))} giây]`);
    if (baiHat && i === baiHat) dong.push('[Bài hát]');
    const { cachNoi: trongCau, loi } = kichBan.tachCachNoi(String(l.loi).trim());
    const cach = [...new Set([gonCachNoi(l.cach_noi), gonCachNoi(trongCau)].join(',').split(',').map((x) => x.trim()).filter(Boolean))].join(', ');
    dong.push(`${l.ai}: ${cach ? `(${cach}) ` : ''}${loi}`.trimEnd());
  });
  if (baiHat === thoai.length) dong.push('[Bài hát]');
  if (cho && d.dap_an?.length) dong.push(`Đáp án: ${d.dap_an.map((x) => String(x).replace(/[;\n]/g, ' ').trim()).filter(Boolean).join('; ')}`);
  if (canhBao.length) dong.push(`- Kiểm lại trước khi lên sóng: số ${canhBao.join(', ')} không thấy trong thẻ sản phẩm — đội AI sẽ không đọc câu có số này.`);
  return dong.join('\n').slice(0, 4000);
}

/** Luật chung cho kịch bản đội và Radio (#52, #71). */
function luatChung(shop, { ngay = true } = {}) {
  return [
    'Luật bắt buộc (Luật Trí tuệ nhân tạo, quảng cáo, bảo vệ người tiêu dùng):',
    `- mo_dau: mỗi nhân vật tự giới thiệu mình là trợ lý AI của ${shop} (một câu ngắn).`,
    '- Không nhân vật nào kể đã mặc thử, đã dùng như người thật ("em mặc rồi mát lắm" là sai); không đóng vai chủ shop hay khách mua.',
    '- Giá chép đúng thẻ; chỉ nói "giảm từ …" khi thẻ có Giá gốc; **không ghi số lượng còn** (số còn đổi liên tục; MOZA tự chen câu "vừa chốt", "vừa hết", "còn ít" bằng dữ liệu thật); không nói "sắp hết", "cuối cùng".',
    '- Không hứa giảm giá, quà, miễn ship ngoài mục Bán hàng; không bịa chất liệu, xuất xứ, công dụng ngoài thẻ; dòng "(chưa xác nhận)" không nói như sự thật; không chê hàng nơi khác. Đố vui chỉ chúc mừng, không treo thưởng.',
    ...(ngay ? [`- Hôm nay là ${homNay()}.`] : []), // KB1 (R4): khối nguồn đệm không chứa ngày — ngày đặt ở phần đổi
    'Gọi món bằng số kèm tên ("áo số 12, sơ mi linen"). Cuối mỗi đoạn sản phẩm có lời mời chốt đúng số: "chốt 12 kèm màu, size".',
  ];
}

/** Lời dặn riêng của kiểu Radio {ten_shop} (#74, F-49): hai MC trò chuyện ấm như đài phát thanh. */
function viecRadio(soSp, shop, { theoDanY = false } = {}) {
  return [
    `Kiểu kịch bản lần này: **Radio ${shop}** — dẫn như một chương trình phát thanh được yêu thích: hữu ích, gần gũi, cuốn hút. Đội trợ lý AI trên là các MC của đài: trò chuyện ấm áp, nối nhau nhịp nhàng, gọi người xem là "quý vị và các bạn" hoặc "cả nhà". Người dẫn thật chỉ thỉnh thoảng chen vào nên kịch bản không viết lời cho người dẫn. Buổi live khoảng 30–45 phút.`,
    ...(theoDanY ? [] : luatChung(shop)), // KB1: luật chung đã nằm trong khối nguồn đệm
    '- Không nói giờ hiện tại: phần mềm tự báo giờ sau nhạc hiệu và sau mỗi bài hát.',
    'Các tiết mục (tiet_muc):',
    `- mo_dau (diem_tin — Điểm tin hàng mới): vào thẳng lời chào của chương trình; mỗi nhân vật tự giới thiệu là trợ lý AI; điểm nhanh 3–4 món nổi bật nhất hôm nay (mỗi món một câu, điểm hút); cách chốt; mời quý vị bình luận lời chúc, lời nhắn gửi người thân để đội đọc lên sóng trước bài hát.`,
    `- doan: mỗi ${theoDanY ? 'món trong dàn ý' : 'sản phẩm'} đúng một đoạn (ban_tin — Bản tin sản phẩm), ${theoDanY ? 'đủ các món, đúng thứ tự dàn ý' : `đủ ${soSp} món`}; ô so ghi đúng số. Hai MC trò chuyện như đọc bản tin: điểm hút trước, rồi chất liệu, form, dịp mặc, giá, màu, size; mỗi bản tin kèm **một mẹo hữu ích** lấy từ thẻ hoặc Sổ tay (cách giặt, cách chọn size, dịp mặc); cuối đoạn mời chốt.`,
    '- Chen các đoạn không có sản phẩm (so = 0):',
    '  - loi_nhan (Lời nhắn gửi): sau mỗi 4–5 món một đoạn, cả kịch bản ít nhất một đoạn. 1–2 lượt mời: cảm ơn quý vị đã gửi lời nhắn, mời cùng nghe một bài hát; bai_hat_sau_luot = số lượt trước bài hát (phần mềm tự đọc lời chúc, giới thiệu tên bài rồi phát); sau đó 1–2 lượt quay lại với hàng. Không nêu tên bài, không bịa lời chúc.',
    `  - alo (Alo ${shop}): hộp thư — một người nêu câu khách hay hỏi (size, ship, đổi trả, thanh toán), người kia trả lời gọn **chỉ theo Sổ tay và mục Bán hàng**; Sổ tay không có thì nói shop sẽ báo trong tin nhắn. Nói "nhiều bạn hay hỏi", không bịa người hỏi.`,
    '  - phoi_do (Góc phối đồ): gợi ý phối giữa các món đang bán (theo mục "Phối cùng" hoặc hợp dịp mặc), nhắc số từng món.',
    '  - do_vui: đố một câu về món vừa giới thiệu (đáp án là số sản phẩm, màu hoặc vài chữ); cho_sau_luot, cho_giay 15–25, dap_an các cách viết.',
    '  alo, phoi_do, do_vui cộng lại tối đa 1 đoạn cho mỗi 3 món.',
    '- ket_thuc (diem_lai — Điểm lại): tóm vài món nổi bật, nhắc cách chốt, nhắc ai đã chốt mở tin nhắn của shop; **không chào tạm biệt** — chương trình còn tiếp.',
    'Giọng phát thanh:',
    '- Mỗi đoạn 30–70 giây, 4–10 lượt; mỗi lượt 1–2 câu ngắn, tối đa 2 con số; cach_noi đổi theo nội dung.',
    LUAT_HINH,
    `- Có tung có hứng, thỉnh thoảng câu đùa duyên <chuckle>, tiếng chen |ừ|, |đúng rồi|. Cả kịch bản dùng "nhé" tối đa ${NHE_TOI_DA} lần.`,
    '- "loi" chỉ gồm đúng câu nhân vật nói ra loa: không chỉ dẫn sân khấu, không nhắc nhạc, không ghi chú.',
    '- bai_hat_sau_luot: chỉ đoạn loi_nhan có (> 0); đoạn khác ghi 0. cho_sau_luot, cho_giay: chỉ đố vui; đoạn khác ghi 0, dap_an [].',
  ];
}

function viecDoi(soSp, shop, { theoDanY = false } = {}) {
  return [
    'Kiểu kịch bản lần này: **Đội AI dẫn** — cả buổi do đội trợ lý AI trên dẫn như một talk show bán hàng vui, cuốn hút: người hỏi, người đáp, tung hứng, trêu nhau. Người dẫn thật chỉ thỉnh thoảng chen vào nên kịch bản không viết lời cho người dẫn. Buổi live khoảng 30–45 phút.',
    ...(theoDanY ? [] : luatChung(shop)),
    'Làm cho talk show cuốn hút:',
    '- Vai do bạn chia và đổi qua các đoạn: có người hỏi đúng câu khách hay thắc mắc (mặc size gì, vải có nóng không, có co giãn không, giặt máy được không, phối với gì), có người đáp gọn đúng thẻ; có người pha trò. Gọi người xem là "cả nhà".',
    '- Mỗi đoạn một tiết mục (tiet_muc), đổi luân phiên: hoi_dap, so_ke (hai người mỗi người "bênh" một mẫu rồi chốt: chọn theo dáng người, dịp mặc), phoi_do (gợi ý phối giữa các món đang bán), gioi_thieu, ban_tin. Hai đoạn liền nhau không cùng tiết mục. Cả kịch bản có ít nhất một đoạn so_ke hoặc phoi_do.',
    '- Sau mỗi 3–4 món chèn một đoạn giao lưu (so = 0): giai_dap (size, ship, đổi trả — chỉ theo Sổ tay và mục Bán hàng) hoặc do_vui (đáp án là số sản phẩm, màu hoặc vài chữ; cho_sau_luot, cho_giay 15–25, dap_an). Tối đa 1 đoạn giao lưu cho mỗi 3 món.',
    '- mo_dau (ban_tin): vào thẳng câu chào; món hot nhất hôm nay; hôm nay có những món nào; cách chốt.',
    '- "loi" chỉ gồm đúng câu nhân vật nói ra loa: không chỉ dẫn sân khấu, không ghi chú; cảm xúc ghi ở "cach_noi".',
    '- ket_thuc (chot_vong): tóm vài món nổi bật, nhắc cách chốt, nhắc mở tin nhắn của shop; **không chào tạm biệt** — buổi live còn tiếp.',
    '- Mỗi đoạn 30–70 giây, 4–10 lượt; mỗi lượt 1–2 câu ngắn, tối đa 2 con số.',
    LUAT_HINH,
    `- **Đoạn nào cũng có ít nhất một chỗ vui**: trêu nhẹ, câu đùa duyên, kèm <laugh> hoặc <chuckle>, |ừ|, |thật á?|. Cả kịch bản dùng "nhé" tối đa ${NHE_TOI_DA} lần; không câu nào cũng "ạ" hay "nha".`,
    theoDanY ? '- doan: mỗi món trong dàn ý đúng một đoạn, đủ các món, đúng thứ tự dàn ý; ô so ghi đúng số sản phẩm. Đoạn chèn (so = 0) đặt đúng chỗ dàn ý ghi.'
      : `- doan: mỗi sản phẩm đúng một đoạn, đủ ${soSp} món; ô so ghi đúng số sản phẩm. Xếp món hấp dẫn trước.`,
  ];
}

async function soanKichBanDoi({ nhaCungCap, radio = false } = {}) {
  const doiAi = require('../../nghiep-vu/doi-ai');
  const ds = dsSanPham();
  if (!ds.length) return KHONG_CO_SP;
  const shop = tenShop();
  const nv = doiAi.nhanVat();
  const tenNv = nv.map((n) => n.ten);
  const spTheoSo = Object.fromEntries(ds.map((s) => [s.so, s]));
  const soTayDs = soTay.danhSachMuc().filter((m) => m.noi_dung.trim()).slice(0, 8);
  const gioi = (n) => (n.gioi === 'nam' ? 'nam' : n.gioi === 'nu' ? 'nữ' : 'chưa rõ nam hay nữ');
  const tinDau = [
    `## Các sản phẩm Đang bán (${ds.length}) — thẻ sản phẩm`,
    ...ds.map((s) => `### ${theKhongTon(s)}`),
    dongCaiDat().length ? `## Bán hàng\n${dongCaiDat().join('\n')}` : '',
    soTayDs.length ? `## Sổ tay ${shop} (dùng cho tiết mục giải đáp, Alo)` : '',
    ...soTayDs.map((m) => `### ${m.tieu_de}\n${m.noi_dung.trim()}`),
    '',
    '## Đội trợ lý AI dẫn live',
    ...nv.map((n, i) => `- ${n.ten} (${gioi(n)}${i === 0 ? ', trợ lý AI chính' : ''})${n.net ? `: ${n.net}` : ''}`),
    '',
    '## Việc của bạn',
    ...(radio ? viecRadio(ds.length, shop) : viecDoi(ds.length, shop)),
  ].filter((x) => x !== '').join('\n');

  let lanKiem = 0;
  const kq = await chayAgent({
    agentId: 'soan_kich_ban',
    kichHoat: `Soạn kịch bản ${radio ? `Radio ${shop}` : 'Đội AI dẫn'} từ ${ds.length} sản phẩm Đang bán`,
    tinDau,
    luocDo: luocDoDoi(tenNv, { radio }),
    kiemPhieuThem: (p) => { lanKiem += 1; return tichSaiDoi(p, spTheoSo, tenNv, { kiemNhe: lanKiem === 1, radio }); },
    nguonDaDua: { san_pham: Object.fromEntries(ds.map((s) => [s.id, s.phien_ban])) },
    ...(nhaCungCap ? { nhaCungCap } : {}),
  });
  if (!kq.ok) return kq;

  const p = kq.ketQua;
  const doan = dungDoan(p, spTheoSo, radio ? 'radio' : 'doi').map(({ san_pham_id: id, loi_nhac: loi }) => ({ san_pham_id: id, loi_nhac: loi }));
  const gioPhut = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    .format(new Date());
  const ten = `${radio ? 'Radio' : 'Đội AI'} · ${tenGon(p.ten) || 'Live bán hàng'} · ${gioPhut}`.slice(0, 100);
  return { ok: true, kichBan: kichBan.taoKichBan({ ten, doan }), runId: kq.runId, nha: kq.nha, model: kq.model };
}

/* ==================== KB1: kiểm nháp trên chữ (docs/14 mục 4.5, R5) ==================== */

/** Chữ được nói của một đoạn: bỏ dòng "Kiểm lại…", dòng "[…]" (tiết mục, chờ bình luận, bài hát), dòng "Đáp án:". */
function chuDeKiemSo(loiNhac) {
  return String(loiNhac ?? '').split('\n')
    .filter((d) => !/^\s*-?\s*kiểm\s*lại/iu.test(d) && !/^\s*\[[^\]]*\]\s*$/u.test(d) && !/^\s*đáp\s*án\s*:/iu.test(d) && !kichBan.laDongMay(d)) // R3 + TV1: dòng Hình / Nhịp không phải lời nói: dòng Hình không phải lời nói
    .join('\n');
}

/**
 * F-152 (R3): kiểm riêng dòng "Hình:" của một đoạn — không hiểu được, video món không có, ảnh màu không có, quá 2 dòng → vàng (không chặn Duyệt).
 * @returns {string[]}
 */
function kiemHinh(chu, s, ten) {
  const { tachHinh } = kichBan;
  const { docLenh, dung } = require('../../man-hinh-san-pham');
  const t = tachHinh(chu);
  const loi = t.thua.map((x) => `${ten}: tối đa ${kichBan.TOI_DA_HINH} dòng Hình mỗi đoạn — bỏ "${x.slice(0, 40)}".`);
  for (const h of t.hinh) {
    const lenh = docLenh(`chiếu ${h.cau}`, { soDangNoi: s?.so || null });
    // docLenh có món thì câu lạ cũng thành "giới thiệu" — ở đây câu phải nói rõ là giới thiệu / sản phẩm mới tính là hiểu.
    const laGioiThieu = lenh?.chieu?.mau === 'gioi_thieu' && !/gioi thieu|san pham|man hinh|the mon|^(so |mon |ao |quan |vay )?\d+$/.test(boDau(h.cau).trim());
    if (!lenh || (!lenh.chieu && !lenh.canh) || laGioiThieu) { loi.push(`${ten}: dòng "Hình: ${h.cau}" MOZA chưa hiểu — chọn: ${HINH_CHON.join(', ')}.`); continue; }
    const c = lenh.chieu;
    if (!c) continue;
    if (!c.so && c.mau !== 'danh_sach') { loi.push(`${ten}: "Hình: ${h.cau}" cần đoạn có món.`); continue; }
    if (c.mau === 'video') {
      let x = null;
      try { x = sp.layTheoSo(c.so); x = x ? sp.laySanPham(x.id) : null; } catch { x = null; }
      const ds = x?.video || [];
      if (!ds.length || (c.loai && !ds.some((v) => v.loai === c.loai))) {
        loi.push(`${ten}: món số ${c.so} chưa có ${c.loai ? `video ${(sp.LOAI_VIDEO[c.loai] || '').toLowerCase()}` : 'video'} — bỏ dòng "Hình: ${h.cau}" hoặc thêm video ở Sản phẩm.`);
      }
      continue;
    }
    try { dung(c); } catch (e) { loi.push(`${ten}: "Hình: ${h.cau}" — ${e.message}`); }
  }
  return loi;
}

/** Dòng có nhãn "Tên:" ở đầu — tên ≤ 30 ký tự, không có số, không phải dòng gạch đầu. */
const NHAN_DONG = /^\s*([\p{L}][\p{L} .'’-]{0,29})\s*:\s*\S/u;

/** Phút ước tính một đoạn thoại đội AI (đọc trọn): ~150 chữ / phút, bài hát ~3,5 phút, chờ bình luận theo số giây. */
function phutThoai(loiNhac) {
  const chu = chuDeKiemSo(loiNhac).replace(/^[^:\n]{1,30}:\s*(\([^)]*\)\s*)?/gmu, '');
  let phut = (chu.match(/\p{L}+/gu) || []).length / 150;
  if (/^\s*\[\s*bài\s+hát\s*\]\s*$/imu.test(loiNhac)) phut += 3.5;
  const cho = /\[\s*chờ\s+bình\s+luận\s*(\d{1,3})?/iu.exec(loiNhac);
  if (cho) phut += Number(cho[1] || 20) / 60;
  return phut;
}

/** Câu hối thúc khan hiếm — kho đổi tới lúc live nên kịch bản không được viết (TV1 Y5); lúc phát dùng câu `con_it` theo kho thật. */
const KHAN_HIEM = /(?<!\p{L})(sắp hết|chỉ còn|còn có \d+|cháy hàng|hết là hết)(?!\p{L})/iu;
const tuCuaCau = (s) => new Set(boDau(String(s || '')).toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 1));

/**
 * TV1 (docs/18 mục 4.5): bộ kiểm "trải nghiệm mua hàng". Khan hiếm bịa → đỏ cho mọi nháp. Phần còn lại chỉ khi nháp theo mẫu (dàn ý.mau):
 * đoạn món thiếu giới thiệu / chứng minh / cách đặt-chốt, cả bài thiếu gỡ băn khoăn, đoạn cuối thiếu cảm ơn & hẹn → đỏ;
 * hai lần mời chốt cách nhau quá 6 phút, câu mở đầu giống ≥ 70% mở đầu 3 kịch bản gần nhất → vàng.
 */
function kiemMuaHang(ds, danY, them) {
  ds.forEach((d, i) => {
    const m = KHAN_HIEM.exec(kichBan.tachHinh(d.loi_nhac).loi_nhac_sach);
    if (m) them(d.ma, 'do', `Đoạn ${i + 1}: không viết "${m[1]}" trong kịch bản (kho đổi tới lúc live) — lúc live MOZA tự nhắc khi hàng còn ít thật.`);
  });
  const mau = danY.mau ? require('../../nghiep-vu/mau-kich-ban').layMau(danY.mau) : null;
  if (!mau || !ds.length) return;
  const soMon = ds.filter((d) => d.san_pham_id).length;
  if (soMon < mau.so_mon[0] || soMon > mau.so_mon[1]) {
    them(null, 'vang', `Mẫu "${mau.ten}" hợp ${mau.so_mon[0]}–${mau.so_mon[1]} món, kịch bản có ${soMon} món — buổi sẽ lệch độ dài ${mau.phut} phút.`);
  }
  const nhipDoan = ds.map((d) => kichBan.tachHinh(d.loi_nhac).nhip);
  ds.forEach((d, i) => {
    if (!d.san_pham_id) return;
    const n = nhipDoan[i];
    const thieu = [['gioi_thieu', 'giới thiệu'], ['chung_minh', 'chứng minh']].filter(([k]) => !n.includes(k)).map(([, t]) => t);
    if (!n.includes('cach_dat') && !n.includes('chot')) thieu.push('cách đặt / chốt');
    if (thieu.length) them(d.ma, 'do', `Đoạn ${i + 1}: theo mẫu "${mau.ten}", đoạn món cần nhịp ${thieu.join(', ')} — khách chưa đủ thông tin để mua.`);
  });
  if (!nhipDoan.flat().includes('go_ban_khoan')) them(null, 'do', 'Kịch bản chưa có nhịp Gỡ băn khoăn (size, giao hàng, đổi trả) — thêm trước khi duyệt.');
  if (!nhipDoan.at(-1).includes('cam_on_hen')) them(ds.at(-1).ma, 'do', 'Đoạn cuối cần nhịp Cảm ơn & hẹn (nhắc xác nhận đơn qua Messenger, hẹn buổi sau).');
  // Ước giờ theo thời lượng nhịp cùng loại của mẫu. Một nhịp tính là "mời chốt" khi là cach_dat / chot, hoặc lời của nhịp có "chốt <số>".
  const giay = new Map(mau.nhip.map((x) => [x.loai, x.giay]));
  const nhipCoMoi = [];
  for (const d of ds) {
    for (const dong of String(d.loi_nhac || '').split('\n')) {
      const m = kichBan.DONG_NHIP.exec(dong);
      if (m) nhipCoMoi.push({ loai: m[1].toLowerCase(), moi: ['chot', 'cach_dat'].includes(m[1].toLowerCase()) });
      else if (nhipCoMoi.length && /chot\s*(so\s*)?\d/.test(boDau(dong).toLowerCase())) nhipCoMoi.at(-1).moi = true;
    }
  }
  let t = 0;
  let chotTruoc = 0;
  for (const n of nhipCoMoi) {
    if (n.moi && t - chotTruoc > 360) {
      them(null, 'vang', `Có quãng hơn 6 phút không mời chốt (khoảng phút ${Math.round(chotTruoc / 60)} → ${Math.round(t / 60)}) — khách xem giữa chừng dễ không biết cách đặt.`);
      break;
    }
    t += giay.get(n.loai) || 60;
    if (n.moi) chotTruoc = t;
  }
  // Câu mở đầu lặp lại (Y6): so tập từ với đoạn đầu 3 kịch bản gần nhất.
  const dau = tuCuaCau(kichBan.tachHinh(ds[0].loi_nhac).loi_nhac_sach);
  if (dau.size >= 5) {
    let cu = [];
    try { cu = kichBan.danhSachKichBan().slice(0, 3); } catch { cu = []; }
    for (const k of cu) {
      const b = tuCuaCau(kichBan.tachHinh(k.doan?.[0]?.loi_nhac || '').loi_nhac_sach);
      const chung = [...dau].filter((x) => b.has(x)).length;
      if (b.size >= 5 && chung / Math.max(dau.size, b.size) >= 0.6) {
        them(ds[0].ma, 'vang', `Đoạn 1 giống mở đầu kịch bản "${k.ten}" — khách xem nhiều buổi sẽ thấy lặp, đổi câu móc khác.`);
        break;
      }
    }
  }
}
/**
 * Kiểm một nháp kịch bản trên CHỮ của từng đoạn (sau mọi thay đổi, cả khi người sửa tay). Đỏ = chưa duyệt được; vàng = kiểm lại.
 * Đủ món theo DÀN Ý đã chốt (M4), không theo cả kho. Không lưu kết quả — tính lại mỗi lần đọc.
 * @param {{dan_y?:object, doan?:object[]}} nhap
 * @returns {{doan:Object<string,{muc:'do'|'vang', chu:string}[]>, chung:{muc:'do'|'vang', chu:string}[], so_do:number, so_vang:number, phut_uoc:number|null}}
 */
function kiemNhap(nhap) {
  const doiAi = require('../../nghiep-vu/doi-ai');
  const danY = nhap?.dan_y || {};
  const kieu = ['doi', 'radio'].includes(danY.kieu) ? danY.kieu : 'mai';
  const ds = Array.isArray(nhap?.doan) ? nhap.doan : [];
  const kq = { doan: {}, chung: [], so_do: 0, so_vang: 0, phut_uoc: null };
  const them = (ma, muc, chu) => {
    (ma ? (kq.doan[ma] ||= []) : kq.chung).push({ muc, chu });
    kq[muc === 'do' ? 'so_do' : 'so_vang'] += 1;
  };
  if (!ds.length) them(null, 'do', 'Nháp chưa có đoạn nào.');

  const doi = kieu !== 'mai';
  const tenNv = doi ? doiAi.tenNhanVat() : [];
  const tenDuoc = new Set([...tenNv, 'Người dẫn', 'Nguoi dan'].map((t) => boDau(t)));
  // Số được phép thêm (không phải giá): số các món trong nháp, số món, độ dài buổi theo dàn ý.
  const soMon = ds.filter((d) => d.san_pham_id).length;
  const daCo = new Map();
  const soThem = new Set([String(soMon), String(danY.phut || ''), ...(danY.mon || []).map((m) => String(m.so))]);
  let chen = 0;
  let loiNhan = 0;
  let phut = 0;

  ds.forEach((d, i) => {
    const ten = `Đoạn ${i + 1}`;
    const chu = String(d.loi_nhac ?? '');
    let s = null;
    if (d.san_pham_id) {
      try { s = sp.laySanPham(d.san_pham_id); } catch { them(d.ma, 'do', `${ten}: sản phẩm của đoạn này đã bị xóa — bỏ đoạn.`); return; }
      daCo.set(s.so, (daCo.get(s.so) || 0) + 1);
      if (s.trang_thai !== 'dang_ban') them(d.ma, 'do', `${ten}: ${sp.tenDayDu(s)} không còn Đang bán — bỏ đoạn hoặc chuyển món sang Đang bán.`);
    } else if (!chu.trim()) {
      them(d.ma, 'do', `${ten}: đoạn trống — ghi lời hoặc bỏ đoạn.`);
      return;
    }
    if (!s && d.loai !== 'mo_dau' && d.loai !== 'ket_thuc') {
      const t = doi ? doiAi.tachThoai(chu, tenNv) : null;
      if (t && (t.baiHat || boDau(t.tietMuc) === 'loi nhan gui')) loiNhan += 1;
      else chen += 1;
    }
    if (doi) phut += phutThoai(chu);

    if (s && !chu.trim()) {
      // Khung "Tạo nhanh" / "Kịch bản trống": người dẫn tự nói theo thẻ — không chặn, chỉ nhắc.
      them(d.ma, 'vang', `${ten}: chưa có lời — người dẫn tự nói theo thẻ sản phẩm.`);
      return;
    }
    // R3: lời kiểm trên chữ được NÓI (dòng "Hình: video mặc thử" không phải kể đã mặc thử); dòng Hình kiểm riêng → vàng.
    for (const x of loiNoiDung(kichBan.tachHinh(chu).loi_nhac_sach, ten, s?.so || 0)) them(d.ma, 'do', x);
    for (const x of kiemHinh(chu, s, ten)) them(d.ma, 'vang', x);

    if (doi) {
      let coLuot = false;
      for (const dong of chu.split('\n')) {
        const m = NHAN_DONG.exec(dong);
        if (!m || /^\s*-/.test(dong) || /^(đáp án|kiểm lại)$/iu.test(m[1].trim()) || kichBan.laDongMay(dong)) continue; // R3 + TV1 Nhịp
        if (tenDuoc.has(boDau(m[1].trim()))) { if (boDau(m[1].trim()) !== 'nguoi dan') coLuot = true; continue; }
        them(d.ma, 'do', `${ten}: "${m[1].trim()}" không phải nhân vật của Đội AI (${tenNv.join(', ')}) — sửa tên, nếu không lời này sẽ bị nối vào lượt trước.`);
      }
      if (!coLuot) them(d.ma, 'do', `${ten}: chưa có lượt nói nào dạng "Tên: lời" của Đội AI.`);
    }

    // Số lạ: đoạn món so với thẻ của nó (và các món được nhắc), đoạn chung so với mọi thẻ được nhắc + Sổ tay + Bán hàng.
    const noi = chuDeKiemSo(chu);
    const nguon = new Set(require('../../doi-ai/phong-thu').nguonSo({ sanPhamId: s?.id || null, chu: noi }).so.split(' '));
    const la = [...new Set(cacSo(noi).filter((x) => !nguon.has(x) && !soThem.has(x) && !(s && x === String(s.so))))];
    if (la.length) them(d.ma, 'vang', `${ten}: số ${la.join(', ')} không thấy trong thẻ sản phẩm / Sổ tay — kiểm lại trước khi nói.`);
  });

  kiemMuaHang(ds, danY, them);
  for (const m of danY.mon || []) if (!daCo.get(Number(m.so))) them(null, 'do', `Món số ${m.so} có trong dàn ý nhưng chưa có đoạn.`);
  for (const [so, n] of daCo) if (n > 1) them(null, 'do', `Món số ${so} có ${n} đoạn; mỗi món đúng một đoạn.`);
  if (kieu === 'radio' && ds.length && !loiNhan) them(null, 'do', 'Kịch bản Radio cần ít nhất một đoạn Lời nhắn gửi (có chỗ [Bài hát]).');

  const nhe = (ds.map((d) => d.loi_nhac || '').join(' ').normalize('NFC').match(/(?<!\p{L})nhé(?!\p{L})/giu) || []).length;
  if (nhe > NHE_TOI_DA) them(null, 'vang', `Dùng chữ "nhé" ${nhe} lần; cả kịch bản nên tối đa ${NHE_TOI_DA} lần.`);
  const toiDaChen = doi ? Math.max(2, Math.ceil(soMon / 2)) : Math.max(1, Math.ceil(soMon / 3));
  if (chen > toiDaChen) them(null, 'vang', `Có ${chen} đoạn chèn giữa các món; nên tối đa ${toiDaChen} — nghỉ ngắn thôi.`);
  // Thời lượng chỉ ước được khi thoại đọc trọn (Đội AI, Radio); kiểu Mai người dẫn tự nói theo ý nên không ước.
  if (doi && ds.length) {
    kq.phut_uoc = Math.round(phut);
    if (danY.phut > 0 && Math.abs(phut - danY.phut) / danY.phut > 0.25) {
      them(null, 'vang', `Thoại đọc hết khoảng ${kq.phut_uoc} phút, dàn ý ghi ${danY.phut} phút — lệch hơn 25%.`);
    }
  }
  return kq;
}

module.exports = {
  viecMai, dungDoan, vietMotDoan, dongHinh, themNhipLuocDo, viTriNhip, NHIP, kiemHinh, HINH_CHON, kiemNhap, luatChung, viecDoi, viecRadio, theKhongTon, loiNhac, homNay, tenGon,
  soanKichBan, tichSai, soLa, cacSo, demNhe, LUOC_DO, NHE_TOI_DA, coMoiChot, loiNoiDung,
  soanKichBanDoi, tichSaiDoi, loiNhacDoi, luocDoDoi, demNheDoi, TIET_MUC, TIET_MUC_RADIO, tietMucRadio,
};
