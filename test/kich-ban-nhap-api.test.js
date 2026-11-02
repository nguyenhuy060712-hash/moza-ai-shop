'use strict';

/**
 * KB1 API trọn (docs/14 mục 5 bước 6): tạo → bàn → viết → sửa → duyệt → `GET /kich-ban` có bản mới; nháp không có trong `GET /kich-ban`;
 * Phòng diễn tập không còn tự lưu kịch bản AI (Q2), dùng lại bản "Tạo nhanh" (Q5). AI giả (MOZA_AI_GIA=1) — không gọi mạng, 0 đồng.
 */

process.env.MOZA_AI_GIA = '1';

const test = require('node:test');
const assert = require('node:assert/strict');
const { moPhanMem, taoSanPhamMau } = require('./ho-tro');

test('API soạn kịch bản cùng Mai: tạo → bàn → viết → sửa → hoàn tác → duyệt; nháp tách khỏi kịch bản chính thức', async (t) => {
  const pm = await moPhanMem();
  t.after(pm.dong);
  taoSanPhamMau();
  taoSanPhamMau({ so: 15, ten: 'Quần jean ống suông', danhMuc: 'quan_jean', gia: '350k', mau: ['Xanh'], co: ['S', 'M'] });

  let r = await pm.goi('POST', '/api/kich-ban/nhap', { nguon: 'moi' });
  assert.equal(r.ma, 201, r.chu);
  let n = r.than.nhap;
  assert.equal(n.buoc, 'ban_y');
  assert.equal(n.tin_nhan.at(-1).vai, 'mai', 'Mai mở lời trước');
  assert.ok(n.kiem, 'kèm kết quả máy kiểm');

  // R6: /kich-ban/nhap không bị /kich-ban/:id bắt.
  r = await pm.goi('GET', '/api/kich-ban/nhap');
  assert.equal(r.ma, 200);
  assert.deepEqual(r.than.nhap.map((x) => x.id), [n.id]);
  assert.equal((await pm.goi('GET', '/api/kich-ban')).than.kich_ban.length, 0, 'nháp không hiện ở ô chọn kịch bản');

  r = await pm.goi('POST', `/api/kich-ban/nhap/${n.id}/noi`, { phien_ban: n.phien_ban, cau: 'bỏ số 15, 30 phút' });
  assert.equal(r.ma, 200, r.chu);
  n = r.than.nhap;
  assert.deepEqual(n.dan_y.mon.map((m) => m.so), [12]);
  assert.equal(n.dan_y.phut, 30);

  // Hai cửa sổ: phiên bản cũ → 409.
  r = await pm.goi('PUT', `/api/kich-ban/nhap/${n.id}`, { phien_ban: n.phien_ban - 1, ten: 'Cửa sổ cũ' });
  assert.equal(r.ma, 409);
  assert.equal(r.than.loi.ma, 'XUNG_DOT');

  r = await pm.goi('POST', `/api/kich-ban/nhap/${n.id}/viet`, { phien_ban: n.phien_ban });
  assert.equal(r.ma, 200, r.chu);
  n = r.than.nhap;
  assert.equal(n.buoc, 'sua');
  assert.equal(n.doan.filter((d) => d.san_pham).length, 1);
  assert.equal(n.kiem.so_do, 0, JSON.stringify(n.kiem));

  const cu = n.doan[1].loi_nhac;
  r = await pm.goi('POST', `/api/kich-ban/nhap/${n.id}/noi`, { phien_ban: n.phien_ban, cau: 'đoạn 2 vui hơn' });
  n = r.than.nhap;
  assert.notEqual(n.doan[1].loi_nhac, cu);
  r = await pm.goi('POST', `/api/kich-ban/nhap/${n.id}/hoan-tac`, { phien_ban: n.phien_ban });
  n = r.than.nhap;
  assert.equal(n.doan[1].loi_nhac, cu, 'hoàn tác lần sửa của Mai');

  // Sửa tay một đoạn cho sai (ghi số còn) → đỏ → không duyệt được.
  const sai = n.doan.map((d, i) => (i === 1 ? { ...d, loi_nhac: `${d.loi_nhac}\n- Còn 2 chiếc thôi.` } : d));
  r = await pm.goi('PUT', `/api/kich-ban/nhap/${n.id}`, { phien_ban: n.phien_ban, doan: sai });
  n = r.than.nhap;
  assert.ok(n.kiem.so_do >= 1);
  r = await pm.goi('POST', `/api/kich-ban/nhap/${n.id}/duyet`, { phien_ban: n.phien_ban });
  assert.equal(r.ma, 409);
  assert.equal(r.than.loi.ma, 'NHAP_CON_LOI');
  n = (await pm.goi('POST', `/api/kich-ban/nhap/${n.id}/hoan-tac`, { phien_ban: n.phien_ban })).than.nhap;

  r = await pm.goi('POST', `/api/kich-ban/nhap/${n.id}/duyet`, { phien_ban: n.phien_ban });
  assert.equal(r.ma, 200, r.chu);
  const kb = r.than.kich_ban;
  const ds = (await pm.goi('GET', '/api/kich-ban')).than.kich_ban;
  assert.deepEqual(ds.map((k) => k.id), [kb.id], 'duyệt xong mới có ở danh sách kịch bản');
  assert.equal((await pm.goi('GET', '/api/kich-ban/nhap')).than.nhap.length, 0);

  // Sửa bản chính thức qua nháp (Q3), bản cũ cất lại, mở lại được.
  r = await pm.goi('POST', '/api/kich-ban/nhap', { kich_ban_id: kb.id });
  assert.equal(r.ma, 201);
  n = r.than.nhap;
  assert.equal(n.buoc, 'sua');
  n = (await pm.goi('PUT', `/api/kich-ban/nhap/${n.id}`, { phien_ban: n.phien_ban, ten: 'Live tối' })).than.nhap;
  assert.equal((await pm.goi('GET', `/api/kich-ban/${kb.id}`)).than.kich_ban.ten, kb.ten, 'bản chính thức giữ tới khi duyệt');
  await pm.goi('POST', `/api/kich-ban/nhap/${n.id}/duyet`, { phien_ban: n.phien_ban });
  assert.equal((await pm.goi('GET', `/api/kich-ban/${kb.id}`)).than.kich_ban.ten, 'Live tối');
  const banCu = (await pm.goi('GET', `/api/kich-ban/${kb.id}/ban-cu`)).than.ban_cu;
  assert.equal(banCu.length, 1);
  r = await pm.goi('POST', `/api/kich-ban/ban-cu/${banCu[0].id}/mo`);
  assert.equal(r.ma, 201);
  assert.equal(r.than.nhap.ten, kb.ten);
  assert.equal((await pm.goi('DELETE', `/api/kich-ban/nhap/${r.than.nhap.id}`)).ma, 200);

  // Nháp trống (không AI) vào thẳng bước ③.
  r = await pm.goi('POST', '/api/kich-ban/nhap', { nguon: 'trong' });
  assert.equal(r.than.nhap.buoc, 'sua');
});

