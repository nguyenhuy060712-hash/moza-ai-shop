'use strict';

/**
 * VH1 "Live không gãy" (SPEC.md #155, F-130 → F-134; bằng chứng docs/13 nhóm A).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { moCSDLTam, taoSanPhamMau } = require('./ho-tro');
const kichBan = require('../server/nghiep-vu/kich-ban');
const live = require('../server/nghiep-vu/live');
const don = require('../server/nghiep-vu/don');
const { FacebookGia } = require('../server/facebook/gia');
const { PhongLive } = require('../server/phong-live');

const ngu = (ms) => new Promise((r) => setTimeout(r, ms));

/** Phiên tập đã gắn live giả. */
async function moBuoi(t, o = {}) {
  const fb = new FacebookGia();
  const suKien = [];
  const phong = new PhongLive({ layKetNoi: () => fb, phat: (type, d) => suKien.push({ type, ...d }), hoiDinhKyMs: 30, ...o });
  t.after(() => phong.dung());
  const kb = kichBan.taoNhanh();
  const phien = live.taoPhien({ kich_ban_id: kb.id, che_do_ai: 'goi_y' });
  fb.batDauLive();
  await phong.quet();
  assert.equal(live.layPhien(phien.id).trang_thai, 'dang_live');
  return { fb, phong, suKien, phien };
}

test('F-130: mất tín hiệu live không kết thúc buổi; mất liền 90 giây mới kết thúc; nối lại live mới giữ đơn', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const mau = taoSanPhamMau();

  await t.test('Facebook trả trống 1 lần → vẫn dang_live, báo "mất tín hiệu"; có lại → hết báo', async (t2) => {
    const { fb, phong, suKien, phien } = await moBuoi(t2);
    fb.datMatTinHieu(true);
    await phong.quet();
    assert.equal(live.layPhien(phien.id).trang_thai, 'dang_live');
    const bao = suKien.find((e) => e.type === 'live.mat_tin_hieu');
    assert.equal(bao.mat, true);
    assert.equal(bao.cho_giay, 90, 'mặc định chờ 90 giây');
    assert.ok(phong.luong, 'luồng bình luận vẫn mở');
    fb.datMatTinHieu(false);
    await phong.quet();
    assert.equal(suKien.filter((e) => e.type === 'live.mat_tin_hieu').at(-1).mat, false);
    assert.equal(phong.matTinHieu, null);
    // Mất liền 60 giây: vẫn chạy.
    fb.datMatTinHieu(true);
    await phong.quet();
    phong.matTinHieu.tuLuc = Date.now() - 60000;
    await phong.quet();
    assert.equal(live.layPhien(phien.id).trang_thai, 'dang_live', 'mất 60 giây vẫn chạy');
    // 91 giây: kết thúc, lý do ghi rõ.
    phong.matTinHieu.tuLuc = Date.now() - 91000;
    await phong.quet();
    const p = live.layPhien(phien.id);
    assert.equal(p.trang_thai, 'xong');
    assert.match(p.tom_tat, /^Mất tín hiệu live quá 90 giây\./);
  });

  await t.test('Facebook XÁC NHẬN live xong (video xem lại) → kết thúc ngay như cũ', async (t2) => {
    const { fb, phong, phien } = await moBuoi(t2);
    fb.ketThucLive();
    await phong.quet();
    assert.equal(live.layPhien(phien.id).trang_thai, 'xong');
    assert.match(live.layPhien(phien.id).tom_tat, /^Live đã kết thúc trên Page\./);
  });

  await t.test('trong 10 phút Page phát live mới → hỏi nối; nối → cùng phiên, đơn và bình luận giữ nguyên, giờ giữ trả lại', async (t2) => {
    const { fb, phong, suKien, phien } = await moBuoi(t2, { choMatLiveMs: 50, hoiNoiLaiMs: 0 });
    fb.themBinhLuan({ ten: 'Lan', noi_dung: 'đẹp quá' });
    await ngu(10);
    const d = don.taoDon({ mon: [{ phan_loai_id: mau.phan_loai[0].id, so_luong: 1 }], nguon: 'binh_luan_live', phienLiveId: phien.id, nguoiFbId: 'u1', dienTap: true });
    const liveCu = live.layPhien(phien.id).fb_live_video_id;
    // Điện thoại sập app: live cũ biến mất (chưa rõ), quá thời gian chờ → phiên tự kết thúc, giờ giữ rút ngắn.
    fb.datMatTinHieu(true);
    await phong.quet();
    await ngu(60);
    await phong.quet();
    assert.equal(live.layPhien(phien.id).trang_thai, 'xong');
    const giuRut = don.layDon(d.id).giu_den;
    assert.ok(new Date(giuRut) - Date.now() < 3 * 3600e3, 'kết thúc → giữ ngắn');
    // Người dẫn phát live mới.
    fb.datMatTinHieu(false);
    fb.ketThucLive();
    fb.batDauLive();
    await phong.quet();
    const hoi = suKien.filter((e) => e.type === 'live.hoi_noi_lai').at(-1);
    assert.ok(hoi?.live?.id && hoi.live.id !== liveCu, 'hỏi nối live mới');
    assert.equal(phong.hoiNoiLai.phien_id, phien.id);
    const p = await phong.noiLai(phien.id, hoi.live.id);
    assert.equal(p.id, phien.id);
    assert.equal(p.trang_thai, 'dang_live');
    assert.equal(p.fb_live_video_id, hoi.live.id);
    assert.equal(p.tom_tat, null);
    assert.ok(new Date(don.layDon(d.id).giu_den) - Date.now() > 29 * 60e3, 'giờ giữ như trong lúc live (30 phút — #157)');
    assert.equal(live.demBinhLuan(phien.id).tong, 1);
    fb.themBinhLuan({ ten: 'Hà', noi_dung: 'còn không shop' });
    await ngu(10);
    assert.equal(live.demBinhLuan(phien.id).tong, 2, 'bình luận live mới về đúng phiên cũ');
    await phong.quet();
    assert.equal(live.layPhien(phien.id).trang_thai, 'dang_live');
    await assert.rejects(phong.noiLai(phien.id, hoi.live.id), (e) => e.ma === 'HET_HAN_NOI_LAI');
    live.ketThucPhien(phien.id);
  });

  await t.test('quá 10 phút → thôi hỏi; phiên mới mở → thôi hỏi', async (t2) => {
    const { fb, phong, suKien, phien } = await moBuoi(t2, { choMatLiveMs: 0, hoiNoiLaiMs: 0, noiLaiMs: 30 });
    fb.datMatTinHieu(true);
    await phong.quet();
    await phong.quet();
    assert.equal(live.layPhien(phien.id).trang_thai, 'xong');
    fb.datMatTinHieu(false);
    fb.ketThucLive();
    await ngu(40);
    fb.batDauLive();
    await phong.quet();
    assert.equal(phong.choNoiLai, null);
    assert.equal(suKien.filter((e) => e.type === 'live.hoi_noi_lai' && e.live).length, 0);
    fb.ketThucLive();
  });
});

