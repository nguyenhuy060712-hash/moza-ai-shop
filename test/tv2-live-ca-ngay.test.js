'use strict';

/**
 * TV2 "Live cả ngày" (SPEC.md #172, #173; docs/18 mục 5, 5.9, 9): xếp lịch bằng mã, soạn cả ngày (AI giả — 0 đồng), duyệt cả ngày + câu hẹn
 * phiên sau do MOZA điền, thẻ 5 phút trước / bỏ lỡ (không bao giờ tự phát), Lên sóng từ lịch tạo phiên thật đúng cách dẫn, đăng / dời / hủy
 * buổi hẹn trên Facebook giả có xác nhận, hợp đồng Facebook +5 hành vi ở bản thật, Lên sóng vào buổi đã hẹn (cờ tuLich).
 */

process.env.MOZA_AI_GIA = '1';

const test = require('node:test');
const assert = require('node:assert/strict');
const { moCSDLTam, moPhanMem, taoSanPhamMau } = require('./ho-tro');

const NGAY_MS = 86400e3;
const ngayMai = () => new Date(Date.now() + 7 * 3600e3 + NGAY_MS).toISOString().slice(0, 10);
const luc = (ngay, gio) => new Date(`${ngay}T${gio}:00+07:00`).getTime();

function aiGia({ hongKhi = null } = {}) {
  const gia = require('../server/agent/nha-cung-cap/gia-mau');
  const yeuCau = [];
  const nha = { async goi(o) {
    yeuCau.push({ tinDau: o.lichSu[0].chu, khoaDem: o.khoaDem, luuDem: o.luuDem });
    if (hongKhi && hongKhi(o.lichSu[0].chu)) throw new Error('OpenAI báo lỗi (500) giả');
    return gia.goi(o);
  } };
  return { yeuCau, nhaCungCap: { openai: nha, gemini: nha, anthropic: nha } };
}

function sauMon() {
  taoSanPhamMau({ so: 12 });
  taoSanPhamMau({ so: 15, ten: 'Quần jean ống suông', danhMuc: 'quan_jean', gia: '350k' });
  taoSanPhamMau({ so: 21, ten: 'Váy midi hoa', danhMuc: 'dam_vay_lien', gia: '420k' });
  taoSanPhamMau({ so: 30, ten: 'Áo khoác dù', danhMuc: 'ao_khoac', gia: '390k' });
  taoSanPhamMau({ so: 40, ten: 'Túi đeo chéo', danhMuc: 'phu_kien', gia: '259k' });
  taoSanPhamMau({ so: 70, ten: 'Giày pickleball', danhMuc: 'giay_dep', gia: '1290k', co: ['40', '41'] });
  taoSanPhamMau({ so: 50, ten: 'Áo len mỏng', danhMuc: 'ao_len', gia: '310k' });
  taoSanPhamMau({ so: 51, ten: 'Quần short kaki', danhMuc: 'quan_short', gia: '220k' });
  taoSanPhamMau({ so: 99, ten: 'Áo hết hàng', ton: 0 });
}

