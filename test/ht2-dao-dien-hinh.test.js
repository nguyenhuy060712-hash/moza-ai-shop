'use strict';

/**
 * HT2 "Đạo diễn hình tự động" (docs/16 mục 4.5 → 4.10, 4.14, 5; SPEC.md F-151 → F-155). OBS giả (test/ho-tro-obs.js), Facebook giả.
 * Không gọi mạng, không gọi AI.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { obsGia } = require('./ho-tro-obs');
const { moCSDLTam, moPhanMem, taoSanPhamMau } = require('./ho-tro');
const { KetNoiObs, CANH, NGUON, BO_LOC_NHAC, BO_LOC_NHAC_MAY, cheKhoa } = require('../server/obs');

const doi = (ms) => new Promise((r) => setTimeout(r, ms));
async function cho(dk, toiDa = 3000) {
  const bd = Date.now();
  while (!dk()) { if (Date.now() - bd > toiDa) throw new Error('chờ quá lâu'); await doi(20); }
}

/* ---------------- bước 1: obs.js ---------------- */

test('obs.js: nghe Outputs, phát / dừng, OBS đã phát → không phát lần hai, tự nối lại lùi dần, tắt hẳn thì thôi', async (t) => {
  const g = obsGia();
  t.after(() => g.dong());
  let bat = true;
  const obs = new KetNoiObs({ layCauHinh: () => ({ cong: g.cong(), mat_khau: 'bi-mat' }), nenNoi: () => bat });
  t.after(() => obs.dong({ vinhVien: true }));
  await obs.noi();
  assert.equal(g.wss.clients.values().next().value.eventSubscriptions, (1 << 0) | (1 << 2) | (1 << 6), 'đăng ký General | Scenes | Outputs');
  const doiPhat = [];
  obs.on('phat_doi', (e) => doiPhat.push(e.outputActive));
  assert.deepEqual(await obs.batDauPhat(), { da_phat: false });
  await cho(() => obs.trangThai().dang_phat === true);
  assert.equal(g.lenh.filter((x) => x.t === 'StartStream').length, 1);
  assert.deepEqual(await obs.batDauPhat(), { da_phat: true }, 'người đã bấm phát trong OBS → MOZA nhận biết');
  assert.equal(g.lenh.filter((x) => x.t === 'StartStream').length, 1, 'không gọi StartStream lần hai');
  await obs.dungPhat();
  await cho(() => obs.trangThai().dang_phat === false);
  await obs.dungPhat(); // dừng lần hai không lỗi
  assert.ok(doiPhat.includes(true) && doiPhat.includes(false));

  // Mất OBS → tự nối lại (lần đầu sau 1 giây).
  const mat = new Promise((r) => obs.once('mat', r));
  g.ngat();
  await mat;
  assert.equal(obs.trangThai().ket_noi, false);
  await cho(() => obs.trangThai().ket_noi, 4000);
  // Tắt hẳn: không nối lại nữa.
  obs.dong({ vinhVien: true });
  await doi(1300);
  assert.equal(obs.trangThai().ket_noi, false);
  bat = false;
});

test('obs.js: địa chỉ phát một lần (rtmp_custom) rồi trả cài đặt cũ; khóa không lọt ra trạng thái / lỗi; kiểm cấu hình bỏ khóa', async (t) => {
  const g = obsGia();
  t.after(() => g.dong());
  const obs = new KetNoiObs({ layCauHinh: () => ({ cong: g.cong(), mat_khau: 'bi-mat' }) });
  t.after(() => obs.dong({ vinhVien: true }));
  await obs.datDiaChiPhat('rtmps://live-api-s.facebook.com:443/rtmp/', 'FB-KHOA-BI-MAT-123');
  assert.deepEqual(g.st.dichVu, { streamServiceType: 'rtmp_custom', streamServiceSettings: { server: 'rtmps://live-api-s.facebook.com:443/rtmp/', key: 'FB-KHOA-BI-MAT-123', use_auth: false } });
  assert.equal(JSON.stringify(obs).includes('KHOA-CU'), false, 'cài đặt cũ (có khóa cũ) không lộ qua JSON');
  assert.equal(JSON.stringify(obs.trangThai()).includes('FB-KHOA'), false);
  assert.equal(obs.coDiaChiTam(), true);
  assert.equal(await obs.traDiaChiPhatCu(), true);
  assert.equal(g.st.dichVu.streamServiceSettings.service, 'Facebook Live', 'trả lại dịch vụ "Facebook Live" người đã cài (Y3)');
  assert.equal(g.st.dichVu.streamServiceSettings.key, 'KHOA-CU-CUA-SHOP');
  assert.equal(await obs.traDiaChiPhatCu(), false);

  g.loiLenh.set('SetStreamServiceSettings', 400);
  await assert.rejects(obs.datDiaChiPhat('rtmps://x/rtmp/', 'KHOA-LOI-999'), (e) => !e.message.includes('KHOA-LOI-999'));
  g.loiLenh.delete('SetStreamServiceSettings');
  assert.equal(cheKhoa('lỗi rtmps://a.b/rtmp/FB-123456789?s_bl=1 nữa'), 'lỗi rtmps://a.b/rtmp/*** nữa');

  const ch = await obs.kiemCauHinh();
  assert.equal(JSON.stringify(ch).includes('KHOA'), false, 'kiểm cấu hình không mang khóa');
  assert.deepEqual(ch.dich_vu, { kieu: 'rtmp_common', ten: 'Facebook Live' });
  assert.equal(ch.toc_do_bit, 4500);
  assert.deepEqual(ch.micro, [{ ten: 'Mic/Aux', tat_tieng: false }]);
  g.st.hoSo['Output|Mode'] = 'Advanced';
  assert.equal((await obs.kiemCauHinh()).toc_do_bit, null, 'chế độ Nâng cao: không đọc được tốc độ bit');
});

/* ---------------- bước 3: Tạo cảnh nâng cấp (F-154) ---------------- */

