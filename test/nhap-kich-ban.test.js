'use strict';

/**
 * KB1 "Soạn kịch bản cùng Mai" (SPEC.md F-144, docs/14 mục 5 bước 1–5): nháp + phiên bản + hoàn tác + duyệt; máy kiểm nháp trên chữ;
 * tính tiền có lưu đệm; stream; agent bàn / viết / sửa bằng AI giả (gia-mau) — không gọi mạng, 0 đồng.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { moCSDLTam, taoSanPhamMau } = require('./ho-tro');

/** AI giả của bản xem thử, ghi lại mọi yêu cầu (để kiểm lưu đệm: phần đầu giống hệt giữa các lượt). */
function aiGia() {
  const gia = require('../server/agent/nha-cung-cap/gia-mau');
  const yeuCau = [];
  const nha = { yeuCau, async goi(o) { yeuCau.push({ heThong: o.heThong, tinDau: o.lichSu[0].chu, luocDo: o.luocDo, khoaDem: o.khoaDem, stream: !!o.khiCoChu, model: o.model, muc: o.mucSuyNghi }); return gia.goi(o); } };
  return { yeuCau, nhaCungCap: { openai: nha, gemini: nha, anthropic: nha } };
}

function bonMon() {
  const a12 = taoSanPhamMau();
  const q15 = taoSanPhamMau({ so: 15, ten: 'Quần jean ống suông', danhMuc: 'quan_jean', gia: '350k', mau: ['Xanh', 'Đen'], co: ['S', 'M'] });
  const v7 = taoSanPhamMau({ so: 7, ten: 'Váy midi hoa', danhMuc: 'dam_vay_lien', gia: '420k' });
  const k20 = taoSanPhamMau({ so: 20, ten: 'Áo khoác dù', danhMuc: 'ao_khoac', gia: '390k' });
  return { a12, q15, v7, k20 };
}

const doanMon = (s, chu) => ({ san_pham_id: s.san_pham.id, loai: 'mon', loi_nhac: chu });
const loiTot = (so) => `Người dẫn:\n- Mẫu này mặc mát, đi làm đẹp.\n- Ưng thì chốt ${so} kèm màu, size nha.\nMai: Tới mẫu số ${so} rồi cả nhà.`;

test('nâng cấp 026: bảng nháp, bản cũ, cột đệm, model soạn gpt-6.1-terra', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const db = require('../server/db/ket-noi').csdl();
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'nhap_kich_ban'").get());
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'kich_ban_cu'").get());
  const cot = (bang) => db.prepare(`PRAGMA table_info(${bang})`).all().map((c) => c.name);
  assert.ok(cot('kich_ban').includes('dan_y'));
  assert.ok(cot('agent_run').includes('token_doc_dem') && cot('agent_run').includes('token_ghi_dem'));
  assert.equal(db.prepare("SELECT model FROM agent WHERE id = 'soan_kich_ban'").get().model, 'gpt-6.1-terra');
  assert.ok(db.prepare('PRAGMA user_version').get().user_version >= 26);
});

