'use strict';

/**
 * HT1 "Màn live cuốn hút" (docs/16 mục 4.4, 4.14; SPEC.md F-145 → F-157). Không gọi AI.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { EventEmitter } = require('node:events');
const { execFileSync } = require('node:child_process');
const { moCSDLTam, moPhanMem, taoSanPhamMau } = require('./ho-tro');

test('F-157: báo cáo sập không chép biến môi trường (mật khẩu OBS)', () => {
  const ma = `require(${JSON.stringify(path.join(__dirname, '..', 'server', 'index.js'))});
    const r = process.report.getReport();
    process.stdout.write(JSON.stringify({ coEnv: 'environmentVariables' in r, coKhoa: JSON.stringify(r).includes(['khoa', 'bi-mat-thu'].join('-')) }));`;
  const ra = execFileSync(process.execPath, ['-e', ma], { env: { ...process.env, OBS_MAT_KHAU: 'khoa-bi-mat-thu' }, encoding: 'utf8' });
  const kq = JSON.parse(ra.trim().split('\n').pop());
  assert.equal(kq.coKhoa, false);
  assert.equal(kq.coEnv, false);
});

/* ---------------- Đạo diễn: thẻ Z2 (F-147, 4.9) ---------------- */

test('hàng thẻ Z2: thẻ đứng tối thiểu 6 giây, ưu tiên cao lên trước, cùng loại trong 90 giây bỏ, chờ tối đa 3', () => {
  const { HangThe } = require('../server/dao-dien');
  const h = new HangThe();
  assert.equal(h.them({ loai: 'cach_dat' }, 0).hien.loai, 'cach_dat');
  assert.ok(h.them({ loai: 'tiep_theo' }, 1000).xep, 'thẻ cũ chưa đứng 6 giây → chờ');
  assert.ok(h.them({ loai: 'binh_luan', binh_luan_id: 'b1', noi_dung: 'x' }, 2000).xep);
  assert.equal(h.buoc(5000), null);
  assert.equal(h.buoc(6000).hien.loai, 'binh_luan', 'bình luận (ưu tiên cao) lên trước tiếp theo');
  assert.equal(h.buoc(12000).hien.loai, 'tiep_theo');
  assert.deepEqual(h.buoc(22000), { an: 'tiep_theo' }, 'hết 10 giây: ẩn');
  assert.equal(h.them({ loai: 'cach_dat' }, 30000).bo, 'trung', 'cùng loại trong 90 giây: bỏ');
  assert.equal(h.them({ loai: 'cach_dat' }, 91000).hien.loai, 'cach_dat');
  h.them({ loai: 'het_hang', so: 1 }, 92000);
  h.them({ loai: 'binh_luan', binh_luan_id: 'z1' }, 92001);
  h.them({ loai: 'tiep_theo' }, 92002); // tiep_theo lần trước lúc 1000 → đã quá 90 giây
  h.them({ loai: 'khac' }, 92003);
  assert.equal(h.cho.length, 3, 'tối đa 3 thẻ chờ, bỏ thẻ ưu tiên thấp');
  assert.ok(!h.cho.some((x) => x.loai === 'khac'));
  h.an('cach_dat');
  assert.equal(h.dang, null);
});