test('Tạo cảnh Moza nâng cấp: 6 cảnh, Cận phóng camera + Thanh chữ không phóng, mờ dần 0,3 giây, hạ nhạc; chạy 2 lần không nhân đôi; không nhạc vẫn chạy', async (t) => {
  const g = obsGia();
  t.after(() => g.dong());
  const obs = new KetNoiObs({ layCauHinh: () => ({ cong: g.cong(), mat_khau: 'bi-mat' }) });
  t.after(() => obs.dong({ vinhVien: true }));
  // Lần đầu chưa có camera: vẫn chạy, báo cần camera cho cảnh Cận; không nhạc: bỏ qua bộ lọc.
  let kq = await obs.taoCanhMoza(5173, 'doc', {});
  assert.deepEqual([...g.canh.keys()], Object.values(CANH));
  assert.ok(kq.canh_bao.some((c) => c.includes('camera')));
  assert.equal(kq.nhac.gan, false);
  // Người dùng thêm camera vào cảnh Phòng live, đặt vị trí; chạy lại có nhạc.
  g.canh.get(CANH.phong).push({ sourceName: 'Máy quay', sceneItemId: 900, inputKind: 'dshow_input', transform: { positionX: 0, positionY: 0, scaleX: 1, scaleY: 1 } });
  g.st.nguon.push({ inputName: 'Âm thanh máy tính', inputKind: 'wasapi_output_capture', unversionedInputKind: 'wasapi_output_capture' });
  kq = await obs.taoCanhMoza(5173, 'doc', { nguon_nhac: 'Nhạc nền', nguon_noi: null });
  const can = g.canh.get(CANH.can);
  const cam = can.find((x) => x.sourceName === 'Máy quay');
  assert.ok(cam, 'cảnh Cận có thẳng nguồn camera (không lồng cả cảnh Phòng live — R6)');
  assert.equal(can.some((x) => x.sourceName === CANH.phong), false);
  assert.equal(cam.transform.scaleX, 1.6);
  assert.equal(cam.transform.positionX, 540 - 540 * 1.6, 'phóng quanh giữa khung');
  const tc = can.find((x) => x.sourceName === NGUON.thanh_chu);
  assert.ok(tc && !tc.transform.scaleX, 'Thanh chữ ở cảnh Cận giữ nguyên cỡ');
  for (const c of [CANH.sap_bat_dau, CANH.cam_on]) assert.deepEqual(g.canh.get(c).map((x) => x.sourceName), [NGUON.man_hinh, NGUON.thanh_chu]);
  assert.equal(g.st.chuyenCanhHien, 'Mờ dần');
  assert.equal(g.st.thoiGianChuyen, 300);
  const loc = g.st.boLoc.get('Nhạc nền');
  assert.deepEqual(loc.map((f) => [f.filterName, f.filterKind, f.filterSettings.sidechain_source]),
    [[BO_LOC_NHAC, 'compressor_filter', 'Mic/Aux'], [BO_LOC_NHAC_MAY, 'compressor_filter', 'Âm thanh máy tính']], 'micro + tiếng máy: 2 bộ lọc nối tiếp (1 bộ lọc 1 nguồn điều khiển)');
  assert.equal(loc[0].filterSettings.ratio, 10);
  const soMuc = [...g.canh.values()].reduce((n, x) => n + x.length, 0);
  await obs.taoCanhMoza(5173, 'doc', { nguon_nhac: 'Nhạc nền', nguon_noi: 'Mic/Aux' });
  assert.equal([...g.canh.values()].reduce((n, x) => n + x.length, 0), soMuc, 'chạy lần hai không nhân đôi');
  assert.equal(g.st.boLoc.get('Nhạc nền').length, 2, 'bộ lọc không nhân đôi');
  assert.equal((await obs.taoCanhMoza(5173, 'doc', { nguon_nhac: 'Không có' })).nhac.gan, false);
  const ds = await obs.nguonAmThanh();
  assert.deepEqual(ds.doan, { nguon_nhac: 'Nhạc nền', nguon_noi: 'Mic/Aux' }, 'MOZA đoán sẵn nguồn nhạc và micro');
});

test('OBS thật 29/10: camera đặt bằng khung bao → cảnh Cận phóng khung bao; Phòng live trong Cả hai luôn đặt lại toàn khung', async (t) => {
  const g = obsGia();
  t.after(() => g.dong());
  const obs = new KetNoiObs({ layCauHinh: () => ({ cong: g.cong(), mat_khau: 'bi-mat' }) });
  t.after(() => obs.dong({ vinhVien: true }));
  await obs.taoCanhMoza(5173, 'doc', {});
  // Camera thật thường "Vừa khung hình" (khung bao 1080×1920, căn giữa); Cả hai có biến đổi cũ còn sót (tụt xuống 550).
  g.canh.get(CANH.phong).push({ sourceName: 'Webcam', sceneItemId: 901, inputKind: 'dshow_input',
    transform: { positionX: 0, positionY: 0, scaleX: 0.84, scaleY: 0.84, alignment: 5, boundsType: 'OBS_BOUNDS_SCALE_OUTER', boundsAlignment: 0, boundsWidth: 1080, boundsHeight: 1920 } });
  const phongCu = g.canh.get(CANH.ca_hai).find((x) => x.sourceName === CANH.phong);
  Object.assign(phongCu.transform, { positionY: 550, scaleX: 0.7, scaleY: 0.7 });
  await obs.taoCanhMoza(5173, 'doc', {});
  const cam = g.canh.get(CANH.can).find((x) => x.sourceName === 'Webcam');
  assert.equal(cam.transform.boundsType, 'OBS_BOUNDS_SCALE_OUTER', 'giữ kiểu khung bao');
  assert.equal(cam.transform.boundsWidth, 1080 * 1.6);
  assert.equal(cam.transform.boundsHeight, 1920 * 1.6);
  assert.equal(cam.transform.positionX, 540 - 540 * 1.6, 'phóng quanh giữa khung');
  assert.equal(cam.transform.alignment, 5);
  const phong = g.canh.get(CANH.ca_hai).find((x) => x.sourceName === CANH.phong);
  assert.deepEqual([phong.transform.positionX, phong.transform.positionY, phong.transform.scaleX, phong.transform.scaleY], [0, 0, 1, 1], 'Phòng live trong Cả hai toàn khung');
  // MOZA cập nhật → "Tạo cảnh Moza" bắt OBS tải lại mọi trang của MOZA, bỏ bộ nhớ tạm.
  const taiLai = g.lenh.filter((l) => l.t === 'PressInputPropertiesButton' && l.d.propertyName === 'refreshnocache').map((l) => l.d.inputName);
  for (const ten of Object.values(NGUON)) assert.ok(taiLai.includes(ten), `tải lại ${ten}`);
});

/* ---------------- bước 2: sức khỏe luồng + kiểm trước live (F-153) ---------------- */

test('sức khỏe luồng (hàm thuần): nghẽn ≥ 6 giây → vàng, rớt khung → vàng, nối lại → đỏ, không phát khi đang live → đỏ, hồi 20 giây', () => {
  const { danhGia, giuMuc } = require('../server/song-obs');
  const m = (t, o = {}) => ({ t, ket_noi: true, phat: true, noi_lai: false, nghen: 0, rot: 0, tong: t / 33, rot_ve: 0, tong_ve: t / 33, cpu: 20, fps: 30, ...o });
  assert.equal(danhGia([m(0), m(2000)], 2000).muc, 'xanh');
  // Nghẽn mới 4 giây: chưa vàng; ≥ 6 giây: vàng.
  assert.equal(danhGia([m(0), m(2000, { nghen: 0.5 }), m(4000, { nghen: 0.5 })], 4000).muc, 'xanh');
  const ng = [0, 2000, 4000, 6000, 8000].map((t) => m(t, { nghen: 0.5 }));
  assert.deepEqual(danhGia(ng, 8000), { muc: 'vang', ly_do: ['nghen'] });
  assert.deepEqual(danhGia([m(0, { rot: 0, tong: 0 }), m(4000, { rot: 10, tong: 120 })], 4000).ly_do, ['rot_khung']);
  assert.deepEqual(danhGia([m(0, { rot_ve: 0, tong_ve: 0 }), m(4000, { rot_ve: 5, tong_ve: 120 })], 4000).ly_do, ['rot_ve']);
  assert.deepEqual(danhGia([m(0, { cpu: 90, fps: 20 })], 0).ly_do, ['cpu', 'fps']);
  assert.deepEqual(danhGia([m(0, { noi_lai: true })], 0), { muc: 'do', ly_do: ['noi_lai'] });
  assert.deepEqual(danhGia([m(6000, { phat: false })], 6000, { canPhat: true, khongPhatTu: 0 }), { muc: 'do', ly_do: ['khong_phat'] });
  assert.equal(danhGia([m(3000, { phat: false })], 3000, { canPhat: true, khongPhatTu: 0 }).muc, 'xanh', 'không phát mới 3 giây: chưa đỏ');
  assert.deepEqual(danhGia([{ t: 0, ket_noi: false, phat: false }], 0, { canPhat: true }), { muc: 'do', ly_do: ['mat_obs'] });
  assert.equal(danhGia([{ t: 0, ket_noi: false, phat: false }], 0, { canPhat: false }).muc, 'xanh', 'không live: mất OBS không đỏ');
  // Hồi phục: vàng → xanh cần 20 giây xanh liên tục; xấu đi đổi ngay.
  let sk = { muc: 'vang', ly_do: ['nghen'], xanhTu: null };
  sk = giuMuc(sk, { muc: 'xanh', ly_do: [] }, 0);
  assert.equal(sk.muc, 'vang');
  sk = giuMuc(sk, { muc: 'xanh', ly_do: [] }, 19000);
  assert.equal(sk.muc, 'vang');
  sk = giuMuc(sk, { muc: 'xanh', ly_do: [] }, 20000);
  assert.equal(sk.muc, 'xanh');
  assert.equal(giuMuc(sk, { muc: 'do', ly_do: ['noi_lai'] }, 20001).muc, 'do');
});

