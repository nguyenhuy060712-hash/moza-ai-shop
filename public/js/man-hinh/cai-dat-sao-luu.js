// Cài đặt → Sao lưu (F-135) và Mã PIN (F-136).
// Sao lưu tự động mỗi ngày + sau buổi live; chép thêm ra thư mục Google Drive / OneDrive / USB; giữ 14 bản; khôi phục.

import { api } from '../api.js';
import { h, toast, gioPhut, dangLam, hoi } from '../ui.js';

const mb = (b) => `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`;
const LY_DO = { tay: 'bấm tay', hang_ngay: 'tự động hằng ngày', sau_live: 'sau buổi live', truoc_khoi_phuc: 'trước khi khôi phục' };

/** Đợi phần mềm mở lại sau khôi phục rồi tải lại trang. */
async function choMoLai(dong) {
  await new Promise((r) => setTimeout(r, 1500));
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch('/api/khoa-mo');
      if (r.ok) { location.hash = '#/cai-dat'; location.reload(); return; }
    } catch { /* đang mở lại */ }
    dong.textContent = `Đang mở lại phần mềm… (${i + 1})`;
    await new Promise((r) => setTimeout(r, 1000));
  }
  dong.textContent = 'Phần mềm chưa mở lại được. Đóng cửa sổ đen rồi bấm đúp CHAY PHAN MEM.bat.';
}