test('nháp: phiên bản chống ghi đè hai cửa sổ, lịch sử 20 bản, hoàn tác', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const { a12, q15 } = bonMon();
  const nk = require('../server/nghiep-vu/nhap-kich-ban');
  const n = nk.taoNhap({ ten: 'Thử', buoc: 'sua', doan: [{ loai: 'mo_dau', loi_nhac: 'Chào cả nhà.' }, doanMon(a12, loiTot(12)), doanMon(q15, loiTot(15))] });
  assert.equal(n.phien_ban, 1);
  assert.equal(n.doan.length, 3);
  assert.ok(n.doan.every((d) => /^d[0-9a-f]{6}$/.test(d.ma)), 'mỗi đoạn có mã cố định');
  assert.deepEqual(n.dan_y.mon.map((m) => m.so), [7, 12, 15, 20].filter((so) => [12, 15, 7, 20].includes(so)).sort((x, y) => x - y), 'dàn ý mặc định: mọi món Đang bán theo số');

  const n2 = nk.ghiNhap(n.id, 1, { ten: 'Thử 2' });
  assert.equal(n2.phien_ban, 2);
  assert.throws(() => nk.ghiNhap(n.id, 1, { ten: 'Cửa sổ cũ' }), (e) => e.ma === 'XUNG_DOT' && e.http === 409);

  // Đổi thứ tự đoạn ở bước ③ → thứ tự món của dàn ý theo.
  const n3 = nk.ghiNhap(n.id, 2, { doan: [n2.doan[0], n2.doan[2], n2.doan[1]] });
  assert.deepEqual(n3.dan_y.mon.map((m) => m.so), [15, 12], 'bước ③: dàn ý theo đúng các món còn trong bài');
  assert.deepEqual(n3.doan.map((d) => d.ma), [n2.doan[0].ma, n2.doan[2].ma, n2.doan[1].ma], 'mã giữ nguyên khi kéo thả');

  const lui = nk.hoanTac(n.id);
  assert.deepEqual(lui.doan.map((d) => d.ma), n2.doan.map((d) => d.ma));
  assert.equal(nk.hoanTac(n.id).ten, 'Thử');
  assert.throws(() => nk.hoanTac(n.id), (e) => e.ma === 'KHONG_CON_GI');

  let pb = nk.layNhap(n.id).phien_ban;
  for (let i = 0; i < 25; i++) pb = nk.ghiNhap(n.id, pb, { ten: `Lần ${i}` }).phien_ban;
  assert.equal(nk.layNhap(n.id).so_lich_su, nk.LICH_SU_TOI_DA, 'lịch sử giữ 20 bản');
});

test('duyệt: thành chính thức (nháp không có trong danh sách kịch bản), duyệt đè cất bản cũ giữ 5, buổi live đang chạy không đổi', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const { a12, q15 } = bonMon();
  const nk = require('../server/nghiep-vu/nhap-kich-ban');
  const kichBan = require('../server/nghiep-vu/kich-ban');
  const live = require('../server/nghiep-vu/live');
  const n = nk.taoNhap({ ten: 'Live sáng', buoc: 'sua', dan_y: { mon: [{ so: 12 }, { so: 15 }] },
    doan: [{ loai: 'mo_dau', loi_nhac: 'Chào cả nhà.' }, doanMon(a12, loiTot(12)), doanMon(q15, loiTot(15))] });
  assert.equal(kichBan.danhSachKichBan().length, 0, 'nháp không hiện ở ô chọn kịch bản khi live');

  // Còn lỗi đỏ → không duyệt được.
  const sai = nk.ghiNhap(n.id, n.phien_ban, { doan: [n.doan[0], { ...n.doan[1], loi_nhac: 'Người dẫn:\n- Áo đẹp lắm, còn 3 cái thôi.' }, n.doan[2]] });
  assert.ok(sai.kiem.so_do >= 2, JSON.stringify(sai.kiem));
  assert.throws(() => nk.duyet(n.id, sai.phien_ban), (e) => e.ma === 'NHAP_CON_LOI');
  const lai = nk.hoanTac(n.id);
  assert.equal(lai.kiem.so_do, 0, JSON.stringify(lai.kiem));

  const kb = nk.duyet(n.id, lai.phien_ban);
  assert.equal(kb.ten, 'Live sáng');
  assert.deepEqual(kb.dan_y.mon.map((m) => m.so), [12, 15], 'dàn ý lúc duyệt lưu kèm kịch bản (đọc ra đối tượng)');
  assert.equal(kichBan.danhSachKichBan().length, 1);
  assert.throws(() => nk.layNhap(n.id), (e) => e.ma === 'KHONG_TIM_THAY', 'duyệt xong nháp bị xóa');

  const phien = live.taoPhien({ kich_ban_id: kb.id, dien_tap: true });
  const truocDoan = JSON.stringify(live.layPhien(phien.id).kich_ban.doan);

  for (let i = 0; i < 7; i++) {
    const s = nk.nhapTuKichBan(kb.id);
    assert.equal(s.buoc, 'sua', 'sửa bản chính thức: mở thẳng bước ③, không AI');
    assert.equal(nk.nhapTuKichBan(kb.id).id, s.id, 'đã có nháp đang sửa thì mở lại nháp đó');
    const doi = s.doan.map((d, j) => (j === 0 ? { ...d, loi_nhac: `Chào cả nhà lần ${i}.` } : d));
    const s2 = nk.ghiNhap(s.id, s.phien_ban, { doan: doi });
    assert.equal(kichBan.layKichBan(kb.id).doan[0].loi_nhac, i === 0 ? 'Chào cả nhà.' : `Chào cả nhà lần ${i - 1}.`, 'bản chính thức giữ nguyên tới khi duyệt');
    nk.duyet(s2.id, s2.phien_ban);
  }
  assert.equal(kichBan.layKichBan(kb.id).doan[0].loi_nhac, 'Chào cả nhà lần 6.');
  assert.equal(kichBan.danhSachKichBan().length, 1, 'duyệt đè không tạo thêm kịch bản');
  assert.equal(nk.banCu(kb.id).length, nk.BAN_CU_TOI_DA, 'giữ 5 bản cũ');
  assert.equal(JSON.stringify(live.layPhien(phien.id).kich_ban.doan), truocDoan, 'buổi live đang chạy dùng kịch bản đã chụp lúc bắt đầu');

  // Quay lại được bản cũ: mở bản cũ thành nháp rồi duyệt.
  const cu = nk.nhapTuBanCu(nk.banCu(kb.id)[0].id);
  nk.duyet(cu.id, cu.phien_ban);
  assert.equal(kichBan.layKichBan(kb.id).doan[0].loi_nhac, 'Chào cả nhà lần 5.');
});