test('SongObs với OBS giả: nghẽn → đèn vàng + Thanh chữ bớt hiệu ứng; nối lại → đỏ; hết → xanh sau 20 giây', async (t) => {
  await moCSDLTam().then(({ dong }) => t.after(dong));
  const g = obsGia();
  t.after(() => g.dong());
  const obs = new KetNoiObs({ layCauHinh: () => ({ cong: g.cong(), mat_khau: 'bi-mat' }) });
  t.after(() => obs.dong({ vinhVien: true }));
  await obs.noi();
  g.st.phat = true;
  const { SongObs } = require('../server/song-obs');
  const ra = [];
  const so = new SongObs({ phat: (type, d) => ra.push({ type, ...d }), manHinh: { obs }, henGio: false });
  t.after(() => so.dong());
  let gio = 0;
  const buoc = async (o = {}) => { Object.assign(g.st, o); g.st.tongKhung += 60; g.st.tongVe += 60; gio += 2000; return so.buocSucKhoe(gio); };
  assert.equal((await buoc()).muc, 'xanh');
  for (let i = 0; i < 4; i++) await buoc({ nghen: 0.6 });
  assert.equal(so.sucKhoe().muc, 'vang');
  assert.match(so.sucKhoe().ly_do[0], /Mạng tải lên yếu/);
  assert.ok(ra.some((e) => e.type === 'obs.suc_khoe' && e.muc === 'vang'));
  assert.ok(ra.some((e) => e.type === 'mhsp.hieu_ung' && e.kieu === 'it'), 'vàng → Thanh chữ bớt chuyển động (L13)');
  await buoc({ nghen: 0, noiLai: true });
  assert.equal(so.sucKhoe().muc, 'do');
  for (let i = 0; i < 6; i++) await buoc({ noiLai: false });
  assert.equal(so.sucKhoe().muc, 'do', 'chưa đủ 20 giây xanh');
  for (let i = 0; i < 6; i++) await buoc();
  assert.equal(so.sucKhoe().muc, 'xanh');
  assert.equal(ra.filter((e) => e.type === 'mhsp.hieu_ung').at(-1).kieu, 'thuong');
});

test('kiểm trước live chỉ đúng chỗ sai: khung sai, bit thấp, thiếu camera chặn; Facebook Live + dọc nhắc tích ô; buổi tập OBS chưa nối vẫn cho', async (t) => {
  await moCSDLTam().then(({ dong }) => t.after(dong));
  const g = obsGia();
  t.after(() => g.dong());
  const obs = new KetNoiObs({ layCauHinh: () => ({ cong: g.cong(), mat_khau: 'bi-mat' }) });
  t.after(() => obs.dong({ vinhVien: true }));
  const { SongObs } = require('../server/song-obs');
  const so = new SongObs({ phat: () => {}, manHinh: { obs }, henGio: false });
  t.after(() => so.dong());
  g.st.video = { baseWidth: 1920, baseHeight: 1080, outputWidth: 1280, outputHeight: 720, fpsNumerator: 30, fpsDenominator: 1 };
  g.st.hoSo['SimpleOutput|VBitrate'] = '2500';
  g.canh.set(CANH.phong, []);
  let kq = await so.kiemTruocLive({ dienTap: false, cach: 'b' });
  const ket = (ma) => kq.muc.find((x) => x.ma === ma);
  assert.equal(ket('obs').ket, 'dat');
  assert.equal(ket('khung').ket, 'loi');
  assert.match(ket('khung').chu, /Tạo cảnh Moza/);
  assert.equal(ket('fps').ket, 'dat');
  assert.equal(ket('bit').ket, 'canh_bao');
  assert.match(ket('bit').chu, /4500/);
  assert.equal(ket('khung_khoa').ket, 'dat');
  assert.equal(ket('dich_vu').ket, 'canh_bao');
  assert.match(ket('dich_vu').chu, /Bỏ qua khuyến nghị/);
  assert.equal(ket('camera').ket, 'loi');
  assert.equal(ket('micro').ket, 'dat');
  assert.equal(kq.cho_phep, false, 'thiếu camera → không cho Lên sóng');
  assert.equal(JSON.stringify(kq).includes('KHOA'), false);
  // Sửa đúng chỗ → đạt; cách A không xét dịch vụ phát.
  g.st.video = { baseWidth: 1080, baseHeight: 1920, outputWidth: 1080, outputHeight: 1920, fpsNumerator: 30, fpsDenominator: 1 };
  g.st.hoSo['SimpleOutput|VBitrate'] = '4500';
  g.canh.get(CANH.phong).push({ sourceName: 'Máy quay', sceneItemId: 901 });
  g.st.tatTieng['Mic/Aux'] = true;
  kq = await so.kiemTruocLive({ dienTap: false, cach: 'a' });
  assert.deepEqual(kq.muc.filter((x) => x.ket !== 'dat').map((x) => x.ma), ['canh', 'micro']);
  assert.match(kq.muc.find((x) => x.ma === 'canh').chu, /Sắp bắt đầu.*Tạo cảnh Moza/, 'OBS chưa có cảnh mới → nhắc bấm Tạo cảnh');
  assert.equal(kq.cho_phep, true, 'cảnh báo vẫn cho — người quyết');
  // OBS tắt: buổi thật chặn, buổi tập cho (mô phỏng).
  await g.dong();
  obs.dong();
  kq = await so.kiemTruocLive({ dienTap: false });
  assert.equal(kq.muc[0].ket, 'loi');
  assert.equal(kq.cho_phep, false);
  kq = await so.kiemTruocLive({ dienTap: true });
  assert.equal(kq.muc[0].ket, 'canh_bao');
  assert.equal(kq.cho_phep, true);
});

test('hạ nhạc khi video có tiếng: -18 dB rồi trả mức cũ; gọi chồng không hạ chồng; mất OBS giữa chừng → nối lại thì trả', async (t) => {
  await moCSDLTam().then(({ dong }) => t.after(dong));
  require('../server/nghiep-vu/cai-dat').ghi('obs', { nguon_nhac: 'Nhạc nền' });
  const g = obsGia();
  t.after(() => g.dong());
  const obs = new KetNoiObs({ layCauHinh: () => ({ cong: g.cong(), mat_khau: 'bi-mat' }) });
  t.after(() => obs.dong({ vinhVien: true }));
  await obs.noi();
  g.st.amLuong['Nhạc nền'] = -6;
  const { SongObs } = require('../server/song-obs');
  const so = new SongObs({ phat: () => {}, manHinh: { obs }, henGio: false });
  t.after(() => so.dong());
  assert.equal(await so.haNhac(80), true);
  assert.equal(g.st.amLuong['Nhạc nền'], -24);
  await so.haNhac(80);
  assert.equal(g.st.amLuong['Nhạc nền'], -24, 'không hạ chồng');
  await cho(() => g.st.amLuong['Nhạc nền'] === -6);
  // Mất OBS lúc đang hạ → lúc trả lỗi; nối lại → trả.
  await so.haNhac(30);
  g.ngat();
  await doi(80);
  assert.ok(so.nhacGoc, 'còn nhớ mức cũ');
  await obs.noi();
  await cho(() => g.st.amLuong['Nhạc nền'] === -6 && !so.nhacGoc);
});

