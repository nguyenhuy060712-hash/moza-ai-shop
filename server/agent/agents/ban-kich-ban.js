'use strict';

/**
 * "Soạn kịch bản cùng Mai" (SPEC.md F-144, docs/14 mục 4.4): một vai `soan_kich_ban`, ba việc trên một nháp.
 *  - `ban_y`  bước ①: trả lời, ≤ 2 câu hỏi, nút trả lời nhanh, dàn ý cập nhật. Lượt mở đầu: Mai tự xem món + số liệu rồi đề xuất.
 *  - `viet`   bước ②: viết cả bài theo dàn ý đã chốt (stream tiến độ "đoạn 6/14"), luật F-45 + bộ kiểm `tichSai` như cũ.
 *  - `sua`    bước ③: chỉ trả đoạn đổi; đoạn ghim chặn bằng mã (không bằng lời dặn); mã đoạn lạ bị bỏ.
 * AI không có công cụ, không ghi gì vào kho / đơn: mọi dữ liệu đưa sẵn, mã áp kết quả vào nháp. Người tự bấm nên chạy cả khi "Dừng
 * mọi thứ" / "Dừng AI" bật (`boQuaKhanCap`, F-72 — như "Nói với Mai").
 *
 * Lưu đệm câu lệnh (docs/14 C2, R4): lời dặn + KHỐI NGUỒN CỐ ĐỊNH (thẻ món Đang bán xếp theo số, không tồn kho; Bán hàng không có lịch;
 * Sổ tay; nhân vật; luật; cách viết ba kiểu) đứng đầu và giống hệt giữa các lượt; ngày, lịch live, dàn ý, đoạn, tin nhắn, việc lượt
 * này để sau. Một lược đồ chung cho cả cuộc bàn theo kiểu dẫn `{viec, ban_y|null, viet|null, sua|null}`; `prompt_cache_key = nhap:<id>`.
 */

const { chayAgent } = require('../runtime');
const sp = require('../../nghiep-vu/san-pham');
const soTay = require('../../nghiep-vu/so-tay');
const nhapKb = require('../../nghiep-vu/nhap-kich-ban');
const { tenAi, tenShop } = require('../../nghiep-vu/cai-dat');
const { LoiNghiepVu, gio } = require('../../nghiep-vu/chung');
const { dongCaiDat } = require('../kiem-tra/kiem-tra');
const skb = require('./soan-kich-ban');
const mauKb = require('../../nghiep-vu/mau-kich-ban');
const { phat } = require('../../ws');

const TIN_GUI = 12;
const GIOI_HAN = { ban_y: { so_buoc: 1, giay: 30 }, viet: { so_buoc: 2, giay: 180 }, viet_mau: { so_buoc: 2, giay: 300 }, sua: { so_buoc: 2, giay: 60 } };
// Một mức suy nghĩ cho cả cuộc bàn: đổi mức là OpenAI coi như yêu cầu mới, trượt lưu đệm (thử thật 28/10/2026: lượt viết mức "vừa" đọc đệm 0%).
// "Thấp" = đúng mức soạn kịch bản trước KB1.
const MUC = { ban_y: 'thap', viet: 'thap', sua: 'thap' };
const TEN_KIEU = { mai: 'Mai cùng dẫn', doi: 'Đội AI dẫn', radio: `Radio` };
const TEN_CHEN = { giao_luu: 'giao lưu', phoi_do: 'phối đồ', so_ke: 'so kè hai mẫu', do_vui: 'đố vui', loi_nhan: 'Lời nhắn gửi (bài hát)', alo: 'Alo hộp thư' };

// Một nháp chỉ một việc AI cùng lúc (hai cửa sổ bấm cùng lúc → báo bận).
const dangChay = new Set();

const kieuCua = (danY) => (['doi', 'radio'].includes(danY?.kieu) ? danY.kieu : 'mai');
const tenAiNgan = () => tenAi().split(' - ')[0] || 'Mai';

function dsTongGiong() {
  try { return require('../../nghiep-vu/tong-giong').danhSach(); } catch { return [{ ma: 'mc_vua', ten: 'MC vừa', chi_dan: '' }]; }
}

/** Dòng Bán hàng không có lịch live ("buổi kế …" đổi theo giờ — để ở phần đổi). */
const dongBanHang = () => dongCaiDat().filter((d) => !/^Lịch live/u.test(d));
const dongLich = () => dongCaiDat().filter((d) => /^Lịch live/u.test(d));

/* ============ Khối nguồn cố định ============ */

/**
 * Khối nguồn cố định (giống hệt giữa các lượt của một cuộc bàn — test so hai lần dựng). Không chứa giờ, số còn, dàn ý.
 * Đổi chỉ khi sản phẩm / Sổ tay / nhân vật / tên shop đổi.
 */
