'use strict';

/**
 * VH2 "Không mất dữ liệu" (SPEC.md #158, F-135 → F-136; bằng chứng docs/13 C1, C2, C6).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const WebSocket = require('ws');
const { moCSDLTam, moPhanMem, taoSanPhamMau } = require('./ho-tro');
const zip = require('../server/nen-zip');
const saoLuu = require('../server/sao-luu');
const caiDat = require('../server/nghiep-vu/cai-dat');

const ngu = (ms) => new Promise((r) => setTimeout(r, ms));
const tam = (ten) => fs.mkdtempSync(path.join(os.tmpdir(), `moza-${ten}-`));
const xoa = (d) => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* thôi */ } };
const ghiTep = (f, noiDung) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, noiDung); };

test('F-135: tệp .zip tự viết — giải nén đúng, bắt tệp hỏng, chặn tên lạ', async (t) => {
  const d = tam('zip');
  t.after(() => xoa(d));
  const chu = Buffer.from('xin chào '.repeat(500));
  const anh = Buffer.from([0xff, 0xd8, 1, 2, 3]);
  await zip.ghiZip(path.join(d, 'a.zip'), [
    { ten: 'giong/mai-ảnh đẹp.wav', duLieu: chu },
    { ten: 'anh/sp_1/a.jpg', duLieu: anh },
    { ten: 'rong.txt', duLieu: Buffer.alloc(0) },
  ]);
  assert.ok(!fs.existsSync(path.join(d, 'a.zip.tam')), 'không để lại tệp tạm');
  const ml = await zip.docMucLuc(path.join(d, 'a.zip'));
  assert.deepEqual(ml.map((m) => [m.ten, m.cach]), [['giong/mai-ảnh đẹp.wav', 8], ['anh/sp_1/a.jpg', 0], ['rong.txt', 0]]);
  const ra = path.join(d, 'ra');
  assert.equal(await zip.giaiNenZip(path.join(d, 'a.zip'), ra), 3);
  assert.deepEqual(fs.readFileSync(path.join(ra, 'giong', 'mai-ảnh đẹp.wav')), chu);
  assert.deepEqual(fs.readFileSync(path.join(ra, 'anh', 'sp_1', 'a.jpg')), anh);

  // Hỏng một byte trong dữ liệu ảnh (cất nguyên) → sai mã kiểm.
  const b = fs.readFileSync(path.join(d, 'a.zip'));
  const i = b.indexOf(anh);
  b[i + 2] ^= 0xff;
  fs.writeFileSync(path.join(d, 'hong.zip'), b);
  await assert.rejects(zip.giaiNenZip(path.join(d, 'hong.zip'), path.join(d, 'ra2')), /sai mã kiểm/);

  await zip.ghiZip(path.join(d, 'la.zip'), [{ ten: '../ngoai.txt', duLieu: Buffer.from('x') }]);
  await assert.rejects(zip.giaiNenZip(path.join(d, 'la.zip'), path.join(d, 'ra3')), /Tên tệp lạ/);
  assert.ok(!fs.existsSync(path.join(d, 'ngoai.txt')));
  fs.writeFileSync(path.join(d, 'khong.zip'), 'không phải zip');
  await assert.rejects(zip.docMucLuc(path.join(d, 'khong.zip')), /hỏng/);
});