export function veSaoLuu() {
  const khung = h('div', {}, h('p', { class: 'muted' }, 'Đang xem các bản sao lưu…'));
  const ve = async () => {
    let d;
    try { d = await api.get('/sao-luu'); } catch (e) { khung.replaceChildren(h('p', { class: 'loi' }, e.message)); return; }
    const t = d.trang_thai;
    const dongCuoi = h('p', {}, t.cuoi
      ? `Lần gần nhất: ${gioPhut(t.cuoi.luc, true)} (${LY_DO[t.cuoi.ly_do] || 'bấm tay'})${t.cuoi.kich_thuoc ? ` — ${mb(t.cuoi.kich_thuoc)}, ${t.cuoi.so_tep} tệp` : ''}.`
      : 'Chưa sao lưu lần nào.');
    const nut = h('button', { class: 'btn primary', type: 'button' }, 'Sao lưu ngay');
    nut.addEventListener('click', async () => {
      try {
        const kq = await dangLam(nut, 'Đang sao lưu…', () => api.post('/sao-luu'));
        toast(kq.chep?.loi ? 'Đã sao lưu trên máy, nhưng chép ra thư mục ngoài bị lỗi' : 'Đã sao lưu', !!kq.chep?.loi);
        ve();
      } catch (e) { toast(e.message, true); }
    });

    // Thư mục chép thêm
    const o = h('input', { type: 'text', value: t.ngoai || '', placeholder: 'Ví dụ: G:\\My Drive', 'aria-label': 'Thư mục chép thêm', style: 'flex:1;min-width:220px' });
    const luu = h('button', { class: 'btn', type: 'button' }, 'Lưu thư mục');
    luu.addEventListener('click', async () => {
      try {
        await dangLam(luu, 'Đang kiểm…', () => api.put('/sao-luu/thu-muc', { thu_muc: o.value.trim() || null }));
        toast(o.value.trim() ? 'Đã chọn — bản sao lưu sẽ được chép thêm vào đó' : 'Thôi chép ra ngoài');
        ve();
      } catch (e) { toast(e.message, true); }
    });
    const goiY = d.goi_y.filter((g) => g.thu_muc !== t.ngoai).map((g) => {
      const b = h('button', { class: 'btn small', type: 'button', title: g.thu_muc }, `${g.ten}: ${g.thu_muc}`);
      b.addEventListener('click', () => { o.value = g.thu_muc; o.focus(); });
      return b;
    });
    let dongChep = null;
    if (t.ngoai && t.chep) {
      if (t.loi_chep) {
        const lai = h('button', { class: 'btn small', type: 'button' }, 'Chép lại');
        lai.addEventListener('click', async () => {
          try { await dangLam(lai, 'Đang chép…', () => api.post('/sao-luu/chep-lai')); ve(); } catch (e) { toast(e.message, true); }
        });
        dongChep = h('p', { class: 'loi' }, `Lần chép ${gioPhut(t.chep.luc, true)} bị lỗi: ${t.loi_chep} `, lai);
      } else dongChep = h('p', { class: 'hint' }, `Đã chép ra ${t.chep.noi} lúc ${gioPhut(t.chep.luc, true)}.`);
    }

    // Danh sách bản + khôi phục
    const hang = d.ban.map((b) => {
      const kp = h('button', { class: 'btn small', type: 'button' }, 'Khôi phục');
      kp.addEventListener('click', async () => {
        let xem = null;
        try { xem = await api.get(`/sao-luu/xem?ten=${encodeURIComponent(b.ten)}&noi=${b.noi}`); } catch (e) { toast(e.message, true); return; }
        const ok = await hoi({
          tieuDe: `Khôi phục bản ${gioPhut(b.luc, true)}?`,
          noiDung: `Toàn bộ đơn, khách, sản phẩm, ảnh, giọng sẽ trở về như lúc ${gioPhut(b.luc, true)} (${xem.so_anh} ảnh). `
            + 'MOZA sao lưu bản hiện tại trước (khi cần thì khôi phục ngược lại được), rồi tự mở lại phần mềm trong vài giây. Không làm được khi đang live.',
          nhan: 'Khôi phục', nguyHiem: true,
        });
        if (!ok) return;
        try {
          const kq = await dangLam(kp, 'Đang khôi phục…', () => api.post('/sao-luu/khoi-phuc', { ten: b.ten, noi: b.noi }));
          const dong = h('p', { class: 'muted' }, 'Đang mở lại phần mềm…');
          khung.replaceChildren(h('p', {}, `Đã kiểm bản sao lưu: ${kq.kiem.so_san_pham} sản phẩm, ${kq.kiem.so_don} đơn, ${kq.kiem.so_khach} khách. Bản hiện tại đã cất thành ${kq.truoc_khoi_phuc}.`), dong);
          choMoLai(dong);
        } catch (e) { toast(e.message, true); }
      });
      return h('tr', {}, h('td', {}, gioPhut(b.luc, true), /truoc-khoi-phuc/.test(b.ten) && h('span', { class: 'chip mute', style: 'margin-left:6px' }, 'trước khôi phục')),
        h('td', {}, b.noi === 'may' ? 'Máy này' : 'Thư mục chép thêm'), h('td', {}, mb(b.kich_thuoc)), h('td', {}, kp));
    });

    khung.replaceChildren(...[
      dongCuoi,
      t.khoi_phuc_cuoi && h('p', { class: 'hint' }, `Lần khôi phục gần nhất: ${gioPhut(t.khoi_phuc_cuoi.luc, true)} từ bản ${t.khoi_phuc_cuoi.ten || '—'}.`),
      h('div', { class: 'nutbam' }, nut),
      h('p', { class: 'hint' }, `MOZA tự sao lưu mỗi ngày (lần mở máy đầu tiên trong ngày và lúc 23:00) và sau mỗi buổi live — gồm đơn, khách, sản phẩm, ảnh, giọng, `
        + `không gồm khóa AI. Giữ ${d.giu} bản gần nhất, tự xóa bản cũ hơn.`),
      h('h3', { style: 'margin:16px 0 6px;font-size:14px' }, 'Chép thêm ra Google Drive / OneDrive / USB'),
      h('div', { class: 'nutbam' }, o, luu),
      goiY.length ? h('div', { class: 'nutbam', style: 'margin-top:6px' }, h('span', { class: 'hint', style: 'margin:0' }, 'Tìm thấy trên máy:'), ...goiY) : null,
      dongChep,
      h('p', { class: 'hint' }, 'Cài "Google Drive cho máy tính" (Google Drive for desktop), đăng nhập, rồi chọn thư mục G:\\My Drive. MOZA chép bản sao lưu vào thư mục '
        + 'MOZA-sao-luu trong đó, Google Drive tự đưa lên mạng — hỏng hay mất laptop vẫn còn. Bỏ trống ô rồi bấm Lưu thư mục để thôi chép.'),
      h('h3', { style: 'margin:16px 0 6px;font-size:14px' }, 'Khôi phục'),
      hang.length
        ? h('table', { class: 'bang-bc' }, h('thead', {}, h('tr', {}, h('th', {}, 'Lúc'), h('th', {}, 'Ở đâu'), h('th', {}, 'Cỡ'), h('th', {}))), h('tbody', {}, ...hang))
        : h('p', { class: 'muted' }, 'Chưa có bản nào.'),
      h('p', { class: 'hint' }, 'Máy mới: cài MOZA, cài Google Drive cho máy tính, chọn lại thư mục ở trên — các bản trong Google Drive hiện ra ở đây để khôi phục.'),
    ].filter(Boolean));
  };
  ve();
  return [khung];
}

