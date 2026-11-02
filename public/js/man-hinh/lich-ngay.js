// TV2 "Live cả ngày" (SPEC.md #172, #173; docs/18 mục 5.7): Livestream → Lịch hôm nay. Xếp các phiên bằng mã, Mai soạn cả ngày, duyệt cả ngày,
// đăng lịch lên Page (xác nhận). Tới giờ: thẻ "Lên sóng" — một chạm của người; MOZA không bao giờ tự phát.

import { api } from '../api.js';
import { h, toast, dangLam, hoi } from '../ui.js';

const TT = {
  de_xuat: ['warn', 'Đề xuất'], da_soan: ['warn', 'Đã soạn nháp'], da_duyet: ['ok', 'Đã duyệt'], da_dang_fb: ['ok', 'Đã hẹn trên Page'],
  dang_live: ['accent', 'Đang live'], xong: ['', 'Xong'], huy: ['', 'Đã hủy'], bo_lo: ['bad', 'Bỏ lỡ'],
};
const chipTT = (t) => h('span', { class: `chip ${TT[t]?.[0] || ''}` }, TT[t]?.[1] || t);
const ngayVN = (cong = 0) => new Date(Date.now() + 7 * 3600e3 + cong * 86400e3).toISOString().slice(0, 10);
const tenNgay = (n, i) => (i === 0 ? 'Hôm nay' : i === 1 ? 'Ngày mai' : `${n.slice(8, 10)}/${n.slice(5, 7)}`);

/** Thẻ "phiên sắp tới" (5 phút trước → 15 phút sau giờ) — dùng ở đây và Trang chủ. Bấm Lên sóng = tạo phiên đúng kịch bản, rồi mở Phiên live. */
export function veTheSapToi(the) {
  if (!the) return null;
  const nut = h('button', { class: 'btn primary', type: 'button', title: 'Tạo phiên live đúng kịch bản và cách dẫn của lịch; phát vẫn qua nút Lên sóng (xác nhận)' }, '🔴 Lên sóng');
  nut.addEventListener('click', async () => {
    try {
      await dangLam(nut, 'Đang mở phiên…', () => api.post(`/lich-ngay/${the.id}/tao-phien`));
      location.hash = '#/live/phien';
    } catch (e) {
      toast(e.ma === 'PHIEN_DANG_MO' ? 'Phiên trước vẫn đang mở — Kết thúc phiên trước (giữ nút 2 giây) rồi Lên sóng.' : e.message, true);
    }
  });
  return h('section', { class: 'the-live lng-the' },
    h('div', { class: 'grow' },
      h('h2', {}, `Phiên ${the.gio} · ${the.ten_mau}`),
      h('p', { class: 'muted', style: 'margin:4px 0 0' }, `${the.mon_ten.length} món · ${the.ten_che_do}${the.fb_live_id ? ' · đã hẹn trên Page' : ''}. Tới giờ bấm Lên sóng — MOZA không tự phát.`)),
    h('div', { class: 'nutbam' }, nut, h('a', { class: 'btn', href: `#/live/kich-ban/kb/${the.kich_ban_id}` }, 'Xem kịch bản')));
}