/* ---------------- bước 5: dòng "Hình:" (F-152, R1–R4) ---------------- */

test('tachHinh: cắt "(sau N giây)" trước, tối đa 4 dòng (TV1), "Hình như…" là lời thường; docLenh hiểu cận cảnh / mặc thử / xoay 360', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  taoSanPhamMau(); // áo 12
  const { tachHinh, laDongHinh } = require('../server/nghiep-vu/kich-ban');
  const kq = tachHinh('Mai: Áo này đẹp lắm\nHình: bảng size\nHình (sau 30 giây): video mặc thử màu đen\nhình: cận cảnh\nHình: chi tiết\nHình: camera\nHình như còn ít lắm: chốt nhanh');
  assert.deepEqual(kq.hinh.map((h) => [h.sau_giay, h.cau]), [[0, 'bảng size'], [30, 'video mặc thử màu đen'], [0, 'cận cảnh'], [0, 'chi tiết']]);
  assert.deepEqual(kq.thua, ['Hình: camera'], 'quá 4 dòng Hình → thừa (kiemNhap báo vàng)');
  assert.equal(kq.loi_nhac_sach, 'Mai: Áo này đẹp lắm\nHình như còn ít lắm: chốt nhanh');
  assert.equal(laDongHinh('Hình như vậy'), false);
  assert.equal(laDongHinh('🎬 Hình: camera'), true);
  const { docLenh } = require('../server/man-hinh-san-pham');
  assert.deepEqual(docLenh('chiếu cận cảnh'), { canh: 'can' });
  assert.deepEqual(docLenh('Mai ơi zoom vào'), { canh: 'can' });
  assert.equal(docLenh('chiếu video cận vải', { soDangNoi: 12 }).chieu.loai, 'can_chat_lieu', '"cận vải" là loại video, không phải cảnh Cận');
  assert.deepEqual(docLenh('chiếu mặc thử', { soDangNoi: 12 }).chieu, { mau: 'video', so: 12, mau_sac: null, loai: 'mac_thu' });
  assert.equal(docLenh('chiếu video xoay 360', { soDangNoi: 12 }).chieu.so, 12, '"360" không phải món số 360');
  const { docHinhDoan } = require('../server/dao-dien');
  const ds = docHinhDoan('Hình (sau 30 giây): bảng size\nHình: camera', 12);
  assert.deepEqual(ds.map((h) => [h.sau_giay, h.lenh.chieu?.mau || h.lenh.canh, h.lenh.chieu?.so]), [[30, 'bang_size', 12], [0, 'phong', undefined]], '"30" không thành món số 30 (R4)');
});

test('"Hình:" KHÔNG BAO GIỜ tới máy đọc: tachLoiNhac, Mai dẫn chính (lời giao đoạn, tin đoạn), tachThoai Đội AI', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const kb = require('../server/nghiep-vu/kich-ban');
  const doiAi = require('../server/nghiep-vu/doi-ai');
  const mieng = require('../server/agent/mieng/mieng');
  const mau = [
    'Hình: bảng size\nNgười dẫn: chào cả nhà\nMai: (vui) Hôm nay có áo mới\nHình (sau 30 giây): cận cảnh',
    'Mai: Áo này mặc mát lắm\nHình: video mặc thử\nvải thoáng, không nhăn',
    'Người dẫn: dạo quầy\nhình:camera\nHÌNH (sau 10s): cả hai',
    '[Mở màn]\nMai: Chào cả nhà\nHình: camera\nLan: Hôm nay vui quá\nHình (sau 20 giây): bảng size\nMai: Bắt đầu thôi',
  ];
  const coHinh = (x) => /h[iì]nh\s*(\(|:)|cận cảnh|bảng size|camera|cả hai|mặc thử/iu.test(JSON.stringify(x));
  for (const loi of mau) {
    const a = kb.tachLoiNhac(loi);
    assert.equal(coHinh([a.nguoiDan, a.mai]), false, `tachLoiNhac: ${loi}`);
    const th = doiAi.tachThoai(loi, ['Mai', 'Lan']);
    assert.equal(coHinh(th.luot.map((l) => l.loi)), false, `tachThoai: ${loi}`);
    assert.equal(coHinh(th.nguoiDan), false);
    const p = { id: 'p', kich_ban: { doan: [{ san_pham_id: null, loi_nhac: loi }, { san_pham_id: null, loi_nhac: 'Mai: hết' }] }, doan_hien_tai: 0 };
    assert.equal(coHinh(mieng.loiGiaoDoan(p, 0)), false, `lời giao đoạn Mai dẫn chính: ${loi}`);
    assert.equal(coHinh(mieng.tinDoan(p)), false, 'tin đoạn gửi miệng');
  }
  // Dòng "Hình:" nằm giữa hai dòng của Mai không cắt lượt: dòng sau vẫn nối vào lời Mai.
  assert.equal(kb.tachLoiNhac(mau[1]).mai, 'Áo này mặc mát lắm vải thoáng, không nhăn');
  assert.deepEqual(doiAi.tachThoai(mau[3], ['Mai', 'Lan']).luot.map((l) => l.loi), ['Chào cả nhà', 'Hôm nay vui quá', 'Bắt đầu thôi']);
  assert.equal(doiAi.laThoaiDoi(mau[3], ['Mai', 'Lan']), true);
});

/* ---------------- bước 4: luật L1–L14 (F-151) + kịch bản có Hình ---------------- */

async function dungDaoDien(t, { loiNhac = null } = {}) {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const live = require('../server/nghiep-vu/live');
  const kichBan = require('../server/nghiep-vu/kich-ban');
  const { ManHinhSanPham } = require('../server/man-hinh-san-pham');
  const { DaoDien } = require('../server/dao-dien');
  taoSanPhamMau(); // áo 12 Đen / Trắng, ảnh màu Đen
  taoSanPhamMau({ so: 15, ten: 'Quần jean ống suông', danhMuc: 'quan_jean', gia: '359k', mau: ['Xanh'], co: ['S', 'M'] });
  const kbNhanh = kichBan.taoNhanh(); // [chung, áo 12, quần 15, chung]
  const doan = kbNhanh.doan.map((d) => ({ san_pham_id: d.san_pham_id, loi_nhac: d.loi_nhac || 'Chào cả nhà' }));
  if (loiNhac) doan[1].loi_nhac = loiNhac;
  const kb = kichBan.taoKichBan({ ten: 'KB có hình', doan });
  const daChuyen = [];
  const obs = Object.assign(new EventEmitter(), { trangThai: () => ({ ket_noi: true }), noi: async () => ({}), dong() {}, async chuyenCanh(k) { daChuyen.push(k); return k; } });
  const ra = [];
  const bus = new EventEmitter();
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const mh = new ManHinhSanPham({ phat: (type, d) => ra.push({ type, ...d }), bus, obs });
  const dd = new DaoDien({ phat: (type, d) => ra.push({ type, ...d }), bus, manHinh: mh, henGio: false });
  mh.daoDien = dd;
  t.after(() => { dd.dong(); mh.dong(); });
  const p = live.taoPhien({ kich_ban_id: kb.id, che_do_ai: 'doi', dien_tap: true });
  require('../server/db/ket-noi').csdl().prepare("UPDATE phien_live SET trang_thai = 'dang_live' WHERE id = ?").run(p.id);
  const sang = async (i) => { live.doiDoan(p.id, i); bus.emit('su_kien', 'live.doan', { phien_id: p.id, doan: i }); await Promise.resolve(); await Promise.resolve(); };
  const tick = async (ms) => { t.mock.timers.tick(ms); for (let i = 0; i < 4; i++) await Promise.resolve(); };
  return { live, p, mh, dd, obs, daChuyen, ra, bus, sang, tick };
}

