// Khối "Lên sóng" trên Màn hình người dẫn (SPEC.md #90):
//  - 3 nút cảnh Phòng live / Sản phẩm / Cả hai (phím 1 / 2 / 3) — người dẫn luôn giành lại được;
//  - ô gợi ý "Chiếu lên sóng?" khi AI vừa chọn hình (người dẫn đang dẫn): bấm một chạm hoặc phím Enter;
//  - lưới nút nội dung Màn hình sản phẩm của món đang nói + xem trước thu nhỏ.
// Mai dẫn chính / Đội AI dẫn: AI tự chuyển cảnh, khối này chỉ hiện đang chiếu gì.

import { api } from '../api.js';
import { h, toast } from '../ui.js';

const CANH = [['phong', '1', 'Phòng live'], ['san_pham', '2', 'Sản phẩm'], ['ca_hai', '3', 'Cả hai'], ['can', '4', 'Cận']];
// HT2 F-155: chữ trạng thái Lên sóng (máy chủ song-obs.js).
const TEN_SONG = { chua: 'Chưa lên sóng', dang_kiem: 'Đang kiểm…', cho_xac_nhan: 'Bấm "Phát ngay" để xác nhận', dang_tao_live: 'Đang tạo buổi live trên Facebook…',
  dang_noi: 'OBS đang bắt đầu phát…', dem_nguoc: 'Đang phát cảnh Sắp bắt đầu', tren_song: 'Đang trên sóng', dang_ket_thuc: 'Đang kết thúc — cảnh Cảm ơn', xong: 'Đã kết thúc', loi: 'Lên sóng lỗi' };
const KY_KIEM = { dat: '✓', canh_bao: '⚠', loi: '✗' };

/**
 * Nút "Lên sóng" / "Kết thúc" (F-155, #163): Lên sóng = kiểm → nút đổi "Phát ngay — bấm lần nữa" (5 giây) → bấm lần nữa mới phát.
 * Kết thúc = GIỮ nút 2 giây (thanh chạy trên nút) — không hộp thoại che màn khi live (nguoi-dan.js).
 */