test('xếp ngày bằng mã: mẫu theo giờ, không lặp kiểu / món hai phiên liền nhau, chỉ món còn hàng, tối người thật dẫn', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  sauMon();
  const ln = require('../server/nghiep-vu/lich-ngay');
  const mk = require('../server/nghiep-vu/mau-kich-ban');
  const ngay = ngayMai();
  const ds = ln.xepNgay({ ngay, khung: ['20:00', '12:00', '22:30'] });
  assert.deepEqual(ds.map((r) => r.gio), ['12:00', '20:00', '22:30']);
  assert.equal(mk.layMau(ds[0].mau).kieu, 'luot_nhanh');
  assert.ok(['mot_mon_chuyen_sau', 'phoi_do_combo', 'so_sanh'].includes(mk.layMau(ds[1].mau).kieu));
  assert.equal(mk.layMau(ds[2].mau).kieu, 'hoi_dap');
  assert.deepEqual(ds.map((r) => r.che_do), ['mai_dan', 'nguoi_that', 'mai_dan']);
  for (let i = 1; i < ds.length; i += 1) {
    assert.notEqual(mk.layMau(ds[i].mau).kieu, mk.layMau(ds[i - 1].mau).kieu, 'không lặp kiểu');
    assert.equal(ds[i].mon.filter((so) => ds[i - 1].mon.includes(so)).length, 0, 'không lặp món hai phiên liền nhau');
  }
  assert.ok(ds.every((r) => !r.mon.includes(99)), 'món hết hàng không lên lịch');
  assert.ok(ds.every((r) => r.trang_thai === 'de_xuat' && r.mon.length >= 1));
  assert.throws(() => ln.xepNgay({ ngay: '2020-01-01', khung: ['12:00'] }), (e) => e.ma === 'DU_LIEU_KHONG_HOP_LE');
  assert.throws(() => ln.xepNgay({ ngay, khung: [] }), (e) => e.ma === 'DU_LIEU_KHONG_HOP_LE');
  // Lịch ngày thắng lịch tuần (Y10): buổi kế + dòng lịch đọc giờ lịch ngày.
  const ll = require('../server/nghiep-vu/lich-live');
  assert.equal(ll.buoiKe(luc(ngay, '00:00')).gio, '12:00');
  assert.match(ll.dongLich(luc(ngay, '08:00')), /hôm nay: 12:00, 20:00, 22:30/);
});

test('soạn cả ngày (AI giả): lần lượt, khóa nhớ tạm cấp ngày, câu đã dùng, phiên lỗi không chặn phiên khác; duyệt cả ngày điền câu hẹn; đổi giờ / hủy điền lại', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  sauMon();
  const ln = require('../server/nghiep-vu/lich-ngay');
  const kb = require('../server/nghiep-vu/kich-ban');
  const ngay = ngayMai();
  ln.xepNgay({ ngay, khung: ['12:00', '20:00', '22:30'] });
  const mau20 = ln.layNgay(ngay)[1].mau;
  const { yeuCau, nhaCungCap } = aiGia({ hongKhi: (chu) => chu.includes(`"mau":"${mau20}"`) });
  const tien = [];
  const kq = await ln.soanCaNgay(ngay, { nhaCungCap, phat: (type, d) => tien.push({ type, ...d }) });
  assert.equal(kq.xong, 2);
  assert.equal(kq.loi.length, 1);
  assert.equal(kq.loi[0].gio, '20:00', 'phiên 2 lỗi');
  assert.ok(yeuCau.every((y) => y.khoaDem === `soan:${ngay}` && !y.luuDem), 'Y1: khóa nhớ tạm cấp ngày, giữ mặc định 30 phút (12h ghi 2,5 ×)');
  assert.match(yeuCau[0].tinDau, /bằng ĐÚNG chữ \{phien_sau\}/);
  assert.match(yeuCau.at(-1).tinDau, /Câu đã dùng ở các phiên trước hôm nay/, 'phiên sau có câu đã dùng');
  assert.ok(tien.some((x) => x.type === 'lich_ngay.soan' && x.xong));
  let ds = ln.layNgay(ngay);
  assert.deepEqual(ds.map((r) => r.trang_thai), ['da_soan', 'de_xuat', 'da_soan']);
  assert.ok(ds[1].ly_do);
  // Soạn lại: chỉ phiên còn "đề xuất".
  const k2 = await ln.soanCaNgay(ngay, { nhaCungCap: aiGia().nhaCungCap });
  assert.equal(k2.xong, 1);

  // Một nháp còn lỗi đỏ ("sắp hết") → giữ lại khi duyệt cả ngày.
  const nk = require('../server/nghiep-vu/nhap-kich-ban');
  ds = ln.layNgay(ngay);
  const n3 = nk.layNhap(ds[2].nhap_id);
  nk.ghiNhap(n3.id, n3.phien_ban, { doan: n3.doan.map((d, i) => (i === 1 ? { ...d, loi_nhac: `${d.loi_nhac}\n- Mẫu này sắp hết rồi cả nhà.` } : d)) });
  const dy = ln.duyetCaNgay(ngay);
  assert.equal(dy.duyet, 2);
  assert.equal(dy.giu.length, 1);
  assert.match(dy.giu[0].ly_do, /lỗi đỏ/);
  ds = dy.phien;
  assert.deepEqual(ds.map((r) => r.trang_thai), ['da_duyet', 'da_duyet', 'da_soan']);
  const cuoi = (id) => kb.layKichBan(id).doan.at(-1).loi_nhac;
  assert.match(cuoi(ds[0].kich_ban_id), /quay lại 20 giờ tối nay shop live tiếp với /, 'câu hẹn phiên sau do MOZA điền');
  assert.doesNotMatch(cuoi(ds[0].kich_ban_id), /\{phien_sau\}/);
  assert.match(cuoi(ds[1].kich_ban_id), /22 giờ 30 tối nay/);
  // Đổi giờ phiên 20:00 → 21:00: câu của phiên 12:00 điền lại.
  await ln.suaPhien(ds[1].id, { gio: '21:00' });
  assert.match(cuoi(ds[0].kich_ban_id), /21 giờ tối nay/);
  assert.doesNotMatch(cuoi(ds[0].kich_ban_id), /20 giờ tối nay/);
  // Hủy phiên 21:00 → phiên 12:00 hẹn 22:30.
  await ln.suaPhien(ds[1].id, { huy: true });
  assert.match(cuoi(ds[0].kich_ban_id), /22 giờ 30 tối nay/);
  // Duyệt lẻ phiên cuối (sau khi sửa) cũng điền câu hẹn: phiên cuối ngày không có phiên kế → báo trên Page.
  const n3b = nk.layNhap(ds[2].nhap_id);
  nk.ghiNhap(n3b.id, n3b.phien_ban, { doan: n3b.doan.map((d, i) => (i === 1 ? { ...d, loi_nhac: d.loi_nhac.replace('\n- Mẫu này sắp hết rồi cả nhà.', '') } : d)) });
  nk.duyet(n3b.id);
  ds = ln.layNgay(ngay);
  assert.equal(ds[2].trang_thai, 'da_duyet');
  assert.match(cuoi(ds[2].kich_ban_id), /buổi sau — lịch shop báo trên Page/);
});

