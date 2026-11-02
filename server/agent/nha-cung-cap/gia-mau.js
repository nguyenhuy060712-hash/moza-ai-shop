'use strict';

/**
 * AI giả "đáp án mẫu" cho bản xem thử chạy với cờ `--ai-gia` (SPEC.md #93, #94; docs/07 mục 8): Claude Code tự lái bản xem thử
 * mà không tốn đồng nào. Không gọi mạng. Trả phiếu hợp lệ theo lược đồ của Agent (giá trị mặc định: chữ trống, mảng rỗng,
 * lựa chọn đầu tiên), riêng Tư vấn viên trả lời khách một câu mẫu lịch sự rồi chuyển người thật.
 */

function macDinh(ld) {
  if (!ld || typeof ld !== 'object') return null;
  if (Array.isArray(ld.anyOf)) return macDinh(ld.anyOf[0]);
  if (ld.enum) return ld.enum[0];
  const k = [].concat(ld.type || [])[0];
  if (k === 'object') {
    const o = {};
    for (const [ten, x] of Object.entries(ld.properties || {})) o[ten] = macDinh(x);
    return o;
  }
  if (k === 'array') return [];
  if (k === 'string') return '';
  if (k === 'integer' || k === 'number') return 0;
  if (k === 'boolean') return false;
  if (k === 'null') return null;
  return null;
}

const CAU_TU_VAN = 'Dạ shop nhận được tin rồi ạ. (Bản xem thử đang dùng AI giả — nhân viên shop sẽ trả lời mình.)';
const CAU_COHOST = 'Dạ mẫu này mặc thoải mái, cả nhà ưng thì bình luận chốt kèm màu và size nha (câu mẫu của AI giả).';

/* KB1 (docs/14 mục 4.7): đáp án mẫu cho "Soạn kịch bản cùng Mai" — đọc việc, dàn ý, đoạn từ phần đổi của yêu cầu. */

const enumAi = (ld) => ld?.properties?.thoai?.items?.properties?.ai?.enum || null;

function luotDoi(ten, loi) {
  const [a, b] = [ten[0], ten[1] || ten[0]];
  return [{ ai: a, cach_noi: 'vui, tươi', loi: loi[0] }, { ai: b, cach_noi: 'hào hứng', loi: loi[1] }];
}

function doanDoiMau(ten, tietMuc, loi, radio, them = {}) {
  return { tiet_muc: tietMuc, thoai: luotDoi(ten, loi), cho_sau_luot: 0, cho_giay: 0, dap_an: [], ...(radio ? { bai_hat_sau_luot: 0 } : {}), ...them };
}

// F-152: dòng Hình mẫu (chỉ những hình món nào cũng có — không bịa video).
const HINH_MAU = (i) => (i % 2 ? ['bảng size'] : ['chi tiết', '(sau 30 giây) cận cảnh']);