test('L2 + hẹn: đoạn có "Hình: bảng size" → chiếu bảng size THAY giới thiệu; "Hình (sau 30 giây): cận cảnh" → cảnh Cận 12 giây rồi về; đoạn không Hình vẫn giới thiệu', async (t) => {
  const x = await dungDaoDien(t, { loiNhac: 'Mai: áo này đẹp\nHình: bảng size\nHình (sau 30 giây): cận cảnh' });
  assert.equal(x.mh.cheDo(), 'tu_chuyen');
  await x.sang(1);
  assert.equal(x.mh.hien.mau, 'bang_size', 'đúng hình của kịch bản');
  assert.equal(x.mh.hien.san_pham.so, 12);
  assert.equal(x.ra.filter((e) => e.type === 'mhsp.hien' && e.mau === 'gioi_thieu').length, 0, 'không chiếu "giới thiệu" chồng (R4)');
  await x.tick(15000); // bảng size về Phòng live (AI dẫn tự chuyển, #171)
  await x.tick(15000); // 30 giây
  assert.equal(x.daChuyen.at(-1), 'can');
  await x.tick(12000);
  assert.equal(x.daChuyen.at(-1), 'phong', 'cảnh Cận 12 giây rồi về');
  // Đoạn sau không có dòng Hình → như cũ: giới thiệu món.
  await x.sang(2);
  assert.equal(x.mh.hien.mau, 'gioi_thieu');
  assert.equal(x.mh.hien.san_pham.so, 15);
});

test('người dẫn luôn thắng; ≤ 1 lần đổi cảnh / 8 giây; Dừng mọi thứ → máy và Mai thôi đổi hình; chế độ gợi ý không tự đổi cảnh', async (t) => {
  const x = await dungDaoDien(t, { loiNhac: 'Hình: bảng size' });
  const cd = require('../server/nghiep-vu/cai-dat');
  // Người dẫn vừa chọn tay → đổi đoạn trong 20 giây không đè.
  x.mh.chieu({ mau: 'chi_tiet', so: 12 }, { boi: 'nguoi' });
  await x.sang(1);
  assert.equal(x.mh.hien.mau, 'chi_tiet');
  await x.tick(21000);
  // Lệnh dồn dập: chỉ một lần đổi cảnh trong 8 giây.
  await x.tick(9000);
  const truoc = x.daChuyen.length;
  assert.equal(x.dd.datHinh({ canh: 'can' }, { uu: 40 }).lam, 'canh');
  assert.equal(x.dd.datHinh({ canh: 'phong' }, { uu: 40 }).bo, 'nhip');
  await x.tick(100);
  assert.equal(x.daChuyen.length, truoc + 1);
  await x.tick(8000);
  assert.equal(x.dd.datHinh({ canh: 'phong' }, { uu: 40 }).lam, 'canh');
  // Đổi nội dung ≤ 1 lần / 6 giây, ưu tiên cao hơn thì được.
  await x.tick(21000);
  assert.equal(x.dd.datHinh({ chieu: { mau: 'chi_tiet', so: 12 } }, { uu: 40 }).lam, 'chieu');
  assert.equal(x.dd.datHinh({ chieu: { mau: 'bang_size', so: 12 } }, { uu: 40 }).bo, 'nhip');
  assert.equal(x.dd.datHinh({ chieu: { mau: 'bang_size', so: 12 } }, { uu: 60 }).lam, 'chieu', 'kịch bản thắng luật');
  assert.equal(x.mh.chieu({ mau: 'anh', so: 12, mau_sac: 'Đen' }, { boi: 'ai' }).bo_qua, true, 'Mai không chen ngay sau kịch bản');
  // Dừng mọi thứ.
  await x.tick(9000);
  cd.datKhanCap(true);
  assert.equal(x.dd.datHinh({ chieu: { mau: 'chi_tiet', so: 12 } }, { uu: 80 }).bo, 'chan');
  assert.equal(x.mh.chieu({ mau: 'anh', so: 12, mau_sac: 'Đen' }, { boi: 'ai' }).bo_qua, true, 'Mai không đổi hình');
  assert.equal((await x.mh.chuyenCanh('san_pham', { boi: 'ai' })).bo_qua, true);
  assert.equal(x.mh.chieu({ mau: 'anh', so: 12, mau_sac: 'Đen' }, { boi: 'nguoi' }).hien.mau, 'anh', 'người dẫn vẫn đổi được');
  cd.datKhanCap(false);
  // Chế độ gợi ý (người dẫn dẫn): lệnh cảnh thành gợi ý, không chuyển OBS.
  x.live.datCheDo(x.p.id, { che_do_ai: 'goi_y' });
  await x.tick(21000);
  const n = x.daChuyen.length;
  assert.equal(x.dd.datHinh({ canh: 'can' }, { uu: 60 }).lam, 'goi_y');
  assert.equal(x.daChuyen.length, n);
  assert.equal(x.mh.canh.goi_y.canh, 'can');
});

test('L6 hỏi màu → ảnh đúng màu; L7 hỏi chất liệu → chi tiết; hỏi món khác / bình luận chốt thì thôi; L13 luồng yếu; L11 im 90 giây → bình chọn', async (t) => {
  const x = await dungDaoDien(t);
  await x.sang(1); // áo 12
  await x.tick(7000);
  let n = 0;
  const bl = (noiDung) => x.bus.emit('su_kien', 'live.binh_luan', { phien_id: x.p.id, binh_luan: { id: `b${++n}`, noi_dung: noiDung, nhan: [] } });
  bl('màu đen còn không shop');
  assert.equal(x.mh.hien.mau, 'anh');
  assert.equal(x.mh.hien.mau_sac, 'Đen');
  await x.tick(7000);
  bl('vải này có dày không ạ');
  assert.equal(x.mh.hien.mau, 'chi_tiet');
  await x.tick(7000);
  bl('quần 15 màu gì vậy');
  assert.equal(x.mh.hien.mau, 'chi_tiet', 'hỏi món khác: để Director / Mai');
  bl('chốt 12 màu đen M');
  assert.equal(x.mh.hien.mau, 'chi_tiet', 'bình luận chốt không phải hỏi màu');
  bl('có mấy màu vậy shop');
  assert.equal(x.mh.hien.mau, 'trinh_chieu', 'hỏi chung nhiều màu → trình chiếu');
  // L13: luồng vàng → không đưa đi Sản phẩm / Cận, vẫn được về Cả hai.
  x.dd.songObs = { sucKhoe: () => ({ muc: 'vang' }) };
  await x.tick(9000);
  assert.equal(x.dd.choDoiCanh('can'), false);
  assert.equal(x.dd.choDoiCanh('ca_hai'), true);
  x.dd.songObs = null;
  // L11: 90 giây không bình luận lúc AI dẫn → mở bình chọn (2 màu của món đang nói).
  const mo = [];
  x.dd.layBinhChon = () => ({ mo: (o) => { mo.push(o.mau); return { ok: true }; } });
  x.dd.buoc();
  assert.equal(mo.length, 0);
  await x.tick(91000);
  x.dd.buoc();
  assert.deepEqual(mo, [['Đen', 'Trắng']]);
  x.dd.buoc();
  assert.equal(mo.length, 1, 'không mở liền lần nữa');
});