function khoiNguon() {
  const shop = tenShop();
  const ai = tenAiNgan();
  const ds = sp.mucLucDangBan().map((x) => sp.laySanPham(x.id)).sort((a, b) => a.so - b.so);
  const soTayDs = soTay.danhSachMuc().filter((m) => m.noi_dung.trim()).slice(0, 8);
  const nv = require('../../nghiep-vu/doi-ai').nhanVat();
  const gioi = (n) => (n.gioi === 'nam' ? 'nam' : n.gioi === 'nu' ? 'nữ' : 'chưa rõ nam hay nữ');
  const bh = dongBanHang();
  return [
    `## Các sản phẩm Đang bán (${ds.length}) — thẻ sản phẩm`,
    ...ds.map((s) => `### ${skb.theKhongTon(s)}`),
    bh.length ? `## Bán hàng\n${bh.join('\n')}` : '',
    soTayDs.length ? `## Sổ tay ${shop}` : '',
    ...soTayDs.map((m) => `### ${m.tieu_de}\n${m.noi_dung.trim()}`),
    '## Đội trợ lý AI (cho kiểu Đội AI dẫn, Radio)',
    ...nv.map((n, i) => `- ${n.ten} (${gioi(n)}${i === 0 ? ', trợ lý AI chính' : ''})${n.net ? `: ${n.net}` : ''}`),
    '## Tông giọng chọn được (ô giong của dàn ý)',
    ...dsTongGiong().map((t) => `- ${t.ma}: ${t.ten} — ${t.chi_dan || t.mo_ta || ''}`),
    '## Luật chung',
    ...skb.luatChung(shop, { ngay: false }),
    '## Cách viết — kiểu "Mai cùng dẫn" (kieu mai)',
    ...skb.viecMai(null, shop, ai, { theoDanY: true }),
    '## Cách viết — kiểu "Đội AI dẫn" (kieu doi)',
    ...skb.viecDoi(null, shop, { theoDanY: true }),
    `## Cách viết — kiểu "Radio ${shop}" (kieu radio)`,
    ...skb.viecRadio(null, shop, { theoDanY: true }),
    '## Cách bàn với chủ shop',
    `- Bạn là ${ai}, trợ lý AI của ${shop}, cùng chủ shop soạn kịch bản live: nói ngắn, tự nhiên như người thật, xưng "em". Mỗi lượt hỏi tối đa 2 câu thật cần hỏi; kèm nút trả lời nhanh để chủ shop bấm thay gõ.`,
    '- Dàn ý là "trí nhớ" của cuộc bàn: mỗi điều chủ shop dặn ghi vào mong_muon (giữ điều cũ còn đúng, bỏ điều đã đổi).',
    '- Mọi con số nói với chủ shop lấy đúng từ thẻ hoặc số liệu được đưa; không bịa.',
  ].filter((x) => x !== '').join('\n');
}

/**
 * TV1: khối mẫu đã chọn (đứng sau khối nguồn, cũng cố định suốt cuộc bàn — đổi chỉ khi đổi mẫu / đổi lĩnh vực các món). Không mẫu → ''.
 */
function khoiMau(danY) {
  if (!danY?.mau) return '';
  const linhVuc = (danY.mon || []).map((m) => mauKb.linhVucCua(sp.layTheoSo(m.so)?.danh_muc)).filter(Boolean).sort();
  return mauKb.khoiChoAi(danY.mau, linhVuc);
}

/* ============ Lược đồ chung ============ */

function luocDoDanY() {
  return {
    type: 'object',
    properties: {
      kieu: { type: 'string', enum: ['mai', 'doi', 'radio'], description: 'mai = Mai cùng dẫn; doi = Đội AI dẫn; radio = Radio của shop' },
      phut: { type: 'integer', description: 'Độ dài buổi live, phút (10–180)' },
      khach: { type: 'string', description: 'Khách hướng tới, một cụm ngắn; chưa rõ thì ""' },
      giong: { type: 'string', enum: dsTongGiong().map((t) => t.ma), description: 'Tông giọng trên sóng' },
      moc_cau: { type: 'string', description: 'Câu móc mở đầu, một câu' },
      mon: {
        type: 'array',
        description: 'Thứ tự món buổi live (chỉ món Đang bán)',
        items: {
          type: 'object',
          properties: { so: { type: 'integer' }, y: { type: 'string', description: 'Ý nhấn của món, ngắn; không có thì ""' }, phut: { type: 'integer', description: 'Số phút cho món; chưa định thì 0' } },
          required: ['so', 'y', 'phut'],
          additionalProperties: false,
        },
      },
      chen: {
        type: 'array',
        description: 'Đoạn chèn giữa các món',
        items: {
          type: 'object',
          properties: { sau_so: { type: 'integer', description: 'Chèn ngay sau món số này' }, loai: { type: 'string', enum: nhapKb.CHEN_TAT_CA }, y: { type: 'string' } },
          required: ['sau_so', 'loai', 'y'],
          additionalProperties: false,
        },
      },
      mong_muon: { type: 'array', items: { type: 'string' }, description: 'Những điều chủ shop đã dặn' },
    },
    required: ['kieu', 'phut', 'khach', 'giong', 'moc_cau', 'mon', 'chen', 'mong_muon'],
    additionalProperties: false,
  };
}

const coNull = (x) => ({ anyOf: [x, { type: 'null' }] });

/** Một đoạn sửa (thay / thêm) theo kiểu dẫn: các ô của đoạn trong phiếu viết, kèm mã. */
function phanDoan(kieu, tenNv, { coMau = false } = {}) {
  const nhip = coMau ? { nhip: skb.NHIP } : {}; // TV1 R3: sửa đoạn của nháp có mẫu cũng có ô nhip
  if (kieu === 'mai') {
    const d = skb.LUOC_DO.properties.doan.items.properties;
    return { nguoi_dan: d.nguoi_dan, mai: d.mai, cach_noi: d.cach_noi, hinh: d.hinh, ...nhip }; // F-152 R2: sửa đoạn cũng có ô hinh
  }
  const { so, ...con } = skb.luocDoDoi(tenNv, { radio: kieu === 'radio' }).properties.doan.items.properties;
  void so;
  return { ...con, ...nhip };
}

