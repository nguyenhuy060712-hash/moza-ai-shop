'use strict';

/**
 * TV1 "Thư viện mẫu kịch bản" (SPEC.md #172, #173; docs/18 mục 4, 5.9): 30 mẫu gốc + 5 lĩnh vực đọc từ SKILL.md, bộ kiểm mẫu, gợi ý
 * 3 thẻ bằng mã, dòng "Nhịp:" không bao giờ đọc lên, soạn theo mẫu (AI giả — 0 đồng), giữ nhịp khi sửa, Duyệt, "Lưu làm mẫu", API.
 */

process.env.MOZA_AI_GIA = '1';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { moCSDLTam, moPhanMem, taoSanPhamMau } = require('./ho-tro');

function aiGia() {
  const gia = require('../server/agent/nha-cung-cap/gia-mau');
  const yeuCau = [];
  const nha = { async goi(o) { yeuCau.push({ heThong: o.heThong, tinDau: o.lichSu[0].chu, luocDo: o.luocDo, toiDaToken: o.toiDaToken ?? null }); return gia.goi(o); } };
  return { yeuCau, nhaCungCap: { openai: nha, gemini: nha, anthropic: nha } };
}

test('thư viện gốc: 30 mẫu hợp lệ (10 kiểu × 5/15/30 phút), 5 lĩnh vực, không mẫu nào bị bỏ', () => {
  const mk = require('../server/nghiep-vu/mau-kich-ban');
  mk._xoaDem();
  const g = mk.goc();
  assert.equal(g.mau.size, 30);
  assert.equal(g.linhVuc.size, 5);
  assert.deepEqual(g.boQua || [], []);
  for (const kieu of Object.keys(mk.KIEU).filter((k) => k !== 'khac')) {
    const phut = [...g.mau.values()].filter((m) => m.kieu === kieu).map((m) => m.phut).sort((a, b) => a - b);
    assert.deepEqual(phut, [5, 15, 30], `kiểu ${kieu}`);
  }
  // Luật quảng cáo: mẫu không dạy nói so sánh tuyệt đối.
  for (const m of g.mau.values()) assert.doesNotMatch(m.noi_dung, /nhất|số 1|sắp hết|chỉ còn/iu, m.ma);
});

test('bộ kiểm mẫu: thiếu nhịp kết, nhịp lạ, Hình lạ → báo lỗi', () => {
  const mk = require('../server/nghiep-vu/mau-kich-ban');
  const chu = fs.readFileSync(path.join(mk.THU_MUC, 'luot-nhanh-15', 'SKILL.md'), 'utf8');
  assert.deepEqual(mk.docMau(chu).loi, []);
  const boKet = chu.replace(/## Nhịp 8 · cam_on_hen[\s\S]*$/u, '');
  assert.ok(mk.docMau(boKet).loi.some((x) => /Cảm ơn/.test(x)));
  assert.ok(mk.docMau(chu.replace('· moc ·', '· mo_man ·')).loi.length);
  assert.ok(mk.docMau(chu.replace('Hình: danh sách', 'Hình: pháo hoa')).loi.length);
});

test('gợi ý 3 thẻ: 1 món giá cao buổi tối → Một món chuyên sâu đứng đầu; mỗi thẻ một kiểu', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const mk = require('../server/nghiep-vu/mau-kich-ban');
  const gy = mk.goiYMau({ sanPham: [{ gia: 1200000, danh_muc: 'giay_dep', video: [{ loai: 'mac_thu' }], mau: ['Xanh', 'Trắng'] }], gio: '20:00' });
  assert.ok(gy.length >= 1 && gy.length <= 3);
  assert.equal(mk.layMau(gy[0].ma).kieu, 'mot_mon_chuyen_sau', JSON.stringify(gy));
  assert.equal(new Set(gy.map((x) => mk.layMau(x.ma).kieu)).size, gy.length);
  assert.ok(gy[0].ly_do);
});