test('F-132: luồng treo → 30 giây sau sang hỏi định kỳ; khởi động lại giữa buổi → bình luận lúc tắt xử lý đúng một lần', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  taoSanPhamMau();

  await t.test('luồng còn mở mà im (không cả ping) → hỏi định kỳ, báo lý do "im_lang"; bình luận vẫn về', async (t2) => {
    const { fb, phong, suKien, phien } = await moBuoi(t2, { imLangMs: 120 });
    fb.datLuongTreo(true);
    phong.moLuong(live.layPhien(phien.id), fb); // luồng mới mở lúc mạng đang treo
    assert.equal(phong.cachDoc(phien.id), 'truc_tiep');
    await ngu(260);
    assert.equal(phong.cachDoc(phien.id), 'hoi_dinh_ky');
    assert.equal(suKien.filter((e) => e.type === 'live.luong_binh_luan').at(-1).ly_do, 'im_lang');
    fb.themBinhLuan({ ten: 'Lan', noi_dung: 'áo này còn không' });
    await ngu(80);
    assert.equal(live.demBinhLuan(phien.id).tong, 1, 'hỏi định kỳ vẫn đọc được bình luận');
    live.ketThucPhien(phien.id);
  });

  await t.test('luồng có ping đều → không bị coi là treo', async (t2) => {
    const { fb, phong, phien } = await moBuoi(t2, { imLangMs: 120 });
    fb.pingMs = 30;
    phong.moLuong(live.layPhien(phien.id), fb);
    await ngu(300);
    assert.equal(phong.cachDoc(phien.id), 'truc_tiep');
    live.ketThucPhien(phien.id);
  });

  await t.test('mốc đọc bù lấy từ dữ liệu đã lưu: phần mềm tắt giữa buổi, mở lại → đọc bù đúng một lần', async (t2) => {
    const { fb, phong, phien } = await moBuoi(t2);
    fb.themBinhLuan({ ten: 'Lan', noi_dung: 'chào shop' });
    await ngu(10);
    assert.equal(live.demBinhLuan(phien.id).tong, 1);
    phong.dung(); // phần mềm sập
    fb.themBinhLuan({ ten: 'Hùng', noi_dung: 'chốt 12' });
    fb.themBinhLuan({ ten: 'Hà', noi_dung: 'giá sao shop' });
    const suKien2 = [];
    const phong2 = new PhongLive({ layKetNoi: () => fb, phat: (type, d) => suKien2.push({ type, ...d }) }); // mở lại: bộ nhớ trống
    t2.after(() => phong2.dung());
    await phong2.quet();
    await ngu(20);
    assert.equal(live.demBinhLuan(phien.id).tong, 3, 'hai bình luận lúc tắt đã vào');
    assert.deepEqual(suKien2.filter((e) => e.type === 'live.binh_luan').map((e) => e.binh_luan.ten).sort(), ['Hà', 'Hùng'], 'mỗi bình luận xử lý một lần');
    // Luồng hỏng rồi mở lại: đọc bù nữa cũng không trùng.
    phong2.moLuong(live.layPhien(phien.id), fb);
    await ngu(20);
    assert.equal(live.demBinhLuan(phien.id).tong, 3);
    assert.equal(suKien2.filter((e) => e.type === 'live.binh_luan').length, 2);
    live.ketThucPhien(phien.id);
  });
});