test('dọn nháp không đụng tới 30 ngày', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  bonMon();
  const nk = require('../server/nghiep-vu/nhap-kich-ban');
  const n = nk.taoNhap({});
  require('../server/db/ket-noi').csdl().prepare("UPDATE nhap_kich_ban SET sua_luc = '2026-01-01T00:00:00.000Z' WHERE id = ?").run(n.id);
  const moi = nk.taoNhap({});
  assert.deepEqual(nk.danhSachNhap().map((x) => x.id), [moi.id]);
});

test('máy kiểm nháp trên chữ (docs/14 mục 4.5): đỏ chặn duyệt, vàng nhắc kiểm lại', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const { a12, q15, v7 } = bonMon();
  const { kiemNhap } = require('../server/agent/agents/soan-kich-ban');
  const sp = require('../server/nghiep-vu/san-pham');
  const md = { ma: 'd000001', loai: 'mo_dau', loi_nhac: 'Chào cả nhà, hôm nay có 2 mẫu.' };
  const kq = (doan, danY = { kieu: 'mai', mon: [{ so: 12 }, { so: 15 }] }) => kiemNhap({ dan_y: danY, doan });
  const tot = kq([md, { ma: 'd000002', ...doanMon(a12, loiTot(12)) }, { ma: 'd000003', ...doanMon(q15, loiTot(15)) }]);
  assert.equal(tot.so_do, 0, JSON.stringify(tot));
  assert.equal(tot.so_vang, 0, JSON.stringify(tot));

  const mot = (chu, s = a12) => kq([md, { ma: 'd000002', ...doanMon(s, chu) }, { ma: 'd000003', ...doanMon(q15, loiTot(15)) }]).doan.d000002 || [];
  assert.match(mot('Người dẫn:\n- Áo linen mát lắm.').map((x) => x.chu).join(), /lời mời chốt/);
  assert.match(mot(`${loiTot(12)}\n- Còn 3 chiếc thôi.`).map((x) => x.chu).join(), /số lượng còn/);
  assert.match(mot(`${loiTot(12)}\nMai: Em mặc thử rồi, mát lắm.`).map((x) => x.chu).join(), /mặc thử/);
  const la = mot(`${loiTot(12)}\n- Giá chỉ 199k.`);
  assert.ok(la.some((x) => x.muc === 'vang' && /199/.test(x.chu)) && !la.some((x) => x.muc === 'do'), 'giá lạ: vàng, không chặn');
  assert.ok(!mot(`${loiTot(12)}\n- Kiểm lại trước khi nói: số 199 không thấy trong thẻ sản phẩm.`).length, 'dòng "Kiểm lại" không bị báo lặp');
  const trong = mot('');
  assert.ok(trong.length && trong.every((x) => x.muc === 'vang'), 'đoạn món chưa có lời (Tạo nhanh): vàng');

  // Món ngừng bán, món trong dàn ý chưa có đoạn, một món hai đoạn, đoạn trống.
  sp.doiTrangThai(q15.san_pham.id, 'ngung_ban');
  const r = kq([md, { ma: 'd000002', ...doanMon(a12, loiTot(12)) }, { ma: 'd000004', ...doanMon(a12, loiTot(12)) }, { ma: 'd000003', ...doanMon(q15, loiTot(15)) },
    { ma: 'd000005', loai: 'chen', loi_nhac: '  ' }], { kieu: 'mai', mon: [{ so: 12 }, { so: 15 }, { so: 7 }] });
  assert.match(r.doan.d000003.map((x) => x.chu).join(), /không còn Đang bán/);
  assert.match(r.chung.map((x) => x.chu).join(), /Món số 7 có trong dàn ý nhưng chưa có đoạn/);
  assert.match(r.chung.map((x) => x.chu).join(), /Món số 12 có 2 đoạn/);
  assert.match(r.doan.d000005.map((x) => x.chu).join(), /đoạn trống/);
  void v7;

  // Đội AI: tên lạ ở đầu dòng → đỏ (tachThoai sẽ nối im vào lượt trước); đoạn không có lượt nói → đỏ.
  const doiAi = require('../server/nghiep-vu/doi-ai');
  const [n1] = doiAi.tenNhanVat();
  const doi = kiemNhap({ dan_y: { kieu: 'doi', mon: [{ so: 12 }] }, doan: [
    { ma: 'd000011', loai: 'mo_dau', loi_nhac: `[Bản tin hàng mới]\n${n1}: (vui) Chào cả nhà!\nHoa: (cười) Em là Hoa nè.` },
    { ma: 'd000012', ...doanMon(a12, '[Giới thiệu sản phẩm]\n- chỉ có ý cho người dẫn, chốt 12') },
  ] });
  assert.match(doi.doan.d000011.map((x) => x.chu).join(), /"Hoa" không phải nhân vật/);
  assert.match(doi.doan.d000012.map((x) => x.chu).join(), /chưa có lượt nói/);
});