/** Lược đồ chung của cả cuộc bàn (R4a) — dựng theo kiểu dẫn đang chọn; ba việc chỉ khác ô nào khác null. TV1: `coMau` thêm ô nhip. */
function luocDoChung(kieu, tenNv, { coMau = false } = {}) {
  const goc = kieu === 'mai' ? skb.LUOC_DO : skb.luocDoDoi(tenNv, { radio: kieu === 'radio' });
  const viet = coMau ? skb.themNhipLuocDo(goc) : goc;
  const pd = phanDoan(kieu, tenNv, { coMau });
  const reqPd = Object.keys(pd);
  return {
    type: 'object',
    properties: {
      viec: { type: 'string', enum: ['ban_y', 'viet', 'sua'] },
      ban_y: coNull({
        type: 'object',
        properties: {
          tra_loi: { type: 'string', description: 'Lời Mai nói với chủ shop, 1–4 câu' },
          cau_hoi: { type: 'array', items: { type: 'string' }, description: 'Tối đa 2 câu hỏi' },
          nut_nhanh: { type: 'array', items: { type: 'string' }, description: '2–6 nút trả lời nhanh, mỗi nút ≤ 24 ký tự' },
          dan_y: luocDoDanY(),
          san_sang_viet: { type: 'boolean', description: 'Dàn ý đã đủ để viết nháp chưa' },
        },
        required: ['tra_loi', 'cau_hoi', 'nut_nhanh', 'dan_y', 'san_sang_viet'],
        additionalProperties: false,
      }),
      viet: coNull(viet),
      sua: coNull({
        type: 'object',
        properties: {
          tra_loi: { type: 'string', description: '1–2 câu: đã đổi gì' },
          thay: { type: 'array', items: { type: 'object', properties: { ma: { type: 'string' }, ...pd }, required: ['ma', ...reqPd], additionalProperties: false } },
          them: {
            type: 'array',
            items: {
              type: 'object',
              properties: { sau_ma: { type: 'string' }, so: { type: 'integer', description: 'Số món Đang bán; 0 cho đoạn chèn' }, ...pd },
              required: ['sau_ma', 'so', ...reqPd],
              additionalProperties: false,
            },
          },
          bo: { type: 'array', items: { type: 'string' }, description: 'Mã các đoạn bỏ' },
          thu_tu: { type: 'array', items: { type: 'string' }, description: 'Đổi thứ tự: ĐỦ mã mọi đoạn theo thứ tự mới; không đổi thì []' },
          ban_lai_dan_y: { type: 'boolean', description: 'true khi phải quay lại bàn dàn ý (đổi kiểu dẫn, viết lại cả bài)' },
        },
        required: ['tra_loi', 'thay', 'them', 'bo', 'thu_tu', 'ban_lai_dan_y'],
        additionalProperties: false,
      }),
    },
    required: ['viec', 'ban_y', 'viet', 'sua'],
    additionalProperties: false,
  };
}

/* ============ Phần đổi của yêu cầu ============ */

function moTaDanY(danY) {
  const giong = dsTongGiong().find((t) => t.ma === danY.giong);
  const ten = new Map(sp.mucLucDangBan().map((t) => [t.so, t.ten]));
  const mau = danY.mau ? mauKb.layMau(danY.mau) : null;
  return [
    mau ? `- Theo mẫu: ${mau.ten} (${mau.ma}) — hợp ${mau.so_mon[0]}–${mau.so_mon[1]} món, nhịp như khối "Mẫu kịch bản đã chọn".` : '',
    `- Kiểu dẫn: ${TEN_KIEU[kieuCua(danY)]} (kieu ${kieuCua(danY)}); độ dài khoảng ${danY.phut || 40} phút.`,
    danY.khach ? `- Khách hướng tới: ${danY.khach}.` : '',
    giong ? `- Tông giọng: ${giong.ten} — ${giong.chi_dan || ''}` : '',
    danY.moc_cau ? `- Móc câu mở đầu: ${danY.moc_cau}` : '',
    `- Món theo thứ tự (${(danY.mon || []).length}): ${(danY.mon || []).map((m) => `số ${m.so}${ten.get(m.so) ? ` ${ten.get(m.so)}` : ''}${m.y ? ` (nhấn: ${m.y})` : ''}${m.phut ? ` ~${m.phut} phút` : ''}`).join('; ')}.`,
    (danY.chen || []).length ? `- Chèn: ${danY.chen.map((c) => `sau số ${c.sau_so}: ${TEN_CHEN[c.loai] || c.loai}${c.y ? ` (${c.y})` : ''}`).join('; ')}.` : '',
    (danY.mong_muon || []).length ? `- Chủ shop đã dặn: ${danY.mong_muon.join('; ')}.` : '',
  ].filter(Boolean);
}

function moTaDoan(nhap) {
  return nhap.doan.map((d, i) => {
    const mon = d.san_pham ? ` · món số ${d.san_pham.so} ${d.san_pham.ten}` : d.loai === 'mo_dau' ? ' · Mở đầu' : d.loai === 'ket_thuc' ? ' · Kết' : ' · Đoạn chèn';
    if (d.ghim) return `### [${d.ma}] Đoạn ${i + 1}${mon} · ĐANG GHIM — không sửa, không bỏ`;
    return `### [${d.ma}] Đoạn ${i + 1}${mon}\n${d.loi_nhac || '(chưa có lời)'}`;
  });
}

function moTaTin(nhap) {
  return nhap.tin_nhan.filter((t) => t.vai !== 'may').slice(-TIN_GUI)
    .map((t) => `${t.vai === 'nguoi' ? 'Chủ shop' : tenAiNgan()}: ${t.chu}`);
}