test('F-131: giữ máy thức theo trạng thái phiên (lệnh giả); dòng ổ đĩa đúng ngưỡng; đồng hồ nhảy không hủy đơn ngay', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  taoSanPhamMau();
  const { GiuThuc, canhDongHoNhay } = require('../server/giu-thuc');

  await t.test('có phiên dang_live (buổi tập) → giữ; chờ live / hết buổi → thả', async () => {
    const lenh = [];
    const g = new GiuThuc({ mo: () => { lenh.push('mo'); return { tat: () => lenh.push('tat') }; } });
    const phien = live.taoPhien({ kich_ban_id: kichBan.taoNhanh().id });
    assert.equal(g.capNhat(), false, 'chờ live chưa giữ');
    const fb = new FacebookGia();
    const phong = new PhongLive({ layKetNoi: () => fb, phat: () => {} });
    t.after(() => phong.dung());
    fb.batDauLive();
    await phong.quet();
    assert.equal(g.capNhat(), true);
    g.capNhat();
    assert.deepEqual(lenh, ['mo'], 'không mở hai lần');
    live.ketThucPhien(phien.id);
    assert.equal(g.capNhat(), false);
    assert.deepEqual(lenh, ['mo', 'tat']);
  });

  await t.test('ổ đĩa: < 2 GB vàng, < 500 MB đỏ, đủ thì không báo', () => {
    const sanSang = require('../server/san-sang');
    const GB = 1024 ** 3;
    const tim = (r) => [...r.do.map((x) => ['do', x]), ...r.vang.map((x) => ['vang', x])].find(([, x]) => x.ma === 'o_dia')?.[0] ?? null;
    assert.equal(tim(sanSang.kiem({ oDia: 50 * GB })), null);
    assert.equal(tim(sanSang.kiem({ oDia: 1.5 * GB })), 'vang');
    assert.equal(tim(sanSang.kiem({ oDia: 0.3 * GB })), 'do');
    assert.ok(sanSang.choTrongODia() > 0, 'đọc được chỗ trống ổ thật');
  });

  await t.test('đồng hồ nhảy > 2 phút → hoãn 5 phút rồi mới chạy lại', () => {
    const nen = canhDongHoNhay();
    const t0 = Date.parse('2026-10-28T10:00:00Z');
    assert.equal(nen(t0), true);
    assert.equal(nen(t0 + 60000), true, 'một phút đều đặn');
    const day = t0 + 41 * 60000;
    assert.equal(nen(day), false, 'ngủ 40 phút dậy → chưa hủy');
    for (let i = 1; i <= 4; i++) assert.equal(nen(day + i * 60000), false, `phút thứ ${i} sau khi dậy: còn hoãn`);
    assert.equal(nen(day + 5 * 60000), true, 'đủ 5 phút → chạy');
  });
});