test('F-147 thẻ Cách đặt hàng: hiện khi có live.nhac_cach_chot và 20 giây sau bắt đầu; không lặp trong 90 giây; Dừng mọi thứ → không', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { DaoDien } = require('../server/dao-dien');
  const bus = new EventEmitter();
  const ra = [];
  let gio = 0;
  const dd = new DaoDien({ phat: (type, d) => ra.push({ type, ...d }), bus, gio: () => gio, henGio: false });
  t.after(() => dd.dong());
  const the = () => ra.filter((x) => x.type === 'mhsp.the');
  bus.emit('su_kien', 'live.nhac_cach_chot', { vi_du: 'chốt 12 đen M' });
  assert.equal(the()[0].loai, 'cach_dat');
  assert.equal(the()[0].dong[0].dam, 'chốt 12 đen M');
  assert.match(the()[0].dong[1].chu, /Messenger/);
  gio = 30000;
  bus.emit('su_kien', 'live.nhac_cach_chot', { vi_du: 'chốt 12 đen M' });
  assert.equal(the().length, 1, 'không bật lại trong 90 giây');
  // 20 giây sau live.bat_dau — ví dụ tự lấy từ món của buổi.
  taoSanPhamMau();
  const kb = require('../server/nghiep-vu/kich-ban').taoNhanh();
  require('../server/nghiep-vu/live').taoPhien({ kich_ban_id: kb.id });
  gio = 200000;
  bus.emit('su_kien', 'live.bat_dau', {});
  t.mock.timers.tick(20000);
  assert.equal(the().length, 2);
  assert.match(the()[1].dong[0].dam, /^chốt 12 /);
  // Dừng mọi thứ: máy không tự đưa thẻ.
  require('../server/nghiep-vu/cai-dat').datKhanCap(true, 'thử');
  gio = 400000;
  assert.equal(dd.hienCachDat('chốt 12 đen M').bo, 'chan');
});

/* ---------------- F-148 còn hàng, F-147 cú pháp mẫu ---------------- */

test('F-148 dòng "Còn:" chỉ từ kho, ghi số khi ≤ 5, hết thì bỏ; >3 màu gọn; cú pháp mẫu theo phân loại còn nhiều nhất, hết sạch → null', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const mhsp = require('../server/man-hinh-san-pham');
  const kho = require('../server/nghiep-vu/kho');
  const sp = require('../server/nghiep-vu/san-pham');
  const s = taoSanPhamMau({ ton: 10 });
  kho.dieuChinh([{ phan_loai_id: s.pl('Đen', 'M').id, ton: 2 }, { phan_loai_id: s.pl('Trắng', 'M').id, ton: 0 }, { phan_loai_id: s.pl('Trắng', 'L').id, ton: 20 }]);
  const the = mhsp.theSanPham(sp.laySanPham(s.san_pham.id));
  // #171: chỉ ghi số khi còn ≤ 3; `phan` tô cam đúng size.
  assert.deepEqual(the.con_dong.map(({ chu, sap_het }) => ({ chu, sap_het })), [{ chu: 'Đen M (2)·L', sap_het: true }, { chu: 'Trắng L', sap_het: false }]);
  assert.deepEqual(the.con_dong[0].phan.filter((p) => p.sap_het).map((p) => p.chu), ['M (2)']);
  assert.equal(the.cu_phap_mau, 'chốt 12 trắng L');
  const nhieu = taoSanPhamMau({ so: 30, mau: ['Đỏ', 'Xanh', 'Vàng', 'Tím'], co: ['S', 'M'], ton: 9 });
  assert.deepEqual(mhsp.theSanPham(sp.laySanPham(nhieu.san_pham.id)).con_dong, [{ chu: '4 màu · S M', sap_het: false }]);
  kho.dieuChinh(s.phan_loai.map((p) => ({ phan_loai_id: p.id, ton: 0 })));
  const het = mhsp.theSanPham(sp.laySanPham(s.san_pham.id));
  assert.equal(het.het, true);
  assert.deepEqual(het.con_dong, []);
  assert.equal(het.cu_phap_mau, null);
});