/** Số liệu cho lượt mở đầu: bảng đoạn buổi thật gần nhất trong 30 ngày, món bán chạy 30 ngày — số gộp, không tên khách. */
function soLieuMoDau(bayGio = new Date()) {
  const tu = new Date(bayGio.getTime() - 30 * 86400000).toISOString();
  const dong = [];
  try {
    const p = require('../../nghiep-vu/live').danhSachPhien(20).find((x) => !x.dien_tap && x.bat_dau && x.bat_dau >= tu);
    if (p) {
      const tk = require('../../nghiep-vu/tong-ket-phien');
      const bang = tk.bangDoan(p.id);
      if (bang.du_so_lieu) dong.push(`Bảng đoạn buổi live thật gần nhất (máy đếm):`, tk.soLieuDoanChoAi(bang));
    }
  } catch { /* không có số liệu thì đề xuất theo thẻ */ }
  try {
    const ban = require('../../nghiep-vu/bao-cao').theoSanPham({ tu }).slice(0, 5);
    if (ban.length) dong.push(`Món bán chạy 30 ngày (buổi thật): ${ban.map((x) => `số ${x.so} ${x.ten}: ${x.so_chiec} chiếc`).join('; ')}.`);
  } catch { /* như trên */ }
  return dong;
}

function viecBanY(moDau, cau, danY = {}) {
  const mau = danY.mau ? mauKb.layMau(danY.mau) : null;
  return [
    '## Việc lượt này: ban_y',
    moDau && mau
      ? `Đây là lượt mở đầu, chủ shop đã chọn mẫu "${mau.ten}". Đề xuất dàn ý THEO MẪU: phut = ${mau.phut}, chọn ${mau.so_mon[0]}–${mau.so_mon[1]} món Đang bán hợp nhất với mẫu (có lý do bằng điểm hút của thẻ hoặc số liệu), móc câu đúng nhịp Móc của mẫu. Rồi hỏi chủ shop muốn chỉnh gì.`
      : moDau
      ? 'Đây là lượt mở đầu, chủ shop chưa nói gì. Tự xem món Đang bán và số liệu ở trên, mở lời bằng MỘT đề xuất cụ thể: độ dài, kiểu dẫn, món mở màn, thứ tự món, chỗ chèn — có lý do bằng con số thật nếu có số liệu (không có thì dựa vào điểm hút của thẻ). Rồi hỏi chủ shop muốn chỉnh gì.'
      : `Chủ shop vừa nói: "${cau}". Trả lời, cập nhật dàn ý đúng ý chủ shop.`,
    '- Chưa viết kịch bản ở việc này. Trả lời 1–4 câu, tối đa 2 câu hỏi, 2–6 nút trả lời nhanh (mỗi nút ≤ 24 ký tự, ví dụ "40 phút", "Đội AI dẫn", "Làm luôn").',
    '- dan_y: đủ mọi ô. mon chỉ gồm số món Đang bán, mỗi món một lần; bỏ món chủ shop không muốn. chen: Mai cùng dẫn chỉ "giao_luu"; Đội AI thêm phoi_do, so_ke, do_vui; Radio thêm loi_nhan, alo.',
    '- san_sang_viet: true khi dàn ý đã đủ để viết nháp.',
    'Ghi phiếu: viec = "ban_y", ô ban_y đầy đủ, viet = null, sua = null.',
  ];
}

function viecViet(danY, { cauDaDung = [], lich = false } = {}) {
  return [
    '## Việc lượt này: viet',
    `Viết cả kịch bản theo DÀN Ý ĐÃ CHỐT ở trên, theo "Cách viết — kiểu ${TEN_KIEU[kieuCua(danY)]}". Đúng các món của dàn ý, đúng thứ tự, đúng chỗ chèn; câu móc mở đầu và điều chủ shop dặn phải có trong bài.`,
    ...(danY.mau ? ['Theo đúng các nhịp của "Mẫu kịch bản đã chọn": mỗi đoạn ghi ô nhip đủ nhịp của đoạn (nhịp mỗi món có trong MỌI đoạn món); ô hinh lấy theo Hình gợi ý của nhịp (đổi giờ ra "(sau N giây)" tính từ đầu đoạn), chỉ dùng video món thật có. Câu chốt viết thẳng số món, không dọa hết hàng, không nói "sắp hết", "chỉ còn".'] : []),
    ...(lich ? ['Phiên này thuộc lịch live cả ngày: ở nhịp Cảm ơn & hẹn, hẹn phiên sau bằng ĐÚNG chữ {phien_sau} (ví dụ "Cả nhà nhớ quay lại {phien_sau} nha") — MOZA tự điền giờ và món, không tự ghi giờ.'] : []),
    ...(cauDaDung.length ? ['Câu đã dùng ở các phiên trước hôm nay — KHÔNG lặp lại, viết móc câu và lời chốt khác hẳn:', ...cauDaDung.map((c) => `- ${c}`)] : []),
    'Ghi phiếu: viec = "viet", ô viet đầy đủ theo lược đồ, ban_y = null, sua = null.',
  ];
}

function viecSua(cau, mau = '') {
  return [
    '## Việc lượt này: sua',
    `Chủ shop muốn sửa bản nháp: "${cau}". CHỈ trả các đoạn cần đổi:`,
    '- thay: viết lại đầy đủ đoạn được nhắc ("đoạn 3" = Đoạn 3 ở trên; "món 12" = đoạn món số 12), ma đúng mã trong ngoặc vuông; đoạn không được nhắc không đưa vào.',
    '- them: thêm đoạn sau đoạn có mã sau_ma; so = số món Đang bán, hoặc 0 cho đoạn chèn. bo: mã các đoạn bỏ.',
    '- thu_tu: chỉ khi đổi thứ tự — ĐỦ mã mọi đoạn theo thứ tự mới; không đổi thứ tự thì [].',
    '- Đoạn ĐANG GHIM: không sửa, không bỏ.',
    '- Đổi hẳn hướng (đổi kiểu dẫn, viết lại cả bài): ban_lai_dan_y = true, không đổi đoạn nào, tra_loi mời quay lại bàn dàn ý.',
    '- Giữ đủ luật và cách viết của kiểu đang dùng (lời mời chốt đúng số ở đoạn món, không ghi số còn, không kể đã mặc thử…).',
    ...(mau ? ['- Nháp theo mẫu: đoạn viết lại ghi lại ô nhip đủ nhịp của đoạn đó (như bản cũ), trừ khi chủ shop muốn bỏ nhịp.'] : []),
    'Ghi phiếu: viec = "sua", ô sua đầy đủ, ban_y = null, viet = null.',
  ];
}

