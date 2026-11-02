// F-136: màn hình khóa mã PIN. Máy chủ trả 401 CAN_PIN khi MOZA đang khóa → che toàn trang, nhập PIN, mở xong tải lại trang.
// Chạm chuột / bàn phím thì báo máy chủ "còn dùng" (tối đa một lần mỗi phút) để không tự khóa giữa lúc đang làm.

let dangHien = false;
let lanBao = 0;

export async function trangThaiKhoa() {
  try {
    const r = await fetch('/api/khoa-mo');
    return r.ok ? r.json() : { bat: false, da_mo: true };
  } catch { return { bat: false, da_mo: true }; }
}

export function hienManKhoa() {
  if (dangHien) return;
  dangHien = true;
  const o = document.createElement('input');
  Object.assign(o, { type: 'password', inputMode: 'numeric', maxLength: 6, autocomplete: 'current-password', placeholder: 'Mã PIN' });
  o.setAttribute('aria-label', 'Mã PIN');
  const nut = document.createElement('button');
  nut.className = 'btn primary';
  nut.type = 'submit';
  nut.textContent = 'Mở khóa';
  const loi = document.createElement('p');
  loi.className = 'loi';
  loi.hidden = true;
  const form = document.createElement('form');
  form.className = 'man-khoa-hop';
  const tieuDe = document.createElement('h2');
  tieuDe.textContent = 'MOZA đang khóa';
  const goi = document.createElement('p');
  goi.className = 'muted';
  goi.textContent = 'Nhập mã PIN để mở. Quên mã: tạo một tệp trống tên dat-lai-pin trong thư mục data của MOZA, rồi tải lại trang — mã PIN sẽ tắt.';
  const hang = document.createElement('div');
  hang.className = 'nutbam';
  hang.append(o, nut);
  form.append(tieuDe, goi, hang, loi);
  const lop = document.createElement('div');
  lop.className = 'man-khoa';
  lop.setAttribute('role', 'dialog');
  lop.setAttribute('aria-modal', 'true');
  lop.setAttribute('aria-label', 'MOZA đang khóa');
  lop.append(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    nut.disabled = true;
    try {
      const r = await fetch('/api/khoa-mo/mo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: o.value }) });
      if (r.ok) { location.reload(); return; }
      const j = await r.json().catch(() => ({}));
      loi.textContent = j.loi?.thong_diep || 'Không mở được.';
      loi.hidden = false;
      o.value = '';
      o.focus();
    } catch {
      loi.textContent = 'Phần mềm đã tắt. Bấm đúp CHAY PHAN MEM.bat để mở lại.';
      loi.hidden = false;
    } finally { nut.disabled = false; }
  });
  document.body.append(lop);
  o.focus();
}

export function ganConDay() {
  const bao = () => {
    if (dangHien || Date.now() - lanBao < 60000) return;
    lanBao = Date.now();
    fetch('/api/khoa-mo/con-day', { method: 'POST' }).catch(() => {});
  };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, bao, { passive: true, capture: true });
}