export function taoNutSong() {
  let s = { len_song: 'chua' };
  let ma = null;
  let henMa = null;
  const eTrangThai = h('span', { class: 'ls-song-tt' });
  const eKiem = h('ul', { class: 'kiem-song', hidden: true });
  const nutLen = h('button', { class: 'btn primary ls-len', type: 'button' }, '▶ Lên sóng');
  const nutKet = h('button', { class: 'btn danger ls-ket', type: 'button', hidden: true, title: 'Giữ 2 giây để kết thúc buổi live' }, '■ Kết thúc (giữ 2 giây)');
  let henDem = null;
  const ve = () => {
    const tt = s.len_song;
    const dangChay = ['dang_kiem', 'dang_tao_live', 'dang_noi', 'dem_nguoc', 'tren_song', 'dang_ket_thuc'].includes(tt);
    nutLen.hidden = dangChay && tt !== 'dang_kiem';
    nutLen.disabled = tt === 'dang_kiem';
    nutKet.hidden = !['dem_nguoc', 'tren_song'].includes(tt);
    clearInterval(henDem);
    const chu = () => {
      let x = TEN_SONG[tt] || tt;
      if (tt === 'dem_nguoc' && s.den) { const con = Math.max(0, Math.round((new Date(s.den) - Date.now()) / 1000)); x += ` · vào buổi sau ${Math.floor(con / 60)}:${String(con % 60).padStart(2, '0')}`; }
      if (s.cach) x += s.cach === 'a' ? ' · MOZA tạo live' : ' · khóa trong OBS';
      if (s.dien_tap) x += ' · buổi tập (không phát thật)';
      eTrangThai.replaceChildren(h('b', {}, x), s.loi ? h('span', { class: 'loi' }, ` ${s.loi}`) : '', s.ghi_chu ? h('span', { class: 'muted' }, ` ${s.ghi_chu}`) : '');
    };
    chu();
    if (tt === 'dem_nguoc') henDem = setInterval(chu, 1000);
  };
  const huyMa = () => { ma = null; clearInterval(henMa); nutLen.textContent = '▶ Lên sóng'; nutLen.classList.remove('xac-nhan'); };
  nutLen.addEventListener('click', async () => {
    if (ma) {
      const m = ma;
      huyMa();
      try { s = { ...s, ...(await api.post('/song/len', { xac_nhan: m })) }; ve(); } catch (e) { toast(e.message, true); }
      return;
    }
    try {
      nutLen.disabled = true;
      const kq = await api.post('/song/kiem');
      eKiem.hidden = false;
      eKiem.replaceChildren(...kq.muc.map((x) => h('li', { class: `kiem-${x.ket}` }, h('b', {}, `${KY_KIEM[x.ket]} ${x.ten}: `), x.chu)));
      if (!kq.xac_nhan) { toast('Chưa lên sóng được — sửa chỗ ✗ rồi bấm lại.', true); return; }
      ma = kq.xac_nhan;
      let con = 5;
      const doiChu = () => { nutLen.textContent = `● Phát ngay — bấm lần nữa (${con})`; };
      nutLen.classList.add('xac-nhan');
      doiChu();
      henMa = setInterval(() => { con -= 1; if (con <= 0) huyMa(); else doiChu(); }, 1000);
    } catch (e) { toast(e.message, true); } finally { nutLen.disabled = false; }
  });
  // Giữ 2 giây: thanh chạy trên nút (biến CSS --giu 0 → 1); thả sớm là thôi.
  let giuTu = 0;
  let henGiu = null;
  const thaGiu = () => { cancelAnimationFrame(henGiu); henGiu = null; nutKet.style.setProperty('--giu', '0'); };
  const chay = () => {
    const ms = Date.now() - giuTu;
    nutKet.style.setProperty('--giu', String(Math.min(1, ms / 2000)));
    if (ms >= 2000) {
      thaGiu();
      api.post('/song/ket-thuc', { giu_ms: ms }).then((kq) => { s = { ...s, ...kq }; ve(); }).catch((e) => toast(e.message, true));
      return;
    }
    henGiu = requestAnimationFrame(chay);
  };
  nutKet.addEventListener('pointerdown', () => { giuTu = Date.now(); henGiu = requestAnimationFrame(chay); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) nutKet.addEventListener(ev, () => { if (henGiu) thaGiu(); });
  const el = h('div', { class: 'ls-song' }, h('div', { class: 'ls-song-nut' }, nutLen, nutKet, eTrangThai), eKiem);
  const tai = () => api.get('/song').then((kq) => { s = kq; ve(); }).catch(() => {});
  tai();
  return { el, nghe: (m) => { if (m.type === 'song.trang_thai') { const { type, ...x } = m; s = x; ve(); } if (m.type === 'ws.mo') tai(); } };
}
const NUT = [['gioi_thieu', 'Giới thiệu'], ['bang_size', 'Bảng size'], ['chi_tiet', 'Chất liệu'], ['phoi_do', 'Phối đồ'],
  ['video', 'Video'], ['trinh_chieu', 'Trình chiếu'], ['danh_sach', 'Tất cả món'], ['cho', 'Màn chờ']];

/** @param {{ soDangNoi: () => number|null, khiDoiCanh?: (canh:object) => void }} o — khiDoiCanh: đèn OBS của thanh trên (F-126) */
export function taoLenSong({ soDangNoi, khiDoiCanh = null }) {
  let st = { hien: { mau: 'cho' }, canh: { hien: 'ca_hai', goi_y: null, mo_phong: true, obs: {} } };
  const eCanh = h('div', { class: 'ls-canh' });
  const eGoiY = h('div', { class: 'ls-goi-y', hidden: true });
  const eDang = h('p', { class: 'ls-dang' });
  const eNut = h('div', { class: 'ls-nut' });
  const eMau = h('div', { class: 'ls-nut' });
  // Xem trước: chính trang OBS đang lấy, thu nhỏ.
  const eXem = h('div', { class: 'ls-xem' }, h('iframe', { src: '/man-hinh-san-pham.html?xem_truoc=1', title: 'Xem trước Màn hình sản phẩm', tabindex: '-1' }));
  // F-83: 🙏 Cảm ơn — dòng cảm ơn người chốt chạy ngang đáy Thanh chữ 45 giây (chỉ tên gọi, bỏ người xin ẩn tên).
  const nutCamOn = h('button', { class: 'btn small', type: 'button', title: 'Dòng cảm ơn người chốt trên Thanh chữ (45 giây)', onclick: async () => {
    try { const kq = await api.post('/man-hinh/cam-on'); toast(kq.ten.length ? `Đang cảm ơn ${kq.ten.length} người chốt` : 'Buổi này chưa có ai chốt'); } catch (e) { toast(e.message, true); }
  } }, '🙏 Cảm ơn');
  // F-86: 🗳 Bình chọn — bấm để chọn 2–3 màu của món đang nói rồi bắt đầu (60 giây, tối đa 2 lần mỗi buổi, không quà).
  const eBinhChon = h('div', { class: 'ls-nut', hidden: true });
  const nutBinhChon = h('button', { class: 'btn small', type: 'button', title: 'Bình chọn màu bằng bình luận (60 giây)', onclick: () => {
    const x = st.hien || {};
    const mau = [...new Set((x.san_pham?.anh || []).map((a) => a.mau).filter(Boolean).concat((x.san_pham?.con_hang || []).map((p) => String(p.nhan).split('/')[0])))];
    if (mau.length < 2) { toast('Món đang chiếu có dưới 2 màu — chiếu món có nhiều màu rồi bình chọn.', true); return; }
    const chon = new Set();
    const nutBd = h('button', { class: 'btn small primary', type: 'button', disabled: true, onclick: async () => {
      try { await api.post('/binh-chon', { mau: [...chon] }); toast('Đang bình chọn 60 giây'); eBinhChon.hidden = true; } catch (e) { toast(e.message, true); }
    } }, 'Bắt đầu');
    eBinhChon.replaceChildren(...mau.map((m) => {
      const b = h('button', { class: 'btn small', type: 'button' }, m);
      b.addEventListener('click', () => { if (chon.has(m)) chon.delete(m); else if (chon.size < 3) chon.add(m); b.classList.toggle('dang', chon.has(m)); nutBd.disabled = chon.size < 2; });
      return b;
    }), nutBd);
    eBinhChon.hidden = !eBinhChon.hidden;
  } }, '🗳 Bình chọn');
  // Phóng to riêng khối Lên sóng ra toàn màn hình (8/10/2026): dễ nhìn xem trước và bấm chuyển cảnh khi đang live. Esc để thu về.
  const nutPhong = h('button', { class: 'btn small ls-phong', type: 'button', title: 'Xem riêng khối Lên sóng toàn màn hình (Esc để thu về)' }, '⛶ Phóng to');
  // F-149: thẻ đang hiện trên sóng (bình luận khách, hết hàng…) — một nút "Ẩn" gỡ ngay.
  const eThe = h('div', { class: 'ls-goi-y', hidden: true });
  const TEN_THE = { binh_luan: 'Bình luận khách', cach_dat: 'Cách đặt hàng', het_hang: 'Hết hàng', tiep_theo: 'Tiếp theo' };
  let henThe = null;
  function veThe(t) {
    clearTimeout(henThe);
    if (!t) { eThe.hidden = true; return; }
    const chu = t.loai === 'binh_luan' ? `${t.ten}: "${t.noi_dung}"` : t.loai === 'het_hang' ? `Số ${t.so}` : t.loai === 'tiep_theo' ? t.ten : '';
    eThe.replaceChildren(h('span', {}, h('b', {}, `Trên sóng · ${TEN_THE[t.loai] || t.loai}`), chu ? ` ${chu}` : ''), ' ',
      h('button', { class: 'btn small', type: 'button', onclick: async () => { try { await api.post('/man-hinh/an-the', { loai: t.loai }); } catch (e) { toast(e.message, true); } } }, 'Ẩn'));
    eThe.hidden = false;
    henThe = setTimeout(() => { eThe.hidden = true; }, (t.giay || 8) * 1000);
  }
  const song = taoNutSong();
  const el = h('div', { class: 'ls' }, h('div', { class: 'ls-dau' }, h('span', { class: 'nd-nhan' }, 'Lên sóng'), nutPhong), song.el, eCanh, eGoiY, eThe,
    h('div', { class: 'ls-giua' }, eXem, h('div', {}, eDang, eNut, eMau, nutCamOn, nutBinhChon, eBinhChon)));
  // Khung xem trước là trang 1920×1080 thu nhỏ: tỷ lệ thu theo bề rộng khung (nhỏ khi bình thường, to khi phóng to).
  const coXem = () => {
    const doc = el.classList.contains('doc');
    const w = eXem.clientWidth || (doc ? 108 : 192);
    eXem.querySelector('iframe').style.transform = `scale(${w / (doc ? 1080 : 1920)})`;
  };
  // Khung dọc / ngang theo Cài đặt → OBS.
  const datKhung = (k) => { el.classList.toggle('doc', k !== 'ngang'); requestAnimationFrame(coXem); };
  datKhung('doc');
  // Phủ kín cửa sổ ngay trong trang (chạy ở mọi trình duyệt), trình duyệt cho phép thì vào luôn toàn màn hình thật.
  const datPhong = (phong) => {
    el.classList.toggle('ls--to', phong);
    nutPhong.textContent = phong ? '✕ Thu nhỏ (Esc)' : '⛶ Phóng to';
    if (phong && !document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
    if (!phong && document.fullscreenElement === el) document.exitFullscreen().catch(() => {});
    requestAnimationFrame(coXem);
  };
  nutPhong.addEventListener('click', () => datPhong(!el.classList.contains('ls--to')));
  // Esc (hoặc thoát toàn màn hình của trình duyệt) → thu về.
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && el.classList.contains('ls--to')) datPhong(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el.classList.contains('ls--to')) datPhong(false); });
  window.addEventListener('resize', () => requestAnimationFrame(coXem));

  async function chuyen(canh) {
    try { st.canh = { ...st.canh, ...(await api.post('/canh/chuyen', { canh })), hien: canh, goi_y: null }; ve(); } catch (e) { toast(e.message, true); }
  }
  async function chieu(than) {
    try { await api.post('/man-hinh/chieu', { so: soDangNoi(), ...than }); } catch (e) { toast(e.message, true); }
  }

  function ve() {
    const c = st.canh;
    khiDoiCanh?.(c);
    eCanh.replaceChildren(...CANH.map(([k, phim, ten]) => h('button', { class: `btn ls-canh-nut${c.hien === k ? ' dang' : ''}`, onclick: () => chuyen(k), title: `Phím ${phim}` },
      h('kbd', {}, phim), ten)),
    h('span', { class: `chip ${c.obs?.ket_noi ? 'ok' : 'mute'}`, title: c.obs?.ket_noi ? 'Đã nối OBS trên máy này' : 'Chưa nối OBS: chuyển cảnh chỉ mô phỏng (Cài đặt → OBS)' },
      c.obs?.ket_noi ? 'OBS ✓' : 'OBS chưa nối'),
    c.che_do === 'tu_chuyen' ? h('span', { class: 'chip info', title: 'Mai dẫn chính / Đội AI dẫn: AI tự chuyển cảnh, bấm nút là giành lại' }, 'AI tự chuyển') : '');
    eGoiY.hidden = !c.goi_y;
    if (c.goi_y) {
      eGoiY.replaceChildren(h('span', {}, `${c.goi_y.ly_do} — chuyển sang `, h('b', {}, c.goi_y.ten), '?'),
        h('button', { class: 'btn primary', onclick: () => chuyen(c.goi_y.canh) }, 'Chiếu lên (Enter)'),
        h('button', { class: 'btn', onclick: () => api.post('/canh/bo-goi-y').catch(() => {}) }, 'Bỏ qua'));
    }
    const x = st.hien;
    eDang.textContent = `Đang chiếu: ${x.ten_mau || 'Màn chờ'}${x.san_pham ? ` · số ${x.san_pham.so}` : ''}${x.mau_sac ? ` · ${x.mau_sac}` : ''}${x.dong_hop?.length ? ` · size ${x.dong_hop.join(' / ')}` : ''}${x.boi === 'ai' ? ' (AI chọn)' : ''}`;
    const so = soDangNoi();
    eNut.replaceChildren(...NUT.map(([mau, ten]) => h('button', { class: `btn small${x.mau === mau && (!x.san_pham || x.san_pham.so === so) ? ' dang' : ''}`,
      disabled: !so && !['danh_sach', 'cho'].includes(mau), onclick: () => chieu({ mau }) }, ten)));
    // Nút màu: theo ảnh của món đang nói (lấy từ nội dung đang chiếu của chính món đó).
    const mauAnh = x.san_pham?.so === so ? [...new Set((x.san_pham.anh || []).map((a) => a.mau).filter(Boolean))] : [];
    eMau.replaceChildren(...mauAnh.map((m) => h('button', { class: `btn small${x.mau === 'anh' && x.mau_sac === m ? ' dang' : ''}`, onclick: () => chieu({ mau: 'anh', mau_sac: m }) }, `Ảnh ${m}`)));
  }

  async function tai() {
    try { const kq = await api.get('/man-hinh'); st = { hien: kq.hien, canh: kq.canh }; datKhung(kq.obs_cai_dat?.khung); ve(); } catch { /* không bật hộp thoại trong lúc live */ }
  }

  function nghe(m) {
    song.nghe(m);
    if (m.type === 'mhsp.hien') { st.hien = m; ve(); }
    if (m.type === 'canh.cap_nhat') { const { type, ...c } = m; st.canh = c; ve(); }
    if (m.type === 'live.doan') setTimeout(ve, 50);
    if (m.type === 'ws.mo') tai();
    if (m.type === 'mhsp.khung') datKhung(m.khung);
    if (m.type === 'mhsp.the') veThe(m);
    if (m.type === 'mhsp.an_the') veThe(null);
  }

  /** Phím 1/2/3 đổi cảnh, Enter nhận gợi ý. Trả true nếu đã dùng phím. */
  function phim(e) {
    const c = CANH.find(([, p]) => p === e.key);
    if (c) { chuyen(c[0]); return true; }
    if (e.key === 'Enter' && st.canh.goi_y) { chuyen(st.canh.goi_y.canh); return true; }
    return false;
  }

  tai();
  return { el, nghe, phim, ve };
}
