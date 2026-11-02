// Soạn kịch bản cùng Mai (KB1): màn hai nửa — trái trò chuyện với Mai, phải bản đang bàn (dàn ý, rồi bản nháp).
// Thanh bước ① Bàn ý → ② Viết nháp → ③ Sửa cho ưng → Duyệt. Nháp tự lưu (gửi sau 1,5 giây ngừng gõ); rời trang không hỏi gì.
// Chỉ khi bấm Duyệt (không còn lỗi đỏ) nháp mới thành kịch bản chính thức.

import { api } from '../api.js';
import { h, toast, gioPhut, dangLam, hoi } from '../ui.js';
import { veSoSanh } from '../so-sanh.js';

const BUOC = [['ban_y', 'Bàn ý'], ['nhap', 'Viết nháp'], ['sua', 'Sửa cho ưng']];
const KIEU = [['mai', 'Mai cùng dẫn'], ['doi', 'Đội AI dẫn'], ['radio', 'Radio của shop']];
const PHUT = [5, 10, 15, 20, 30, 40, 45, 60, 90]; // TV1: mẫu 5 / 15 phút (buổi ngắn nối nhau cả ngày)
const CHEN = { giao_luu: 'Giao lưu', phoi_do: 'Phối đồ', so_ke: 'So kè hai mẫu', do_vui: 'Đố vui', loi_nhan: 'Lời nhắn gửi + bài hát', alo: 'Alo hộp thư' };
const CHEN_THEO_KIEU = { mai: ['giao_luu'], doi: ['giao_luu', 'phoi_do', 'so_ke', 'do_vui'], radio: Object.keys(CHEN) };
const TEN_LOAI = { mo_dau: 'Mở đầu', ket_thuc: 'Kết', chen: 'Đoạn chèn' };
// F-152: dòng "Hình: …" — chip 🎬, bấm để chọn nhanh (không phải gõ). Câu chọn được = câu Màn hình sản phẩm hiểu (docLenh).
const DONG_HINH = /^\s*(?:🎬\s*)?h[iì]nh\s*(?:\(([^()\n]{0,30})\))?\s*:\s*(.*)$/iu;
const HINH_NHANH = ['giới thiệu', 'bảng size', 'chi tiết', 'cận cảnh', 'camera', 'cả hai', 'trình chiếu', 'video mặc thử', 'video cận chất liệu', 'video xoay 360', 'video so màu'];
// TV1 (docs/18 4.4): dòng "Nhịp: <mã>" — nhãn khung mẫu, chip màu; bấm để đổi loại nhịp (chọn, không gõ). Không đọc lên sóng.
const DONG_NHIP = /^\s*nh[iị]p\s*:\s*([a-z_]+)\s*$/iu;
const TEN_NHIP = { moc: 'Móc mở đầu', hom_nay_co_gi: 'Hôm nay có gì', gioi_thieu: 'Giới thiệu', chung_minh: 'Chứng minh', hop_voi_toi: 'Hợp với tôi không',
  go_ban_khoan: 'Gỡ băn khoăn', cach_dat: 'Cách đặt', chot: 'Chốt', nhac_nguoi_moi: 'Nhắc người mới', tuong_tac: 'Tương tác', cam_on_hen: 'Cảm ơn & hẹn' };
const TOI_DA_HINH = 4;

/** Chữ một đoạn ở chế độ xem: lời thường + chip 🎬 cho từng dòng Hình (bấm → ô chọn) + chip nhịp; đoạn có món thêm được tới 4 dòng Hình. */
function veChuDoan(d, { khoa, doiDong }) {
  const dong = String(d.loi_nhac || '').split('\n');
  const loi = dong.filter((x) => !DONG_HINH.test(x) && !DONG_NHIP.test(x)).join('\n').trim();
  const chipNhip = [];
  dong.forEach((x, k) => {
    const m = DONG_NHIP.exec(x);
    if (!m) return;
    const o = h('select', { class: 'chip-nhip', 'aria-label': 'Loại nhịp', disabled: khoa, title: 'Nhịp của mẫu — không đọc lên sóng; bấm để đổi' },
      ...Object.entries(TEN_NHIP).map(([ma, ten]) => h('option', { value: ma, selected: ma === m[1].toLowerCase() }, `⏱ ${ten}`)));
    o.addEventListener('change', () => doiDong(dong.map((y, j) => (j === k ? `Nhịp: ${o.value}` : y))));
    chipNhip.push(o);
  });
  const chon = (giaTri, khiChon, nhan) => {
    const o = h('select', { class: 'chip-hinh-chon', 'aria-label': nhan, disabled: khoa },
      h('option', { value: '' }, nhan), ...HINH_NHANH.map((x) => h('option', { value: x }, x)), giaTri !== null ? h('option', { value: '__bo' }, '✕ Bỏ dòng hình này') : '');
    o.addEventListener('change', () => { if (o.value) khiChon(o.value); });
    return o;
  };
  const chip = [];
  dong.forEach((x, k) => {
    const m = DONG_HINH.exec(x);
    if (!m) return;
    const moc = m[1] ? ` (${m[1].trim()})` : '';
    const nut = h('button', { class: 'chip-hinh', type: 'button', disabled: khoa, title: 'Hình MOZA tự chiếu khi tới đoạn này — bấm để đổi' }, `🎬 Hình${moc}: ${m[2]}`);
    nut.addEventListener('click', () => nut.replaceWith(chon(m[2], (v) => doiDong(v === '__bo' ? dong.filter((_, j) => j !== k) : dong.map((y, j) => (j === k ? `Hình${moc}: ${v}` : y))), 'Chọn hình…')));
    chip.push(nut);
  });
  if (d.san_pham_id && chip.length < TOI_DA_HINH && !khoa) chip.push(chon(null, (v) => doiDong([...dong, `Hình: ${v}`]), '🎬 + Hình'));
  return h('div', {}, chipNhip.length ? h('div', { class: 'chip-hinh-ds' }, ...chipNhip) : '',
    h('div', { class: 'soan-chu' }, loi || h('span', { class: 'muted' }, '(chưa có lời — người dẫn tự nói theo thẻ sản phẩm)')),
    chip.length ? h('div', { class: 'chip-hinh-ds' }, ...chip) : '');
}