test('dòng "Nhịp:" là dòng máy: in đúng chỗ, không vào lời Mai đọc, không vào thoại Đội AI', () => {
  const skb = require('../server/agent/agents/soan-kich-ban');
  const kb = require('../server/nghiep-vu/kich-ban');
  const chu = skb.vietMotDoan({ nguoi_dan: ['Câu một.', 'Câu hai.', 'Câu ba.'], mai: 'Mai nói.', cach_noi: 'vui', hinh: [], nhip: [{ loai: 'gioi_thieu', tu_cau: 1 }, { loai: 'chot', tu_cau: 9 }] }, null, 'mai', 'chen');
  const dong = chu.split('\n');
  assert.equal(dong[1], 'Nhịp: gioi_thieu');
  assert.equal(dong[dong.indexOf('- Câu ba.') - 1], 'Nhịp: chot', 'tu_cau lệch → kẹp về câu cuối');
  assert.deepEqual(kb.tachHinh(chu).nhip, ['gioi_thieu', 'chot']);
  assert.doesNotMatch(kb.tachHinh(chu).loi_nhac_sach, /Nhịp/);
  assert.doesNotMatch(JSON.stringify(kb.tachLoiNhac(chu)), /Nhịp|gioi_thieu/);
  const doi = require('../server/nghiep-vu/doi-ai');
  const t = doi.tachThoai('[Giới thiệu]\nNhịp: moc\nMai: Chào cả nhà.\nNhịp: chot\nMai: Chốt 12 nha.', ['Mai']);
  assert.doesNotMatch(JSON.stringify(t), /Nhịp|moc/);
});

test('soạn theo mẫu (AI giả): nháp mang mã mẫu, khối mẫu trong lời nhắc, ô nhip, 16k chữ; sửa giữ nhịp; Duyệt; Lưu làm mẫu', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const a12 = taoSanPhamMau();
  taoSanPhamMau({ so: 15, ten: 'Quần jean ống suông', danhMuc: 'quan_jean', gia: '350k', mau: ['Xanh', 'Đen'], co: ['S', 'M'] });
  const { yeuCau, nhaCungCap } = aiGia();
  const bkb = require('../server/agent/agents/ban-kich-ban');
  const nk = require('../server/nghiep-vu/nhap-kich-ban');
  const mk = require('../server/nghiep-vu/mau-kich-ban');
  const kb = require('../server/nghiep-vu/kich-ban');

  await assert.rejects(bkb.taoVaMoDau({ mau: 'khong-co-mau-nay', nhaCungCap }), (e) => e.ma === 'DU_LIEU_KHONG_HOP_LE');
  let n = await bkb.taoVaMoDau({ mau: 'luot-nhanh-15', nhaCungCap });
  assert.equal(n.dan_y.mau, 'luot-nhanh-15');
  assert.equal(n.dan_y.phut, 15);
  assert.match(yeuCau[0].heThong, /## Mẫu kịch bản đã chọn: Lướt nhanh/);
  assert.match(yeuCau[0].heThong, /Điểm nhấn lĩnh vực: Thời trang/, 'khối lĩnh vực theo danh mục các món');
  assert.match(yeuCau[0].tinDau, /chủ shop đã chọn mẫu/);

  n = await bkb.vietNhap(n.id, { phienBan: n.phien_ban, nhaCungCap });
  const viet = yeuCau.at(-1);
  assert.equal(viet.toiDaToken, 16000);
  assert.ok(viet.luocDo.properties.viet.anyOf[0].properties.doan.items.properties.nhip, 'lược đồ viết có ô nhip');
  assert.equal(n.buoc, 'sua');
  assert.equal(n.kiem.so_do, 0, JSON.stringify(n.kiem));
  const doanMon = n.doan.find((d) => d.san_pham_id === a12.san_pham.id);
  assert.deepEqual(kb.tachHinh(doanMon.loi_nhac).nhip, ['gioi_thieu', 'chung_minh', 'chot']);

  // Sửa đoạn 2 — AI giả trả nhip [] → giữ dòng Nhịp cũ.
  n = await bkb.noi(n.id, { cau: 'đoạn 2 vui hơn', phienBan: n.phien_ban, nhaCungCap });
  assert.ok(yeuCau.at(-1).luocDo.properties.sua.anyOf[0].properties.thay.items.properties.nhip, 'sửa đoạn cũng có ô nhip');
  assert.deepEqual(kb.tachHinh(n.doan[1].loi_nhac).nhip.length > 0, true, n.doan[1].loi_nhac);

  // Nháp không mẫu: không có khối mẫu, không ô nhip, trần chữ mặc định.
  const truoc = yeuCau.length;
  await bkb.taoVaMoDau({ nhaCungCap });
  assert.doesNotMatch(yeuCau[truoc].heThong, /Mẫu kịch bản đã chọn/);
  assert.equal(yeuCau[truoc].toiDaToken, null);

  const chinhThuc = nk.duyet(n.id, nk.layNhap(n.id).phien_ban);
  assert.equal(kb.layKichBan(chinhThuc.id).dan_y.mau, 'luot-nhanh-15');

  const moi = mk.luuMauShop(chinhThuc.id, { ten: 'Lướt nhanh kiểu shop em' });
  assert.equal(moi.nguon, 'shop');
  assert.match(moi.ma, /^shop-[a-z0-9]+$/);
  assert.ok(mk.danhSach({ nguon: 'shop' }).some((m) => m.ma === moi.ma));
  // Nháp theo mẫu shop → Duyệt → +1 lần dùng; tắt mẫu → ẩn khỏi danh sách, không xóa.
  let n2 = await bkb.taoVaMoDau({ mau: moi.ma, nhaCungCap });
  n2 = await bkb.vietNhap(n2.id, { phienBan: n2.phien_ban, nhaCungCap });
  nk.duyet(n2.id, n2.phien_ban);
  assert.equal(mk.layMau(moi.ma).so_lan_dung, 1);
  mk.batTatMauShop(moi.ma, false);
  assert.ok(!mk.danhSach({ nguon: 'shop' }).some((m) => m.ma === moi.ma));
  assert.ok(mk.danhSach({ nguon: 'shop', caTat: true }).some((m) => m.ma === moi.ma));
  await assert.rejects(bkb.taoVaMoDau({ mau: moi.ma, nhaCungCap }), (e) => e.ma === 'DU_LIEU_KHONG_HOP_LE', 'mẫu tắt không dùng được');
});