function phanDoi(nhap, viecDong, { soLieu = [] } = {}) {
  const lich = dongLich();
  return [
    `Hôm nay là ${skb.homNay()}.${lich.length ? ` ${lich.join(' ')}` : ''}`,
    ...(soLieu.length ? ['## Số liệu', ...soLieu] : []),
    '## Dàn ý hiện tại',
    ...moTaDanY(nhap.dan_y),
    `Dàn ý (JSON): ${JSON.stringify(nhap.dan_y)}`,
    ...(nhap.buoc !== 'ban_y' && nhap.doan.length ? ['## Bản nháp hiện tại — mỗi đoạn một mã', ...moTaDoan(nhap)] : []),
    ...(moTaTin(nhap).length ? ['## Trò chuyện gần đây', ...moTaTin(nhap)] : []),
    '',
    ...viecDong,
  ].join('\n');
}

/* ============ Chạy một việc ============ */

async function chayViec(nhap, viec, tinDau, { kiemThem = null, khiCoChu = null, nhaCungCap = null, tinHieu = null, khoaDem = null, luuDem = null } = {}) {
  const kieu = kieuCua(nhap.dan_y);
  const mau = khoiMau(nhap.dan_y);
  const coMau = Boolean(mau);
  const tenNv = require('../../nghiep-vu/doi-ai').tenNhanVat();
  const agent = require('../../nghiep-vu/cai-dat').layAgent('soan_kich_ban');
  return chayAgent({
    agentId: 'soan_kich_ban',
    kichHoat: { ban_y: 'Soạn cùng Mai · bàn dàn ý', viet: 'Soạn cùng Mai · viết nháp', sua: 'Soạn cùng Mai · sửa' }[viec],
    phan: [khoiNguon(), ...(coMau ? [mau] : [])],
    tinDau,
    luocDo: luocDoChung(kieu, tenNv, { coMau }),
    kiemPhieuThem: (p) => {
      if (p?.viec !== viec || !p?.[viec]) return [`Phiếu phải có viec = "${viec}" và ô ${viec} khác null.`];
      return kiemThem ? kiemThem(p[viec]) : [];
    },
    gioiHan: coMau && viec === 'viet' ? GIOI_HAN.viet_mau : GIOI_HAN[viec],
    // TV1 Y3: bài theo mẫu dài hơn (nhiều nhịp mỗi món) — trần chữ trả về 16k cho việc viết.
    ...(coMau && viec === 'viet' ? { toiDaToken: 16000 } : {}),
    // R13: mức suy nghĩ từng việc truyền qua thayModel — giữ đúng model, dự phòng của Agent, không nâng model đắt.
    thayModel: { nha: agent.nha, model: agent.model, nha_du_phong: agent.nha_du_phong, model_du_phong: agent.model_du_phong, muc_suy_nghi: MUC[viec] },
    boQuaKhanCap: true,
    // TV2 Y1: nháp của lịch ngày dùng chung khóa cấp ngày `soan:<ngày>` + giữ lâu (thẻ món + mẫu giống nhau giữa các phiên).
    khoaDem: khoaDem || `nhap:${nhap.id}`,
    diemDem: true, // khối nguồn rồi khối mẫu, mỗi khối một điểm ngắt — nháp khác mẫu vẫn đọc lại khối nguồn
    ...(luuDem ? { luuDem } : {}),
    nguonDaDua: { san_pham: Object.fromEntries(sp.mucLucDangBan().map((t) => [t.id, t.phien_ban])) },
    ...(khiCoChu ? { khiCoChu } : {}),
    ...(nhaCungCap ? { nhaCungCap } : {}),
    ...(tinHieu ? { tinHieu } : {}),
  });
}

function batDau(id) {
  if (dangChay.has(id)) throw new LoiNghiepVu('DANG_LAM', 'Mai đang làm việc với nháp này — chờ xong rồi gửi tiếp.', 409);
  dangChay.add(id);
}

function kiemPhienBan(nhap, phienBan) {
  if (phienBan != null && Number(phienBan) !== nhap.phien_ban) {
    throw new LoiNghiepVu('XUNG_DOT', 'Nháp vừa đổi ở cửa sổ khác — tải lại trang rồi sửa tiếp.', 409);
  }
}

/** Câu báo trong khung trò chuyện khi "Dừng AI" đang bật (docs/14 mục 4.4). */
function dongVuotTran() {
  try { return require('../../nghiep-vu/cai-dat').dungAi().bat ? [{ vai: 'may', chu: 'Đang vượt trần chi phí — mỗi lượt vẫn tính tiền.' }] : []; } catch { return []; }
}

const loiAi = (kq) => ({ vai: 'may', run_id: kq.runId,
  chu: kq.loi?.ma === 'BI_DUNG' ? 'Đã dừng lượt này.' : `Mai chưa trả lời được (${kq.loi?.thong_diep || 'lỗi'}). Gửi lại, hoặc sửa tay.` });

function tinMai(chu, { cauHoi = [], nut = [], runId = null, them = {} } = {}) {
  return { vai: 'mai', chu: String(chu || '').trim() || '…', ...(cauHoi.length ? { cau_hoi: cauHoi } : {}), ...(nut.length ? { nut } : {}), ...(runId ? { run_id: runId } : {}), ...them };
}

/**
 * Lượt bàn ý: lượt mở đầu (`moDau`) hoặc một câu của chủ shop. Trả nháp mới.
 */