let st = null;

/** Rời màn: gửi ngay phần đang chờ lưu (không mất chữ vừa gõ). */
export function roiSoan() {
  if (!st) return;
  if (st.hen) { clearTimeout(st.hen); st.hen = null; guiLuu(); }
  if (st.nghe) window.removeEventListener('moza:ws', st.nghe);
  st = null;
}

/** Gọi API có thể hủy bằng nút Dừng (fetch kèm tín hiệu). Lỗi dịch như api.js. */
async function goiCoDung(duong, than, tinHieu) {
  let r;
  try {
    r = await fetch(`/api${duong}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(than ?? {}), signal: tinHieu });
  } catch (e) {
    if (e.name === 'AbortError') { const x = new Error('Đã dừng.'); x.ma = 'BI_DUNG'; throw x; }
    throw new Error('Phần mềm đã tắt nên trang này không gọi được. Bấm đúp CHAY PHAN MEM.bat để mở lại, rồi tải lại trang.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.loi?.thong_diep || `Có lỗi xảy ra (mã ${r.status}).`); e.ma = j.loi?.ma; throw e; }
  return j;
}

/**
 * Vẽ màn soạn cho một nháp.
 * @param {HTMLElement} khung
 * @param {string} id  mã nháp
 */
export async function veManSoan(khung, id) {
  roiSoan();
  const [{ nhap }, { san_pham: dsSp }, tong] = await Promise.all([
    api.get(`/kich-ban/nhap/${encodeURIComponent(id)}`), api.get('/san-pham?trang_thai=dang_ban'), api.get('/giong-mai/tong').catch(() => ({ danh_sach: [] })),
  ]);
  st = { n: nhap, sp: dsSp, giong: tong.danh_sach || [], cho: 'khong', tienDo: null, hen: null, choLuu: {}, suaTay: new Set(), xemDoi: new Set(),
    dk: null, coSan: null, tiengDangPhat: null, oKiem: new Map(), luuLuc: nhap.sua_luc };
  const s = st;

  const eThanh = h('div', { class: 'soan-thanh' });
  const eTin = h('div', { class: 'soan-tin', 'aria-live': 'polite' });
  const eTrangThai = h('p', { class: 'hint soan-trang-thai', role: 'status' });
  const oCau = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Gõ hoặc bấm 🎙 để nói với Mai…', 'aria-label': 'Nói với Mai' });
  const nutGui = h('button', { class: 'btn primary', type: 'button' }, 'Gửi');
  const nutDung = h('button', { class: 'btn', type: 'button', hidden: true }, 'Dừng');
  const Nhan = window.SpeechRecognition || window.webkitSpeechRecognition;
  const nutMic = Nhan ? h('button', { class: 'btn', type: 'button', title: 'Bấm rồi nói (nhận giọng của trình duyệt, không tốn tiền)' }, '🎙') : null;
  const ePhai = h('section', { class: 'panel soan-phai' });

  khung.replaceChildren(eThanh, h('div', { class: 'soan-hai' },
    h('section', { class: 'panel soan-trai' }, h('header', {}, h('h2', {}, 'Trò chuyện với Mai')), eTin, eTrangThai,
      h('div', { class: 'soan-go' }, oCau, h('div', { class: 'nutbam' }, nutMic, nutGui, nutDung))),
    ePhai));

  const coNguoiNoi = () => s.n.tin_nhan.some((t) => t.vai === 'nguoi');
  const dangCho = () => s.cho !== 'khong';

  /* ---------- lưu ---------- */
  function capNhat(n) {
    if (!st || st !== s) return;
    s.n = n;
    s.luuLuc = n.sua_luc;
  }
  async function guiLuu() {
    const thay = s.choLuu;
    s.choLuu = {};
    if (!Object.keys(thay).length) return;
    try {
      capNhat((await api.put(`/kich-ban/nhap/${s.n.id}`, { phien_ban: s.n.phien_ban, ...thay })).nhap);
      veThanh();
      veKiem();
    } catch (e) {
      toast(e.message, true);
      if (e.ma === 'XUNG_DOT') taiLai();
    }
  }
  /** Lưu sau 1,5 giây ngừng gõ (`ngay` = gửi liền, ví dụ ghim, kéo thả). */
  function luu(thay, { ngay = false, veLai = false } = {}) {
    Object.assign(s.choLuu, thay);
    clearTimeout(s.hen);
    s.hen = null;
    if (ngay) return guiLuu().then(() => { if (veLai) veTatCa(); });
    s.hen = setTimeout(() => { s.hen = null; guiLuu(); }, 1500);
    return Promise.resolve();
  }
  async function taiLai() {
    capNhat((await api.get(`/kich-ban/nhap/${s.n.id}`)).nhap);
    veTatCa();
  }

  /* ---------- việc AI ---------- */
  async function lamAi(loai, duong, than) {
    if (dangCho()) return;
    if (s.hen) { clearTimeout(s.hen); s.hen = null; await guiLuu(); }
    s.cho = loai;
    s.tienDo = null;
    s.dk = new AbortController();
    veTatCa();
    try {
      capNhat((await goiCoDung(duong, { phien_ban: s.n.phien_ban, ...than }, s.dk.signal)).nhap);
    } catch (e) {
      if (e.ma !== 'BI_DUNG') toast(e.message, true);
      if (e.ma === 'XUNG_DOT' || e.ma === 'BI_DUNG') await new Promise((ok) => setTimeout(ok, 400));
      await taiLai().catch(() => {});
    } finally {
      if (st === s) { s.cho = 'khong'; s.dk = null; await taiCoSan(); veTatCa(); }
    }
  }
  const noi = (cau) => {
    const c = String(cau || '').trim();
    if (!c) return;
    oCau.value = '';
    s.n = { ...s.n, tin_nhan: [...s.n.tin_nhan, { vai: 'nguoi', chu: c, luc: new Date().toISOString() }] };
    lamAi('nghi', `/kich-ban/nhap/${s.n.id}/noi`, { cau: c });
  };
  const viet = () => lamAi('viet', `/kich-ban/nhap/${s.n.id}/viet`, {});

  nutGui.addEventListener('click', () => noi(oCau.value));
  oCau.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); noi(oCau.value); } });
  nutDung.addEventListener('click', () => s.dk?.abort());
  if (nutMic) {
    let nhan = null;
    nutMic.addEventListener('click', () => {
      if (nhan) { nhan.stop(); return; }
      nhan = new Nhan();
      nhan.lang = 'vi-VN';
      nhan.interimResults = true;
      nutMic.textContent = '⏺';
      nhan.onresult = (e) => { oCau.value = [...e.results].map((r) => r[0].transcript).join(' '); };
      nhan.onerror = (e) => toast(`Không nghe được: ${e.error}`, true);
      nhan.onend = () => { nhan = null; nutMic.textContent = '🎙'; if (oCau.value.trim()) noi(oCau.value); };
      nhan.start();
    });
  }

  // Tiến độ viết nháp ("Đang viết đoạn 6/14…") báo qua /ws.
  s.nghe = (e) => {
    const m = e.detail;
    if (m?.type !== 'kich_ban.viet' || m.nhap_id !== s.n.id) return;
    s.tienDo = m;
    veTrangThai();
    if (s.n.buoc === 'nhap' || s.cho === 'viet') vePhai();
  };
  window.addEventListener('moza:ws', s.nghe);

  /* ---------- thanh trên ---------- */
  function veThanh() {
    const n = s.n;
    const iBuoc = s.cho === 'viet' ? 1 : BUOC.findIndex(([k]) => k === n.buoc);
    const oTen = h('input', { type: 'text', value: n.ten, maxlength: 100, 'aria-label': 'Tên kịch bản', class: 'soan-ten' });
    oTen.addEventListener('input', () => { if (oTen.value.trim()) luu({ ten: oTen.value.trim() }); });
    const soDo = n.kiem?.so_do || 0;
    const nutDuyet = h('button', { class: 'btn primary', type: 'button', disabled: soDo > 0 || n.buoc !== 'sua' || dangCho(),
      title: n.buoc !== 'sua' ? 'Viết nháp xong mới duyệt được' : soDo ? 'Sửa hết lỗi đỏ rồi mới duyệt được' : 'Duyệt — đưa vào kịch bản chính thức' },
    soDo ? `Duyệt (còn ${soDo} lỗi đỏ)` : '✓ Duyệt');
    nutDuyet.addEventListener('click', duyet);
    const buoc = h('div', { class: 'buoc-thanh', 'aria-label': 'Các bước' }, BUOC.map(([k, ten], i) => {
      const quayLai = i === 0 && n.buoc === 'sua' && !dangCho();
      const the = h(quayLai ? 'button' : 'span', { class: `${i === iBuoc ? 'nay' : i < iBuoc ? 'xong' : ''}${quayLai ? ' bam-duoc' : ''}`,
        'aria-current': i === iBuoc ? 'step' : null, type: quayLai ? 'button' : null, title: quayLai ? 'Quay lại bàn dàn ý (nháp hiện tại vẫn giữ trong lịch sử)' : null },
      h('b', {}, i < iBuoc ? '✓' : String(i + 1)), ten);
      if (quayLai) the.addEventListener('click', quayLaiBan);
      return the;
    }));
    const nutBo = h('button', { class: 'btn small', type: 'button', title: 'Bỏ nháp này (kịch bản chính thức không đổi)' }, 'Bỏ nháp');
    nutBo.addEventListener('click', async () => {
      if (!(await hoi({ tieuDe: 'Bỏ nháp này?', noiDung: 'Cuộc trò chuyện và bản nháp sẽ mất. Kịch bản chính thức (nếu có) không đổi.', nhan: 'Bỏ nháp', nguyHiem: true }))) return;
      try { await api.del(`/kich-ban/nhap/${n.id}`); st = null; location.hash = '#/live/kich-ban'; } catch (e) { toast(e.message, true); }
    });
    eThanh.replaceChildren(
      h('a', { class: 'btn small', href: '#/live/kich-ban' }, '← Kịch bản'), oTen, buoc, h('span', { class: 'grow' }),
      h('span', { class: 'hint' }, `Đã tự lưu ${gioPhut(s.luuLuc)}`), nutBo, nutDuyet);
  }

  async function quayLaiBan() {
    if (!(await hoi({ tieuDe: 'Quay lại bàn dàn ý?', noiDung: 'Bản nháp hiện tại vẫn giữ trong lịch sử (Hoàn tác được). Đoạn đã ghim được giữ khi viết lại nếu món còn trong dàn ý.', nhan: 'Quay lại ①' }))) return;
    await luu({ buoc: 'ban_y' }, { ngay: true, veLai: true });
  }

  async function duyet() {
    const n = s.n;
    if (n.kiem?.so_vang && !(await hoi({ tieuDe: 'Còn chỗ vàng cần kiểm lại', noiDung: `${n.kiem.so_vang} chỗ vàng (con số lạ, đoạn chưa có lời…). Vẫn duyệt?`, nhan: 'Vẫn duyệt' }))) return;
    try {
      if (s.hen) { clearTimeout(s.hen); s.hen = null; await guiLuu(); }
      const { kich_ban: kb } = await api.post(`/kich-ban/nhap/${s.n.id}/duyet`, { phien_ban: s.n.phien_ban });
      toast('Đã thành kịch bản chính thức — chọn ở Bắt đầu live.');
      st = null;
      location.hash = `#/live/kich-ban/kb/${kb.id}`;
    } catch (e) { toast(e.message, true); if (e.ma === 'XUNG_DOT') taiLai(); }
  }

  /* ---------- trò chuyện ---------- */
  function veTin() {
    const cuoi = s.n.tin_nhan.length - 1;
    eTin.replaceChildren(...s.n.tin_nhan.map((t, i) => {
      if (t.vai === 'nguoi') return h('p', { class: 'nvm-toi' }, t.chu);
      if (t.vai === 'may') return h('p', { class: 'hint soan-may' }, t.chu);
      const nut = i === cuoi && !dangCho() ? (t.nut || []).map((x) => h('button', { class: 'btn small', type: 'button', onclick: () => noi(x) }, x)) : [];
      return h('div', { class: 'nvm-muc' }, h('p', { class: 'nvm-mai' }, t.chu),
        (t.cau_hoi || []).length ? h('ul', { class: 'soan-hoi' }, t.cau_hoi.map((c) => h('li', {}, c))) : '',
        nut.length ? h('div', { class: 'nutbam' }, nut) : '',
        t.quay_lai_ban && i === cuoi && s.n.buoc === 'sua' ? h('button', { class: 'btn small primary', type: 'button', onclick: quayLaiBan }, 'Quay lại bàn dàn ý') : '');
    }));
    eTin.scrollTop = eTin.scrollHeight;
  }

  function veTrangThai() {
    const td = s.tienDo;
    eTrangThai.textContent = s.cho === 'nghi' ? 'Mai đang nghĩ…'
      : s.cho === 'viet' ? (td?.lan ? 'Mai đang soát lại…' : td?.tong && td.doan ? `Đang viết đoạn ${td.doan}/${td.tong}…` : 'Mai đang viết nháp (khoảng 1 phút)…') : '';
    eTrangThai.hidden = !eTrangThai.textContent;
    const khoa = dangCho() || s.n.buoc === 'nhap';
    oCau.disabled = khoa;
    nutGui.disabled = khoa;
    if (nutMic) nutMic.disabled = khoa;
    nutDung.hidden = !dangCho();
  }

  /* ---------- bên phải ---------- */
  function vePhai() {
    if (s.cho === 'viet' || s.n.buoc === 'nhap') return veDangViet();
    if (s.n.buoc === 'ban_y') return veDanY();
    return veNhap();
  }

  function veDangViet() {
    const td = s.tienDo;
    const dangChay = s.cho === 'viet';
    ePhai.replaceChildren(h('header', {}, h('h2', {}, '② Mai đang viết nháp')), h('div', { class: 'body' },
      dangChay ? h('div', { class: 'soan-tien-do' },
        h('b', {}, td?.lan ? 'Mai đang soát lại…' : td?.tong && td.doan ? `Đang viết đoạn ${td.doan}/${td.tong}…` : 'Đang viết…'),
        td?.tong ? h('progress', { max: td.tong, value: td.doan || 0 }) : h('progress', {}),
        h('p', { class: 'hint' }, 'Viết theo dàn ý đã chốt. Xong sẽ hiện từng đoạn để đọc và sửa.'))
        : h('div', { class: 'empty' }, 'Lần viết trước bị ngắt giữa chừng.',
          h('div', { class: 'nutbam' }, h('button', { class: 'btn primary', type: 'button', onclick: viet }, 'Viết lại'),
            h('button', { class: 'btn', type: 'button', onclick: () => luu({ buoc: 'ban_y' }, { ngay: true, veLai: true }) }, 'Quay lại bàn dàn ý')))));
  }

  /* ----- ① dàn ý ----- */
  function veDanY() {
    const d = structuredClone(s.n.dan_y || {});
    const khoa = dangCho();
    const doi = (thay, o = {}) => { Object.assign(d, thay); s.n = { ...s.n, dan_y: d }; return luu({ dan_y: d }, o); };
    const chon = (nhan, ds, gt, khiDoi) => {
      const o = h('select', { 'aria-label': nhan, disabled: khoa }, ds.map(([k, ten]) => h('option', { value: k, selected: String(k) === String(gt) }, ten)));
      o.addEventListener('change', () => khiDoi(o.value));
      return h('label', { class: 'field' }, h('span', {}, nhan), o);
    };
    const oChu = (nhan, gt, khoa2, khiDoi, goiY = '') => {
      const o = h('input', { type: 'text', value: gt || '', maxlength: nhan === 'Móc câu mở đầu' ? 300 : 120, placeholder: goiY, disabled: khoa2, 'aria-label': nhan });
      o.addEventListener('input', () => khiDoi(o.value));
      return h('label', { class: 'field' }, h('span', {}, nhan), o);
    };
    const phut = PHUT.includes(d.phut) ? PHUT : [...PHUT, d.phut].sort((a, b) => a - b);
    const tenSp = new Map(s.sp.map((x) => [x.so, x.ten]));
    const dsMon = h('ol', { class: 'soan-mon' });
    const veMon = () => {
      const cho = CHEN_THEO_KIEU[d.kieu] || CHEN_THEO_KIEU.mai;
      dsMon.replaceChildren(...(d.mon || []).flatMap((m, i) => {
        const keo = h('li', { draggable: !khoa, 'data-i': i },
          h('span', { class: 'keo', 'aria-hidden': 'true', title: 'Kéo để đổi thứ tự' }, '≡'),
          h('span', { class: 'so' }, String(i + 1)),
          h('span', { class: 'grow' }, h('b', {}, `Số ${m.so}`), ` · ${tenSp.get(m.so) || '(không còn Đang bán)'}`, m.y ? h('span', { class: 'muted' }, ` — ${m.y}`) : '', m.phut ? h('span', { class: 'muted' }, ` · ~${m.phut} phút`) : ''),
          h('select', { class: 'chen-them', 'aria-label': `Chèn sau số ${m.so}`, disabled: khoa, onchange: (e) => { if (!e.target.value) return; d.chen = [...(d.chen || []), { sau_so: m.so, loai: e.target.value, y: '' }]; doi({}, { ngay: true }); veMon(); } },
            h('option', { value: '' }, '+ chèn sau'), cho.map((k) => h('option', { value: k }, CHEN[k]))),
          h('button', { class: 'btn small', type: 'button', title: 'Lên', disabled: khoa || i === 0, onclick: () => { doiCho(i, i - 1); } }, '↑'),
          h('button', { class: 'btn small', type: 'button', title: 'Xuống', disabled: khoa || i === d.mon.length - 1, onclick: () => { doiCho(i, i + 1); } }, '↓'),
          h('button', { class: 'btn small danger', type: 'button', title: 'Bỏ món này', disabled: khoa, onclick: () => { d.mon.splice(i, 1); d.chen = (d.chen || []).filter((c) => c.sau_so !== m.so); doi({}, { ngay: true }); veMon(); } }, '✕'));
        keo.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', String(i)); keo.classList.add('dang-keo'); });
        keo.addEventListener('dragend', () => keo.classList.remove('dang-keo'));
        keo.addEventListener('dragover', (e) => e.preventDefault());
        keo.addEventListener('drop', (e) => { e.preventDefault(); const tu = Number(e.dataTransfer.getData('text/plain')); if (Number.isInteger(tu) && tu !== i) doiCho(tu, i); });
        const chen = (d.chen || []).map((c, j) => ({ c, j })).filter(({ c }) => c.sau_so === m.so).map(({ c, j }) => h('li', { class: 'soan-chen' },
          h('span', {}, `── ${CHEN[c.loai] || c.loai}${c.y ? `: ${c.y}` : ''} ──`),
          h('button', { class: 'btn small', type: 'button', title: 'Bỏ đoạn chèn', disabled: khoa, onclick: () => { d.chen.splice(j, 1); doi({}, { ngay: true }); veMon(); } }, '✕')));
        return [keo, ...chen];
      }));
    };
    const doiCho = (tu, den) => { const [x] = d.mon.splice(tu, 1); d.mon.splice(den, 0, x); doi({}, { ngay: true }); veMon(); };
    veMon();
    const conLai = s.sp.filter((x) => !(d.mon || []).some((m) => m.so === x.so));
    const oThem = h('select', { 'aria-label': 'Thêm món', disabled: khoa || !conLai.length },
      h('option', { value: '' }, conLai.length ? '+ Thêm món' : 'Đã có đủ các món Đang bán'), conLai.map((x) => h('option', { value: x.so }, `Số ${x.so} · ${x.ten}`)));
    oThem.addEventListener('change', () => { if (!oThem.value) return; d.mon = [...(d.mon || []), { so: Number(oThem.value), y: '', phut: 0 }]; doi({}, { ngay: true, veLai: true }); });

    const nutChot = h('button', { class: 'btn primary', type: 'button', disabled: khoa || !(d.mon || []).length }, 'Chốt dàn ý — viết nháp');
    nutChot.addEventListener('click', viet);
    const nutLuon = !coNguoiNoi() && h('button', { class: 'btn', type: 'button', disabled: khoa || !(d.mon || []).length, title: 'Không cần bàn: viết luôn theo đề xuất của Mai (vẫn sửa và duyệt được)' }, 'Làm luôn theo đề xuất');
    if (nutLuon) nutLuon.addEventListener('click', viet);
    ePhai.replaceChildren(h('header', {}, h('h2', {}, '① Dàn ý'), d.mau ? h('a', { class: 'chip ok', href: '#/live/kich-ban/mau', title: 'Mai viết theo đúng các nhịp của mẫu này' }, `📚 Theo mẫu: ${s.n.mau?.ten || d.mau}`) : '', h('p', {}, 'Mai cập nhật theo lời bạn nói; bạn cũng sửa thẳng ở đây. Chưa viết bài cho tới khi chốt.')),
      h('div', { class: 'body' },
        h('div', { class: 'cot-hai' },
          chon('Kiểu dẫn', KIEU, d.kieu, (v) => { doi({ kieu: v, chen: (d.chen || []).filter((c) => CHEN_THEO_KIEU[v].includes(c.loai)) }, { ngay: true, veLai: true }); }),
          chon('Độ dài', phut.map((x) => [x, `${x} phút`]), d.phut, (v) => doi({ phut: Number(v) }, { ngay: true })),
          oChu('Khách hướng tới', d.khach, khoa, (v) => doi({ khach: v }), 'VD: dân văn phòng 25–35 tuổi'),
          s.giong.length ? chon('Giọng', s.giong.map((t) => [t.ma, t.ten]), d.giong, (v) => doi({ giong: v }, { ngay: true })) : ''),
        oChu('Móc câu mở đầu', d.moc_cau, khoa, (v) => doi({ moc_cau: v })),
        h('div', { class: 'field' }, h('span', {}, `Thứ tự món (${(d.mon || []).length}) — kéo để đổi`), dsMon, oThem),
        (d.mong_muon || []).length ? h('div', { class: 'field' }, h('span', {}, 'Mai đã ghi nhớ'), h('ul', { class: 'soan-nho' }, d.mong_muon.map((x) => h('li', {}, x)))) : '',
        h('div', { class: 'nutbam' }, nutLuon, nutChot)));
  }

  /* ----- ③ bản nháp ----- */
  async function taiCoSan() {
    if (!['doi', 'radio'].includes(s.n.dan_y?.kieu)) { s.coSan = null; return; }
    try { s.coSan = await api.get(`/doi-ai/co-san-nhap?nhap_id=${encodeURIComponent(s.n.id)}`); } catch { s.coSan = null; }
  }

  async function ngheDoan(nut, d) {
    if (s.hen) { clearTimeout(s.hen); s.hen = null; await guiLuu(); }
    try {
      const kq = await dangLam(nut, 'Đang làm tiếng…', () => api.post('/doi-ai/tieng-doan', { nhap_id: s.n.id, ma: d.ma }));
      if (kq.bo_cau?.length) toast(`Bỏ ${kq.bo_cau.length} câu vì có số không thấy trong thẻ sản phẩm.`, true);
      for (const p of kq.phan) {
        const r = await fetch(`/api/doi-ai/tieng/${p.id}`);
        if (!r.ok) throw new Error('Không tải được tiếng của đoạn này.');
        if (s.tiengDangPhat) s.tiengDangPhat.pause();
        s.tiengDangPhat = new Audio(URL.createObjectURL(await r.blob()));
        await s.tiengDangPhat.play();
        await new Promise((ok) => { s.tiengDangPhat.onended = ok; s.tiengDangPhat.onpause = ok; });
      }
    } catch (e) { toast(e.message, true); }
  }

  const nhanDoan = (d) => (d.san_pham ? `Số ${d.san_pham.so} · ${d.san_pham.ten}` : TEN_LOAI[d.loai] || 'Đoạn chung');

  /** Nhãn đỏ / vàng dưới mỗi đoạn — vẽ lại riêng sau mỗi lần tự lưu (không làm mất chỗ con trỏ đang gõ). */
  function veKiem() {
    const k = s.n.kiem || { doan: {}, chung: [] };
    for (const [ma, o] of s.oKiem) {
      o.replaceChildren(...(k.doan[ma] || []).map((x) => h('p', { class: x.muc === 'do' ? 'loi' : 'canh' }, `${x.muc === 'do' ? '● ' : '▲ '}${x.chu}`)));
    }
    const oChung = s.oKiem.get('_chung');
    if (oChung) {
      oChung.replaceChildren(...k.chung.map((x) => h('p', { class: x.muc === 'do' ? 'loi' : 'canh' }, `${x.muc === 'do' ? '● ' : '▲ '}${x.chu}`)),
        k.so_do || k.so_vang ? '' : h('p', { class: 'ok-chu' }, '✓ Máy kiểm: không còn lỗi.'));
    }
  }

  function veNhap() {
    const n = s.n;
    const khoa = dangCho();
    s.oKiem = new Map();
    const doan = n.doan.map(({ san_pham: _bo, ...d }) => d);
    const ghiDoan = (moi, o = { ngay: true, veLai: true }) => { s.n = { ...s.n, doan: moi }; return luu({ doan: moi }, o); };
    const ds = h('ol', { class: 'doan-soan soan-doan' }, n.doan.map((d, i) => {
      const oKiem = h('div', { class: 'soan-kiem' });
      s.oKiem.set(d.ma, oKiem);
      const dangSua = s.suaTay.has(d.ma);
      let than;
      if (dangSua) {
        than = h('textarea', { rows: Math.min(14, Math.max(3, (d.loi_nhac.match(/\n/g) || []).length + 2)), maxlength: 4000, 'aria-label': `Lời đoạn ${i + 1}`, disabled: khoa });
        than.value = d.loi_nhac;
        than.addEventListener('input', () => { doan[i] = { ...doan[i], loi_nhac: than.value }; s.n = { ...s.n, doan: n.doan.map((x, j) => (j === i ? { ...x, loi_nhac: than.value } : x)) }; luu({ doan }); });
      } else than = veChuDoan(d, { khoa, doiDong: (ds) => ghiDoan(doan.map((x, j) => (j === i ? { ...x, loi_nhac: ds.join('\n').trim() } : x))) });
      const doiAi = !!d.ai_doi_luc && d.truoc != null;
      const xemDoi = s.xemDoi.has(d.ma);
      const laThoai = !!s.coSan?.la_thoai?.[i];
      const nut = h('div', { class: 'doan-nut' },
        h('button', { class: `btn small${d.ghim ? ' primary' : ''}`, type: 'button', 'aria-pressed': String(!!d.ghim), disabled: khoa,
          title: d.ghim ? 'Đang ghim — Mai không sửa đoạn này. Bấm để bỏ ghim.' : 'Ghim đoạn đã ưng — Mai không đụng tới',
          onclick: () => ghiDoan(doan.map((x, j) => (j === i ? { ...x, ghim: !x.ghim } : x))) }, d.ghim ? '📌 Đã ghim' : '📌 Ghim'),
        h('button', { class: 'btn small', type: 'button', disabled: khoa, onclick: () => { if (dangSua) s.suaTay.delete(d.ma); else s.suaTay.add(d.ma); veNhap(); } }, dangSua ? '✓ Xong' : '✏ Sửa tay'),
        laThoai ? h('button', { class: 'btn small', type: 'button', title: s.coSan.co_san[i] ? 'Nghe đội AI đọc (đã có tiếng sẵn)' : 'Nghe đội AI đọc (làm tiếng 10–30 giây, tốn vài trăm đồng)',
          onclick: (e) => ngheDoan(e.currentTarget, d) }, s.coSan.co_san[i] ? '▶ Nghe ✓' : '▶ Nghe') : '',
        doiAi ? h('button', { class: 'btn small', type: 'button', onclick: () => { if (xemDoi) s.xemDoi.delete(d.ma); else s.xemDoi.add(d.ma); veNhap(); } }, xemDoi ? 'Ẩn so sánh' : 'Xem đổi gì') : '',
        h('button', { class: 'btn small', type: 'button', title: 'Lên', disabled: khoa || i === 0, onclick: () => { const m = [...doan]; [m[i - 1], m[i]] = [m[i], m[i - 1]]; ghiDoan(m); } }, '↑'),
        h('button', { class: 'btn small', type: 'button', title: 'Xuống', disabled: khoa || i === doan.length - 1, onclick: () => { const m = [...doan]; [m[i + 1], m[i]] = [m[i], m[i + 1]]; ghiDoan(m); } }, '↓'),
        h('button', { class: 'btn small danger', type: 'button', title: d.ghim ? 'Bỏ ghim trước khi xóa' : 'Bỏ đoạn', disabled: khoa || d.ghim || doan.length === 1,
          onclick: () => ghiDoan(doan.filter((_, j) => j !== i)) }, '✕'));
      return h('li', { class: `${doiAi ? 'moi-doi' : ''}${d.ghim ? ' da-ghim' : ''}` },
        h('span', { class: 'so' }, String(i + 1)),
        h('div', { class: 'doan-o' }, h('b', {}, nhanDoan(d)), than, xemDoi ? veSoSanh(d.truoc, d.loi_nhac) : '', oKiem),
        nut);
    }));
    const conLai = s.sp.filter((x) => !n.doan.some((d) => d.san_pham?.so === x.so));
    const oThem = h('select', { 'aria-label': 'Thêm đoạn', disabled: khoa },
      h('option', { value: '' }, '+ Thêm đoạn'), h('option', { value: 'chung' }, 'Đoạn chung (giao lưu, nhắc cách chốt…)'),
      conLai.map((x) => h('option', { value: x.id }, `Món số ${x.so} · ${x.ten}`)));
    oThem.addEventListener('change', () => {
      if (!oThem.value) return;
      const moi = oThem.value === 'chung' ? { loai: 'chen', san_pham_id: null, loi_nhac: 'Người dẫn:\n- ' } : { loai: 'mon', san_pham_id: oThem.value, loi_nhac: '' };
      const cuoi = doan.findIndex((d) => d.loai === 'ket_thuc');
      const m = [...doan];
      m.splice(cuoi >= 0 ? cuoi : m.length, 0, moi);
      ghiDoan(m);
    });
    const nutLui = h('button', { class: 'btn small', type: 'button', disabled: khoa || !n.so_lich_su, title: 'Lùi một lần thay đổi (tối đa 20 lần)' }, `↶ Hoàn tác${n.so_lich_su ? ` (${n.so_lich_su})` : ''}`);
    nutLui.addEventListener('click', async () => {
      try {
        if (s.hen) { clearTimeout(s.hen); s.hen = null; await guiLuu(); }
        capNhat((await api.post(`/kich-ban/nhap/${n.id}/hoan-tac`, { phien_ban: s.n.phien_ban })).nhap);
        veTatCa();
      } catch (e) { toast(e.message, true); }
    });
    const oChung = h('div', { class: 'soan-kiem' });
    s.oKiem.set('_chung', oChung);
    const phut = n.kiem?.phut_uoc;
    ePhai.replaceChildren(
      h('header', {}, h('h2', {}, `③ Bản nháp · ${n.doan.length} đoạn${phut ? ` · đọc hết ~${phut} phút` : ''}`), h('span', { class: 'grow' }), nutLui,
        h('p', {}, 'Nói với Mai bên trái ("đoạn 3 vui hơn", "đổi chỗ đoạn 4 và 6"), hoặc sửa tay — tự lưu. Đoạn viền màu là chỗ Mai vừa đổi.')),
      h('div', { class: 'body' }, oChung, ds, oThem));
    veKiem();
  }

  function veTatCa() {
    if (st !== s) return;
    veThanh();
    veTin();
    veTrangThai();
    vePhai();
  }

  await taiCoSan();
  veTatCa();
  if (s.n.buoc === 'sua') oCau.focus();
}