test('tính tiền có lưu đệm (R1, R3): đọc đệm 0,05× cho gpt-6.1-terra, ghi đệm 1,25×; tham số Date cũ vẫn nhận', () => {
  const { tinhChiPhi } = require('../server/nghiep-vu/chi-phi');
  const gan = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} ≈ ${b}`);
  gan(tinhChiPhi('gpt-6.1-terra', 12000, 700), (12000 * 1 + 700 * 5) / 1e6);
  gan(tinhChiPhi('gpt-6.1-terra', 14000, 600, { dem: 12000 }), (2000 + 12000 * 0.05 + 600 * 5) / 1e6);
  gan(tinhChiPhi('gpt-6.1-terra', 12000, 700, { ghiDem: 12000 }), (12000 * 1.25 + 700 * 5) / 1e6);
  gan(tinhChiPhi('gpt-6-luna', 10000, 0, { dem: 8000 }), (2000 * 0.1 + 8000 * 0.1 * 0.1) / 1e6);
  gan(tinhChiPhi('gpt-6-luna', 1000, 100, new Date('2026-10-28')), tinhChiPhi('gpt-6-luna', 1000, 100));
});

test('OpenAI: đọc token đệm, stream cộng chữ dần và lấy phiếu ở response.completed; failed / error → lỗi lượt', async () => {
  const oa = require('../server/agent/nha-cung-cap/openai');
  const res = { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"a":1}' }] }],
    usage: { input_tokens: 14000, output_tokens: 600, input_tokens_details: { cached_tokens: 12000, cache_write_tokens: 0 } } };
  const r = oa.docTraLoi(res);
  assert.deepEqual([r.tokenVao, r.tokenDem, r.tokenGhiDem], [14000, 12000, 0]);
  const y = oa.chuyenYeuCau({ model: 'gpt-6.1-terra', heThong: 'x', lichSu: [{ vai: 'nguoi', chu: 'y' }], khoaDem: 'nhap:abc' });
  assert.equal(y.prompt_cache_key, 'nhap:abc');
  assert.equal(y.store, false);

  async function* su(ds) { for (const x of ds) yield x; }
  const thay = [];
  const kq = await oa.docStream(su([{ type: 'response.output_text.delta', delta: '{"a"' }, { type: 'response.output_text.delta', delta: ':1}' },
    { type: 'response.completed', response: res }]), (c) => thay.push(c));
  assert.deepEqual(thay, ['{"a"', '{"a":1}']);
  assert.equal(kq.chu, '{"a":1}');
  await assert.rejects(oa.docStream(su([{ type: 'response.failed', response: { error: { message: 'hết giờ' } } }]), () => {}), /dừng giữa chừng/);
  await assert.rejects(oa.docStream(su([{ type: 'error', message: 'quá tải' }]), () => {}), /quá tải/);
  await assert.rejects(oa.docStream(su([{ type: 'response.output_text.delta', delta: '{' }]), () => {}), /ngắt kết nối/);
});

test('lược đồ: anyOf với null (một lược đồ chung cho cả cuộc bàn)', () => {
  const { kiemLuocDo } = require('../server/agent/luoc-do');
  const ld = { type: 'object', properties: { x: { anyOf: [{ type: 'object', properties: { a: { type: 'string' } }, required: ['a'], additionalProperties: false }, { type: 'null' }] } }, required: ['x'], additionalProperties: false };
  assert.deepEqual(kiemLuocDo({ x: null }, ld), []);
  assert.deepEqual(kiemLuocDo({ x: { a: 'b' } }, ld), []);
  assert.ok(kiemLuocDo({ x: { a: 1 } }, ld).length);
});

test('Mai bàn → chốt → viết → sửa (AI giả): đề xuất mở đầu, dàn ý theo lời, chỉ đoạn được nhắc đổi, ghim chặn bằng mã, phần đầu yêu cầu giống hệt', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const { a12 } = bonMon();
  const { yeuCau, nhaCungCap } = aiGia();
  const bkb = require('../server/agent/agents/ban-kich-ban');
  const nk = require('../server/nghiep-vu/nhap-kich-ban');
  const kichBan = require('../server/nghiep-vu/kich-ban');

  let n = await bkb.taoVaMoDau({ nguon: 'moi', nhaCungCap });
  assert.equal(n.buoc, 'ban_y');
  assert.equal(n.doan.length, 0, 'chưa viết bài nào cho tới khi chốt dàn ý');
  const mo = n.tin_nhan.at(-1);
  assert.equal(mo.vai, 'mai');
  assert.match(mo.chu, /4 mẫu Đang bán/);
  assert.ok(mo.nut.length >= 2 && mo.nut.every((x) => x.length <= 24), 'có nút trả lời nhanh');
  assert.ok((mo.cau_hoi || []).length <= 2);
  assert.deepEqual(n.dan_y.mon.map((m) => m.so), [7, 12, 15, 20]);
  assert.equal(yeuCau[0].model, 'gpt-6.1-terra');
  assert.equal(yeuCau[0].muc, 'thap', 'bàn: suy nghĩ thấp');
  assert.equal(yeuCau[0].khoaDem, `nhap:${n.id}`);

  n = await bkb.noi(n.id, { cau: 'bỏ số 20, nhắm dân văn phòng, 40 phút', phienBan: n.phien_ban, nhaCungCap });
  assert.deepEqual(n.dan_y.mon.map((m) => m.so), [7, 12, 15], 'dàn ý bỏ món theo lời');
  assert.equal(n.dan_y.khach, 'dân văn phòng');
  assert.ok(n.dan_y.mong_muon.length >= 1, 'Mai ghi lại điều chủ shop dặn');
  assert.deepEqual(n.tin_nhan.slice(-2).map((x) => x.vai), ['nguoi', 'mai']);

  // Kéo thả dàn ý bằng tay: 15 lên đầu.
  n = nk.ghiNhap(n.id, n.phien_ban, { dan_y: { ...n.dan_y, mon: [n.dan_y.mon[2], n.dan_y.mon[0], n.dan_y.mon[1]] } });

  n = await bkb.vietNhap(n.id, { phienBan: n.phien_ban, nhaCungCap });
  assert.equal(n.buoc, 'sua');
  assert.deepEqual(n.doan.filter((d) => d.loai === 'mon').map((d) => d.san_pham.so), [15, 7, 12], 'đúng các món và thứ tự của dàn ý');
  assert.equal(n.kiem.so_do, 0, JSON.stringify(n.kiem));
  assert.ok(yeuCau.at(-1).stream, 'viết nháp: stream tiến độ');
  assert.equal(yeuCau.at(-1).muc, 'thap', 'một mức suy nghĩ cho cả cuộc bàn (giữ lưu đệm)');

  // Sửa "đoạn 2": chỉ đoạn 2 đổi, có `truoc` để xem đổi gì.
  const truoc = n.doan.map((d) => d.loi_nhac);
  n = await bkb.noi(n.id, { cau: 'đoạn 2 vui hơn', phienBan: n.phien_ban, nhaCungCap });
  n.doan.forEach((d, i) => (i === 1 ? assert.notEqual(d.loi_nhac, truoc[i]) : assert.equal(d.loi_nhac, truoc[i], `đoạn ${i + 1} không đổi`)));
  assert.equal(n.doan[1].truoc, truoc[1]);
  assert.ok(n.doan[1].ai_doi_luc);
  assert.match(n.doan[1].loi_nhac, /chốt 15/, 'đoạn món sửa vẫn có lời mời chốt đúng số');

  // Ghim đoạn 3 → nói "đoạn 3 …" không đổi, Mai báo đang ghim; đoạn ghim không gửi nội dung cho AI.
  n = nk.ghiNhap(n.id, n.phien_ban, { doan: n.doan.map((d, i) => (i === 2 ? { ...d, ghim: true } : d)) });
  const chu3 = n.doan[2].loi_nhac;
  n = await bkb.noi(n.id, { cau: 'đoạn 3 vui hơn', phienBan: n.phien_ban, nhaCungCap });
  assert.equal(n.doan[2].loi_nhac, chu3);
  assert.match(n.tin_nhan.at(-1).chu, /Đoạn 3 đang ghim/);
  assert.ok(!yeuCau.at(-1).tinDau.includes(chu3), 'đoạn ghim không gửi nội dung');

  // Đổi hướng → không đổi đoạn, gợi ý quay lại bàn dàn ý.
  const truoc2 = JSON.stringify(n.doan);
  n = await bkb.noi(n.id, { cau: 'thôi làm kiểu Radio', phienBan: n.phien_ban, nhaCungCap });
  assert.equal(JSON.stringify(n.doan), truoc2);
  assert.equal(n.tin_nhan.at(-1).quay_lai_ban, true);

  // Thêm món ở bước ③ → món vào dàn ý.
  n = await bkb.noi(n.id, { cau: 'thêm món 20', phienBan: n.phien_ban, nhaCungCap });
  assert.ok(n.doan.some((d) => d.san_pham?.so === 20));
  assert.ok(n.dan_y.mon.some((m) => m.so === 20));

  // Lưu đệm: lời dặn + khối nguồn (phần đầu) giống hệt mọi lượt; không có ngày giờ, số còn, tên / số điện thoại khách.
  assert.ok(yeuCau.length >= 6);
  assert.ok(yeuCau.every((y) => y.heThong === yeuCau[0].heThong), 'phần đầu yêu cầu giống hệt giữa các lượt');
  assert.ok(yeuCau[0].heThong.length > 2000);
  assert.ok(!/còn \d+|0\d{9}/.test(yeuCau[0].heThong), 'khối nguồn không có số còn, số điện thoại');
  assert.ok(!yeuCau[0].heThong.includes(require('../server/agent/agents/soan-kich-ban').homNay()), 'ngày nằm ở phần đổi');
  assert.ok(yeuCau.every((y) => JSON.stringify(y.luocDo) === JSON.stringify(yeuCau[1].luocDo) || y === yeuCau[0]), 'một lược đồ cho cả cuộc bàn (cùng kiểu dẫn)');

  // Duyệt → chính thức.
  const kb = nk.duyet(n.id, n.phien_ban);
  assert.ok(kichBan.danhSachKichBan().some((k) => k.id === kb.id));
  void a12;
});

test('viết theo dàn ý 3/4 món chỉ có 3 đoạn món; mã đoạn lạ bị bỏ; Đội AI và Radio viết được', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  bonMon();
  const { nhaCungCap } = aiGia();
  const bkb = require('../server/agent/agents/ban-kich-ban');
  const nk = require('../server/nghiep-vu/nhap-kich-ban');
  for (const kieu of ['mai', 'doi', 'radio']) {
    let n = nk.taoNhap({ dan_y: { kieu, mon: [{ so: 12 }, { so: 7 }, { so: 15 }], chen: [{ sau_so: 7, loai: 'giao_luu', y: '' }] } });
    n = await bkb.vietNhap(n.id, { nhaCungCap });
    assert.deepEqual(n.doan.filter((d) => d.loai === 'mon').map((d) => d.san_pham.so), [12, 7, 15], kieu);
    assert.equal(n.kiem.so_do, 0, `${kieu}: ${JSON.stringify(n.kiem)}`);
    if (kieu === 'radio') assert.ok(require('../server/nghiep-vu/doi-ai').laKichBanRadio(n), 'nhận ra kịch bản Radio');
  }
  // Mã đoạn lạ: AI trả `thay` với mã không có → bỏ, báo.
  const gia = require('../server/agent/nha-cung-cap/gia-mau');
  const la = { async goi(o) { const r = await gia.goi(o); const p = JSON.parse(r.chu); if (p.sua) p.sua.thay = [{ ...p.sua.thay[0], ma: 'dffffff' }]; return { ...r, chu: JSON.stringify(p) }; } };
  let n = nk.taoNhap({ dan_y: { mon: [{ so: 12 }] } });
  n = await bkb.vietNhap(n.id, { nhaCungCap: { openai: la, gemini: la, anthropic: la } });
  const truoc = JSON.stringify(n.doan.map((d) => d.loi_nhac));
  n = await bkb.noi(n.id, { cau: 'đoạn 2 vui hơn', nhaCungCap: { openai: la, gemini: la, anthropic: la } });
  assert.equal(JSON.stringify(n.doan.map((d) => d.loi_nhac)), truoc);
  assert.match(n.tin_nhan.at(-1).chu, /không có trong nháp/);
});

test('BH12 đi cùng luồng: nháp buổi sau dựng dàn ý từ đề xuất có sẵn (không gọi lại AI), giữ số phút từng món', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  bonMon();
  const { yeuCau, nhaCungCap } = aiGia();
  const bkb = require('../server/agent/agents/ban-kich-ban');
  const n = await bkb.taoVaMoDau({ nguon: 'buoi_sau', phienId: 'pl_x', nhaCungCap, deXuat: {
    ten: 'Buổi sau', thu_tu: [{ so: 15, so_phut: 6, ly_do: 'ra đơn nhiều' }, { so: 12, so_phut: 4, ly_do: '' }, { so: 999, so_phut: 3 }],
    loi_mo: { viec: 'Mở bằng quần jean số 15.', vi_sao: '' } } });
  assert.equal(yeuCau.length, 0, 'không gọi AI');
  assert.equal(n.buoc, 'ban_y');
  assert.equal(n.nguon, 'buoi_sau:pl_x');
  assert.deepEqual(n.dan_y.mon.map((m) => [m.so, m.phut]), [[15, 6], [12, 4]]);
  assert.equal(n.dan_y.moc_cau, 'Mở bằng quần jean số 15.');
  assert.equal(n.tin_nhan[0].vai, 'mai');
});