async function banY(id, { cau = '', moDau = false, phienBan = null, nhaCungCap = null, tinHieu = null } = {}) {
  batDau(id);
  try {
    const n = nhapKb.layNhap(id);
    kiemPhienBan(n, phienBan);
    const tinNguoi = moDau ? [] : [{ vai: 'nguoi', chu: cau }];
    const nhapGui = { ...n, tin_nhan: [...n.tin_nhan, ...tinNguoi] };
    const kq = await chayViec(nhapGui, 'ban_y', phanDoi(nhapGui, viecBanY(moDau, cau, n.dan_y), { soLieu: moDau ? soLieuMoDau() : [] }), { nhaCungCap, tinHieu });
    if (!kq.ok) return nhapKb.ghiNhap(id, null, { tin: [...tinNguoi, loiAi(kq)] });
    const b = kq.ketQua.ban_y;
    const nut = (b.nut_nhanh || []).map((x) => String(x).trim().slice(0, 24)).filter(Boolean).slice(0, 6);
    const cauHoi = (b.cau_hoi || []).map((x) => String(x).trim()).filter(Boolean).slice(0, 2);
    return nhapKb.ghiNhap(id, null, {
      dan_y: b.dan_y,
      tin: [...tinNguoi, ...dongVuotTran(), tinMai(b.tra_loi, { cauHoi, nut, runId: kq.runId, them: b.san_sang_viet ? { san_sang: true } : {} })],
    }, { lyDo: moDau ? 'Mai đề xuất dàn ý' : `Bàn: ${cau.slice(0, 60)}` });
  } finally {
    dangChay.delete(id);
  }
}

/**
 * Xếp đoạn theo dàn ý (R11): món đúng thứ tự dàn ý, đoạn chèn đi theo món đứng trước nó trong bài AI viết; mở đầu, kết giữ chỗ.
 */
function xepTheoDanY(doan, danY) {
  const dau = doan.filter((d) => d.loai === 'mo_dau');
  const cuoi = doan.filter((d) => d.loai === 'ket_thuc');
  const giua = doan.filter((d) => d.loai !== 'mo_dau' && d.loai !== 'ket_thuc');
  const truocMon = [];
  const nhom = new Map();
  let hienTai = null;
  for (const d of giua) {
    if (d.loai === 'mon') { hienTai = d.so; nhom.set(d.so, [d]); } else if (hienTai == null) truocMon.push(d); else nhom.get(hienTai).push(d);
  }
  const thuTu = (danY.mon || []).map((m) => m.so).filter((so) => nhom.has(so));
  const conLai = [...nhom.keys()].filter((so) => !thuTu.includes(so));
  return [...dau, ...truocMon, ...[...thuTu, ...conLai].flatMap((so) => nhom.get(so)), ...cuoi];
}

/** Bước ②: viết nháp theo dàn ý đã chốt. Tiến độ qua /ws `kich_ban.viet {nhap_id, doan, tong, lan}`. */
async function vietNhap(id, { phienBan = null, nhaCungCap = null, tinHieu = null, khoaDem = null, luuDem = null, cauDaDung = [], lich = false } = {}) {
  batDau(id);
  try {
    let n = nhapKb.layNhap(id);
    kiemPhienBan(n, phienBan);
    const kieu = kieuCua(n.dan_y);
    const tenNv = require('../../nghiep-vu/doi-ai').tenNhanVat();
    const spTheoSo = {};
    for (const m of n.dan_y.mon || []) {
      const s = sp.layTheoSo(m.so);
      if (s && s.trang_thai === 'dang_ban') spTheoSo[s.so] = sp.laySanPham(s.id);
    }
    if (!Object.keys(spTheoSo).length) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Dàn ý chưa có món Đang bán nào — thêm món rồi chốt lại.');
    n = nhapKb.ghiNhap(id, null, { buoc: 'nhap', tin: [{ vai: 'may', chu: `Mai đang viết nháp theo dàn ý (${Object.keys(spTheoSo).length} món)…` }] }, { lyDo: 'Chốt dàn ý' });
    const tong = Object.keys(spTheoSo).length + (n.dan_y.chen || []).length;
    let lanBao = 0;
    const khiCoChu = (chu, { lan = 0 } = {}) => {
      if (Date.now() - lanBao < 500) return;
      lanBao = Date.now();
      phat('kich_ban.viet', { nhap_id: id, doan: Math.min(tong, (chu.match(/"so"\s*:/g) || []).length), tong, lan });
    };
    let lanKiem = 0;
    const kq = await chayViec(n, 'viet', phanDoi(n, viecViet(n.dan_y, { cauDaDung, lich })), {
      nhaCungCap, khiCoChu, tinHieu, khoaDem, luuDem,
      kiemThem: (p) => {
        lanKiem += 1;
        return kieu === 'mai' ? skb.tichSai(p, spTheoSo, { kiemNhe: lanKiem === 1 })
          : skb.tichSaiDoi(p, spTheoSo, tenNv, { kiemNhe: lanKiem === 1, radio: kieu === 'radio' });
      },
    });
    if (!kq.ok) return nhapKb.ghiNhap(id, null, { buoc: 'ban_y', tin: [loiAi(kq)] }, { lyDo: 'Viết nháp lỗi' });
    const p = kq.ketQua.viet;
    const luc = gio();
    let doan = xepTheoDanY(skb.dungDoan(p, spTheoSo, kieu), n.dan_y)
      .map((d) => ({ ma: nhapKb.maMoi(), san_pham_id: d.san_pham_id, loai: d.loai, loi_nhac: d.loi_nhac, ghim: false, ai_doi_luc: luc, truoc: null }));
    // Quay lại ① rồi viết lại: đoạn đã ghim được giữ nếu món còn trong dàn ý (mở đầu / kết ghim thì giữ luôn).
    for (const g of n.doan.filter((d) => d.ghim)) {
      const i = doan.findIndex((d) => (g.san_pham_id ? d.san_pham_id === g.san_pham_id : d.loai === g.loai && (g.loai === 'mo_dau' || g.loai === 'ket_thuc')));
      if (i >= 0) doan[i] = { ...g, ai_doi_luc: null, truoc: null };
    }
    doan = doan.slice(0, 50);
    const ten = /^Nháp /u.test(n.ten) && skb.tenGon(p.ten) ? skb.tenGon(p.ten) : n.ten;
    const soMon = doan.filter((d) => d.loai === 'mon').length;
    return nhapKb.ghiNhap(id, null, {
      ten, doan, buoc: 'sua',
      tin: [tinMai(`Xong bản nháp ${doan.length} đoạn (${soMon} món). Đọc thử bên phải — muốn sửa đoạn nào cứ nói, ví dụ "đoạn 3 vui hơn". Đoạn đã ưng thì bấm 📌 Ghim.`, { runId: kq.runId })],
    }, { lyDo: 'Mai viết nháp', dongBo: false });
  } finally {
    dangChay.delete(id);
  }
}