test('F-148 kho đổi → thẻ món dựng lại trong 1 giây; món đang chiếu hết sạch → thẻ "Hết hàng" + món thay cùng danh mục còn hàng', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const { ManHinhSanPham } = require('../server/man-hinh-san-pham');
  const { DaoDien } = require('../server/dao-dien');
  const kho = require('../server/nghiep-vu/kho');
  const s = taoSanPhamMau({ ton: 4 });
  taoSanPhamMau({ so: 13, ten: 'Sơ mi kẻ', gia: '299k', ton: 3 });
  const bus = new EventEmitter();
  const ra = [];
  const phat = (type, d) => ra.push({ type, ...d });
  const obs = Object.assign(new EventEmitter(), { trangThai: () => ({ ket_noi: false }), dong() {}, noi: async () => ({}) });
  const mh = new ManHinhSanPham({ phat, bus, obs });
  const dd = new DaoDien({ phat, bus, henGio: false });
  mh.daoDien = dd;
  t.after(() => { mh.dong(); dd.dong(); });
  mh.chieu({ mau: 'gioi_thieu', so: 12 }, { boi: 'nguoi' });
  kho.dieuChinh([{ phan_loai_id: s.pl('Đen', 'M').id, ton: 1 }]);
  bus.emit('su_kien', 'kho.cap_nhat', {});
  await new Promise(setImmediate);
  t.mock.timers.tick(1000);
  const hien = ra.filter((x) => x.type === 'mhsp.hien').at(-1);
  assert.equal(hien.san_pham.con_dong[0].chu, 'Đen M (1)·L', '#171: còn 4 (> 3) không ghi số');
  kho.dieuChinh(s.phan_loai.map((p) => ({ phan_loai_id: p.id, ton: 0 })));
  bus.emit('su_kien', 'kho.cap_nhat', {});
  await new Promise(setImmediate);
  t.mock.timers.tick(1000);
  const the = ra.find((x) => x.type === 'mhsp.the' && x.loai === 'het_hang');
  assert.ok(the, 'có thẻ hết hàng');
  assert.deepEqual(the.thay.map((x) => x.so), [13]);
});

/* ---------------- F-146 phụ đề ---------------- */

test('F-146 phụ đề: bỏ nhãn [..] và dòng "Hình:", ≤ 2 dòng × 42 ký tự', () => {
  const { haiDongCuoi, locChuLenHinh } = require('../server/dao-dien');
  assert.equal(locChuLenHinh('Hình: bảng size\n[cười] Chị ơi áo này mát lắm'), 'Chị ơi áo này mát lắm');
  assert.equal(locChuLenHinh('Hình (sau 30 giây): video mặc thử\nĐây ạ'), 'Đây ạ');
  const d = haiDongCuoi('Câu trước đã xong. Áo sơ mi linen này mặc mát lắm cả nhà ơi, chất vải thấm hút, form suông che bụng rất đẹp, đi làm hay đi chơi đều hợp');
  const dong = d.split('\n');
  assert.ok(dong.length <= 2);
  for (const x of dong) assert.ok(x.length <= 42, x);
  assert.match(d, /đều hợp$/);
});

test('F-146 phụ đề Mai chạy theo tiếng, gộp ≤ 4 lần / giây, xong sau 2,5 giây im; Đội AI ghi tên người nói; tắt ở Cài đặt → không', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const { DaoDien } = require('../server/dao-dien');
  const ra = [];
  let gio = 1000;
  const mieng = { m: { phatDen: 5000 } };
  const dd = new DaoDien({ phat: (type, d) => ra.push({ type, ...d }), gio: () => gio, henGio: false, layMieng: () => mieng });
  const pd = () => ra.filter((x) => x.type === 'mhsp.phu_de');
  // Chữ tới trước tiếng: 4 giây tiếng cho cả câu → sau 0,25 giây chỉ hiện phần đầu.
  dd.khiCoSuKien('live.mai_noi', { chu: 'Chào cả nhà, hôm nay shop lên mẫu sơ mi linen mới', moi: true });
  for (let i = 0; i < 20; i += 1) {
    dd.khiCoSuKien('live.mai_noi', { chu: `Chào cả nhà, hôm nay shop lên mẫu sơ mi linen mới${' nha'.repeat(i)}`, moi: false });
    if (i % 5 === 4) { gio += 250; dd.buoc(gio); }
  }
  assert.ok(pd().length <= 4, `gộp: ${pd().length} lần trong 1 giây`);
  assert.ok(pd()[0].chu.length < 30, `chữ chạy theo tiếng, không hiện trước cả câu: "${pd()[0].chu}"`);
  gio = 9000;
  dd.buoc(gio);
  assert.equal(pd().at(-1).xong, true, 'im 2,5 giây và tiếng đã phát hết → xong');
  // Đội AI: từng lượt, có tên; dòng "Hình:" không lên.
  ra.length = 0;
  dd.khiCoSuKien('live.doi_noi', { luot: [{ ai: 'Linh', loi: 'Bạn Hà hỏi áo còn size M không?' }, { ai: 'Mai', loi: 'Hình: bảng size\nCòn ạ!' }] });
  dd.buoc(gio += 100);
  assert.equal(pd()[0].ai, 'Linh');
  dd.buoc(gio += 3000);
  assert.deepEqual([pd()[1].ai, pd()[1].chu], ['Mai', 'Còn ạ!']);
  // Tắt phụ đề ở Cài đặt → không gửi.
  require('../server/nghiep-vu/cai-dat').ghi('obs', { phu_de: false });
  ra.length = 0;
  dd.khiCoSuKien('live.mai_noi', { chu: 'Câu mới', moi: true });
  dd.buoc(gio += 300);
  assert.equal(pd().filter((x) => !x.xong).length, 0);
});

