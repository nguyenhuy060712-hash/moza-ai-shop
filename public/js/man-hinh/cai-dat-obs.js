// Cài đặt → OBS (SPEC.md #90): nối OBS Studio trên máy này để MOZA chuyển cảnh Phòng live / Sản phẩm / Cả hai
// và đưa Màn hình sản phẩm lên sóng. Mật khẩu WebSocket của OBS chỉ nằm trong .env.

import { api } from '../api.js';
import { h, toast, dangLam } from '../ui.js';

function huongDan() {
  const b = (...x) => h('li', {}, ...x);
  const lk = (url, chu) => h('a', { href: url, target: '_blank', rel: 'noopener' }, chu || url);
  return h('details', { class: 'huong-dan' },
    h('summary', {}, 'Hướng dẫn từng bước (làm một lần, khoảng 20–30 phút)'),
    h('ol', {},
      b(h('b', {}, 'Cài OBS Studio '), '(miễn phí, bản 32 trở lên): ', lk('https://obsproject.com/download'), ' → bản Windows → cài như phần mềm thường.'),
      b(h('b', {}, 'Bật WebSocket: '), 'mở OBS → menu Công cụ (Tools) → Cài đặt máy chủ WebSocket (WebSocket Server Settings) → tích "Bật máy chủ WebSocket" → '
        + 'bấm "Hiện thông tin kết nối" để xem mật khẩu → dán mật khẩu vào ô bên dưới, bấm Lưu. Cổng để 4455.'),
      b(h('b', {}, 'Bấm "Kiểm tra kết nối", rồi "Tạo cảnh Moza". '), 'OBS sẽ có 6 cảnh: Moza · Phòng live, Sản phẩm, Cả hai, Sắp bắt đầu, Cận, Cảm ơn; '
        + 'chuyển cảnh mờ dần 0,3 giây. Màn hình sản phẩm và thanh chữ đã được MOZA đặt sẵn.'),
      b(h('b', {}, 'Nối camera điện thoại vào máy tính:')),
      h('ul', {},
        b(h('b', {}, 'Điện thoại Android: '), 'trên máy tính mở Cài đặt Windows → Bluetooth & thiết bị → Thiết bị di động → "Quản lý thiết bị" → bật cho phép dùng điện thoại làm camera; '
          + 'trên điện thoại cài "Liên kết với Windows" (Link to Windows), cần Android 10 trở lên. Hoặc cắm cáp USB, chọn chế độ "Webcam" nếu máy có.'),
        b(h('b', {}, 'iPhone: '), 'cài DroidCam trên iPhone (App Store) và plugin DroidCam cho OBS trên máy tính: ', lk('https://droidcam.app/obs'),
          ' — hai máy chung Wi-Fi. Bản miễn phí có hình chuẩn, muốn HD không logo thì mua bản Pro. Có thể dùng Camo thay thế.')),
      b(h('b', {}, 'Thêm camera vào cảnh: '), 'trong OBS chọn cảnh "Moza · Phòng live" → nút + ở khung Nguồn (Sources) → Thiết bị quay video (Video Capture Device) '
        + '(iPhone với DroidCam: chọn nguồn DroidCam) → chọn điện thoại → OK. Kéo cho đầy khung. Cảnh "Cả hai" tự dùng lại camera này.'),
      b(h('b', {}, 'Thêm lại một lần "Tạo cảnh Moza" '), 'để thanh chữ nằm trên camera và cảnh "Cận" có camera (phóng to 1,6 lần — không cần camera thứ hai).'),
      b(h('b', {}, 'Nhạc nền (nếu có): '), 'chọn "Nguồn nhạc" và "Micro người nói" ở trên rồi bấm lại "Tạo cảnh Moza" — nhạc tự nhỏ đi khi có người nói, khi video sản phẩm có tiếng. '
        + 'Chỉ dùng nhạc có bản quyền hoặc nhạc miễn phí bản quyền: Facebook có thể tắt tiếng hoặc dừng buổi live vì nhạc có bản quyền.'),
      b(h('b', {}, 'Tiếng: '), 'micro của người dẫn: nút + → Thu âm thanh đầu vào (Audio Input Capture). Tiếng Mai phát ở Màn hình người dẫn đi vào '
        + '"Âm thanh máy tính" (Desktop Audio) của OBS — để bật. Người dẫn nên đeo tai nghe để micro không thu lại tiếng loa.'),
      b(h('b', {}, 'Phát lên Facebook — một nút "Lên sóng": '), 'trên Màn hình người dẫn bấm "Lên sóng" rồi bấm lần nữa để xác nhận. '
        + 'Có quyền "pages_manage_posts" (Cài đặt → Facebook): MOZA tự tạo buổi live, tự đặt địa chỉ phát một lần vào OBS (khóa một lần, hết buổi là vô hiệu, MOZA trả lại cài đặt cũ của OBS), giữ khung dọc. '
        + 'Chưa có quyền: vào Facebook Live Producer → "Phần mềm phát trực tiếp" → chép Khóa luồng → trong OBS Cài đặt → Phát trực tiếp → Facebook Live → dán khóa, '
        + 'khung dọc thì tích "Bỏ qua khuyến nghị cài đặt của dịch vụ phát trực tiếp". Không gửi khóa luồng cho ai.'),
      b(h('b', {}, 'Khi live: '), 'Màn hình người dẫn có khối "Lên sóng": phím 1 / 2 / 3 đổi cảnh, Enter nhận gợi ý chiếu của Mai. '
        + 'Mai dẫn chính hoặc Đội AI dẫn thì Mai tự chuyển cảnh — bấm nút là giành lại.')));
}