function phieuSoanGoc(chu, luocDo) {
  const viec = (/## Việc lượt này: (\w+)/.exec(chu) || [])[1] || 'ban_y';
  let danY = {};
  try { danY = JSON.parse((/^Dàn ý \(JSON\): (.*)$/m.exec(chu) || [])[1] || '{}'); } catch { /* dàn ý hỏng thì để trống */ }
  const kq = { viec, ban_y: null, viet: null, sua: null };
  if (viec === 'ban_y') {
    const cau = (/Chủ shop vừa nói: "([\s\S]*?)"\. Trả lời/.exec(chu) || [])[1] || '';
    const dy = { kieu: 'mai', phut: 40, khach: '', giong: 'mc_vua', moc_cau: '', mon: [], chen: [], mong_muon: [], ...danY };
    const c = cau.toLowerCase();
    for (const m of c.matchAll(/bỏ (?:món |số |mẫu )?(?:số )?(\d+)/g)) dy.mon = dy.mon.filter((x) => x.so !== Number(m[1]));
    const phut = /(\d{2,3}) phút/.exec(c);
    if (phut) dy.phut = Number(phut[1]);
    if (/đội ai/.test(c)) dy.kieu = 'doi';
    else if (/radio/.test(c)) dy.kieu = 'radio';
    else if (/mai cùng dẫn/.test(c)) dy.kieu = 'mai';
    if (/văn phòng/.test(c)) dy.khach = 'dân văn phòng';
    if (cau && !/^\d+ phút$/.test(c.trim())) dy.mong_muon = [...dy.mong_muon, cau.slice(0, 80)];
    if (!dy.moc_cau && dy.mon[0]) dy.moc_cau = `Mở màn bằng mẫu số ${dy.mon[0].so}.`;
    kq.ban_y = {
      tra_loi: cau ? `Dạ, em đã cập nhật dàn ý theo ý anh/chị (AI giả của bản xem thử).`
        : `Hôm nay shop có ${dy.mon.length} mẫu Đang bán. Em đề xuất buổi ${dy.phut} phút, Mai cùng dẫn, mở màn bằng mẫu số ${dy.mon[0]?.so ?? ''} (AI giả của bản xem thử).`,
      cau_hoi: ['Anh/chị muốn buổi này dài bao lâu?'],
      nut_nhanh: ['30 phút', '45 phút', 'Mai cùng dẫn', 'Đội AI dẫn'],
      dan_y: dy,
      san_sang_viet: !!cau,
    };
    return kq;
  }
  const kieu = ['doi', 'radio'].includes(danY.kieu) ? danY.kieu : 'mai';
  const radio = kieu === 'radio';
  if (viec === 'viet') {
    const mon = (danY.mon || []).map((m) => m.so);
    const chen = new Map((danY.chen || []).map((c) => [c.sau_so, c.loai]));
    if (kieu === 'mai') {
      const doan = [];
      mon.forEach((so, i) => {
        doan.push({ so, nguoi_dan: [`Tới mẫu số ${so} nè cả nhà, mẫu này mặc lên gọn gàng lắm.`, `Ưng thì chốt ${so} kèm màu, size nha.`],
          mai: `Mẫu số ${so} đây ạ, cả nhà xem kỹ nha.`, cach_noi: i % 2 ? 'hào hứng' : 'chậm lại, rõ ràng', hinh: HINH_MAU(i) });
        if (chen.has(so)) doan.push({ so: 0, nguoi_dan: ['Chào các bạn mới vào live, nhớ bình luận chốt kèm số món, màu, size.'], mai: 'Em tóm nhanh mấy món vừa rồi nè.', cach_noi: 'vui', hinh: [] });
      });
      kq.viet = {
        ten: 'Nháp AI giả',
        mo_dau: { nguoi_dan: ['Chào cả nhà, hôm nay shop lên nhiều mẫu đẹp lắm.', 'Ưng mẫu nào cứ bình luận chốt kèm số, màu, size.'], mai: 'Em là Mai, trợ lý AI của shop, hôm nay cùng dẫn với chị.', cach_noi: 'vui, tươi' },
        doan,
        ket_thuc: { nguoi_dan: ['Cảm ơn cả nhà đã xem live.', 'Ai đã chốt thì mở tin nhắn của shop để xác nhận đơn.'], mai: 'Em chào cả nhà, hẹn gặp lại buổi sau.', cach_noi: 'ấm áp' },
      };
      return kq;
    }
    const ten = enumAi(luocDo.properties.viet?.anyOf?.[0]?.properties?.mo_dau) || ['Mai'];
    const doan = [];
    mon.forEach((so, i) => {
      doan.push({ so, ...doanDoiMau(ten, radio ? 'ban_tin' : (i === 0 ? 'phoi_do' : 'gioi_thieu'),
        [`Tới mẫu số ${so} rồi cả nhà ơi, mẫu này mặc lên gọn gàng lắm.`, `Ưng thì chốt ${so} kèm màu, size nha.`], radio), hinh: HINH_MAU(i) });
      const loai = chen.get(so);
      if (radio && i === 0) {
        doan.push({ so: 0, tiet_muc: 'loi_nhan', thoai: [...luotDoi(ten, ['Cảm ơn quý vị đã gửi lời nhắn cho chương trình.', 'Mời cả nhà cùng nghe một bài hát.']), { ai: ten[0], cach_noi: 'ấm', loi: 'Quay lại với hàng của shop nào.' }],
          cho_sau_luot: 0, cho_giay: 0, dap_an: [], bai_hat_sau_luot: 2, hinh: [] });
      } else if (loai) {
        doan.push({ so: 0, ...doanDoiMau(ten, radio ? 'alo' : 'giai_dap', ['Nhiều bạn hay hỏi chọn size thế nào đó.', 'Cả nhà nhắn tin cho shop, shop tư vấn size kỹ luôn.'], radio), hinh: [] });
      }
    });
    kq.viet = {
      ten: 'Nháp AI giả',
      mo_dau: doanDoiMau(ten, radio ? 'diem_tin' : 'ban_tin', [`Chào cả nhà, em là ${ten[0]}, trợ lý AI của shop.`, `Còn em là ${ten[1] || ten[0]}, cũng là trợ lý AI của shop.`], radio),
      doan,
      ket_thuc: doanDoiMau(ten, radio ? 'diem_lai' : 'chot_vong', ['Cả nhà ưng món nào cứ bình luận chốt kèm số món.', 'Ai đã chốt thì mở tin nhắn của shop để xác nhận đơn.'], radio),
    };
    return kq;
  }
  // sua: "đoạn N …" → viết lại đoạn N; "đổi chỗ đoạn a và b" → thứ tự mới; "thêm món N"; đổi kiểu → quay lại bàn dàn ý.
  const cau = ((/Chủ shop muốn sửa bản nháp: "([\s\S]*?)"\. CHỈ/.exec(chu) || [])[1] || '').toLowerCase();
  const doan = [...chu.matchAll(/^### \[(d[0-9a-f]{6})\] Đoạn (\d+)(?: · món số (\d+))?/gm)].map((m) => ({ ma: m[1], i: Number(m[2]), so: Number(m[3]) || 0 }));
  const sua = { tra_loi: '', thay: [], them: [], bo: [], thu_tu: [], ban_lai_dan_y: false };
  kq.sua = sua;
  if (/radio|đội ai|đổi kiểu|viết lại cả bài/.test(cau)) {
    sua.ban_lai_dan_y = true;
    sua.tra_loi = 'Việc này đổi cả hướng bài — mình quay lại bàn dàn ý trước nha (AI giả).';
    return kq;
  }
  const ten = enumAi(luocDo.properties.sua?.anyOf?.[0]?.properties?.thay?.items) || ['Mai'];
  const doi = /đổi chỗ (?:đoạn )?(\d+) và (\d+)/.exec(cau);
  if (doi) {
    const thuTu = doan.map((d) => d.ma);
    const [a, b] = [Number(doi[1]) - 1, Number(doi[2]) - 1];
    if (thuTu[a] && thuTu[b]) [thuTu[a], thuTu[b]] = [thuTu[b], thuTu[a]];
    sua.thu_tu = thuTu;
    sua.tra_loi = `Em đã đổi chỗ đoạn ${doi[1]} và đoạn ${doi[2]} (AI giả).`;
    return kq;
  }
  const them = /thêm (?:món |mẫu )(?:số )?(\d+)/.exec(cau);
  if (them) {
    const so = Number(them[1]);
    const sau = [...doan].reverse().find((d) => d.so) || doan[0];
    sua.them.push(kieu === 'mai'
      ? { sau_ma: sau?.ma || '', so, nguoi_dan: [`Thêm mẫu số ${so} cho cả nhà nè.`, `Ưng thì chốt ${so} kèm màu, size nha.`], mai: `Mẫu số ${so} mới thêm đây ạ.`, cach_noi: 'hào hứng', hinh: [] }
      : { sau_ma: sau?.ma || '', so, ...doanDoiMau(ten, radio ? 'ban_tin' : 'gioi_thieu', [`Thêm mẫu số ${so} cho cả nhà nè.`, `Ưng thì chốt ${so} kèm màu, size nha.`], radio), hinh: [] });
    sua.tra_loi = `Em đã thêm mẫu số ${so} (AI giả).`;
    return kq;
  }
  const n = Number((/đoạn (\d+)/.exec(cau) || [])[1]);
  const d = doan.find((x) => x.i === n);
  if (!d) {
    sua.tra_loi = 'Em chưa rõ đoạn nào — anh/chị nói kiểu "đoạn 3 vui hơn" nha (AI giả).';
    return kq;
  }
  const chot = d.so ? ` Ưng thì chốt ${d.so} kèm màu, size nha.` : '';
  sua.thay.push(kieu === 'mai'
    ? { ma: d.ma, nguoi_dan: [`Đoạn này nói vui hơn hẳn nè cả nhà!${chot}`], mai: 'Cả nhà ơi, đoạn này em nói vui hơn nè!', cach_noi: 'vui, tươi', hinh: [] }
    : { ma: d.ma, ...doanDoiMau(ten, radio ? (d.i === 1 ? 'diem_tin' : 'ban_tin') : 'gioi_thieu', ['Đoạn này nói vui hơn hẳn nè cả nhà!', `Cả nhà xem kỹ nha.${chot}`], radio), hinh: [] });
  sua.tra_loi = `Em đã viết lại đoạn ${n} cho vui hơn (AI giả).`;
  return kq;
}


/**
 * TV1: nháp có mẫu (lược đồ có ô nhip) — gắn nhịp mẫu cho từng đoạn để bản xem thử thấy dòng "Nhịp:"; sửa đoạn trả nhip [] (máy giữ nhịp cũ).
 */
function phieuSoanCungMai(chu, luocDo) {
  const kq = phieuSoanGoc(chu, luocDo);
  if (kq.ban_y) delete kq.ban_y.dan_y.mau; // ô mau do máy giữ, không có trong lược đồ dàn ý
  const coNhip = (o) => Boolean(o?.anyOf?.[0]?.properties?.doan?.items?.properties?.nhip || o?.anyOf?.[0]?.properties?.thay?.items?.properties?.nhip);
  if (kq.viet && coNhip(luocDo.properties.viet)) {
    kq.viet.mo_dau.nhip = [{ loai: 'moc', tu_cau: 1 }, { loai: 'hom_nay_co_gi', tu_cau: 2 }];
    for (const d of kq.viet.doan) d.nhip = d.so ? [{ loai: 'gioi_thieu', tu_cau: 1 }, { loai: 'chung_minh', tu_cau: 2 }, { loai: 'chot', tu_cau: 3 }] : [{ loai: 'tuong_tac', tu_cau: 1 }];
    kq.viet.ket_thuc.nhip = [{ loai: 'go_ban_khoan', tu_cau: 1 }, { loai: 'nhac_nguoi_moi', tu_cau: 2 }, { loai: 'cam_on_hen', tu_cau: 3 }];
  }
  // TV2: phiên của lịch ngày — hẹn phiên sau bằng chỗ trống {phien_sau} (MOZA điền giờ, món khi duyệt).
  if (kq.viet && /bằng ĐÚNG chữ {phien_sau}/.test(chu)) {
    const kt = kq.viet.ket_thuc;
    if (Array.isArray(kt.nguoi_dan)) kt.nguoi_dan.push('Cả nhà nhớ quay lại {phien_sau} nha.');
    else if (Array.isArray(kt.thoai) && kt.thoai[0]) kt.thoai.push({ ...kt.thoai[0], loi: 'Cả nhà nhớ quay lại {phien_sau} nha.' });
  }
  if (kq.sua && coNhip(luocDo.properties.sua)) {
    for (const t of [...kq.sua.thay, ...kq.sua.them]) t.nhip = [];
  }
  return kq;
}
async function goi({ lichSu = [], congCu = [], luocDo = null, khiCoChu = null }) {
  const ten = new Set(congCu.map((c) => c.ten));
  const daGoi = lichSu.some((x) => x.vai === 'ai' && x.goiCongCu?.length);
  // Tư vấn viên: lượt đầu gửi một câu mẫu rồi chuyển người thật (không đoán giá, không lên đơn).
  if (!daGoi && ten.has('gui_messenger') && ten.has('chuyen_can_nguoi')) {
    return { goiCongCu: [{ id: 'gia1', ten: 'gui_messenger', thamSo: { noi_dung: CAU_TU_VAN, trich_dan: [] } },
      { id: 'gia2', ten: 'chuyen_can_nguoi', thamSo: { ly_do: 'Bản xem thử dùng AI giả: người trả lời giúp.' } }], chu: '', goc: null, tokenVao: 0, tokenRa: 0 };
  }
  // F-107: MOZA nhìn với Camera giả — ảnh kèm đáp án `_so_gia` (chỉ Camera giả có): trả đúng món, chắc cao.
  const soGia = lichSu[0]?.anh?.find((a) => a._so_gia != null)?._so_gia;
  if (luocDo?.properties?.co_mon && soGia != null) return { goiCongCu: [], chu: JSON.stringify({ co_mon: true, so: soGia, chac: 'cao' }), goc: null, tokenVao: 0, tokenRa: 0 };
  // BH11 F-115: Co-host (phiếu {cau, trich_dan}) — một câu mẫu không có số để bản xem thử thấy chạm bình luận ra câu (qua Bộ kiểm tra).
  if (luocDo?.properties?.cau && luocDo.properties.trich_dan && Object.keys(luocDo.properties).length === 2) {
    return { goiCongCu: [], chu: JSON.stringify({ cau: CAU_COHOST, trich_dan: [] }), goc: null, tokenVao: 0, tokenRa: 0 };
  }
  // BH12 F-117: nháp kịch bản buổi sau — xếp các món theo thứ tự đưa vào, số phút đầu tiên trong danh sách cho phép; chữ không có số nào ngoài số liệu.
  if (luocDo?.properties?.thu_tu && luocDo.properties.loi_mo) {
    const chu = String(lichSu[0]?.chu || '');
    const mon = [...(chu.match(/Món sẽ bán buổi sau: (.*)\./)?.[1] || '').matchAll(/số (\d+) /g)].map((m) => Number(m[1]));
    const phut = Number((chu.match(/các số phút: (\d+)/) || [])[1]) || 0;
    const phieu = { ten: 'Buổi sau (AI giả)', thu_tu: mon.map((so) => ({ so, so_phut: phut, ly_do: 'Nháp mẫu của AI giả: giữ thứ tự cũ, bạn tự sửa.' })),
      loi_mo: { viec: 'Mở đầu bằng món bán chạy nhất rồi mới giới thiệu cả buổi.', vi_sao: 'Nháp mẫu của AI giả, chưa dựa trên con số nào.' } };
    return { goiCongCu: [], chu: JSON.stringify(phieu), goc: null, tokenVao: 0, tokenRa: 0 };
  }
  // KB1 F-144: soạn kịch bản cùng Mai — bàn / viết / sửa mẫu.
  if (luocDo?.properties?.viec && luocDo.properties.ban_y && luocDo.properties.sua) {
    const p = phieuSoanCungMai(String(lichSu[0]?.chu || ''), luocDo);
    const chu = JSON.stringify(p);
    if (khiCoChu && p.viet && process.env.MOZA_AI_GIA === '1') {
      // Bản xem thử: giả "chữ chạy dần" như stream thật (mỗi đoạn ~0,15 giây) để thấy bước ② "Đang viết đoạn 6/14…".
      const moc = [...chu.matchAll(/"so":/g)].map((m) => m.index);
      for (const i of moc) { khiCoChu(chu.slice(0, i + 5)); await new Promise((ok) => setTimeout(ok, 150)); }
    }
    if (khiCoChu) khiCoChu(chu);
    return { goiCongCu: [], chu, goc: null, tokenVao: 0, tokenRa: 0 };
  }
  const phieu = macDinh(luocDo) ?? { xong: true };
  if (phieu && typeof phieu === 'object' && Object.hasOwn(phieu, 'xong')) phieu.xong = true;
  return { goiCongCu: [], chu: JSON.stringify(phieu), goc: null, tokenVao: 0, tokenRa: 0 };
}

/**
 * Decisions giả (BH11, docs/11 mục 3.3): trả lựa chọn đặt sẵn. Thứ tự: đáp án đặt bằng `datQuyetDinh` (test) → gợi ý `_dapAn` kèm
 * yêu cầu (Camera giả biết số món, miệng giả biết món Mai vừa nói — bộ thật bỏ qua ô này) → lựa chọn đầu tiên, tin cậy 0,5.
 */
let datSan = null;
function datQuyetDinh(x) { datSan = x; }

async function quyetDinh({ cauHoi = [], _dapAn = {} } = {}) {
  const san = typeof datSan === 'function' ? datSan({ cauHoi, _dapAn }) : datSan;
  const traLoi = {};
  for (const q of cauHoi) {
    const loai = q.loai || 'choice';
    const d = san?.[q.ten] ?? _dapAn[q.ten];
    if (d && typeof d === 'object') traLoi[q.ten] = { loai, ...d };
    else if (d !== undefined) traLoi[q.ten] = { loai, chon: d, tinCay: 0.95 };
    else if (loai === 'predicate') traLoi[q.ten] = { loai, chon: false, tinCay: 0.5, xacSuat: 0.5 };
    else traLoi[q.ten] = { loai, chon: q.luaChon?.[0]?.gt ?? null, tinCay: 0.5 };
  }
  return { traLoi, model: 'gpt-6-luna', tokenVao: 0, tokenRa: 0, tokenDem: 0 };
}

module.exports = { goi, macDinh, CAU_TU_VAN, CAU_COHOST, quyetDinh, datQuyetDinh };