/** Bước ③: một câu sửa của chủ shop → áp đúng các đoạn AI trả; đoạn ghim, mã lạ bị bỏ (mã chặn, không tin lời dặn). */
async function suaNhap(id, { cau = '', phienBan = null, nhaCungCap = null, tinHieu = null } = {}) {
  batDau(id);
  try {
    const n = nhapKb.layNhap(id);
    kiemPhienBan(n, phienBan);
    const kieu = kieuCua(n.dan_y);
    const tinNguoi = [{ vai: 'nguoi', chu: cau }];
    const nhapGui = { ...n, tin_nhan: [...n.tin_nhan, ...tinNguoi] };
    const kq = await chayViec(nhapGui, 'sua', phanDoi(nhapGui, viecSua(cau, n.dan_y.mau)), { nhaCungCap, tinHieu });
    if (!kq.ok) return nhapKb.ghiNhap(id, null, { tin: [...tinNguoi, loiAi(kq)] });
    const p = kq.ketQua.sua;
    if (p.ban_lai_dan_y) {
      return nhapKb.ghiNhap(id, null, { tin: [...tinNguoi, tinMai(p.tra_loi || 'Việc này cần bàn lại dàn ý trước.', { runId: kq.runId, them: { quay_lai_ban: true } })] });
    }
    const luc = gio();
    const bao = [];
    let doan = n.doan.map(({ san_pham: _bo, ...d }) => ({ ...d }));
    const viTri = (ma) => doan.findIndex((d) => d.ma === ma);
    const thuTuGoc = n.doan.map((d) => d.ma);
    const soDoan = (ma) => thuTuGoc.indexOf(ma) + 1;
    const spCua = (d) => { try { return d.san_pham_id ? sp.laySanPham(d.san_pham_id) : null; } catch { return null; } };
    for (const t of p.thay || []) {
      const i = viTri(t.ma);
      if (i < 0) { bao.push(`Bỏ một chỗ sửa vì mã đoạn "${t.ma}" không có trong nháp.`); continue; }
      if (doan[i].ghim) { bao.push(`Đoạn ${soDoan(t.ma)} đang ghim — bỏ ghim nếu muốn Mai sửa.`); continue; }
      let chu = skb.vietMotDoan(t, spCua(doan[i]), kieu, doan[i].loai);
      // F-152 (R2): Mai trả hinh rỗng / thiếu → GIỮ dòng Hình cũ của đoạn (người đã chọn tay không bị xóa khi sửa lời).
      if (!skb.dongHinh(t.hinh).length) {
        const cu = require('../../nghiep-vu/kich-ban').tachHinh(doan[i].loi_nhac).hinh.map((h) => h.goc);
        if (cu.length) chu = [chu, ...cu].join('\n');
      }
      // TV1 R3: Mai không trả nhịp → giữ dòng Nhịp cũ (đặt sau dòng đầu của đoạn — vị trí cũ không còn khớp câu mới).
      if (!(t.nhip || []).length) {
        const cu = require('../../nghiep-vu/kich-ban').tachHinh(doan[i].loi_nhac).nhip;
        if (cu.length) { const dong = chu.split('\n'); chu = [dong[0], ...cu.map((x) => `Nhịp: ${x}`), ...dong.slice(1)].join('\n'); }
      }
      if (chu !== doan[i].loi_nhac) doan[i] = { ...doan[i], truoc: doan[i].loi_nhac, loi_nhac: chu, ai_doi_luc: luc };
    }
    for (const ma of p.bo || []) {
      const i = viTri(ma);
      if (i < 0) continue;
      if (doan[i].ghim) { bao.push(`Đoạn ${soDoan(ma)} đang ghim — bỏ ghim nếu muốn Mai bỏ.`); continue; }
      doan.splice(i, 1);
    }
    for (const t of p.them || []) {
      const so = Number(t.so) || 0;
      let s = null;
      if (so) {
        const x = sp.layTheoSo(so);
        if (!x || x.trang_thai !== 'dang_ban') { bao.push(`Không thêm được món số ${so}: món này không Đang bán.`); continue; }
        if (doan.some((d) => d.san_pham_id === x.id)) { bao.push(`Món số ${so} đã có đoạn.`); continue; }
        s = sp.laySanPham(x.id);
      }
      const i = viTri(t.sau_ma);
      const cuoi = doan.findIndex((d) => d.loai === 'ket_thuc');
      const cho = i >= 0 ? i + 1 : (cuoi >= 0 ? cuoi : doan.length);
      doan.splice(cho, 0, { ma: nhapKb.maMoi(), san_pham_id: s?.id || null, loai: s ? 'mon' : 'chen', loi_nhac: skb.vietMotDoan(t, s, kieu, s ? 'mon' : 'chen'), ghim: false, ai_doi_luc: luc, truoc: '' });
    }
    const thuTu = (p.thu_tu || []).filter((ma, i, a) => a.indexOf(ma) === i);
    if (thuTu.length) {
      const coMa = new Set(doan.map((d) => d.ma));
      if (thuTu.length === doan.length && thuTu.every((ma) => coMa.has(ma))) doan = thuTu.map((ma) => doan.find((d) => d.ma === ma));
      else if (thuTu.some((ma) => coMa.has(ma))) bao.push('Mai trả thứ tự thiếu đoạn — giữ thứ tự cũ.');
    }
    return nhapKb.ghiNhap(id, null, {
      doan,
      tin: [...tinNguoi, tinMai([p.tra_loi, ...bao].filter(Boolean).join(' '), { runId: kq.runId })],
    }, { lyDo: `Mai sửa: ${cau.slice(0, 60)}` });
  } finally {
    dangChay.delete(id);
  }
}