test('KB1 + dòng Hình: Mai viết nháp có Hình; kiemNhap không coi "Hình:" là nhân vật / số lạ / kể mặc thử, chỉ báo vàng khi không hiểu / không có video; sửa đoạn giữ Hình cũ', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const a12 = taoSanPhamMau();
  const q15 = taoSanPhamMau({ so: 15, ten: 'Quần jean ống suông', danhMuc: 'quan_jean', gia: '350k', mau: ['Xanh', 'Đen'], co: ['S', 'M'] });
  const gia = require('../server/agent/nha-cung-cap/gia-mau');
  const nha = { goi: (o) => gia.goi(o) };
  const nhaCungCap = { openai: nha, gemini: nha, anthropic: nha };
  const nk = require('../server/nghiep-vu/nhap-kich-ban');
  const bkb = require('../server/agent/agents/ban-kich-ban');
  const { kiemNhap, dongHinh } = require('../server/agent/agents/soan-kich-ban');
  // TV1 R5: tối đa 4 dòng Hình mỗi đoạn (trước HT2 là 2).
  assert.deepEqual(dongHinh(['bảng size', '(sau 30 giây) video mặc thử', 'cận cảnh', 'chi tiết', 'thừa']),
    ['Hình: bảng size', 'Hình (sau 30 giây): video mặc thử', 'Hình: cận cảnh', 'Hình: chi tiết']);
  // Viết nháp (AI giả) → đoạn món có dòng Hình, kiểm không đỏ vì Hình.
  const n0 = nk.taoNhap({ ten: 'Hình', buoc: 'nhap', dan_y: { kieu: 'mai', phut: 30, mon: [{ so: 12 }, { so: 15 }], chen: [], mong_muon: [] } });
  const n1 = await bkb.vietNhap(n0.id, { phienBan: n0.phien_ban, nhaCungCap });
  const mon12 = n1.doan.find((d) => d.san_pham_id === a12.san_pham.id);
  assert.match(mon12.loi_nhac, /\nHình: chi tiết\nHình \(sau 30 giây\): cận cảnh$/);
  const k1 = kiemNhap(nk.layNhap(n0.id));
  assert.equal(k1.so_do, 0, JSON.stringify(k1));
  // Sửa tay: Hình video mà món chưa có video, Hình không hiểu → vàng (không chặn Duyệt). "mặc thử" trong dòng Hình không phải "kể đã mặc thử".
  const doan = nk.layNhap(n0.id).doan.map(({ san_pham: _b, ...d }) => (d.san_pham_id === q15.san_pham.id
    ? { ...d, loi_nhac: `${d.loi_nhac.split('\n').filter((x) => !/^Hình/.test(x)).join('\n')}\nHình: video mặc thử\nHình (sau 30 giây): nhảy múa` } : d));
  const n2 = nk.ghiNhap(n0.id, nk.layNhap(n0.id).phien_ban, { doan });
  const k2 = kiemNhap(n2);
  assert.equal(k2.so_do, 0, JSON.stringify(k2.doan));
  const vang = Object.values(k2.doan).flat().map((x) => x.chu).join(' | ');
  assert.match(vang, /chưa có video mặc thử/);
  assert.match(vang, /"Hình: nhảy múa" MOZA chưa hiểu/);
  assert.doesNotMatch(vang, /số 30/, '"(sau 30 giây)" không phải số lạ');
  // Đội AI: dòng Hình không bị coi là nhân vật lạ.
  const kd = kiemNhap({ dan_y: { kieu: 'doi', mon: [] }, doan: [{ ma: 'd000001', loai: 'chen', san_pham_id: null, loi_nhac: '[Giải đáp]\nMai: Chào cả nhà\nHình: camera' }] });
  assert.equal(kd.so_do, 0, JSON.stringify(kd));
  // Sửa đoạn 2 bằng lời (AI giả trả hinh rỗng) → giữ dòng Hình cũ.
  const truoc = nk.layNhap(n0.id);
  const ma12 = truoc.doan.find((d) => d.san_pham_id === a12.san_pham.id).ma;
  const so = truoc.doan.findIndex((d) => d.ma === ma12) + 1;
  const n3 = await bkb.suaNhap(n0.id, { cau: `đoạn ${so} vui hơn`, phienBan: truoc.phien_ban, nhaCungCap });
  const sau = n3.doan.find((d) => d.ma === ma12).loi_nhac;
  assert.match(sau, /vui hơn/);
  assert.match(sau, /\nHình: chi tiết\nHình \(sau 30 giây\): cận cảnh$/, 'Hình cũ còn nguyên');
});

/* ---------------- bước 6: Lên sóng / Kết thúc (F-155, #163, #170, R5, Y3) ---------------- */

/**
 * Dựng Lên sóng với OBS giả thật (WebSocket) + Facebook giả (cùng hợp đồng với bản thật) + PhongLive thật.
 * @param {{dienTap?:boolean, coQuyen?:boolean}} o
 */
async function dungLenSong(t, { dienTap = false, coQuyen = true } = {}) {
  const { dong } = await moCSDLTam(); // đóng CSDL SAU CÙNG (sau khi tắt OBS, phòng live, màn hình)
  taoSanPhamMau(); // áo 12
  const live = require('../server/nghiep-vu/live');
  const kb = require('../server/nghiep-vu/kich-ban').taoNhanh(); // [chung, áo 12, chung]
  const p = live.taoPhien({ kich_ban_id: kb.id, che_do_ai: 'goi_y', dien_tap: dienTap });
  const g = obsGia();
  t.after(() => g.dong());
  g.canh.set(CANH.phong, [{ sourceName: 'Máy quay', sceneItemId: 900, inputKind: 'dshow_input', transform: {} }]);
  const obs = new KetNoiObs({ layCauHinh: () => ({ cong: g.cong(), mat_khau: 'bi-mat' }) });
  t.after(() => obs.dong({ vinhVien: true }));
  await obs.noi();
  require('../server/nghiep-vu/cai-dat').ghi('obs', { bat: true });
  const { FacebookGia } = require('../server/facebook/gia');
  const fb = new FacebookGia();
  const { PhongLive } = require('../server/phong-live');
  const ra = [];
  const phat = (type, d) => ra.push({ type, ...d });
  const pl = new PhongLive({ layKetNoi: () => fb, phat });
  t.after(() => pl.dung());
  const { ManHinhSanPham } = require('../server/man-hinh-san-pham');
  const mh = new ManHinhSanPham({ phat, obs });
  t.after(() => mh.dong());
  const { SongObs } = require('../server/song-obs');
  const ketNoiFb = { coQuyenLive: async () => coQuyen, pagesDangChay: () => [] };
  const so = new SongObs({ phat, manHinh: mh, henGio: false, layDv: () => ({ ketNoiFb, layKetNoi: () => fb, phongLive: pl, fbGia: fb }), thoiGian: { dem: 0.4, cam_on: 0.2, choPhatMs: 2000 } });
  t.after(() => so.dong());
  // Luồng OBS tới Facebook giả: OBS bắt đầu phát → live vừa tạo thành LIVE (như Facebook thật).
  obs.on('phat_doi', (e) => { if (e.outputActive && so.liveTao) fb.phatLuongGia(so.liveTao.id); });
  // Ghi mọi chữ in ra để kiểm khóa không lọt vào nhật ký.
  const inRa = [];
  for (const k of ['log', 'warn', 'error']) {
    const goc = console[k];
    console[k] = (...a) => { inRa.push(a.join(' ')); };
    t.after(() => { console[k] = goc; });
  }
  t.after(async () => { so.dong(); pl.dung(); mh.dong(); obs.dong({ vinhVien: true }); await g.dong(); await doi(50); dong(); });
  return { live, p, g, obs, fb, pl, mh, so, ra, inRa };
}