test('Phòng diễn tập (Q2, Q5): không tự soạn AI; dùng lại bản "Tạo nhanh" đủ món; Đội AI dẫn thiếu kịch bản thì báo', async (t) => {
  const pm = await moPhanMem();
  t.after(pm.dong);
  taoSanPhamMau();
  let r = await pm.goi('POST', '/api/dien-tap/bat-dau-nhanh', { che_do_ai: 'doi', nguoi_xem_gia: false, khach_gia: false });
  assert.equal(r.ma, 409, r.chu);
  assert.equal(r.than.loi.ma, 'CHUA_CO_KICH_BAN_DOI');
  assert.match(r.than.loi.thong_diep, /Soạn kịch bản cùng Mai/);

  r = await pm.goi('POST', '/api/dien-tap/bat-dau-nhanh', { che_do_ai: 'goi_y', nguoi_xem_gia: false, khach_gia: false });
  assert.equal(r.ma, 201, r.chu);
  const ds = (await pm.goi('GET', '/api/kich-ban')).than.kich_ban;
  assert.equal(ds.length, 1);
  assert.match(ds[0].ten, /^Live ngày/, 'chỉ có bản Tạo nhanh, không có kịch bản AI');
  const db = require('../server/db/ket-noi').csdl();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM agent_run WHERE agent_id = 'soan_kich_ban'").get().n, 0, 'không gọi AI soạn');

  // Kết thúc buổi tập, tập lại → dùng lại bản Tạo nhanh, không tạo thêm.
  const live = require('../server/nghiep-vu/live');
  live.ketThucPhien(live.phienDangMo().id);
  r = await pm.goi('POST', '/api/dien-tap/bat-dau-nhanh', { che_do_ai: 'goi_y', nguoi_xem_gia: false, khach_gia: false });
  assert.equal(r.ma, 201, r.chu);
  assert.equal((await pm.goi('GET', '/api/kich-ban')).than.kich_ban.length, 1, 'danh sách không bị rác');
});
