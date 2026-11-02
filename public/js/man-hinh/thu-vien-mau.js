// TV1 "Thư viện mẫu kịch bản" (SPEC.md #172, #173; docs/18 mục 4.6): bước 0 "Chọn kiểu buổi" (3 thẻ gợi ý) trước khi Mai mở lời,
// trang Thư viện mẫu (lọc, xem nhịp, Dùng mẫu này), mẫu của shop bật / tắt. Gợi ý tính bằng mã ở máy chủ — không gọi AI.

import { api } from '../api.js';
import { h, toast, dangLam } from '../ui.js';

const phutChu = (giay) => (giay >= 60 ? `${Math.round(giay / 6) / 10} phút` : `${giay} giây`);

/** Dòng thời gian các nhịp của một mẫu (xem trước). */
function veNhip(m) {
  return h('ol', { class: 'tvm-nhip' }, m.nhip.map((n) => h('li', {},
    h('b', {}, n.ten), h('span', { class: 'muted' }, ` · ${phutChu(n.giay)}${n.lap ? ' · mỗi món' : ''}`),
    n.hinh.length ? h('span', { class: 'chip' }, `🎬 ${n.hinh.join(', ')}`) : '',
    h('p', { class: 'muted' }, n.muc_dich))));
}

/** Thẻ một mẫu. `dung(ma, nut)` khi bấm "Dùng mẫu này". */
function theMau(m, { dung, lyDo = '', batTat = null }) {
  const xem = h('div', { hidden: true });
  const nutXem = h('button', { class: 'btn small', type: 'button' }, 'Xem nhịp');
  nutXem.addEventListener('click', () => { xem.hidden = !xem.hidden; if (!xem.firstChild) xem.append(veNhip(m)); nutXem.textContent = xem.hidden ? 'Xem nhịp' : 'Ẩn nhịp'; });
  const nutDung = h('button', { class: 'btn primary small', type: 'button' }, 'Dùng mẫu này');
  nutDung.addEventListener('click', () => dung(m.ma, nutDung));
  return h('article', { class: `tvm-the${m.tat ? ' tat' : ''}` },
    h('div', { class: 'dong1' }, h('b', {}, m.ten), h('span', { class: 'chip' }, `${m.phut} phút`), m.nguon === 'shop' ? h('span', { class: 'chip ok' }, 'Của shop') : ''),
    h('p', { class: 'muted' }, `${m.ten_kieu} · hợp ${m.so_mon[0]}–${m.so_mon[1]} món${m.so_lan_dung ? ` · đã dùng ${m.so_lan_dung} lần` : ''}`),
    lyDo ? h('p', { class: 'tvm-ly-do' }, `Vì sao: ${lyDo}`) : h('p', {}, m.mo_ta),
    h('p', { class: 'tvm-tom' }, m.tom_tat_nhip),
    h('div', { class: 'nutbam' }, m.tat ? '' : nutDung, nutXem, batTat), xem);
}

/** Tạo nháp theo mẫu (Mai mở lời theo mẫu — một lượt AI) rồi mở màn soạn. ma = '' → không dùng mẫu. */
export async function soanTheoMau(ma, nut) {
  try {
    const { nhap } = await dangLam(nut, 'Mai đang xem hàng…', () => api.post('/kich-ban/nhap', ma ? { nguon: 'moi', mau: ma } : { nguon: 'moi' }));
    location.hash = `#/live/kich-ban/nhap/${nhap.id}`;
  } catch (e) { toast(e.message, true); }
}