export function veObs() {
  const eTT = h('p', { class: 'hint' }, 'Đang đọc…');
  const oMk = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Mật khẩu WebSocket của OBS' });
  const oCong = h('input', { type: 'number', min: 1, max: 65535, value: 4455, style: 'max-width:120px' });
  // Khung hình buổi live: dọc 9:16 (xem bằng điện thoại — mặc định) hoặc ngang 16:9 (xem bằng máy tính).
  const oKhung = h('select', {}, h('option', { value: 'doc' }, 'Dọc 9:16 (1080 × 1920) — khách xem bằng điện thoại'),
    h('option', { value: 'ngang' }, 'Ngang 16:9 (1920 × 1080) — khách xem bằng máy tính'));
  // "Trên sóng" (HT1): ba công tắc — bấm là lưu ngay, không làm rớt OBS.
  const congTac = (khoa, chu, goiY) => {
    const c = h('input', { type: 'checkbox' });
    c.addEventListener('change', async () => {
      try { await api.put('/obs', { [khoa]: c.checked }); toast(`${chu}: ${c.checked ? 'bật' : 'tắt'}`); } catch (e) { c.checked = !c.checked; toast(e.message, true); }
    });
    return { c, nhan: h('label', { class: 'chon-o', title: goiY }, c, ` ${chu}`) };
  };
  const ctPhuDe = congTac('phu_de', 'Phụ đề lời AI', 'Lời Mai / Đội AI hiện thành chữ trên sóng — khách tắt tiếng vẫn hiểu.');
  const ctBinhLuan = congTac('binh_luan_len_song', 'Bình luận khách lên sóng', 'Khi AI trả lời một bình luận, bình luận đó hiện trên sóng (đã lọc số điện thoại, địa chỉ, lời thô).');
  const ctTing = congTac('ting', 'Tiếng "ting" khi có người chốt', 'Mặc định tắt — tiếng lặp lại dễ gây khó chịu.');
  // F-154 (#167): nguồn nhạc + micro người nói — chọn từ danh sách nguồn của OBS (MOZA đoán sẵn), bấm là lưu.
  const oNhac = h('select', {}, h('option', { value: '' }, '(Không có nhạc nền)'));
  const oNoi = h('select', {}, h('option', { value: '' }, '(MOZA tự chọn micro đầu tiên)'));
  const dsNguon = (o, ds, chon) => {
    const coSan = o.options[0].cloneNode(true);
    o.replaceChildren(coSan, ...ds.map((x) => h('option', { value: x.ten }, x.ten)));
    if (chon && !ds.some((x) => x.ten === chon)) o.append(h('option', { value: chon }, `${chon} (không thấy trong OBS)`));
    o.value = chon || '';
  };
  const taiNguon = (o) => api.get('/obs/nguon-am-thanh').then((kq) => {
    dsNguon(oNhac, kq.nguon, o.nguon_nhac || kq.doan.nguon_nhac);
    dsNguon(oNoi, kq.nguon.filter((x) => /input/.test(x.kieu)), o.nguon_noi || kq.doan.nguon_noi);
  }).catch(() => { dsNguon(oNhac, [], o.nguon_nhac); dsNguon(oNoi, [], o.nguon_noi); });
  for (const [o, k] of [[oNhac, 'nguon_nhac'], [oNoi, 'nguon_noi']]) {
    o.addEventListener('change', async () => {
      try { await api.put('/obs', { [k]: o.value || null }); toast('Đã lưu — bấm lại "Tạo cảnh Moza" để OBS gắn bộ lọc hạ nhạc'); } catch (e) { toast(e.message, true); }
    });
  }
  // F-155 (#170): cách Lên sóng — tự động (MOZA tạo live khi Page có quyền, không thì dùng khóa trong OBS) / luôn A / luôn B. Bấm là lưu.
  const oCach = h('select', {}, h('option', { value: 'tu_dong' }, 'Tự động — MOZA tạo live khi có quyền, không thì dùng khóa trong OBS'),
    h('option', { value: 'a' }, 'A — MOZA tạo live trên Page (cần quyền pages_manage_posts)'), h('option', { value: 'b' }, 'B — dùng khóa luồng đã dán trong OBS'));
  oCach.addEventListener('change', async () => {
    try { await api.put('/obs', { cach_len_song: oCach.value }); toast('Đã lưu cách Lên sóng'); } catch (e) { toast(e.message, true); }
  });
  // F-153: kiểm trước khi lên sóng — từng mục ✓ / ⚠ / ✗ + một câu sửa.
  const eKiem = h('ul', { class: 'kiem-song', hidden: true });
  const nutKiemSong = h('button', { class: 'btn small', type: 'button' }, 'Kiểm tra trước khi lên sóng');
  nutKiemSong.addEventListener('click', async () => {
    try {
      const kq = await dangLam(nutKiemSong, 'Đang kiểm…', () => api.get('/obs/kiem-tra-truoc-live'));
      eKiem.hidden = false;
      eKiem.replaceChildren(...kq.muc.map((x) => h('li', { class: `kiem-${x.ket}` }, h('b', {}, `${({ dat: '✓', canh_bao: '⚠', loi: '✗' })[x.ket]} ${x.ten}: `), x.chu)));
    } catch (e) { toast(e.message, true); }
  });
  const loi = h('p', { class: 'loi', role: 'alert' });
  const ve = (kq) => {
    const o = kq.obs_cai_dat || kq;
    const k = kq.canh?.obs;
    oCong.value = o.cong || 4455;
    oKhung.value = o.khung || 'doc';
    ctPhuDe.c.checked = o.phu_de !== false;
    ctBinhLuan.c.checked = o.binh_luan_len_song !== false;
    ctTing.c.checked = !!o.ting;
    oCach.value = o.cach_len_song || 'tu_dong';
    taiNguon(o);
    // replaceChildren của trình duyệt in cả null thành chữ "null": bỏ phần trống trước.
    eTT.replaceChildren(...[
      h('span', { class: `chip ${k?.ket_noi ? 'ok' : 'mute'}` }, k?.ket_noi ? `Đã nối OBS${k.phien_ban ? ` ${k.phien_ban}` : ''}` : 'Chưa nối OBS'), ' ',
      h('span', { class: `chip ${o.co_mat_khau ? 'ok' : 'warn'}` }, o.co_mat_khau ? 'Đã có mật khẩu' : 'Chưa có mật khẩu'),
      k?.loi ? h('span', { class: 'muted' }, ` · ${k.loi}`) : null].filter(Boolean));
  };
  const tai = () => api.get('/man-hinh').then(ve).catch((e) => { eTT.textContent = e.message; });
  const nutLuu = h('button', { class: 'btn primary small', type: 'button' }, 'Lưu');
  nutLuu.addEventListener('click', async () => {
    loi.textContent = '';
    try {
      await dangLam(nutLuu, 'Đang lưu…', () => api.put('/obs', { cong: Number(oCong.value), khung: oKhung.value, ...(oMk.value ? { mat_khau: oMk.value } : {}) }));
      oMk.value = '';
      toast('Đã lưu cài đặt OBS');
      tai();
    } catch (e) { loi.textContent = e.message; }
  });
  const nutKiem = h('button', { class: 'btn small', type: 'button' }, 'Kiểm tra kết nối');
  nutKiem.addEventListener('click', async () => {
    loi.textContent = '';
    try { await dangLam(nutKiem, 'Đang nối…', () => api.post('/obs/kiem-tra')); toast('Đã nối OBS'); } catch (e) { loi.textContent = e.message; }
    tai();
  });
  const nutTao = h('button', { class: 'btn small', type: 'button' }, 'Tạo cảnh Moza');
  nutTao.addEventListener('click', async () => {
    loi.textContent = '';
    try {
      const kq = await dangLam(nutTao, 'Đang tạo…', () => api.post('/obs/tao-canh'));
      toast(`Đã tạo ${kq.canh.length} cảnh Moza trong OBS${kq.nhac?.gan ? ' · nhạc tự hạ khi có tiếng nói' : ''}`);
      if (kq.canh_bao?.length) loi.textContent = kq.canh_bao.join(' ');
    } catch (e) { loi.textContent = e.message; }
    tai();
  });
  tai();
  return [
    eTT,
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', {}, 'Mật khẩu WebSocket'), oMk),
      h('label', { class: 'field' }, h('span', {}, 'Cổng'), oCong),
      h('label', { class: 'field' }, h('span', {}, 'Khung hình buổi live'), oKhung,
        h('p', { class: 'hint' }, 'Live bán hàng trên Facebook phần lớn là khung dọc. Đổi khung rồi bấm Lưu: Màn hình sản phẩm, Thanh chữ đổi bố cục ngay; bấm lại "Tạo cảnh Moza" để OBS đổi theo (dừng phát trước khi đổi).'))),
    h('div', { class: 'grid2' },
      h('label', { class: 'field' }, h('span', {}, 'Nguồn nhạc'), oNhac),
      h('label', { class: 'field' }, h('span', {}, 'Micro người nói'), oNoi)),
    h('label', { class: 'field' }, h('span', {}, 'Cách Lên sóng'), oCach,
      h('p', { class: 'hint' }, 'Nút "Lên sóng" ở Màn hình người dẫn luôn cần bấm hai lần để xác nhận. Cách A: khóa một lần, hết buổi là vô hiệu, MOZA trả lại cài đặt phát cũ của OBS.')),
    h('div', { class: 'field' }, h('span', {}, 'Trên sóng'), ctPhuDe.nhan, ctBinhLuan.nhan, ctTing.nhan,
      h('p', { class: 'hint' }, 'Bình luận lên sóng có dữ liệu khách (tên rút gọn, nội dung đã lọc) — nhờ người rành xem trước khi live thật.')),
    loi,
    eKiem,
    h('div', { class: 'nutbam' }, nutLuu, nutKiem, nutTao, nutKiemSong,
      h('a', { class: 'btn small', href: '/man-hinh-san-pham.html', target: '_blank', rel: 'noopener' }, 'Mở Màn hình sản phẩm')),
    huongDan(),
  ];
}