test('API thư viện mẫu: danh sách, lọc, gợi ý, chi tiết, tạo nháp theo mẫu', async (t) => {
  const pm = await moPhanMem();
  t.after(pm.dong);
  taoSanPhamMau();
  let r = await pm.goi('GET', '/api/mau-kich-ban');
  assert.equal(r.ma, 200, r.chu);
  assert.equal(r.than.mau.length, 30);
  assert.ok(r.than.kieu.luot_nhanh);
  r = await pm.goi('GET', '/api/mau-kich-ban?phut=5');
  assert.equal(r.than.mau.length, 10);
  r = await pm.goi('GET', '/api/mau-kich-ban/goi-y?gio=12:00');
  assert.equal(r.ma, 200, r.chu);
  assert.ok(r.than.goi_y.length >= 1 && r.than.goi_y.length <= 3);
  r = await pm.goi('GET', '/api/mau-kich-ban/hoi-dap-15');
  assert.equal(r.ma, 200);
  assert.ok(r.than.mau.nhip.length >= 5);
  assert.equal((await pm.goi('GET', '/api/mau-kich-ban/khong-co')).ma, 404);
  r = await pm.goi('POST', '/api/kich-ban/nhap', { nguon: 'moi', mau: 'hoi-dap-15' });
  assert.equal(r.ma, 201, r.chu);
  assert.equal(r.than.nhap.dan_y.mau, 'hoi-dap-15');
});

test('bộ kiểm trải nghiệm mua hàng: thiếu nhịp món / gỡ băn khoăn / cảm ơn → đỏ; "sắp hết" → đỏ cả nháp không mẫu', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const a12 = taoSanPhamMau();
  const nk = require('../server/nghiep-vu/nhap-kich-ban');
  const mon = (nhip) => `Người dẫn:\n${nhip.map((x) => `Nhịp: ${x}\n- Áo này mặc mát, chốt 12 kèm màu, size nha.`).join('\n')}\nMai: Mẫu số 12 đây ạ.`;
  const tao = (chuMon, cuoi, mau) => nk.taoNhap({ buoc: 'sua', dan_y: { mau, mon: [{ so: 12, y: '', phut: 0 }] }, doan: [
    { loai: 'mo_dau', loi_nhac: 'Người dẫn:\nNhịp: moc\n- Chào cả nhà, hôm nay shop lên áo mới.\nMai: Em là Mai, trợ lý AI của shop.' },
    { san_pham_id: a12.san_pham.id, loai: 'mon', loi_nhac: chuMon },
    { loai: 'ket_thuc', loi_nhac: cuoi },
  ] });
  const cuoiDu = 'Người dẫn:\nNhịp: go_ban_khoan\n- Đổi trả trong 7 ngày.\nNhịp: cam_on_hen\n- Cảm ơn cả nhà.\nMai: Hẹn gặp lại.';
  const tot = tao(mon(['gioi_thieu', 'chung_minh', 'chot']), cuoiDu, 'luot-nhanh-15');
  assert.equal(tot.kiem.so_do, 0, JSON.stringify(tot.kiem));
  const thieu = tao(mon(['gioi_thieu', 'chot']), 'Người dẫn:\n- Cảm ơn cả nhà.\nMai: Hẹn gặp lại.', 'luot-nhanh-15');
  const loi = JSON.stringify(thieu.kiem);
  assert.match(loi, /chứng minh/);
  assert.match(loi, /Gỡ băn khoăn/);
  assert.match(loi, /Cảm ơn & hẹn/);
  const khongMau = tao('Người dẫn:\n- Áo sắp hết rồi, chốt 12 nhanh.\nMai: Mẫu số 12.', cuoiDu, '');
  assert.match(JSON.stringify(khongMau.kiem), /sắp hết/);
  assert.doesNotMatch(JSON.stringify(khongMau.kiem), /chứng minh/, 'nháp không mẫu: không đòi nhịp');
});