/** Bước 0 "Chọn kiểu buổi": hộp 3 thẻ gợi ý + "Xem cả thư viện" + "Không dùng mẫu". */
export async function chonKieuBuoi(nutGoc) {
  let goiY = [];
  let tat = {};
  try {
    const [{ goi_y: g }, { mau }] = await dangLam(nutGoc, 'Đang chọn mẫu…', () => Promise.all([api.get('/mau-kich-ban/goi-y'), api.get('/mau-kich-ban')]));
    goiY = g;
    tat = Object.fromEntries(mau.map((m) => [m.ma, m]));
  } catch (e) { toast(e.message, true); return; }
  const lop = h('div', { class: 'hop-hoi-lop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Chọn kiểu buổi' });
  const dong = () => { lop.remove(); document.removeEventListener('keydown', phim, true); };
  const phim = (e) => { if (e.key === 'Escape') { e.stopPropagation(); dong(); } };
  const dung = (ma, nut) => { soanTheoMau(ma, nut).finally(dong); };
  const nutKhong = h('button', { class: 'btn', type: 'button', title: 'Mai tự đề xuất như trước, không theo mẫu nào' }, 'Không dùng mẫu');
  nutKhong.addEventListener('click', () => dung('', nutKhong));
  const nutThuVien = h('a', { class: 'btn', href: '#/live/kich-ban/mau' }, '📚 Xem cả thư viện');
  nutThuVien.addEventListener('click', dong);
  lop.append(h('div', { class: 'hop-hoi tvm-hop' },
    h('h2', {}, 'Chọn kiểu buổi live'),
    h('p', { class: 'muted' }, 'MOZA gợi ý theo món Đang bán và giờ hiện tại. Chọn một mẫu — Mai dựng dàn ý theo đúng nhịp của mẫu, bạn vẫn sửa được hết.'),
    goiY.length ? h('div', { class: 'tvm-luoi' }, goiY.map((x) => (tat[x.ma] ? theMau(tat[x.ma], { dung, lyDo: x.ly_do }) : ''))) : h('p', {}, 'Chưa có mẫu hợp — xem cả thư viện hoặc soạn không theo mẫu.'),
    h('div', { class: 'nutbam' }, nutThuVien, nutKhong, h('button', { class: 'btn', type: 'button', onclick: dong }, 'Thôi'))));
  lop.addEventListener('click', (e) => { if (e.target === lop) dong(); });
  document.addEventListener('keydown', phim, true);
  document.body.append(lop);
}

/** Trang Kịch bản → Thư viện mẫu. */
export async function veThuVien(khung) {
  const { mau: tatCa, kieu: KIEU, linh_vuc: LINH_VUC } = await api.get('/mau-kich-ban?ca_tat=1');
  const loc = { kieu: '', phut: '', linh_vuc: '', nguon: '' };
  const chon = (khoa, nhan, ds) => {
    const o = h('select', { 'aria-label': nhan }, h('option', { value: '' }, nhan), ...Object.entries(ds).map(([v, t]) => h('option', { value: v }, t)));
    o.addEventListener('change', () => { loc[khoa] = o.value; ve(); });
    return o;
  };
  const luoi = h('div', { class: 'tvm-luoi' });
  const batTat = (m) => {
    if (m.nguon !== 'shop') return null;
    const nut = h('button', { class: 'btn small', type: 'button' }, m.tat ? 'Bật lại' : 'Tắt');
    nut.addEventListener('click', async () => {
      try {
        const { mau: moi } = await dangLam(nut, '…', () => api.put(`/mau-kich-ban/${m.ma}`, { bat: m.tat }));
        Object.assign(m, moi);
        toast(m.tat ? 'Đã tắt mẫu — không hiện khi chọn kiểu buổi' : 'Đã bật lại mẫu');
        ve();
      } catch (e) { toast(e.message, true); }
    });
    return nut;
  };
  function ve() {
    const ds = tatCa.filter((m) => (!loc.kieu || m.kieu === loc.kieu) && (!loc.phut || m.phut === Number(loc.phut))
      && (!loc.linh_vuc || m.linh_vuc.includes('tat_ca') || m.linh_vuc.includes(loc.linh_vuc)) && (!loc.nguon || m.nguon === loc.nguon));
    luoi.replaceChildren(...(ds.length ? ds.map((m) => theMau(m, { dung: soanTheoMau, batTat: batTat(m) })) : [h('div', { class: 'empty' }, 'Không có mẫu nào khớp bộ lọc.')]));
  }
  khung.replaceChildren(
    h('div', { class: 'viewbar' },
      h('a', { class: 'btn', href: '#/live/kich-ban' }, '← Kịch bản'),
      h('p', { class: 'hint grow' }, `${tatCa.length} mẫu kịch bản — mỗi mẫu là thứ tự các nhịp giúp khách hiểu món, tin món và biết cách đặt. `
        + 'Kịch bản đã duyệt ưng ý thì bấm "Lưu làm mẫu" để dùng lại.')),
    h('div', { class: 'viewbar tvm-loc' },
      chon('kieu', 'Mọi kiểu', KIEU), chon('phut', 'Mọi độ dài', { 5: '5 phút', 15: '15 phút', 30: '30 phút' }),
      chon('linh_vuc', 'Mọi lĩnh vực', LINH_VUC), chon('nguon', 'Mẫu gốc + của shop', { goc: 'Mẫu gốc', shop: 'Của shop' })),
    h('section', { class: 'panel' }, h('div', { class: 'body' }, luoi)));
  ve();
}