test('F-133: ước tính chi phí/giờ khớp bảng giá theo tính năng đang bật; bảng Sẵn sàng có dòng ước tính', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const chiPhi = require('../server/nghiep-vu/chi-phi');
  const goiY = chiPhi.uocTinhGio({ che_do_ai: 'goi_y' });
  const director = require('../server/nghiep-vu/cai-dat').layAgent('director').model;
  const mongDoi = 120 * chiPhi.tinhChiPhi(director, 3000, 300) + chiPhi.tinhChiPhiChepLoi('gpt-live-transcribe', 3600);
  assert.ok(Math.abs(goiY.tong_gio - mongDoi) < 0.01, `${goiY.tong_gio} ≈ ${mongDoi}`);
  const noi = chiPhi.uocTinhGio({ che_do_ai: 'noi', mieng: 'gpt-live-1' });
  assert.ok(Math.abs(noi.tong_gio - goiY.tong_gio - 60 * 0.05) < 0.01, 'GPT Live 1: 0,05 USD/phút × 60');
  assert.equal(chiPhi.uocTinhGio({ che_do_ai: 'tat' }).tong_gio, 0);
  assert.equal(noi.tran_gio, chiPhi.mucTran().gio);
  assert.ok(require('../server/san-sang').kiem({ oDia: null }).uoc_chi_phi.tong_gio >= 0);
});

test('F-134: nhật ký ra tệp theo ngày, xóa bản quá 14 ngày, không có số điện thoại / khóa', async (t) => {
  const fs = require('node:fs');
  const path = require('node:path');
  const os = require('node:os');
  const { ganNhatKyTep } = require('../server/nhat-ky-tep');
  const thuMuc = fs.mkdtempSync(path.join(os.tmpdir(), 'moza-nhat-ky-'));
  t.after(() => fs.rmSync(thuMuc, { recursive: true, force: true }));
  fs.writeFileSync(path.join(thuMuc, '2026-10-01.log'), 'cũ\n'); // quá 14 ngày
  fs.writeFileSync(path.join(thuMuc, '2026-10-20.log'), 'còn hạn\n');
  fs.writeFileSync(path.join(thuMuc, 'ghi-chu.txt'), 'không phải nhật ký\n');
  let luc = new Date('2026-10-28T16:59:00Z'); // 23:59 giờ Việt Nam
  const g = ganNhatKyTep({ thuMuc, bayGio: () => luc, anKhoa: (s) => s.replace('sk-bi-mat-123', '***') });
  t.after(() => g.go());
  try {
    console.log('  [phòng live] khách Lan để số 0912 345 678, khóa sk-bi-mat-123');
    console.error('  [đơn] lỗi với số +84987654321 và CCCD 001203004567');
    luc = new Date('2026-10-28T17:01:00Z'); // 00:01 ngày 29 giờ Việt Nam
    console.warn('  [giữ máy thức] sang ngày mới');
  } finally { g.go(); }
  const ds = fs.readdirSync(thuMuc).sort();
  assert.deepEqual(ds, ['2026-10-20.log', '2026-10-28.log', '2026-10-29.log', 'ghi-chu.txt'], 'xóa bản quá 14 ngày, xoay theo ngày VN');
  const hom = fs.readFileSync(path.join(thuMuc, '2026-10-28.log'), 'utf8');
  assert.match(hom, /^23:59:00 +\[phòng live\] khách Lan để số \[số điện thoại\], khóa \*\*\*$/m);
  assert.match(hom, /LỖI +\[đơn\] lỗi với số \[số điện thoại\] và CCCD \[số CCCD\]/);
  assert.doesNotMatch(hom, /0912|987654321|sk-bi-mat|001203004567/);
  assert.match(fs.readFileSync(path.join(thuMuc, '2026-10-29.log'), 'utf8'), /^00:01:00 CẢNH/);
});