/* ---------------- F-149 bình luận lên sóng ---------------- */

test('F-149 lọc bình luận lên sóng: số điện thoại, link, dãy số, địa chỉ, lời tục, của Page → không; tên rút gọn, ẩn danh "Một bạn"; tắt ở Cài đặt', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const live = require('../server/nghiep-vu/live');
  const loc = require('../server/nghiep-vu/loc-len-song');
  taoSanPhamMau();
  const kb = require('../server/nghiep-vu/kich-ban').taoNhanh();
  const p = live.taoPhien({ kich_ban_id: kb.id });
  let i = 0;
  const bl = (noiDung, them = {}) => { i += 1; return live.themBinhLuan(p.id, { fb_id: `c${i}`, nguoi_fb_id: `u${i}`, ten: 'Nguyễn Thu Hà', noi_dung: noiDung, luc_fb: new Date().toISOString(), ...them }).id; };
  const tot = loc.theBinhLuan(bl('Áo số 12 còn size M không shop?'));
  assert.deepEqual({ ten: tot.ten, noi_dung: tot.noi_dung, loai: tot.loai }, { ten: 'Hà…', noi_dung: 'Áo số 12 còn size M không shop?', loai: 'binh_luan' });
  for (const xau of ['Gửi về 0912345678 nha', 'xem ở https://la.xyz/abc', 'stk 1903 4567 8901', 'giao về ngõ 12 Láng', 'shop lừa đảo', 'dm hàng gì vậy', 'Đéo mua']) {
    assert.equal(loc.theBinhLuan(bl(xau)), null, xau);
  }
  assert.equal(loc.theBinhLuan(bl('Shop chào cả nhà', { la_page: true })), null, 'bình luận của chính Page');
  assert.equal(loc.theBinhLuan(bl('Còn màu đen không?', { an_danh: true })).ten, 'Một bạn');
  assert.ok(loc.theBinhLuan(bl('Áo này đeo thắt lưng được không, size lớn có không, các màu?')), 'chữ thường không bị bắt nhầm (đeo, lớn, các)');
  assert.ok(loc.theBinhLuan(bl('quá '.repeat(60))).noi_dung.length <= 90);
  // Đạo diễn: phát thẻ; lọc không qua → không; tắt công tắc → không.
  const { DaoDien } = require('../server/dao-dien');
  const ra = [];
  const dd = new DaoDien({ phat: (type, d) => ra.push({ type, ...d }), henGio: false });
  const id = bl('Size L cho người 60kg được không?');
  assert.ok(dd.baoBinhLuanLenSong({ binhLuanIds: [id] }).hien);
  assert.equal(ra.at(-1).loai, 'binh_luan');
  assert.equal(dd.baoBinhLuanLenSong({ binh_luan_id: bl('gọi 0987654321') }).bo, 'loc');
  require('../server/nghiep-vu/cai-dat').ghi('obs', { binh_luan_len_song: false });
  assert.equal(dd.baoBinhLuanLenSong({ binh_luan_id: id }).bo, 'tat');
  // Nhật ký chỉ ghi mã, không chép nội dung.
  const nk = require('../server/db/ket-noi').csdl().prepare("SELECT noi_dung FROM nhat_ky_song WHERE noi_dung LIKE 'Bình luận lên sóng%'").all();
  assert.equal(nk.length, 1);
  assert.ok(!nk[0].noi_dung.includes('60kg'));
});