test('không đường nào tới StartStream / tạo live mà thiếu xác nhận: thiếu mã, sai mã, dùng lại, hết hạn → 409; kiểm chưa đạt → không cấp mã', async (t) => {
  const x = await dungLenSong(t);
  assert.throws(() => x.so.len({}), (e) => e.ma === 'SONG_CHUA_XAC_NHAN');
  const k = await x.so.kiemLen();
  assert.equal(k.cho_phep, true);
  assert.match(k.xac_nhan, /^[0-9a-f]{32}$/);
  assert.equal(x.so.trangThai().len_song, 'cho_xac_nhan');
  assert.throws(() => x.so.len({ xac_nhan: 'a'.repeat(32) }), (e) => e.ma === 'SONG_CHUA_XAC_NHAN');
  assert.throws(() => x.so.len({ xac_nhan: k.xac_nhan }), (e) => e.ma === 'SONG_CHUA_XAC_NHAN', 'mã sai một lần là mất — phải kiểm lại');
  const k2 = await x.so.kiemLen();
  x.so.xacNhan.het = Date.now() - 1; // quá 10 giây
  assert.throws(() => x.so.len({ xac_nhan: k2.xac_nhan }), (e) => e.ma === 'SONG_CHUA_XAC_NHAN');
  // Thiếu camera (buổi thật) → kiểm chưa đạt → không có mã.
  x.g.canh.set(CANH.phong, []);
  const k3 = await x.so.kiemLen();
  assert.equal(k3.cho_phep, false);
  assert.equal(k3.xac_nhan, null);
  assert.equal(x.g.lenh.filter((l) => ['StartStream', 'SetStreamServiceSettings'].includes(l.t)).length, 0);
  assert.equal(x.fb.meta.lives.size, 0, 'không tạo live nào');
  // API: POST /song/len không mã → 409.
  const pm = await moPhanMem();
  t.after(pm.dong);
  const r = await pm.goi('POST', '/api/song/len', {});
  assert.equal(r.ma, 409);
  assert.equal(r.than.loi.ma, 'SONG_CHUA_XAC_NHAN');
  assert.equal((await pm.goi('GET', '/api/song')).than.len_song, 'chua');
});

test('Lên sóng cách A: tạo live → rtmp_custom vào OBS → Sắp bắt đầu → StartStream → đếm ngược → gắn qua gan() → Kết thúc trả cài đặt cũ; khóa không lọt ra đâu', async (t) => {
  const x = await dungLenSong(t);
  const k = await x.so.kiemLen();
  assert.equal(k.cach, 'a');
  assert.equal(k.muc.find((m) => m.ma === 'dich_vu').ket, 'dat', 'cách A không cần khóa trong OBS');
  x.so.len({ xac_nhan: k.xac_nhan });
  await cho(() => x.so.trangThai().len_song === 'dem_nguoc', 4000);
  const l = [...x.fb.meta.lives.values()][0];
  assert.ok(l, 'MOZA đã tạo live');
  assert.match(l.tieu_de, /1 món hôm nay$/);
  assert.match(l.mo_ta, /Bình luận theo mẫu: chốt số \+ màu \+ size/);
  assert.match(l.mo_ta, /Số 12 · /);
  assert.deepEqual(x.g.st.dichVu, { streamServiceType: 'rtmp_custom', streamServiceSettings: { server: 'rtmps://live-api-s.facebook.com:443/rtmp/', key: l.khoa, use_auth: false } });
  assert.equal(x.mh.canh.hien, 'sap_bat_dau');
  assert.equal(x.mh.hien.mau, 'sap_bat_dau');
  assert.ok(x.mh.hien.den, 'đồng hồ đếm ngược');
  assert.equal(x.live.layPhien(x.p.id).trang_thai, 'cho_live', 'R5: chưa gắn live trong lúc đếm ngược');
  // Quét của phòng live trong lúc đếm ngược không tự gắn (dù Facebook đã liệt kê LIVE).
  await x.pl.quet();
  assert.equal(x.live.layPhien(x.p.id).trang_thai, 'cho_live');
  await x.so.chay;
  assert.equal(x.so.trangThai().len_song, 'tren_song');
  const q = x.live.layPhien(x.p.id);
  assert.equal(q.trang_thai, 'dang_live');
  assert.equal(q.fb_live_video_id, l.id);
  assert.equal(x.ra.filter((e) => e.type === 'live.bat_dau').length, 1, 'live.bat_dau đúng một lần');
  await x.pl.quet();
  assert.equal(x.ra.filter((e) => e.type === 'live.bat_dau').length, 1, 'quét sau đó không gắn lần hai');
  assert.equal(x.g.lenh.filter((c) => c.t === 'StartStream').length, 1);
  assert.equal(x.mh.canh.hien, 'phong', 'đoạn đầu không món → Phòng live');
  // Kết thúc: giữ < 2 giây → không; giữ đủ → Cảm ơn → dừng → end_live_video → trả cài đặt cũ.
  assert.throws(() => x.so.ketThuc({ giu_ms: 500 }), (e) => e.ma === 'SONG_CHUA_XAC_NHAN');
  x.so.ketThuc({ giu_ms: 2000 });
  await cho(() => x.mh.canh.hien === 'cam_on');
  assert.equal(x.mh.hien.mau, 'cam_on_buoi');
  await x.so.chay;
  assert.equal(x.so.trangThai().len_song, 'xong');
  assert.equal(x.g.lenh.filter((c) => c.t === 'StopStream').length, 1);
  assert.equal(x.fb.meta.lives.get(l.id).trang_thai, 'VOD');
  assert.equal(x.g.st.dichVu.streamServiceSettings.service, 'Facebook Live', 'Y3: trả lại dịch vụ người đã cài');
  assert.equal(x.g.st.dichVu.streamServiceSettings.key, 'KHOA-CU-CUA-SHOP');
  assert.equal(x.live.layPhien(x.p.id).trang_thai, 'xong');
  // Khóa luồng chỉ đi đúng một lời gọi SetStreamServiceSettings: không nhật ký, không sự kiện, không trạng thái, không CSDL.
  const lenhCoKhoa = x.g.lenh.filter((c) => JSON.stringify(c).includes(l.khoa));
  assert.deepEqual(lenhCoKhoa.map((c) => c.t), ['SetStreamServiceSettings']);
  assert.equal(JSON.stringify(x.ra).includes(l.khoa), false, 'không trong sự kiện gửi trình duyệt');
  assert.equal(x.inRa.join('\n').includes(l.khoa), false, 'không trong nhật ký');
  assert.equal(JSON.stringify(x.so.trangThai()).includes(l.khoa), false);
  const db = require('../server/db/ket-noi').csdl();
  for (const bang of ['phien_live', 'nhat_ky_song', 'cai_dat']) {
    const co = db.prepare(`SELECT 1 FROM sqlite_master WHERE name = ?`).get(bang);
    if (co) assert.equal(JSON.stringify(db.prepare(`SELECT * FROM ${bang}`).all()).includes(l.khoa), false, `không trong bảng ${bang}`);
  }
});