export function vePin() {
  const khung = h('div', {}, h('p', { class: 'muted' }, 'Đang xem…'));
  const ve = async () => {
    let t;
    try { t = await api.get('/khoa-mo'); } catch (e) { khung.replaceChildren(h('p', { class: 'loi' }, e.message)); return; }
    const o = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'new-password', maxlength: 6, placeholder: '4–6 số', 'aria-label': 'Mã PIN mới', style: 'width:120px' });
    const dat = h('button', { class: 'btn primary', type: 'button' }, t.bat ? 'Đổi mã PIN' : 'Bật mã PIN');
    dat.addEventListener('click', async () => {
      if (!/^\d{4,6}$/.test(o.value)) { toast('Mã PIN là 4 đến 6 chữ số.', true); return; }
      try { await dangLam(dat, 'Đang lưu…', () => api.put('/pin', { pin: o.value })); toast(t.bat ? 'Đã đổi mã PIN' : 'Đã bật mã PIN — nhớ kỹ mã này'); ve(); } catch (e) { toast(e.message, true); }
    });
    const tat = t.bat ? h('button', { class: 'btn', type: 'button' }, 'Tắt mã PIN') : null;
    tat?.addEventListener('click', async () => {
      try { await api.del('/pin'); toast('Đã tắt mã PIN'); ve(); } catch (e) { toast(e.message, true); }
    });
    const khoaNgay = t.bat ? h('button', { class: 'btn', type: 'button' }, 'Khóa ngay') : null;
    khoaNgay?.addEventListener('click', async () => { await api.post('/khoa-mo/khoa').catch(() => {}); location.reload(); });
    khung.replaceChildren(
      h('p', {}, t.bat ? `Đang bật: mở MOZA phải nhập mã; tự khóa sau ${t.tu_khoa_phut} phút không dùng (không khóa khi đang live).` : 'Đang tắt: ai ngồi vào laptop cũng xem được tên, số điện thoại, địa chỉ khách.'),
      h('div', { class: 'nutbam' }, o, dat, tat, khoaNgay),
      h('p', { class: 'hint' }, 'Màn hình sản phẩm và Thanh chữ trong OBS vẫn chạy khi MOZA đang khóa. '
        + 'Quên mã: mở thư mục data của MOZA, tạo một tệp trống tên dat-lai-pin (không đuôi), rồi tải lại trang — mã PIN sẽ tắt.'),
      h('p', { class: 'hint' }, 'Nên bật thêm mã hóa ổ đĩa của Windows (BitLocker, hoặc "Device encryption"): Settings → Privacy & security → Device encryption → On — '
        + 'mất laptop thì người lấy cũng không đọc được dữ liệu. Ghi lại khóa khôi phục BitLocker ở nơi an toàn.'),
    );
  };
  ve();
  return [khung];
}