/* ---------------- F-150 tiến trình, gom chốt ---------------- */

test('F-150 gom chốt: 10 đơn trong 5 giây → tối đa 2 thông báo trong 10 giây, phần dư gộp một "N bạn vừa chốt"', () => {
  const { GomChot } = require('../server/dao-dien');
  const g = new GomChot();
  const ra = [];
  for (let i = 0; i < 10; i += 1) { const r = g.them({ ten: `K${i}`, mon: 'Áo số 12 Đen M', luc: i }, i * 500); if (r) ra.push([i * 500, r]); }
  for (let gio = 5000; gio <= 12000; gio += 1000) { const r = g.buoc(gio); if (r) ra.push([gio, r]); }
  assert.equal(ra.filter(([gio]) => gio < 10000).length, 2);
  const gom = ra.find(([, r]) => r.gom);
  assert.equal(gom[1].gom, 8);
  assert.equal(gom[1].mon, 'số 12');
});

test('F-150 "Món 1/2": đếm đoạn có món, tên món kế', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  taoSanPhamMau();
  taoSanPhamMau({ so: 15, ten: 'Quần jean', danhMuc: 'quan_jean', mau: ['Xanh'], co: ['S'] });
  const kb = require('../server/nghiep-vu/kich-ban').taoNhanh();
  const live = require('../server/nghiep-vu/live');
  const p = live.taoPhien({ kich_ban_id: kb.id });
  const { tienTrinh } = require('../server/man-hinh-san-pham');
  const coMon = kb.doan.map((d, i) => (d.san_pham_id ? i : -1)).filter((i) => i >= 0);
  const dau = tienTrinh(live.layPhien(p.id));
  assert.equal(dau.tong_mon, coMon.length);
  live.doiDoan(p.id, coMon[0]);
  const tt = tienTrinh(live.layPhien(p.id));
  assert.equal(tt.mon_thu, 1);
  if (coMon.length > 1) assert.ok(tt.tiep?.so);
});

/* ---------------- F-156 video ---------------- */

test('F-156 video: tối đa 5, loại + tiếng + thời lượng; chọn theo loại; về cảnh sau thời lượng (+1 giây, trần 60), video cũ 35 giây', async (t) => {
  const pm = await moPhanMem();
  t.after(pm.dong);
  const s = taoSanPhamMau();
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(300, 1)]);
  const mov = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypqt  '), Buffer.alloc(300, 2)]);
  const tai = async (buf) => (await (await fetch(`${pm.goc}/api/video-tam`, { method: 'POST', headers: { 'Content-Type': 'video/mp4' }, body: buf })).json()).tep;
  const tep = [];
  for (let i = 0; i < 6; i += 1) tep.push(await tai(i === 5 ? mov : Buffer.concat([mp4, Buffer.from([i])])));
  assert.match(tep[5], /\.mp4$/, '.mov (H.264) nhận sẵn, lưu .mp4');
  const ds = [
    { tep: tep[0], mau: 'Đen', loai: 'xoay_360', giay: 20 },
    { tep: tep[1], mau: 'Đen', loai: 'mac_thu', co_tieng: true, giay: 12.34 },
    { tep: tep[2], loai: 'can_chat_lieu', giay: 200 },
    { tep: tep[3], loai: 'la' },
    { tep: tep[4] },
  ];
  let r = await pm.goi('PUT', `/api/san-pham/${s.san_pham.id}`, { video: [...ds, { tep: tep[5] }] });
  assert.equal(r.ma, 400, 'tối đa 5 video');
  r = await pm.goi('PUT', `/api/san-pham/${s.san_pham.id}`, { video: [{ tep: tep[0], giay: 900 }] });
  assert.equal(r.ma, 400, 'thời lượng 1–600 giây');
  r = await pm.goi('PUT', `/api/san-pham/${s.san_pham.id}`, { video: ds });
  assert.equal(r.ma, 200, JSON.stringify(r.than));
  const v = require('../server/nghiep-vu/san-pham').laySanPham(s.san_pham.id).video;
  assert.deepEqual(v.map((x) => [x.loai, x.co_tieng, x.giay]), [['xoay_360', false, 20], ['mac_thu', true, 12.3], ['can_chat_lieu', false, 200], ['khac', false, null], ['khac', false, null]]);
  const mhsp = require('../server/man-hinh-san-pham');
  assert.equal(mhsp.dung({ mau: 'video', so: 12, loai: 'mac_thu' }).video.loai, 'mac_thu');
  assert.equal(mhsp.dung({ mau: 'video', so: 12, mau_sac: 'Đen', loai: 'xoay_360' }).video.giay, 20);
  assert.equal(mhsp.dung({ mau: 'video', so: 12, loai: 'can_chat_lieu' }).video.co_tieng, false);
  assert.equal(mhsp.docLenh('Mai ơi chiếu video mặc thử áo 12').chieu.loai, 'mac_thu');
  assert.equal(mhsp.docLenh('chiếu video cận vải số 12').chieu.loai, 'can_chat_lieu');
  assert.equal(mhsp.thoiGianVideo({ giay: 20 }), 21000);
  assert.equal(mhsp.thoiGianVideo({ giay: 200 }), 60000);
  assert.equal(mhsp.thoiGianVideo({ giay: null }), 35000, 'video cũ: 35 giây như trước');
});