/** Một tin của chủ shop: bước ① → bàn; bước ③ → sửa (bước ② đang viết thì báo chờ). */
async function noi(id, { cau, phienBan = null, nhaCungCap = null, tinHieu = null } = {}) {
  const chu = String(cau ?? '').trim().slice(0, 1000);
  if (!chu) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Gõ hoặc nói một câu trước đã.');
  const n = nhapKb.layNhap(id);
  if (n.buoc === 'ban_y') return banY(id, { cau: chu, phienBan, nhaCungCap, tinHieu });
  if (n.buoc === 'sua') return suaNhap(id, { cau: chu, phienBan, nhaCungCap, tinHieu });
  throw new LoiNghiepVu('DANG_LAM', 'Mai đang viết nháp — chờ xong rồi nói tiếp.', 409);
}

/**
 * Tạo nháp mới và chạy lượt mở đầu (`moi`), hoặc nháp từ đề xuất buổi sau (BH12 — `deXuat` là kết quả trình duyệt đã có, R8: không gọi
 * lại AI, lời mở do mã viết), hoặc nháp trống (`trong`, không AI, vào thẳng bước ③).
 */
async function taoVaMoDau({ nguon = 'moi', phienId = null, deXuat = null, mau = '', nhaCungCap = null } = {}) {
  if (!sp.mucLucDangBan().length) {
    throw new LoiNghiepVu('SP_KHONG_BAN_DUOC', 'Chưa có sản phẩm nào Đang bán. Chuyển ít nhất một sản phẩm sang Đang bán trước.');
  }
  if (nguon === 'trong') {
    const dy = nhapKb.danYMacDinh();
    return nhapKb.taoNhap({
      ten: 'Kịch bản mới', buoc: 'sua', nguon: 'trong', dan_y: { ...dy, mon: [] },
      doan: [{ loai: 'mo_dau', loi_nhac: 'Mở đầu: chào cả nhà, giới thiệu shop và cách chốt đơn.' }],
      tin_nhan: [{ vai: 'may', chu: 'Kịch bản trống: thêm đoạn và tự viết, hoặc nói với Mai "thêm món 12".', luc: gio() }],
    });
  }
  if (nguon === 'buoi_sau') {
    const thuTu = Array.isArray(deXuat?.thu_tu) ? deXuat.thu_tu : [];
    const mon = thuTu.map((x) => ({ so: Number(x.so), y: String(x.ly_do || '').slice(0, 200), phut: Number(x.so_phut) || 0 }));
    const dy = nhapKb.chuanDanY({ ...nhapKb.danYMacDinh(), mon, moc_cau: String(deXuat?.loi_mo?.viec || '').slice(0, 300) });
    const ten = String(deXuat?.ten || 'Buổi sau').slice(0, 60);
    const loiMo = [
      `Em dựng dàn ý buổi sau từ số liệu buổi vừa xong: ${dy.mon.length} món theo thứ tự bên phải${dy.mon.some((m) => m.phut) ? ', kèm số phút từng món' : ''}.`,
      deXuat?.loi_mo?.viec ? `Lời mở nên đổi: ${deXuat.loi_mo.viec}` : '',
      'Anh/chị muốn chỉnh gì thì nói, hoặc bấm "Chốt dàn ý — viết nháp".',
    ].filter(Boolean).join(' ');
    return nhapKb.taoNhap({
      ten: /^Buổi sau/iu.test(ten) ? ten : `Buổi sau · ${ten}`, buoc: 'ban_y', nguon: `buoi_sau:${phienId || ''}`, dan_y: dy,
      tin_nhan: [{ vai: 'mai', chu: loiMo, nut: ['40 phút', 'Mai cùng dẫn', 'Đội AI dẫn'], luc: gio() }],
    });
  }
  // TV1: chọn kiểu buổi ở bước 0 → nháp mang mã mẫu (dàn ý.mau), độ dài theo mẫu; Mai đề xuất dàn ý theo mẫu ở lượt mở đầu.
  const m = mau ? mauKb.layMau(mau) : null;
  if (mau && (!m || m.tat)) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Mẫu này không có hoặc đang tắt — chọn mẫu khác.');
  const n = nhapKb.taoNhap({ nguon: 'moi', buoc: 'ban_y', ...(m ? { dan_y: nhapKb.chuanDanY({ ...nhapKb.danYMacDinh(), mau: m.ma, phut: m.phut }) } : {}) });
  return banY(n.id, { moDau: true, nhaCungCap });
}

module.exports = {
  khoiNguon, luocDoChung, phanDoi, banY, vietNhap, suaNhap, noi, taoVaMoDau, xepTheoDanY, soLieuMoDau, GIOI_HAN,
};