test('lược đồ theo mẫu hợp lệ với OpenAI: mọi "required" không trùng, ba kiểu dẫn (thử thật 1/11/2026 bị 400 vì trùng "nhip")', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const bkb = require('../server/agent/agents/ban-kich-ban');
  const trung = [];
  const quet = (o, duong) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o.required) && new Set(o.required).size !== o.required.length) trung.push(`${duong}: ${o.required}`);
    for (const [k, v] of Object.entries(o)) quet(v, `${duong}.${k}`);
  };
  for (const kieu of ['mai', 'doi', 'radio']) quet(bkb.luocDoChung(kieu, ['Mai', 'Lan'], { coMau: true }), kieu);
  assert.deepEqual(trung, []);
});

test('điểm ngắt đệm OpenAI (tra 01/11/2026): khối nguồn + khối mẫu thành tin developer có điểm ngắt; ghi đệm 12h tính 2,5 ×', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  taoSanPhamMau();
  const oa = require('../server/agent/nha-cung-cap/openai');
  const r = oa.chuyenYeuCau({ model: 'gpt-6.1-terra', mucSuyNghi: 'thap', heThong: 'A\n\nB\n\nC', lichSu: [{ vai: 'nguoi', chu: 'việc' }],
    heThongKhoi: { dau: 'A', khoi: ['B', 'C'] }, khoaDem: 'soan:2026-11-02' });
  assert.equal(r.instructions, 'A');
  assert.equal(r.input[0].role, 'developer');
  assert.deepEqual(r.input[0].content.map((c) => [c.text, c.prompt_cache_breakpoint.mode]), [['B', 'explicit'], ['C', 'explicit']]);
  assert.equal(r.input[1].role, 'user');
  const r2 = oa.chuyenYeuCau({ model: 'gpt-6.1-terra', heThong: 'X', lichSu: [{ vai: 'nguoi', chu: 'việc' }] });
  assert.equal(r2.instructions, 'X', 'không bật điểm ngắt thì như cũ');
  assert.equal(r2.input.length, 1);
  // Soạn kịch bản: hai nháp khác mẫu có cùng khối đầu (nguồn) → phần chung đọc lại được.
  const gia = require('../server/agent/nha-cung-cap/gia-mau');
  const gui = [];
  const nha = { async goi(o) { gui.push(o.heThongKhoi); return gia.goi(o); } };
  const bkb = require('../server/agent/agents/ban-kich-ban');
  await bkb.taoVaMoDau({ mau: 'luot-nhanh-15', nhaCungCap: { openai: nha, gemini: nha, anthropic: nha } });
  await bkb.taoVaMoDau({ mau: 'hoi-dap-15', nhaCungCap: { openai: nha, gemini: nha, anthropic: nha } });
  assert.equal(gui[0].khoi.length, 2);
  assert.equal(gui[0].khoi[0], gui[1].khoi[0], 'khối nguồn giống hệt');
  assert.notEqual(gui[0].khoi[1], gui[1].khoi[1], 'khối mẫu khác');
  assert.equal(gui[0].dau, gui[1].dau);
  // Tính tiền: 1000 token vào đều ghi đệm, giá vào 1 USD / 1 triệu.
  const cp = require('../server/nghiep-vu/chi-phi');
  assert.equal(cp.tinhChiPhi('gpt-6.1-terra', 1000, 0, { ghiDem: 1000 }), 0.00125);
  assert.equal(cp.tinhChiPhi('gpt-6.1-terra', 1000, 0, { ghiDem: 1000, ttl: '12h' }), 0.0025);
  assert.equal(cp.tinhChiPhi('gpt-6.1-terra', 1000, 0, { dem: 1000 }), 0.00005);
});