test('F-135: sao lưu đủ (cơ sở dữ liệu + ảnh + giọng), không có .env, chép ra thư mục chọn, giữ 14 bản mỗi nơi', async (t) => {
  const { thuMuc, dong } = await moCSDLTam();
  const ngoaiGoc = tam('drive');
  t.after(() => { dong(); xoa(ngoaiGoc); });
  taoSanPhamMau();
  ghiTep(path.join(thuMuc, '.env'), 'OPENAI_API_KEY=sk-bi-mat');
  ghiTep(path.join(thuMuc, 'giong', 'mai-g1.wav'), 'RIFFgiong');
  ghiTep(path.join(thuMuc, 'doi-ai', 'tieng', 'abc.wav'), 'RIFFtieng');
  ghiTep(path.join(thuMuc, 'anh', 'tam', 'dang-tai.jpg'), 'tam');
  ghiTep(path.join(thuMuc, 'nhat-ky', '2026-10-28.log'), 'nhật ký');
  ghiTep(path.join(thuMuc, 'xem-thu', 'moza.db'), 'thư mục thử');

  await t.test('một bản có đủ thứ cần, không có thứ không được có', async () => {
    const kq = await saoLuu.saoLuuDayDu();
    assert.match(kq.ten, saoLuu.MAU_ZIP);
    const ten = (await zip.docMucLuc(kq.tep)).map((m) => m.ten);
    assert.ok(ten.includes('moza.db'));
    assert.ok(ten.includes('moza-sao-luu.json'));
    assert.ok(ten.some((x) => /^anh\/sp_[^/]+\//.test(x)), 'có ảnh sản phẩm');
    assert.ok(ten.includes('giong/mai-g1.wav'));
    assert.ok(ten.includes('doi-ai/tieng/abc.wav'));
    for (const x of ten) assert.doesNotMatch(x, /\.env|^anh\/tam\/|^nhat-ky\/|^xem-thu\/|^sao-luu\//, x);
    // Cơ sở dữ liệu trong bản sao mở được và có sản phẩm.
    const ra = tam('kiem');
    await zip.giaiNenZip(kq.tep, ra, (x) => x === 'moza.db');
    assert.equal(saoLuu.kiemCSDL(path.join(ra, 'moza.db')).so_san_pham, 1);
    xoa(ra);
    assert.equal(caiDat.trangThaiSaoLuu().cuoi.file, kq.ten);
    assert.equal(kq.chep, null, 'chưa chọn thư mục ngoài thì không chép');
  });

  await t.test('chọn thư mục ngoài: kiểm có thật, không trong data; chép vào MOZA-sao-luu', async () => {
    assert.throws(() => saoLuu.datThuMucNgoai(path.join(ngoaiGoc, 'khong-co')), /Không thấy thư mục/);
    assert.throws(() => saoLuu.datThuMucNgoai(path.join(thuMuc, 'anh')), /ngoài thư mục data/);
    assert.throws(() => saoLuu.datThuMucNgoai('tuong-doi'), /đường dẫn đầy đủ/);
    saoLuu.datThuMucNgoai(ngoaiGoc);
    const kq = await saoLuu.saoLuuDayDu();
    assert.ok(fs.existsSync(path.join(ngoaiGoc, saoLuu.TEN_NGOAI, kq.ten)));
    assert.equal(kq.chep.loi, null);
    assert.equal(caiDat.trangThaiSaoLuu().ngoai, ngoaiGoc);
    const ds = saoLuu.danhSach();
    assert.ok(ds.some((x) => x.ten === kq.ten && x.noi === 'may'));
  });

  await t.test('giữ 14 bản ở máy và ở thư mục ngoài; bản .db cũ cũng dọn; không đụng tệp khác', async () => {
    const may = path.join(thuMuc, 'sao-luu');
    const ngoai = path.join(ngoaiGoc, saoLuu.TEN_NGOAI);
    ghiTep(path.join(ngoai, 'ghi-chu-cua-chu-shop.txt'), 'đừng xóa');
    ghiTep(path.join(may, 'tuyen-dung-2026-09-25', 'a.db'), 'thư mục cũ');
    for (let i = 0; i < 20; i++) {
      const f = path.join(may, `truoc-nang-cap-${i}.db`);
      ghiTep(f, 'x');
      fs.utimesSync(f, new Date(2026, 0, 1 + i), new Date(2026, 0, 1 + i));
    }
    ghiTep(path.join(may, 'moza-20260101-0101.db'), 'bản cũ kiểu .db');
    fs.utimesSync(path.join(may, 'moza-20260101-0101.db'), new Date(2026, 0, 1), new Date(2026, 0, 1));
    for (let i = 0; i < 15; i++) await saoLuu.saoLuuDayDu({ luc: new Date(2026, 9, 1 + i, 10, 0) });
    const zipMay = fs.readdirSync(may).filter((f) => f.endsWith('.zip'));
    assert.equal(zipMay.length, 14);
    assert.ok(!fs.existsSync(path.join(may, 'moza-20260101-0101.db')), 'bản .db cũ bị dọn');
    assert.equal(fs.readdirSync(may).filter((f) => /^truoc-/.test(f)).length, 14);
    assert.ok(fs.existsSync(path.join(may, 'truoc-nang-cap-19.db')), 'giữ bản mới nhất');
    assert.ok(fs.existsSync(path.join(may, 'tuyen-dung-2026-09-25', 'a.db')), 'thư mục con không đụng');
    assert.equal(fs.readdirSync(ngoai).filter((f) => f.endsWith('.zip')).length, 14);
    assert.ok(fs.existsSync(path.join(ngoai, 'ghi-chu-cua-chu-shop.txt')), 'tệp của chủ shop không đụng');
    assert.ok(!fs.readdirSync(may).some((f) => f.startsWith('.chup-')), 'không sót bản chụp tạm');
  });

  await t.test('chép ra ngoài lỗi (thư mục mất) → ghi lỗi, bản ở máy vẫn có', async () => {
    caiDat.ghi('sao_luu_ngoai', { thu_muc: path.join(ngoaiGoc, 'o-usb-da-rut', 'x') });
    fs.writeFileSync(path.join(ngoaiGoc, 'o-usb-da-rut'), 'là tệp, không phải thư mục');
    const kq = await saoLuu.saoLuuDayDu();
    assert.ok(fs.existsSync(kq.tep));
    assert.ok(kq.chep.loi);
    assert.ok(caiDat.trangThaiSaoLuu().loi_chep);
  });
});

test('F-135: lịch tự sao lưu — mỗi ngày, 23:00, sau buổi live thật; không chạy khi đang live', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const { canTuSaoLuu, LichSaoLuu } = saoLuu;
  const l = (s) => new Date(s);
  assert.equal(canTuSaoLuu(l('2026-10-28T10:00:00'), null), true, 'chưa có bản nào');
  assert.equal(canTuSaoLuu(l('2026-10-28T10:00:00'), l('2026-10-27T23:10:00').toISOString()), true, 'lần mở đầu tiên trong ngày');
  assert.equal(canTuSaoLuu(l('2026-10-28T15:00:00'), l('2026-10-28T09:00:00').toISOString()), false, 'đã có bản hôm nay');
  assert.equal(canTuSaoLuu(l('2026-10-28T23:05:00'), l('2026-10-28T09:00:00').toISOString()), true, '23:00');
  assert.equal(canTuSaoLuu(l('2026-10-28T23:30:00'), l('2026-10-28T23:06:00').toISOString()), false, 'đã chạy lúc 23:06');

  const goi = [];
  let live = true;
  const lich = new LichSaoLuu({ bayGio: () => l('2026-10-28T10:00:00'), coLive: () => live, chay: async (o) => { goi.push(o.lyDo); } });
  t.after(() => lich.dung());
  assert.equal(lich.kiem(), null, 'đang live thì chờ');
  live = false;
  await lich.kiem();
  assert.deepEqual(goi, ['hang_ngay']);
  lich.sauLive({ dien_tap: true }, 5);
  lich.sauLive({ dien_tap: false }, 5);
  await ngu(40);
  assert.deepEqual(goi, ['hang_ngay', 'sau_live'], 'buổi tập không sao lưu; buổi thật có');
});

test('F-135: khôi phục qua API — chặn khi live, sao lưu bản hiện tại trước, thay đủ đơn / ảnh / giọng, mở lại cùng cổng', async (t) => {
  const pm = await moPhanMem();
  const ngoaiGoc = tam('drive');
  t.after(async () => { await require('../server/index').hienHanh()?.dong(); await pm.dong(); xoa(ngoaiGoc); });
  const { san_pham: sp } = taoSanPhamMau();
  const p = require('../server/nghiep-vu/live').taoPhien({ kich_ban_id: require('../server/nghiep-vu/kich-ban').taoNhanh().id });
  require('../server/db/ket-noi').csdl().prepare("UPDATE phien_live SET trang_thai = 'xong' WHERE id = ?").run(p.id);
  const thuMucAnh = path.join(pm.thuMuc, 'anh', sp.id);
  const soAnh = fs.readdirSync(thuMucAnh).length;
  assert.ok(soAnh > 0);
  ghiTep(path.join(pm.thuMuc, 'giong', 'mai-g1.wav'), 'RIFFgiong');
  assert.equal((await pm.goi('PUT', '/api/sao-luu/thu-muc', { thu_muc: ngoaiGoc })).ma, 200);
  // Bản sao có sản phẩm
  const sl = await pm.goi('POST', '/api/sao-luu', {});
  assert.equal(sl.ma, 200);
  const ten = sl.than.sao_luu.file;
  assert.ok(fs.existsSync(path.join(ngoaiGoc, 'MOZA-sao-luu', ten)));

  // Dữ liệu hỏng: xóa sản phẩm, ảnh, giọng; đổi thư mục chép thêm (cài đặt của máy — phải giữ sau khôi phục).
  require('../server/db/ket-noi').csdl().exec('PRAGMA foreign_keys = OFF; DELETE FROM phan_loai; DELETE FROM san_pham; PRAGMA foreign_keys = ON;');
  fs.rmSync(path.join(pm.thuMuc, 'anh'), { recursive: true, force: true });
  fs.rmSync(path.join(pm.thuMuc, 'giong', 'mai-g1.wav'));
  const ngoai2 = path.join(ngoaiGoc, 'noi-moi');
  fs.mkdirSync(ngoai2);
  assert.equal((await pm.goi('PUT', '/api/sao-luu/thu-muc', { thu_muc: ngoai2 })).ma, 200);
  assert.equal((await pm.goi('GET', '/api/san-pham')).than.san_pham.length, 0);

  // Đang live → không cho khôi phục.
  require('../server/db/ket-noi').csdl().prepare("UPDATE phien_live SET trang_thai = 'dang_live' WHERE id = ?").run(p.id);
  const chan = await pm.goi('POST', '/api/sao-luu/khoi-phuc', { ten, noi: 'may' });
  assert.equal(chan.ma, 409);
  assert.equal(chan.than.loi.ma, 'DANG_LIVE');
  require('../server/db/ket-noi').csdl().prepare("UPDATE phien_live SET trang_thai = 'xong' WHERE id = ?").run(p.id);

  assert.equal((await pm.goi('POST', '/api/sao-luu/khoi-phuc', { ten: '../../moza.db', noi: 'may' })).ma, 404);
  // Máy mới chỉ còn Google Drive: bản nằm ở thư mục chép thêm đang chọn.
  fs.copyFileSync(path.join(ngoaiGoc, 'MOZA-sao-luu', ten), path.join(ngoai2, 'MOZA-sao-luu', ten));
  const xem = await pm.goi('GET', `/api/sao-luu/xem?ten=${ten}&noi=ngoai`);
  assert.equal(xem.ma, 200);
  assert.ok(xem.than.so_anh >= soAnh);

  // Khôi phục từ bản ở thư mục ngoài (như máy mới chỉ còn Google Drive).
  const kp = await pm.goi('POST', '/api/sao-luu/khoi-phuc', { ten, noi: 'ngoai' });
  assert.equal(kp.ma, 200, kp.chu);
  assert.equal(kp.than.kiem.so_san_pham, 1);
  assert.match(kp.than.truoc_khoi_phuc, /truoc-khoi-phuc\.zip$/);
  // Đợi phần mềm mở lại.
  let ds = null;
  for (let i = 0; i < 100 && !ds; i++) {
    await ngu(100);
    try { const r = await pm.goi('GET', '/api/san-pham'); if (r.ma === 200 && r.than.san_pham.length) ds = r.than.san_pham; } catch { /* đang mở lại */ }
  }
  assert.ok(ds, 'phần mềm mở lại với dữ liệu bản sao');
  assert.equal(ds[0].id, sp.id);
  assert.equal(fs.readdirSync(thuMucAnh).length, soAnh, 'ảnh về đủ');
  assert.equal(fs.readFileSync(path.join(pm.thuMuc, 'giong', 'mai-g1.wav'), 'utf8'), 'RIFFgiong');
  assert.ok(fs.existsSync(path.join(pm.thuMuc, 'sao-luu', kp.than.truoc_khoi_phuc)), 'bản trước khôi phục còn');
  assert.ok(!fs.existsSync(path.join(pm.thuMuc, 'khoi-phuc-tam')) && !fs.existsSync(path.join(pm.thuMuc, 'khoi-phuc-cu')) && !fs.existsSync(path.join(pm.thuMuc, 'khoi-phuc-cho.json')));
  const tt = (await pm.goi('GET', '/api/sao-luu')).than.trang_thai;
  assert.equal(tt.ngoai, ngoai2, 'cài đặt chép thêm của máy này giữ nguyên');
  assert.equal(tt.khoi_phuc_cuoi.ten, ten);
});

test('F-136: mã PIN — khóa API và /ws (trừ trang OBS), mở bằng PIN, không tự khóa khi live, đặt lại bằng tệp', async (t) => {
  const pm = await moPhanMem();
  const khoaMo = require('../server/khoa-mo');
  t.after(async () => { khoaMo._datLai(); await pm.dong(); });
  khoaMo._datLai();

  assert.equal((await pm.goi('GET', '/api/trang-thai')).ma, 200, 'mặc định tắt');
  assert.deepEqual((await pm.goi('GET', '/api/khoa-mo')).than.bat, false);
  assert.equal((await pm.goi('PUT', '/api/pin', { pin: '12a4' })).ma, 400);
  const bat = await fetch(pm.goc + '/api/pin', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: '2468' }) });
  assert.equal(bat.status, 200);
  const cookie = bat.headers.get('set-cookie').split(';')[0];
  assert.match(cookie, /^moza_phien=[a-f0-9]+$/);
  assert.ok(!JSON.stringify(caiDat.doc('pin')).includes('2468'), 'không lưu PIN thật');

  const khoa = await pm.goi('GET', '/api/trang-thai');
  assert.equal(khoa.ma, 401);
  assert.equal(khoa.than.loi.ma, 'CAN_PIN');
  assert.equal((await pm.goi('GET', '/api/don')).ma, 401);
  assert.equal((await pm.goi('GET', '/api/trang-thai', undefined, { Cookie: cookie })).ma, 200, 'người vừa bật PIN vẫn dùng tiếp');
  assert.equal((await pm.goi('GET', '/api/man-hinh')).ma, 200, 'trang OBS không cần PIN');

  // Mở khóa
  assert.equal((await pm.goi('POST', '/api/khoa-mo/mo', { pin: '1111' })).ma, 401);
  const mo = await fetch(pm.goc + '/api/khoa-mo/mo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: '2468' }) });
  assert.equal(mo.status, 200);
  const c2 = mo.headers.get('set-cookie').split(';')[0];
  assert.equal((await pm.goi('GET', '/api/don', undefined, { Cookie: c2 })).ma, 200);
  // Sai 5 lần → chờ
  for (let i = 0; i < 5; i++) await pm.goi('POST', '/api/khoa-mo/mo', { pin: '0000' });
  assert.equal((await pm.goi('POST', '/api/khoa-mo/mo', { pin: '2468' })).ma, 429);
  khoaMo._datLai();

  // /ws: đang khóa → từ chối; kênh OBS → được, chỉ nhận mhsp.*
  const noi = (duong, dau = {}) => new Promise((ok) => {
    const ws = new WebSocket(`ws://127.0.0.1:${pm.cong}${duong}`, { origin: pm.goc, headers: dau });
    const tin = [];
    ws.on('message', (m) => tin.push(JSON.parse(String(m)).type));
    ws.on('open', () => ok({ ws, tin, mo: true }));
    ws.on('error', () => ok({ ws, tin, mo: false }));
  });
  assert.equal((await noi('/ws')).mo, false);
  const obs = await noi('/ws?kenh=obs');
  assert.equal(obs.mo, true);
  require('../server/ws').phat('don.cap_nhat', {});
  require('../server/ws').phat('mhsp.hien', { mau: 'cho' });
  await ngu(100);
  assert.deepEqual(obs.tin, ['xin_chao', 'mhsp.hien']);
  obs.ws.close();

  // Tự khóa 15 phút — trừ khi đang live
  const ma = khoaMo.moKhoa('2468', 0);
  assert.equal(khoaMo.phienHopLe(ma, 14 * 60000, () => false), true);
  assert.equal(khoaMo.phienHopLe(ma, 20 * 60000, () => true), true, 'đang live không khóa');
  assert.equal(khoaMo.phienHopLe(ma, 34 * 60000, () => false), true, 'tính lại từ lúc hết live');
  assert.equal(khoaMo.phienHopLe(ma, 36 * 60000, () => false), false);

  // Quên PIN: tạo tệp data/dat-lai-pin
  fs.writeFileSync(path.join(pm.thuMuc, 'dat-lai-pin'), '');
  assert.equal((await pm.goi('GET', '/api/trang-thai')).ma, 200);
  assert.equal(khoaMo.dangBat(), false);
  assert.ok(!fs.existsSync(path.join(pm.thuMuc, 'dat-lai-pin')));
});