test('tới giờ: thẻ 5 phút trước, quá 15 phút → bỏ lỡ (không tự phát); Lên sóng từ thẻ tạo phiên THẬT đúng cách dẫn; phiên trước còn mở → báo', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  sauMon();
  const ln = require('../server/nghiep-vu/lich-ngay');
  const live = require('../server/nghiep-vu/live');
  const ngay = ngayMai();
  ln.xepNgay({ ngay, khung: ['12:00', '20:00'] });
  await ln.soanCaNgay(ngay, { nhaCungCap: aiGia().nhaCungCap });
  ln.duyetCaNgay(ngay);
  assert.equal(ln.sapToi(luc(ngay, '11:50')).the, null, 'còn 10 phút: chưa hiện thẻ');
  const s = ln.sapToi(luc(ngay, '11:56'));
  assert.equal(s.the.gio, '12:00');
  assert.equal(s.ke.gio, '12:00');
  assert.equal(live.phienDangMo(), null, 'không tự tạo phiên, không tự phát');
  // Bấm Lên sóng trên thẻ → phiên thật, Mai dẫn chính, đúng kịch bản; chưa phát (phát qua nút Lên sóng có mã xác nhận).
  const { phien, lich } = ln.taoPhienTuLich(s.the.id);
  assert.equal(phien.dien_tap, false);
  assert.equal(phien.che_do_ai, 'noi');
  assert.equal(phien.mai_dan, true);
  assert.equal(phien.kich_ban_id, s.the.kich_ban_id);
  assert.equal(phien.trang_thai, 'cho_live');
  assert.equal(lich.trang_thai, 'dang_live');
  // Phiên 20:00 tới giờ khi phiên 12:00 còn mở → báo, không tự kết thúc phiên trước.
  const p20 = ln.layNgay(ngay).find((r) => r.gio === '20:00');
  assert.throws(() => ln.taoPhienTuLich(p20.id), (e) => e.ma === 'PHIEN_DANG_MO');
  live.ketThucPhien(phien.id);
  assert.equal(ln.layNgay(ngay)[0].trang_thai, 'xong');
  // Quá 15 phút chưa bấm → bỏ lỡ.
  const sau = ln.layNgay(ngay, { bayGio: luc(ngay, '20:16') });
  assert.equal(sau.find((r) => r.gio === '20:00').trang_thai, 'bo_lo');
  assert.equal(live.phienDangMo(), null);
  // Người thật dẫn (tối) → Co-host được nói.
  const p = ln.taoPhienTuLich(p20.id).phien;
  assert.equal(p.che_do_ai, 'noi');
  assert.equal(p.mai_dan, false);
});