test('lỗi sau khi đã tạo live → end_live_video (không để live treo), trả cài đặt cũ; lỗi không lộ khóa; thiếu quyền → gợi ý cách B', async (t) => {
  const x = await dungLenSong(t);
  x.g.loiLenh.set('StartStream', 500);
  x.so.len({ xac_nhan: (await x.so.kiemLen()).xac_nhan });
  await x.so.chay;
  const st = x.so.trangThai();
  assert.equal(st.len_song, 'loi');
  const l = [...x.fb.meta.lives.values()][0];
  assert.equal(l.trang_thai, 'VOD', 'live vừa tạo đã được kết thúc');
  assert.equal(x.g.st.dichVu.streamServiceSettings.service, 'Facebook Live', 'trả cài đặt phát cũ');
  assert.equal(JSON.stringify(st).includes(l.khoa), false);
  assert.equal(x.live.layPhien(x.p.id).trang_thai, 'cho_live', 'phiên vẫn chờ — bấm lại được');
  // Facebook từ chối vì thiếu quyền → không đụng OBS, gợi ý cách B.
  x.g.loiLenh.delete('StartStream');
  x.fb.meta.loiTaoLive = 'thieu_quyen';
  const truoc = x.g.lenh.length;
  x.so.len({ xac_nhan: (await x.so.kiemLen()).xac_nhan });
  await x.so.chay;
  assert.equal(x.so.trangThai().len_song, 'loi');
  assert.match(x.so.trangThai().loi, /Thiếu quyền tạo live/);
  assert.match(x.so.trangThai().ghi_chu, /cách B/);
  assert.equal(x.g.lenh.slice(truoc).filter((c) => ['SetStreamServiceSettings', 'StartStream'].includes(c.t)).length, 0);
  x.fb.meta.loiTaoLive = 'page_nho';
  x.so.len({ xac_nhan: (await x.so.kiemLen()).xac_nhan });
  await x.so.chay;
  assert.match(x.so.trangThai().loi, /100 người theo dõi/);
});

test('cách B: không quyền → không tạo live, OBS phát bằng khóa người dán, hết đếm ngược quét gắn như cũ; OBS đã phát sẵn → không StartStream lần hai', async (t) => {
  const x = await dungLenSong(t, { coQuyen: false });
  x.g.st.phat = true; // người đã tự bấm "Bắt đầu phát" trong OBS
  const k = await x.so.kiemLen();
  assert.equal(k.cach, 'b');
  assert.match(k.muc.find((m) => m.ma === 'dich_vu').chu, /Bỏ qua khuyến nghị/, 'cách B + khung dọc + dịch vụ Facebook Live → nhắc tích ô');
  x.fb.batDauLive('Live shop tự mở'); // Facebook liệt kê live khi khóa luồng của shop có tín hiệu
  x.so.len({ xac_nhan: k.xac_nhan });
  await x.so.chay;
  assert.equal(x.so.trangThai().len_song, 'tren_song');
  assert.equal(x.g.lenh.filter((c) => c.t === 'StartStream').length, 0, 'OBS đã phát → không phát lần hai');
  assert.equal(x.g.lenh.filter((c) => c.t === 'SetStreamServiceSettings').length, 0, 'cách B không đụng cài đặt phát');
  assert.equal(x.fb.meta.lives.size, 1, 'không tạo thêm live');
  assert.equal(x.live.layPhien(x.p.id).trang_thai, 'dang_live');
});

test('buổi tập: không gọi Facebook thật, không phát OBS; đếm ngược trên cảnh Sắp bắt đầu rồi gắn live giả; Kết thúc khi đang đếm = hủy', async (t) => {
  const x = await dungLenSong(t, { dienTap: true });
  const k = await x.so.kiemLen();
  assert.equal(k.dien_tap, true);
  x.so.len({ xac_nhan: k.xac_nhan });
  await cho(() => x.so.trangThai().len_song === 'dem_nguoc');
  // Kết thúc giữa lúc đếm ngược → hủy Lên sóng, phiên vẫn chờ live.
  x.so.ketThuc({ giu_ms: 2500 });
  await x.so.chay;
  assert.equal(x.so.trangThai().len_song, 'chua');
  assert.equal(x.live.layPhien(x.p.id).trang_thai, 'cho_live');
  x.so.len({ xac_nhan: (await x.so.kiemLen()).xac_nhan });
  await x.so.chay;
  assert.equal(x.so.trangThai().len_song, 'tren_song');
  assert.equal(x.live.layPhien(x.p.id).trang_thai, 'dang_live');
  assert.equal(x.g.lenh.filter((c) => ['StartStream', 'StopStream', 'SetStreamServiceSettings'].includes(c.t)).length, 0, 'buổi tập không phát thật');
  x.so.ketThuc({ giu_ms: 2000 });
  await x.so.chay;
  assert.equal(x.live.layPhien(x.p.id).trang_thai, 'xong');
  assert.equal(x.fb.cacLive.length, 0, 'live giả đã tắt');
});

/** TV2 (R7, R8): phiên của lịch ngày đã đăng Page → Lên sóng dùng đúng buổi đã hẹn; lỗi giữa chừng không kết thúc buổi hẹn khách đang chờ. */
async function ganBuoiHen(x) {
  const r = await x.fb.henLive({ tieu_de: 'Hẹn', mo_ta: '', bat_dau_luc: new Date(Date.now() + 600e3).toISOString() });
  const luc = new Date().toISOString();
  require('../server/db/ket-noi').csdl().prepare(`INSERT INTO lich_ngay (id, ngay, gio, phut, mau, che_do, mon, phien_id, fb_live_id, trang_thai, tao_luc, sua_luc)
    VALUES ('lng_t', '2026-11-02', '12:00', 15, 'luot-nhanh-15', 'mai_dan', '[12]', ?, ?, 'dang_live', ?, ?)`).run(x.p.id, r.id, luc, luc);
  return r.id;
}

test('TV2: Lên sóng vào buổi đã hẹn trên Page — không tạo buổi mới, địa chỉ phát của buổi hẹn vào OBS, LIVE_NOW rồi gắn phiên', async (t) => {
  const x = await dungLenSong(t);
  const id = await ganBuoiHen(x);
  x.so.len({ xac_nhan: (await x.so.kiemLen()).xac_nhan });
  await x.so.chay;
  assert.equal(x.so.trangThai().len_song, 'tren_song', JSON.stringify(x.so.trangThai()));
  assert.equal(x.fb.meta.lives.size, 1, 'không tạo buổi mới');
  const l = x.fb.meta.lives.get(id);
  assert.equal(l.trang_thai, 'LIVE');
  assert.equal(x.g.st.dichVu.streamServiceSettings.key, l.khoa, 'địa chỉ phát của buổi hẹn');
  assert.equal(x.live.layPhien(x.p.id).fb_live_video_id, id);
});

test('TV2 R7: Lên sóng vào buổi hẹn bị lỗi → KHÔNG kết thúc buổi hẹn (khách đang chờ), trả OBS như cũ', async (t) => {
  const x = await dungLenSong(t);
  const id = await ganBuoiHen(x);
  x.g.loiLenh.set('StartStream', 500);
  x.so.len({ xac_nhan: (await x.so.kiemLen()).xac_nhan });
  await x.so.chay;
  assert.equal(x.so.trangThai().len_song, 'loi');
  assert.equal(x.fb.meta.lives.get(id).trang_thai, 'SCHEDULED_UNPUBLISHED', 'buổi hẹn còn nguyên');
  assert.equal(x.g.st.dichVu.streamServiceSettings.key, 'KHOA-CU-CUA-SHOP');
});