export async function veLichNgay(khung, { ngheWs } = {}) {
  let ngay = ngayVN();
  const [{ mau: dsMau }] = await Promise.all([api.get('/mau-kich-ban')]);
  const vungThe = h('div', {});
  const vungBang = h('section', { class: 'panel' });
  const trangThai = h('p', { class: 'hint', role: 'status' });
  const oGio = h('input', { type: 'text', 'aria-label': 'Giờ các phiên', placeholder: 'VD: 12:00, 20:00, 22:30', style: 'min-width:220px' });
  const chonNgay = h('select', { 'aria-label': 'Ngày' }, [0, 1, 2, 3, 4, 5, 6].map((i) => h('option', { value: ngayVN(i) }, tenNgay(ngayVN(i), i))));
  chonNgay.addEventListener('change', () => { ngay = chonNgay.value; taiLai(); });

  const nutLay = h('button', { class: 'btn', type: 'button', title: 'Điền giờ các buổi của ngày này theo lịch tuần (Cài đặt → Lịch live)' }, 'Lấy giờ từ lịch tuần');
  nutLay.addEventListener('click', async () => {
    const { gio } = await api.get(`/lich-ngay/gio-tuan?ngay=${ngay}`);
    oGio.value = gio.join(', ');
    if (!gio.length) toast('Lịch tuần không có buổi nào ngày này — gõ giờ vào ô.', true);
  });
  const nutXep = h('button', { class: 'btn primary', type: 'button', title: 'MOZA chọn mẫu, món, cách dẫn cho từng phiên (không tốn tiền AI)' }, 'Xếp lịch');
  nutXep.addEventListener('click', async () => {
    try {
      const khungGio = oGio.value.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
      await dangLam(nutXep, 'Đang xếp…', () => api.post('/lich-ngay/xep', { ngay, khung: khungGio }));
      taiLai();
    } catch (e) { toast(e.message, true); }
  });
  const nutSoan = h('button', { class: 'btn', type: 'button', title: 'Mai viết kịch bản lần lượt cho mọi phiên "Đề xuất" (mỗi phiên một lượt AI)' }, '✨ Soạn cả ngày');
  nutSoan.addEventListener('click', async () => {
    try { await api.post('/lich-ngay/soan', { ngay }); trangThai.textContent = 'Mai đang soạn…'; } catch (e) { toast(e.message, true); }
  });
  const nutDuyet = h('button', { class: 'btn', type: 'button', title: 'Duyệt mọi nháp không còn lỗi đỏ thành kịch bản chính thức; MOZA điền câu hẹn phiên sau' }, '✓ Duyệt cả ngày');
  nutDuyet.addEventListener('click', async () => {
    try {
      const kq = await dangLam(nutDuyet, 'Đang duyệt…', () => api.post('/lich-ngay/duyet', { ngay }));
      toast(`Đã duyệt ${kq.duyet} phiên${kq.giu.length ? ` · còn ${kq.giu.length} phiên cần sửa: ${kq.giu.map((x) => `${x.gio} (${x.ly_do})`).join('; ')}` : ''}`, kq.giu.length > 0);
      taiLai();
    } catch (e) { toast(e.message, true); }
  });
  const nutDang = h('button', { class: 'btn', type: 'button', title: 'Hẹn giờ các buổi live trên Page để khách bấm "Nhắc tôi" — cần quyền pages_manage_posts, Page ≥ 100 người theo dõi' }, '📅 Đăng lịch lên Page');
  nutDang.addEventListener('click', async () => {
    try {
      const { se_dang: ds } = await api.get(`/lich-ngay/se-dang?ngay=${ngay}`);
      if (!ds.length) { toast('Chưa có phiên đã duyệt nào (trong tương lai) để đăng.', true); return; }
      const ok = await hoi({ tieuDe: `Đăng ${ds.length} buổi live lên Page?`, nhan: 'Đăng lên Page',
        noiDung: `${ds.map((x) => `${x.gio} — ${x.tieu_de}`).join(' · ')}. Khách thấy lịch trên Page và bấm "Nhắc tôi". MOZA chỉ hẹn giờ, không tự phát: tới giờ bạn vẫn bấm Lên sóng.` });
      if (!ok) return;
      const kq = await dangLam(nutDang, 'Đang đăng…', () => api.post('/lich-ngay/dang-fb', { ngay, xac_nhan: true }));
      toast(kq.loi.length ? `Đăng ${kq.dang.length} buổi · lỗi: ${kq.loi[0].ly_do}` : `Đã hẹn ${kq.dang.length} buổi trên Page`, kq.loi.length > 0);
      taiLai();
    } catch (e) { toast(e.message, true); }
  });

  ngheWs?.((m) => {
    if (m.type !== 'lich_ngay.soan' || m.ngay !== ngay) return;
    if (m.xong) { trangThai.textContent = `Soạn xong ${m.xong} phiên${m.loi?.length ? ` · ${m.loi.length} phiên lỗi (xem dòng đỏ)` : ''}.`; taiLai(); return; }
    trangThai.textContent = `Mai đang soạn phiên ${m.phien}/${m.tong} (${m.gio})…`;
  });

  khung.replaceChildren(
    vungThe,
    h('div', { class: 'viewbar lng-thanh' }, chonNgay, oGio, nutLay, nutXep, h('span', { class: 'grow' }), nutSoan, nutDuyet, nutDang),
    trangThai,
    vungBang);

  async function suaPhien(r, thay) {
    try { await api.put(`/lich-ngay/${r.id}`, thay); taiLai(); } catch (e) { toast(e.message, true); taiLai(); }
  }

  function veDong(r, cheDo) {
    const khoa = ['dang_live', 'xong', 'huy'].includes(r.trang_thai);
    const oGioDong = h('input', { type: 'time', value: r.gio, disabled: khoa, 'aria-label': `Giờ phiên ${r.gio}` });
    oGioDong.addEventListener('change', () => suaPhien(r, { gio: oGioDong.value }));
    const oMau = h('select', { disabled: khoa, 'aria-label': 'Mẫu kịch bản' }, dsMau.map((m) => h('option', { value: m.ma, selected: m.ma === r.mau }, m.ten)));
    oMau.addEventListener('change', () => suaPhien(r, { mau: oMau.value }));
    const oChe = h('select', { disabled: khoa, 'aria-label': 'Cách dẫn' }, Object.entries(cheDo).map(([k, t]) => h('option', { value: k, selected: k === r.che_do }, t)));
    oChe.addEventListener('change', () => suaPhien(r, { che_do: oChe.value }));
    const oMon = h('input', { type: 'text', value: r.mon.join(', '), disabled: khoa, 'aria-label': 'Số các món', title: 'Số món, cách nhau dấu phẩy', style: 'width:110px' });
    oMon.addEventListener('change', () => suaPhien(r, { mon: oMon.value.split(/[,;\s]+/).map(Number).filter(Boolean) }));
    const nutHuy = !khoa && h('button', { class: 'btn small', type: 'button', title: 'Hủy phiên này (đã hẹn trên Page thì hủy cả buổi hẹn)' }, 'Hủy');
    if (nutHuy) nutHuy.addEventListener('click', async () => { if (await hoi({ tieuDe: `Hủy phiên ${r.gio}?`, nhan: 'Hủy phiên', nguyHiem: true })) suaPhien(r, { huy: true }); });
    const mo = r.nhap_id ? h('a', { class: 'btn small', href: `#/live/kich-ban/nhap/${r.nhap_id}` }, 'Mở nháp')
      : r.kich_ban_id ? h('a', { class: 'btn small', href: `#/live/kich-ban/kb/${r.kich_ban_id}` }, 'Kịch bản') : '';
    return h('tr', {},
      h('td', {}, oGioDong), h('td', {}, oMau), h('td', {}, oMon, h('div', { class: 'muted lng-mon' }, r.mon_ten.map((x) => `${x.so} ${x.ten}`).join(' · '))),
      h('td', {}, oChe), h('td', {}, chipTT(r.trang_thai), r.ly_do ? h('div', { class: 'loi lng-ly-do' }, r.ly_do) : ''),
      h('td', { class: 'nutbam' }, mo, nutHuy));
  }

  async function taiLai() {
    const [{ phien: ds, che_do: cheDo }, sap] = await Promise.all([api.get(`/lich-ngay?ngay=${ngay}`), api.get('/lich-ngay/sap-toi')]);
    vungThe.replaceChildren(...[ngay === ngayVN() && veTheSapToi(sap.the)].filter(Boolean));
    if (!oGio.value && ds.length) oGio.value = ds.filter((r) => r.trang_thai !== 'huy').map((r) => r.gio).join(', ');
    vungBang.replaceChildren(
      h('header', {}, h('h2', {}, `Lịch live ${tenNgay(ngay, [0, 1, 2, 3, 4, 5, 6].find((i) => ngayVN(i) === ngay) ?? 9)}`),
        h('p', {}, 'Mỗi phiên một mẫu, vài món, một cách dẫn. Xếp lịch → Soạn cả ngày → Duyệt cả ngày → (tùy chọn) Đăng lịch lên Page. Tới giờ, thẻ Lên sóng hiện ở đây và Trang chủ.')),
      h('div', { class: 'body' }, ds.length
        ? h('table', { class: 'lng-bang' }, h('thead', {}, h('tr', {}, ['Giờ', 'Mẫu', 'Món', 'Cách dẫn', 'Trạng thái', ''].map((x) => h('th', {}, x)))),
          h('tbody', {}, ds.map((r) => veDong(r, cheDo))))
        : h('div', { class: 'empty' }, 'Chưa có lịch ngày này. Gõ giờ (hoặc "Lấy giờ từ lịch tuần") rồi bấm Xếp lịch.')));
  }
  await taiLai();
}
