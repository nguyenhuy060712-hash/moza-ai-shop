'use strict';

/* Màn hình sản phẩm (SPEC.md #90) — trang riêng cho OBS, không dùng khung giao diện của MOZA. */

(() => {
  const khung = document.getElementById('khung');
  let henAnh = null;

  const el = (the, lop, con = []) => {
    const e = document.createElement(the);
    if (lop) e.className = lop;
    for (const c of [].concat(con)) if (c != null && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return e;
  };
  const anh = (url, lop = '') => { const i = el('img', lop); if (url) i.src = url; i.alt = ''; return i; };
  // Khung dọc 9:16: bố cục bản gọn #171 (HT3, docs/thiet-ke-obs 03–07).
  const laDoc = () => document.documentElement.classList.contains('doc');

  /** Ảnh lướt, phóng chậm (trình chiếu). */
  function chayAnh(hop, ds, moiMs = 6000) {
    clearInterval(henAnh);
    const imgs = ds.map((a) => { const i = anh(a.url); hop.append(i); return i; });
    if (!imgs.length) return;
    let k = 0;
    imgs[0].classList.add('hien');
    if (imgs.length > 1) {
      henAnh = setInterval(() => {
        imgs[k].classList.remove('hien');
        k = (k + 1) % imgs.length;
        // Chạy lại hiệu ứng phóng
        void imgs[k].offsetWidth;
        imgs[k].classList.add('hien');
      }, moiMs);
    }
  }

  // Gom theo màu: "Trắng  S M L XL" — mỗi màu một dòng, cỡ hết hàng gạch đi.
  const chips = (s) => {
    const nhom = new Map();
    for (const p of s.con_hang) {
      const [mau, co] = p.nhan.includes('/') ? p.nhan.split('/') : [p.nhan, null];
      if (!nhom.has(mau)) nhom.set(mau, []);
      nhom.get(mau).push({ co, con: p.con, sapHet: p.sap_het });
    }
    return el('div', 'mau-ds', [...nhom].map(([mau, ds]) => el('div', 'mau-dong', [
      el('b', '', mau),
      ...ds.map((x) => el('span', `chip${x.con <= 0 ? ' het' : ''}`, [x.co || (x.con > 0 ? 'còn hàng' : 'hết'), x.sapHet ? el('i', '', `còn ${x.con}`) : null])),
    ])));
  };
  const gia = (s) => el('div', 'gia', [s.nhan_gia ? el('span', 'nhan-gia', s.nhan_gia) : null, el('b', '', s.gia), s.gia_goc ? el('s', '', s.gia_goc) : null]);
  const chot = (s) => el('div', 'chot', ['Chốt: ', el('span', '', s.cu_phap)]);
  // Y9 (docs/16 4.14): thanh dưới trùng thẻ món Z4 của Thanh chữ (Thanh chữ luôn ở trên cảnh Sản phẩm) → khung dọc bỏ; ngang giữ.
  const thanhDuoi = (s) => (document.documentElement.classList.contains('doc') ? null : el('div', 'thanh-duoi', [el('span', 'so', `Số ${s.so}`), s.ten, el('b', '', s.gia)]));

  function veGioiThieu(h) {
    const s = h.san_pham;
    const trai = el('div', 'anh-lon');
    const phai = el('div', 'phai', [
      el('span', 'so', `SỐ ${s.so}`), el('div', 'ten', s.ten), gia(s),
      s.diem_noi_bat.length ? el('ul', 'diem', s.diem_noi_bat.slice(0, 3).map((d) => el('li', '', d))) : null,
      chips(s), chot(s),
    ]);
    chayAnh(trai, s.anh);
    const hop = el('div', 'hop', [trai, phai]);
    if (!laDoc()) return hop;
    // Dọc: ô các màu (một ảnh mỗi màu, tối đa 3) bên phải ảnh lớn + tối đa 3 điểm nổi bật dưới ảnh. Tên / giá / cách chốt do thẻ món lo.
    const mau = [...new Map(s.anh.filter((a) => a.mau).map((a) => [a.mau, a])).values()].slice(0, 3);
    if (mau.length > 1) hop.append(el('div', 'the-mau', mau.map((a) => el('div', a.mau === s.anh[0]?.mau ? 'chon' : '', [anh(a.url), el('span', '', a.mau)]))));
    const diem = s.diem_noi_bat.slice(0, 3).map((d) => (d.length > 34 ? `${d.slice(0, 33)}…` : d));
    return diem.length ? el('div', '', [hop, el('div', 'diem-chip', diem.map((d) => el('span', '', d)))]) : hop;
  }

  function veAnh(h) {
    const s = h.san_pham;
    const luoi = el('div', 'luoi-anh', h.anh_chon.slice(0, 3).map((a) => el('div', '', anh(a.url))));
    const phai = el('div', 'phai', [el('span', 'so', `SỐ ${s.so}`), el('div', 'tieu-de', h.mau_sac ? `Màu ${h.mau_sac}` : s.ten),
      el('div', 'phu', s.ten), gia(s), chot(s)]);
    phai.style.flex = '0 0 620px';
    return el('div', 'hop', [luoi, phai]);
  }

  function veBangSize(h) {
    const s = h.san_pham;
    const b = h.bang_size;
    const bang = el('table', '', [
      el('tr', '', [el('th', '', 'Cỡ'), ...b.ten_cot.map((c) => el('th', '', c))]),
      ...b.hang.map((r) => el('tr', (h.dong_hop || []).includes(r.co) ? 'hop-ban' : '', [el('td', '', r.co), ...b.cot.map((c) => el('td', '', r[c] || '—'))])),
    ]);
    const trai = el('div', 'anh-lon');
    trai.style.flex = '0 0 620px';
    chayAnh(trai, s.anh);
    return el('div', 'hop', [trai, el('div', 'phai', [
      el('div', 'tieu-de', `Bảng size · Số ${s.so}`),
      // F-82: không in số đo của khách lên sóng — chỉ size gợi ý.
      el('div', 'phu', h.dong_hop?.length ? `Size gợi ý: ${h.dong_hop.join(' hoặc ')}` : b.ten),
      bang, chot(s),
    ])]);
  }

  function veChiTiet(h) {
    const s = h.san_pham;
    const trai = el('div', 'anh-lon');
    trai.style.flex = '0 0 700px';
    chayAnh(trai, s.anh);
    return el('div', 'hop', [trai, el('div', 'phai', [
      el('span', 'so', `SỐ ${s.so}`), el('div', 'tieu-de', s.ten),
      el('ul', 'diem', [...h.thong_so.map((t) => el('li', '', `${t.ten}: ${t.gia_tri}`)), ...h.mo_ta.slice(0, 3).map((m) => el('li', '', m.length > 110 ? `${m.slice(0, 108)}…` : m))]),
    ])]);
  }

  function vePhoi(h) {
    const mon = (s) => el('div', 'mon', [el('div', '', anh(s.anh[0]?.url)), el('p', '', [`Số ${s.so} · ${s.ten} `, el('span', '', s.gia)])]);
    return el('div', 'phoi', [mon(h.san_pham), el('div', 'cong', '+'), mon(h.san_pham_2)]);
  }

  function veDanhSach(h) {
    return el('div', '', [
      el('div', 'dau-ds tieu-de', `${h.shop} · hôm nay có`),
      el('div', 'ds', h.san_pham_ds.map((s) => el('div', `o${s.het ? ' het' : ''}`, [anh(s.anh), el('span', 'nhan-so', s.so), el('p', '', s.ten), el('b', 'gia-o', s.het ? 'hết hàng' : s.gia)]))),
    ]);
  }

  function veTrinhChieu(h) {
    const t = el('div', 'toan');
    chayAnh(t, h.san_pham.anh, 5000);
    const td = thanhDuoi(h.san_pham);
    if (td) t.append(td);
    return t;
  }

  /**
   * F-156 (#169): video phát TRỌN MỘT LẦN (không lặp) rồi giữ khung cuối — không đen màn; thẻ món của Thanh chữ vẫn ở trên.
   * Tiếng theo từng video (`co_tieng`, mặc định tắt); bản xem trước (`?xem_truoc=1`, Màn hình người dẫn) LUÔN tắt tiếng — nếu không
   * tiếng video ra loa phòng và lọt micro Mai (Y11). Trong OBS: phát lại từ đầu khi nguồn lên sóng (trang chạy ngầm từ trước).
   */
  const XEM_TRUOC = new URLSearchParams(location.search).get('xem_truoc') === '1';
  let videoDang = null;
  function chayLai(v) {
    try { v.currentTime = 0; } catch { /* chưa có dữ liệu */ }
    const p = v.play();
    // Có tiếng mà trình duyệt chặn tự phát (trang mở ngoài OBS): phát không tiếng còn hơn đứng hình.
    p?.catch?.(() => { v.muted = true; v.play().catch(() => {}); });
  }
  function veVideo(h) {
    const v = el('video', 'chinh');
    Object.assign(v, { src: h.video.url, muted: XEM_TRUOC || !h.video.co_tieng, autoplay: true, loop: false, playsInline: true, preload: 'auto' });
    // #171: video quay ngang → dải giữa khung dọc + nền là chính video phóng to làm mờ (không ô dữ liệu nào — tự đo khi tải xong).
    v.addEventListener('loadedmetadata', () => {
      const hop = v.parentElement;
      if (!hop || !laDoc() || !(v.videoWidth > v.videoHeight) || hop.classList.contains('ngang')) return;
      hop.classList.add('ngang');
      const mo = el('video', 'mo');
      Object.assign(mo, { src: v.src, muted: true, autoplay: true, loop: false, playsInline: true, preload: 'auto' });
      hop.prepend(mo);
      const theo = () => { if (Math.abs(mo.currentTime - v.currentTime) > 0.3) { try { mo.currentTime = v.currentTime; } catch { /* chưa có dữ liệu */ } } };
      v.addEventListener('timeupdate', theo);
      v.addEventListener('play', () => { theo(); mo.play().catch(() => {}); });
      v.addEventListener('pause', () => mo.pause());
    });
    if (h.san_pham?.anh?.[0]?.url) v.poster = h.san_pham.anh[0].url; // video chưa tải kịp: thấy ảnh món, không màn đen
    v.addEventListener('ended', () => { try { v.currentTime = Math.max(0, v.duration - 0.05); } catch { /* giữ */ } v.pause(); });
    videoDang = v;
    // Bản vẽ 16–18: nhãn loại video · màu, "có tiếng", thanh tiến độ (+ giờ ở khung ngang) (chỉ từ video đang phát).
    const tienDo = el('i');
    const gio = el('span', 'gio');
    const mmss = (x) => (Number.isFinite(x) ? `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}` : '');
    v.addEventListener('timeupdate', () => {
      if (!v.duration) return;
      tienDo.style.width = `${Math.min(100, (v.currentTime / v.duration) * 100)}%`;
      gio.textContent = `${mmss(v.currentTime)} / ${mmss(v.duration)}`;
    });
    const ten = `▶ ${LOAI_VIDEO[h.video.loai] || 'Video'}${h.video.mau ? ` · màu ${h.video.mau.toLowerCase()}` : ''}`;
    // F-81: video AI dựng từ ảnh — chỉ chiếu ở buổi tập, có nhãn.
    return el('div', 'toan', [v, el('span', 'nhan-vd', ten), h.video.co_tieng ? el('span', 'tieng', '🔊 có tiếng') : null,
      h.video.dung_thu ? el('span', 'nhan-dung-thu', 'Video dựng thử') : null, gio, el('div', 'tien-do', tienDo), thanhDuoi(h.san_pham)].filter(Boolean));
  }
  const LOAI_VIDEO = { mac_thu: 'Video mặc thử', can_chat_lieu: 'Cận chất liệu', xoay_360: 'Xoay 360°', so_mau: 'So màu', khac: 'Video' };
  // obs-browser: nguồn vừa lên sóng → video chạy lại từ đầu (không phát dở từ giữa).
  window.addEventListener('obsSourceActiveChanged', (e) => { if (e.detail?.active && videoDang?.isConnected) chayLai(videoDang); });

  /** Sắp bắt đầu: tên shop, đồng hồ đếm tới giờ live, lưới tối đa 8 món (ảnh + số + giá). */
  let henDem = null;
  function veSapBatDau(h) {
    const doc = laDoc();
    const dem = el('div', doc ? 'dong-ho' : 'dem', '');
    const chu = el('div', doc ? 'lon' : 'dem-chu', doc ? 'Sắp bắt đầu' : h.den ? 'Live bắt đầu sau' : 'Live sắp bắt đầu');
    clearInterval(henDem);
    const ve = () => {
      if (!h.den) { dem.textContent = ''; return; }
      const giay = Math.max(0, Math.round((new Date(h.den) - Date.now()) / 1000));
      dem.textContent = `${String(Math.floor(giay / 60)).padStart(2, '0')}:${String(giay % 60).padStart(2, '0')}`;
      if (!giay) chu.textContent = 'Bắt đầu ngay đây!';
    };
    ve();
    if (h.den) henDem = setInterval(ve, 1000);
    if (doc) {
      // Bản vẽ 06: tối đa 6 món (3 cột × 2 hàng) — giá gạch chỉ khi máy chủ gửi giá thật (F-158); cú pháp mẫu thật của món đầu.
      const ds = (h.san_pham_ds || []).slice(0, 6);
      const coGiaLive = ds.some((s) => s.nhan_gia_ngan === 'Giá live');
      const phu = [ds.length ? `${(h.san_pham_ds || []).length} món hôm nay` : '', coGiaLive ? 'giá live chỉ trong buổi' : ''].filter(Boolean).join(' · ');
      return el('div', 'sbd', [el('div', 'shop', `${h.shop || 'Moza'} · live hôm nay`), chu, dem, phu ? el('div', 'phu-sbd', phu) : null,
        el('div', 'luoi', ds.map((s) => el('div', `o${s.het ? ' het' : ''}`, [anh(s.anh), el('span', 'so-o', s.so), el('div', 't', s.ten),
          el('div', 'g', s.het ? 'hết hàng' : [s.gia, s.gia_goc ? el('s', '', s.gia_goc) : null])]))),
        h.cu_phap_mau ? el('div', 'cp', ['Đặt hàng: bình luận ', el('b', '', h.cu_phap_mau)]) : null]);
    }
    return el('div', 'sap', [el('h1', '', h.shop || 'Moza'), chu, dem,
      el('div', 'ds', (h.san_pham_ds || []).map((s) => el('div', `o${s.het ? ' het' : ''}`, [anh(s.anh), el('span', 'nhan-so', s.so), el('p', '', s.ten), el('b', 'gia-o', s.het ? 'hết hàng' : s.gia)])))]);
  }

  /** Cảm ơn cuối buổi: số đơn đã chốt, 3 món được chốt nhiều nhất, buổi sau (nếu có lịch). Chỉ số thật. */
  function veCamOnBuoi(h) {
    if (laDoc()) {
      // Bản vẽ 07: số đơn thật, 3 món được chốt nhiều nhất (ảnh · tên · số đơn), lịch buổi sau nếu có.
      const xacNhan = h.so_don ? 'Shop đang nhắn Messenger xác nhận từng đơn' : null;
      const lich = h.buoi_sau ? ['Hẹn cả nhà buổi sau: ', el('b', '', h.buoi_sau), ...(xacNhan ? [el('br'), xacNhan] : [])] : xacNhan;
      return el('div', 'sbd', [el('div', 'shop', h.shop || ''), el('div', 'lon', 'Cảm ơn cả nhà!'),
        h.so_don ? el('div', 'so-don', [el('b', '', h.so_don), el('span', '', 'đơn đã chốt trong buổi')]) : null,
        h.mon_chot?.length ? el('div', 'top3', [el('h4', '', 'ĐƯỢC CHỐT NHIỀU NHẤT'),
          ...h.mon_chot.map((m) => el('div', 'd', [anh(m.anh), el('div', 't', [`${m.ten} · số ${m.so}`, m.gia ? el('small', '', m.gia) : null]), el('div', 'n', `${m.don} đơn`)]))]) : null,
        lich ? el('div', 'lich', lich) : null]);
    }
    return el('div', 'cam-on-buoi', [
      el('h1', '', 'Cảm ơn cả nhà!'),
      h.so_don ? el('div', 'so-don', [el('b', '', h.so_don), ' đơn đã chốt buổi này']) : null,
      h.mon_chot?.length ? el('ol', '', h.mon_chot.map((m) => el('li', '', [el('span', '', `Số ${m.so}`), m.ten]))) : null,
      h.buoi_sau ? el('div', 'sau', ['Hẹn buổi sau: ', el('b', '', h.buoi_sau)]) : null,
      el('div', 'sau', h.shop || ''),
    ]);
  }

  // F-104: "Khách mặc thật" — tối đa 4 ảnh đã duyệt (đã che mặt), mỗi ảnh ghi "Khách thật · mặc size M". Không tên, không số đo.
  function veKhachMac(h) {
    const s = h.san_pham;
    const luoi = el('div', 'luoi-anh khach-mac', h.anh_khach.slice(0, 4).map((a) => el('div', '', [anh(a.url), el('span', 'nhan-khach', a.chu)])));
    const phai = el('div', 'phai', [el('span', 'so', `SỐ ${s.so}`), el('div', 'tieu-de', 'Khách mặc thật'), el('div', 'phu', s.ten), gia(s), chot(s)]);
    phai.style.flex = '0 0 560px';
    return el('div', 'hop', [luoi, phai]);
  }

  const veCho = (h) => el('div', 'cho', [el('h1', '', h.shop || 'Moza'), el('p', '', 'Đang live — bình luận "chốt" + số sản phẩm để đặt hàng')]);

  const VE = { gioi_thieu: veGioiThieu, anh: veAnh, bang_size: veBangSize, chi_tiet: veChiTiet, phoi_do: vePhoi, danh_sach: veDanhSach,
    trinh_chieu: veTrinhChieu, video: veVideo, khach_mac: veKhachMac, cho: veCho, sap_bat_dau: veSapBatDau, cam_on_buoi: veCamOnBuoi };

  let khoaCu = '';
  function hien(h) {
    // Cùng nội dung (chỉ đổi còn hàng) thì vẽ lại không hiệu ứng mờ dần.
    const khoa = JSON.stringify([h.mau, h.san_pham?.so, h.mau_sac, h.dong_hop, h.video?.url, h.mau === 'video' ? h.luc_chieu : null, h.san_pham_2?.so, h.anh_khach?.map((a) => a.url)]);
    // Video đang phát mà chỉ còn hàng đổi: không vẽ lại (vẽ lại là video chạy lại từ đầu).
    if (khoa === khoaCu && h.mau === 'video' && videoDang?.isConnected) return;
    let noi;
    try { noi = (VE[h.mau] || veCho)(h); } catch (e) { console.error(e); noi = veCho(h); }
    if (h.mau !== 'video') videoDang = null;
    if (h.mau !== 'sap_bat_dau') clearInterval(henDem);
    const moi = el('div', `canh m-${h.mau}`, noi);
    const cu = [...khung.children];
    khung.append(moi);
    if (khoa === khoaCu) { moi.classList.add('hien'); cu.forEach((c) => c.remove()); return; }
    khoaCu = khoa;
    // setTimeout thay cho requestAnimationFrame: nguồn trình duyệt OBS / tab ẩn có thể ngừng vẽ khung, nội dung sẽ mờ mãi.
    setTimeout(() => moi.classList.add('hien'), 30);
    setTimeout(() => cu.forEach((c) => c.remove()), 500);
  }

  // Nhãn AI (F-75, #171): huy hiệu "AI" hiện suốt khi có phiên mà AI không tắt; câu "Trợ lý AI · Phụ trách…" ở aria-label.
  function hienNhanAi(n) {
    const e = document.getElementById('nhan-ai');
    if (!e || !n) return;
    e.replaceChildren(el('b', '', n.chu || 'AI'));
    e.setAttribute('aria-label', n.mo_ta || 'Trợ lý AI');
    e.classList.toggle('hien', !!n.hien);
  }

  // Khung dọc 9:16 (mặc định, 1080×1920) hoặc ngang 16:9 — theo Cài đặt → OBS; đổi là trang đổi bố cục ngay.
  const datKhung = (k) => document.documentElement.classList.toggle('doc', k !== 'ngang');
  datKhung(new URLSearchParams(location.search).get('khung') || 'doc');
  async function taiLai() {
    try { const r = await fetch('/api/man-hinh'); if (r.ok) { const j = await r.json(); datKhung(j.obs_cai_dat?.khung); hien(j.hien); hienNhanAi(j.nhan_ai); } } catch { /* máy chủ chưa chạy */ }
  }

  let lanThu = 0;
  function noi() {
    const ws = new WebSocket(`ws://${location.host}/ws?kenh=obs`);
    ws.onopen = () => { lanThu = 0; taiLai(); };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === 'mhsp.hien') hien(m);
      else if (m.type === 'mhsp.nhan_ai') hienNhanAi(m);
      else if (m.type === 'mhsp.khung') datKhung(m.khung);
    };
    ws.onclose = () => setTimeout(noi, Math.min(10000, 1000 * 2 ** lanThu++));
  }
  hien({ mau: 'cho', shop: '' });
  noi();
})();