test('F-156 video có tiếng: Mai im trong thời gian video (giữ lời nhờ nói, ngừng micro), hết giờ gửi bù theo thứ tự; Đội AI dời lượt', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { MiengCuaMai } = require('../server/agent/mieng/mieng');
  const goi = [];
  let am = 0;
  const x = Object.create(MiengCuaMai.prototype);
  x.m = { sanSang: true, ket: { hoi: (c) => goi.push(['hoi', c]), duaNguCanh: (c) => goi.push(['nc', c]), guiAm: () => { am += 1; } } };
  x.bocCongVideo(x.m);
  x.m.ket.hoi('trước');
  x.tamNgheDen(5000);
  assert.equal(x.dangChoVideo(), true);
  x.m.ket.hoi('một');
  x.m.ket.duaNguCanh('hai');
  x.guiAm(Buffer.alloc(10));
  assert.equal(am, 0, 'micro không vào máy đọc khi video có tiếng phát');
  assert.deepEqual(goi, [['hoi', 'trước']]);
  t.mock.timers.tick(5100);
  assert.deepEqual(goi, [['hoi', 'trước'], ['hoi', 'một'], ['nc', 'hai']]);
  x.guiAm(Buffer.alloc(10));
  assert.equal(am, 1);
  x.tamNgheDen(5000);
  x.m.ket.hoi('ba');
  x.tamNgheDen(0); // người dẫn đổi hình: thôi chờ ngay
  assert.deepEqual(goi.at(-1), ['hoi', 'ba']);
  // Đội AI: lượt kế chờ.
  const { DoiAiDan } = require('../server/doi-ai/dan-doi');
  const d = Object.create(DoiAiDan.prototype);
  d.s = { phienId: 'p' };
  d.choDen(3000);
  assert.ok(d.s.choDen > Date.now());
  d.choDen(0);
  assert.equal(d.s.choDen, 0);
});