test('đăng lịch lên Page (Facebook giả): phải xác nhận; hẹn giờ không ghi giá; dời giờ / hủy theo lịch; thiếu điều kiện → báo rõ', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  sauMon();
  const ln = require('../server/nghiep-vu/lich-ngay');
  const { FacebookGia } = require('../server/facebook/gia');
  const fb = new FacebookGia();
  const layFb = () => fb;
  const ngay = ngayMai();
  ln.xepNgay({ ngay, khung: ['12:00', '20:00'] });
  await ln.soanCaNgay(ngay, { nhaCungCap: aiGia().nhaCungCap });
  ln.duyetCaNgay(ngay);
  const se = ln.seDang(ngay);
  assert.equal(se.length, 2);
  assert.doesNotMatch(`${se[0].tieu_de}\n${se[0].mo_ta}`, /\d+\.\d{3}|\d+k\b|đ\b/u, 'Y8: buổi hẹn không ghi giá');
  await assert.rejects(ln.dangLenPage(ngay, { layFb }), (e) => e.ma === 'CHUA_XAC_NHAN');
  assert.equal(fb.meta.lives.size, 0);
  const kq = await ln.dangLenPage(ngay, { xacNhan: true, layFb });
  assert.equal(kq.dang.length, 2);
  const hen = [...fb.meta.lives.values()];
  assert.ok(hen.every((l) => l.trang_thai === 'SCHEDULED_UNPUBLISHED'));
  assert.equal(hen[0].ke_hoach_ms, luc(ngay, '12:00'));
  let ds = ln.layNgay(ngay);
  assert.deepEqual(ds.map((r) => r.trang_thai), ['da_dang_fb', 'da_dang_fb']);
  await ln.suaPhien(ds[0].id, { gio: '12:30' }, { layFb });
  assert.equal(fb.meta.lives.get(ds[0].fb_live_id).ke_hoach_ms, luc(ngay, '12:30'));
  await ln.suaPhien(ds[1].id, { huy: true }, { layFb });
  assert.equal(fb.meta.lives.get(ds[1].fb_live_id).trang_thai, 'SCHEDULED_CANCELED');
  ds = ln.layNgay(ngay);
  assert.equal(ds[1].trang_thai, 'huy');
  assert.equal((await ln.dangLenPage(ngay, { xacNhan: true, layFb })).dang.length, 0, 'không đăng lại buổi đã đăng');
  // Page chưa đủ 100 người theo dõi → báo rõ, dừng.
  const ngay2 = new Date(Date.now() + 7 * 3600e3 + 2 * NGAY_MS).toISOString().slice(0, 10);
  ln.xepNgay({ ngay: ngay2, khung: ['12:00'] });
  await ln.soanCaNgay(ngay2, { nhaCungCap: aiGia().nhaCungCap });
  ln.duyetCaNgay(ngay2);
  fb.meta.loiTaoLive = 'page_nho';
  const k2 = await ln.dangLenPage(ngay2, { xacNhan: true, layFb });
  assert.equal(k2.dang.length, 0);
  assert.match(k2.loi[0].ly_do, /100 người theo dõi/);
});

