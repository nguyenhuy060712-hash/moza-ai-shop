'use strict';

/**
 * HT3 "Màn gọn cho điện thoại" (SPEC.md #171, F-158; phiếu docs/phieu-ht3.md; bản vẽ docs/thiet-ke-obs):
 * tối đa 3 lớp (thẻ Z2 chờ khi khung ảnh Z3 đang hiện và ngược lại), Z3 chỉ khi có điều mới, cảnh mặc định Phòng live,
 * thẻ Cách đặt 2 bước, nhãn AI chỉ huy hiệu, giá khuyến mại chỉ từ giá thật. Không gọi mạng.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { moCSDLTam, taoSanPhamMau } = require('./ho-tro');

const GOC = path.join(__dirname, '..');
const doc = (f) => fs.readFileSync(path.join(GOC, f), 'utf8');

test('F-158 giá trên thẻ món: giá live → "Giá live" (giá gạch chỉ khi có bằng chứng); giá gốc có bằng chứng → "−N %"; không có thì chỉ giá bán', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const sp = require('../server/nghiep-vu/san-pham');
  const live = require('../server/nghiep-vu/live');
  const { theSanPham } = require('../server/man-hinh-san-pham');
  const mau = taoSanPhamMau({ gia: '299k', them: { gia_goc: '345k' } });
  // Chưa có đơn đã giao ở giá gốc → không có bằng chứng → không gạch, không nhãn (không tự bịa giá gạch).
  let the = theSanPham(sp.laySanPham(mau.san_pham.id));
  assert.equal(the.gia_goc, null);
  assert.equal(the.nhan_gia_ngan, null);
  // Có bằng chứng (F-76) → giá gạch + "−13 %" tính từ hai giá thật (345k → 299k = 13,3 %).
  t.mock.method(sp, 'bangChungGiaGoc', () => true);
  the = theSanPham(sp.laySanPham(mau.san_pham.id));
  assert.ok(the.gia_goc, 'có giá gạch');
  assert.equal(the.nhan_gia_ngan, '−13 %');
  t.mock.restoreAll();
  // Giá live F-93 trong giờ live → "Giá live"; giá thường chưa có bằng chứng → không gạch.
  require('../server/nghiep-vu/cai-dat').datBanHang({ gia_live_bat: true });
  const kb = require('../server/nghiep-vu/kich-ban').taoNhanh();
  const p = live.taoPhien({ kich_ban_id: kb.id, che_do_ai: 'goi_y' });
  require('../server/nghiep-vu/gia-ban').datGiaLive(p.id, mau.san_pham.id, { gia: '259k' });
  require('../server/db/ket-noi').csdl().prepare("UPDATE phien_live SET trang_thai = 'dang_live', bat_dau = ? WHERE id = ?").run(new Date(Date.now() - 60e3).toISOString(), p.id);
  the = theSanPham(sp.laySanPham(mau.san_pham.id));
  assert.match(the.gia, /259/);
  assert.equal(the.nhan_gia_ngan, 'Giá live');
  assert.equal(the.gia_goc, null, 'giá thường không gạch khi chưa có bằng chứng (F-93)');
  // Trang chỉ hiện đúng thứ máy chủ gửi — không tự tính giá gạch / phần trăm.
  const tc = doc('public/thanh-chu.html');
  assert.match(tc, /class="gia-cu"/);
  assert.match(tc, /s\.nhan_gia_ngan/);
  assert.doesNotMatch(tc, /Math\.(round|floor)\([^)]*gia/);
});

test('#171 Z3 chỉ khi có điều mới: ảnh màu khác / khách mặc → Cả hai; bảng size → Sản phẩm; hết giờ về Phòng live; thẻ Z2 đang hiện thì Z3 chờ', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const live = require('../server/nghiep-vu/live');
  const { ManHinhSanPham, laDieuMoi } = require('../server/man-hinh-san-pham');
  const { DaoDien } = require('../server/dao-dien');
  assert.equal(laDieuMoi({ mau: 'anh', mau_sac: 'Vàng' }), true);
  assert.equal(laDieuMoi({ mau: 'khach_mac' }), true);
  assert.equal(laDieuMoi({ mau: 'anh', mau_sac: null }), false);
  for (const m of ['gioi_thieu', 'bang_size', 'trinh_chieu', 'video', 'chi_tiet']) assert.equal(laDieuMoi({ mau: m }), false, m);

  taoSanPhamMau();
  const kb = require('../server/nghiep-vu/kich-ban').taoNhanh();
  const daChuyen = [];
  const obs = Object.assign(new EventEmitter(), { trangThai: () => ({ ket_noi: true }), noi: async () => ({}), dong() {}, async chuyenCanh(k) { daChuyen.push(k); return k; } });
  const ra = [];
  const mh = new ManHinhSanPham({ phat: (type, d) => ra.push({ type, ...d }), bus: new EventEmitter(), obs });
  t.after(() => mh.dong());
  assert.equal(mh.canh.hien, 'phong', 'cảnh mặc định là Phòng live, không phải Cả hai');
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const dd = new DaoDien({ phat: (type, d) => ra.push({ type, ...d }), henGio: false, manHinh: mh });
  mh.daoDien = dd;
  const p = live.taoPhien({ kich_ban_id: kb.id, che_do_ai: 'doi' });
  require('../server/db/ket-noi').csdl().prepare("UPDATE phien_live SET trang_thai = 'dang_live', bat_dau = ? WHERE id = ?").run(new Date().toISOString(), p.id);
  assert.equal(mh.cheDo(), 'tu_chuyen');
  const tick = async (ms) => { t.mock.timers.tick(ms); for (let i = 0; i < 4; i++) await Promise.resolve(); };

  // Ảnh màu khác → khung nhỏ Z3 (Cả hai), 15 giây rồi về Phòng live.
  mh.chieu({ mau: 'anh', so: 12, mau_sac: 'Đen' }, { boi: 'ai' });
  await tick(0);
  assert.deepEqual(daChuyen, ['ca_hai']);
  // Trong lúc Z3 hiện: thẻ Cách đặt vào hàng chờ, không lên (tối đa 3 lớp).
  assert.deepEqual(dd.dua({ loai: 'cach_dat', tieu_de: 'Cách đặt hàng', dong: [] }), { xep: true });
  dd.buoc();
  assert.equal(ra.filter((e) => e.type === 'mhsp.the').length, 0);
  await tick(15000);
  assert.deepEqual(daChuyen, ['ca_hai', 'phong']);
  dd.buoc();
  assert.equal(ra.filter((e) => e.type === 'mhsp.the').length, 1, 'Z3 hết → thẻ chờ lên');

  // Bảng size (không phải điều mới) → toàn khung Sản phẩm; nhưng thẻ đang hiện không cản (không phải Z3).
  await tick(9000);
  mh.chieu({ mau: 'bang_size', so: 12 }, { boi: 'ai' });
  await tick(0);
  assert.equal(daChuyen.at(-1), 'san_pham');
  await tick(15000);
  assert.equal(daChuyen.at(-1), 'phong');

  // Thẻ Z2 đang hiện → Z3 chờ thẻ hết giờ rồi mới lên.
  await tick(9000);
  dd.hang.xoa();
  dd.dua({ loai: 'binh_luan', binh_luan_id: 'b1', noi_dung: 'màu đen còn không', ten: 'Hà' }); // 8 giây
  const truoc = daChuyen.length;
  mh.chieu({ mau: 'anh', so: 12, mau_sac: 'Đen' }, { boi: 'ai' });
  await tick(0);
  assert.equal(daChuyen.length, truoc, 'thẻ đang hiện: Z3 chưa lên');
  await tick(8000);
  assert.equal(daChuyen.at(-1), 'ca_hai', 'thẻ hết giờ → Z3 lên');
});

test('#171 thẻ Cách đặt 2 bước; hàng thẻ chờ khi Z3 hiện rồi lên khi Z3 tắt', () => {
  const { theCachDat, HangThe } = require('../server/dao-dien');
  const the = theCachDat('chốt 30 xanh M');
  assert.equal(the.dong.length, 2);
  assert.equal(the.dong[0].dam, 'chốt 30 xanh M');
  assert.match(the.dong[1].chu, /Messenger/);
  const h = new HangThe();
  assert.deepEqual(h.them({ loai: 'cach_dat' }, 0, { dung: true }), { xep: true });
  assert.equal(h.buoc(1000, { dung: true }), null);
  assert.equal(h.buoc(2000).hien.loai, 'cach_dat');
});

test('#171 trang OBS: huy hiệu "AI" (không còn chữ "Trợ lý AI · Phụ trách" trên hình), thẻ món không ảnh nhỏ, toạ độ bản gọn, Z3 y 380', () => {
  const tc = doc('public/thanh-chu.html');
  const mhsp = doc('public/man-hinh-san-pham.html');
  const js = doc('public/js/man-hinh-san-pham.js');
  for (const s of [tc, mhsp]) {
    assert.match(s, /id="nhan-ai"/);
    assert.doesNotMatch(s, /content: 'AI'/, 'nhãn vẽ bằng <b>AI</b>, không ::before');
  }
  assert.match(tc, /nhanAi\.replaceChildren\(el\('b'/);
  assert.match(js, /e\.replaceChildren\(el\('b'/);
  for (const v of ['--z2-y: 380px', '--z4-y: 1380px', '--z5-y: 1234px', '--z6-y: 290px']) assert.ok(tc.includes(v), v);
  assert.match(tc, /html\.doc\.canh-ca_hai #z2 \{ display: none; \}/);
  assert.doesNotMatch(tc.split('<script>')[0].split('</style>')[1], /<img/, 'thẻ món không có ảnh nhỏ');
  for (const m of ['sbd', 'luoi', 'top3', 'the-mau', 'tien-do']) assert.ok(mhsp.includes(`.${m}`), m);
  // Video tràn kín khung dọc (bản vẽ 16–18): không đóng ô; video ngang tự nhận biết → dải y 590–1198 + nền chính video làm mờ.
  assert.match(mhsp, /html\.doc \.m-video \.toan \{ inset: 0; background: #000; \}/);
  assert.match(mhsp, /html\.doc \.m-video \.toan video \{ object-fit: cover; \}/);
  assert.match(mhsp, /\.toan\.ngang video\.chinh \{ top: 590px; bottom: auto; height: 608px;/);
  assert.match(mhsp, /video\.mo \{[^}]*blur\(40px\) brightness\(\.7\)/);
  assert.doesNotMatch(mhsp, /m-video \.toan[^{]*\{[^}]*border-radius: 30px/, 'video không còn nằm trong ô bo góc');
  assert.match(js, /v\.videoWidth > v\.videoHeight/);
  assert.match(js, /loop: false/, 'video vẫn phát trọn một lần');
  const obs = doc('server/obs.js');
  // Z3 là trang riêng /khung-anh.html (OBS thật 29/10: cắt góc Màn hình sản phẩm lộ chip chữ, nền kem).
  assert.match(obs, /khung_anh: 'Moza · Khung ảnh'/);
  assert.match(obs, /doc: { rong: 712, cao: 1268, x: 700, y: 380 }/);
  const ka = doc('public/khung-anh.html');
  assert.match(ka, /object-fit: cover/);
  assert.match(ka, /kenh=obs/);
  assert.match(ka, /id="so"/);
  assert.match(ka, /id="mau"/);
  assert.match(ka, /loop: false/);
});

test('#171 OBS thật 29/10: giá ngắn ("399k", "25,5k", "1,2tr"), dòng "Còn:" gọn (số chỉ khi ≤ 3, "mỗi size N cái", quá dài → "2 màu · S M L")', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const sp = require('../server/nghiep-vu/san-pham');
  const kho = require('../server/nghiep-vu/kho');
  const { theSanPham, conDong } = require('../server/man-hinh-san-pham');
  const mau = taoSanPhamMau({ so: 30, ten: 'Đầm voan hoa nhí dáng dài', gia: '399k', mau: ['Xanh hoa nhí', 'Vàng hoa nhí'], co: ['S', 'M', 'L'], ton: 4 });
  const the = theSanPham(sp.laySanPham(mau.san_pham.id));
  assert.equal(the.gia_ngan, '399k');
  assert.match(the.gia, /399.000/, 'giá đầy đủ vẫn giữ cho chỗ khác');
  const pl = (gt1, gt2, n) => ({ gt1, gt2, con_ban_duoc: n });
  assert.deepEqual(conDong([pl('Xanh', 'S', 4), pl('Xanh', 'M', 6), pl('Vàng', 'S', 2), pl('Vàng', 'M', 2)]).map((x) => x.chu), ['Xanh S·M', 'Vàng mỗi size 2 cái']);
  const cam = conDong([pl('Xanh', 'S', 4), pl('Xanh', 'M', 1)])[0].phan.filter((p) => p.sap_het).map((p) => p.chu);
  assert.deepEqual(cam, ['M (1)'], 'chỉ size còn ≤ 3 tô cam');
  // Dữ liệu thật trên OBS 29/10: "Xanh hoa nhí S (4)·M (1)·L (4) · Vàng hoa nhí…" bị cắt → dài quá một dòng thì gọn.
  kho.dieuChinh([{ phan_loai_id: mau.pl('Xanh hoa nhí', 'M').id, ton: 1 }, { phan_loai_id: mau.pl('Vàng hoa nhí', 'L').id, ton: 2 }]);
  assert.deepEqual(theSanPham(sp.laySanPham(mau.san_pham.id)).con_dong, [{ chu: '2 màu · S M L', sap_het: false }]);
});

test('#171 giaNgan: viết ngắn mà không làm tròn giá', () => {
  const m = require('../server/man-hinh-san-pham');
  const giaNgan = m.giaNgan;
  assert.deepEqual([399000, 359000, 25500, 1200000, 1299000, 500].map(giaNgan), ['399k', '359k', '25,5k', '1,2tr', '1,299tr', '500đ']);
});

test('#171 Tạo cảnh Moza: Cả hai dùng nguồn "Moza · Khung ảnh" 712×1268 ở (700, 380) tỉ lệ 0,5; gỡ Màn hình sản phẩm cũ khỏi Cả hai; chạy lại không nhân đôi', async (t) => {
  const { obsGia } = require('./ho-tro-obs');
  const { KetNoiObs, CANH, NGUON } = require('../server/obs');
  const g = obsGia();
  t.after(() => g.dong());
  const obs = new KetNoiObs({ layCauHinh: () => ({ cong: g.cong(), mat_khau: 'bi-mat' }) });
  t.after(() => obs.dong({ vinhVien: true }));
  await obs.taoCanhMoza(5173, 'doc', {});
  // Bản Tạo cảnh cũ (trước HT3 sửa) để Màn hình sản phẩm bị cắt trong Cả hai.
  g.canh.get(CANH.ca_hai).push({ sourceName: NGUON.man_hinh, sceneItemId: 950, inputKind: 'browser_source', transform: { cropLeft: 192 } });
  await obs.taoCanhMoza(5173, 'doc', {});
  await obs.taoCanhMoza(5173, 'doc', {});
  const caHai = g.canh.get(CANH.ca_hai);
  assert.deepEqual(caHai.map((x) => x.sourceName), [CANH.phong, NGUON.khung_anh]);
  const z3 = caHai.find((x) => x.sourceName === NGUON.khung_anh);
  assert.deepEqual([z3.transform.positionX, z3.transform.positionY, z3.transform.scaleX, z3.transform.cropLeft], [700, 380, 0.5, 0]);
  const tao = g.lenh.find((x) => x.t === 'CreateInput' && x.d.inputName === NGUON.khung_anh).d;
  assert.match(tao.inputSettings.url, /\/khung-anh\.html$/);
  assert.deepEqual([tao.inputSettings.width, tao.inputSettings.height], [712, 1268]);
  assert.ok(g.lenh.some((x) => x.t === 'SetInputSettings' && x.d.inputName === NGUON.khung_anh && x.d.inputSettings.width === 712), 'chạy lại giữ cỡ khung ảnh, không đổi thành 1080');
  assert.ok(g.canh.get(CANH.san_pham).some((x) => x.sourceName === NGUON.man_hinh), 'cảnh Sản phẩm vẫn là Màn hình sản phẩm toàn khung');
});