test('F-156 chiếu video có tiếng khi AI dẫn: video chờ Mai nói xong câu (≤ 3 giây) rồi mới lên; về cảnh theo thời lượng', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const { ManHinhSanPham } = require('../server/man-hinh-san-pham');
  const sp = require('../server/nghiep-vu/san-pham');
  const s = taoSanPhamMau();
  const tep = sp.luuVideoTam(Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(100, 1)]));
  sp.suaSanPham(s.san_pham.id, { video: [{ tep, loai: 'mac_thu', co_tieng: true, giay: 10 }] }, { phienBan: sp.laySanPham(s.san_pham.id).phien_ban });
  const ra = [];
  const obs = Object.assign(new EventEmitter(), { trangThai: () => ({ ket_noi: false }), dong() {}, noi: async () => ({}) });
  const mh = new ManHinhSanPham({ phat: (type, d) => ra.push({ type, ...d }), obs });
  t.after(() => mh.dong());
  mh.cheDo = () => 'tu_chuyen';
  let dangNoi = true;
  const cho = [];
  const dv = { mieng: { maiDangNoi: () => dangNoi, tamNgheDen: (ms) => cho.push(ms) }, doiAi: null };
  const goc = require('../server/dich-vu').dichVu;
  require('../server/dich-vu').dichVu = () => dv;
  t.after(() => { require('../server/dich-vu').dichVu = goc; });
  mh.chieu({ mau: 'video', so: 12, loai: 'mac_thu' }, { boi: 'ai' });
  assert.equal(ra.filter((x) => x.type === 'mhsp.hien').length, 0, 'Mai đang nói: video chưa lên');
  assert.equal(cho[0], 11000 + 3000, 'Mai thôi câu mới ngay');
  t.mock.timers.tick(1000);
  dangNoi = false;
  t.mock.timers.tick(200);
  assert.equal(ra.filter((x) => x.type === 'mhsp.hien').length, 1, 'Mai xong câu → video lên');
  assert.equal(cho.at(-1), 11000);
});

/* ---------------- cài đặt, trang ---------------- */

test('PUT /obs: bật / tắt phụ đề, bình luận, ting không ngắt OBS (Y1); đổi cổng thì ngắt; GET có mặc định', async (t) => {
  const pm = await moPhanMem();
  t.after(pm.dong);
  let r = await pm.goi('GET', '/api/man-hinh');
  assert.deepEqual([r.than.obs_cai_dat.phu_de, r.than.obs_cai_dat.binh_luan_len_song, r.than.obs_cai_dat.ting], [true, true, false]);
  assert.ok(r.than.song && 'tong_mon' in r.than.song);
  const mh = require('../server/dich-vu').dichVu().manHinh;
  let ngat = 0;
  const goc = mh.obs.dong.bind(mh.obs);
  mh.obs.dong = () => { ngat += 1; goc(); };
  r = await pm.goi('PUT', '/api/obs', { phu_de: false, ting: true });
  assert.equal(r.than.phu_de, false);
  assert.equal(r.than.ting, true);
  assert.equal(ngat, 0, 'không làm rớt OBS giữa live');
  await pm.goi('PUT', '/api/obs', { cong: 4466 });
  assert.equal(ngat, 1);
  r = await pm.goi('POST', '/api/man-hinh/an-the', { loai: 'binh_luan' });
  assert.equal(r.than.ok, true);
});

test('F-145 trang OBS: Thanh chữ có đủ vùng Z1–Z6 (token CSS dọc + ngang), nghe sự kiện mới; Màn hình sản phẩm có 2 mẫu mới, video không lặp', () => {
  const tc = fs.readFileSync(path.join(__dirname, '..', 'public', 'thanh-chu.html'), 'utf8');
  for (const id of ['dai', 'z2', 'mon', 'phu-de', 'chot', 'dinh-chinh', 'nhan-ai', 'cam-on']) assert.match(tc, new RegExp(`id="${id}"`));
  for (const z of ['z1', 'z2', 'z4', 'z5', 'z6']) assert.match(tc, new RegExp(`--${z}-y`));
  for (const ev of ['mhsp.trang_thai', 'mhsp.phu_de', 'mhsp.the', 'mhsp.an_the', 'mhsp.hieu_ung']) assert.ok(tc.includes(`'${ev}'`), ev);
  assert.match(tc, /--z4-y: 1380px/); // #171 bản gọn + 01/11/2026: thẻ món thấp hơn, phụ đề ngay trên
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'man-hinh-san-pham.js'), 'utf8');
  assert.match(js, /sap_bat_dau: veSapBatDau/);
  assert.match(js, /cam_on_buoi: veCamOnBuoi/);
  assert.match(js, /loop: false/);
  assert.match(js, /obsSourceActiveChanged/);
  assert.match(js, /xem_truoc/);
  const mhsp = require('../server/man-hinh-san-pham');
  assert.ok(mhsp.MAU.includes('sap_bat_dau') && mhsp.MAU.includes('cam_on_buoi'));
});