test('hợp đồng Facebook TV2: bản thật (Graph) và bản giả cùng kết quả hẹn / dời / đọc / phát / hủy', async () => {
  const { FacebookGia } = require('../server/facebook/gia');
  const { thatTrenMetaGia } = require('./ho-tro-fb');
  const chay = async (fb, gia) => {
    const bd = new Date(Date.now() + 3600e3).toISOString();
    const r = await fb.henLive({ tieu_de: 'Hẹn', mo_ta: 'x', bat_dau_luc: bd });
    const l = gia.meta.lives.get(r.id);
    const ra = { trang_thai: l.trang_thai, gio: l.ke_hoach_ms === Math.floor(new Date(bd).getTime() / 1000) * 1000 };
    await fb.doiGioLive(r.id, new Date(Date.now() + 7200e3).toISOString());
    ra.doi = l.ke_hoach_ms > new Date(bd).getTime();
    const d = await fb.docLive(r.id);
    ra.dia_chi = /\/rtmp\//.test(d.secure_stream_url);
    gia.phatLuongGia(r.id);
    await fb.phatLiveHen(r.id);
    ra.phat = l.trang_thai;
    const r2 = await fb.henLive({ tieu_de: 'Hẹn 2', mo_ta: '', bat_dau_luc: bd });
    await fb.huyLiveHen(r2.id);
    ra.huy = gia.meta.lives.get(r2.id).trang_thai;
    return ra;
  };
  const gia1 = new FacebookGia();
  const gia2 = new FacebookGia();
  const { that, fetch: f } = thatTrenMetaGia(gia2);
  const a = await chay(gia1, gia1);
  const b = await chay(that, gia2);
  assert.deepEqual(a, { trang_thai: 'SCHEDULED_UNPUBLISHED', gio: true, doi: true, dia_chi: true, phat: 'LIVE', huy: 'SCHEDULED_CANCELED' });
  assert.deepEqual(b, a);
  const duong = f.goi.map((g) => `${g.phuong} ${g.duong.replace(/\/[\w.]+/, '/X')}`);
  for (const x of ['POST /X/live_videos', 'POST /X', 'GET /X', 'DELETE /X']) assert.ok(duong.includes(x), x);
});

test('API lịch ngày: xếp, soạn chạy nền (bấm hai lần → 409), duyệt, sắp tới; đăng Page thiếu xác nhận → 409', async (t) => {
  const pm = await moPhanMem();
  t.after(pm.dong);
  sauMon();
  const ngay = ngayMai();
  let r = await pm.goi('POST', '/api/lich-ngay/xep', { ngay, khung: ['12:00', '20:00'] });
  assert.equal(r.ma, 200, r.chu);
  assert.equal(r.than.phien.length, 2);
  r = await pm.goi('POST', '/api/lich-ngay/soan', { ngay });
  assert.equal(r.ma, 202, r.chu);
  const r2 = await pm.goi('POST', '/api/lich-ngay/soan', { ngay });
  assert.equal(r2.ma, 409);
  for (let i = 0; i < 100; i += 1) {
    const x = await pm.goi('GET', `/api/lich-ngay?ngay=${ngay}`);
    if (x.than.phien.every((p) => p.trang_thai === 'da_soan')) break;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  r = await pm.goi('POST', '/api/lich-ngay/duyet', { ngay });
  assert.equal(r.ma, 200, r.chu);
  assert.equal(r.than.duyet, 2);
  r = await pm.goi('POST', '/api/lich-ngay/dang-fb', { ngay });
  assert.equal(r.ma, 409);
  r = await pm.goi('GET', '/api/lich-ngay/sap-toi');
  assert.equal(r.ma, 200);
});

test('xếp ngày: món phải hợp lĩnh vực của mẫu — shop chỉ bán rau không bị xếp "Phối đồ / combo"', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  for (const [so, ten] of [[50, 'Su su'], [51, 'Bắp cải'], [52, 'Cải xoong'], [53, 'Cải ngồng'], [54, 'Cà chua'], [55, 'Bí ngô non'], [56, 'Súp lơ']]) {
    taoSanPhamMau({ so, ten, danhMuc: 'rau_la', gia: '25k', mau: ['Tươi'], co: [] });
  }
  const ln = require('../server/nghiep-vu/lich-ngay');
  const mk = require('../server/nghiep-vu/mau-kich-ban');
  for (let i = 1; i <= 3; i += 1) { // tối xoay vòng 3 kiểu theo ngày
    const ngay = new Date(Date.now() + 7 * 3600e3 + i * NGAY_MS).toISOString().slice(0, 10);
    for (const r of ln.xepNgay({ ngay, khung: ['07:00', '20:00'] })) {
      const m = mk.layMau(r.mau);
      assert.ok(m.linh_vuc.includes('tat_ca') || m.linh_vuc.includes('thuc_pham_tuoi'), `${ngay} ${r.gio}: ${r.mau}`);
    }
  }
});
