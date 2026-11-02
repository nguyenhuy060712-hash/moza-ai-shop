'use strict';

/**
 * VH3 "Đơn và tiền chặt" (SPEC.md F-137 → F-143, #156, #157). Facebook giả, AI giả — 0 đồng.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { moCSDLTam, taoSanPhamMau } = require('./ho-tro');

test('F-137 chốt trùng không cộng (#156)', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const kichBan = require('../server/nghiep-vu/kich-ban');
  const live = require('../server/nghiep-vu/live');
  const don = require('../server/nghiep-vu/don');
  const { csdl } = require('../server/db/ket-noi');
  const { FacebookGia } = require('../server/facebook/gia');
  const { PhongLive } = require('../server/phong-live');
  const { ChotDon } = require('../server/chot-don');

  const mau12 = taoSanPhamMau();
  const kb = kichBan.taoNhanh();
  const phat = () => {};
  const fb = new FacebookGia();
  const chot = new ChotDon({ phat, layKetNoi: () => fb });
  const phong = new PhongLive({ layKetNoi: () => fb, phat, ai: { nhanBinhLuan() {}, ketThuc() {} } });
  phong.chotDon = chot;
  t.after(() => { chot.dung(); phong.dongLuong(); });
  const phien = live.taoPhien({ kich_ban_id: kb.id, che_do_ai: 'goi_y' });
  fb.batDauLive();
  await phong.quet();
  live.doiDoan(phien.id, 1);

  const xong = new Set();
  const nhanGoc = phong.nhanBinhLuan.bind(phong);
  phong.nhanBinhLuan = async (pid, b) => { try { return await nhanGoc(pid, b); } finally { xong.add(b.id); } };
  const binhLuan = async (ten, noiDung) => {
    const b = fb.themBinhLuan({ ten, noi_dung: noiDung });
    for (let i = 0; i < 2000 && !xong.has(b.id); i++) await new Promise((r) => setTimeout(r, 5));
    await chot.choXong();
    return live.binhLuanGanDay(phien.id, 1)[0];
  };
  const theCua = (ten) => fb.luongChat('page_gia', fb.psidCua('page_gia', ten)).filter((x) => x.tu === 'page').at(-1);
  const soCai = (d) => don.layDon(d.id).dong.filter((x) => x.phan_loai_id === mau12.pl('Đen', 'M').id).reduce((a, x) => a + x.so_luong, 0);

  await t.test('"chốt 12 đen M" × 2 trong 5 phút → đơn vẫn 1 cái, nhãn Chốt lặp, thẻ nói đã giữ', async () => {
    await binhLuan('Lan Anh', 'chốt 12 đen M');
    const bl2 = await binhLuan('Lan Anh', 'chốt 12 đen M');
    const d = don.danhSach()[0];
    assert.equal(soCai(d), 1);
    assert.ok(bl2.nhan.includes('chot_lap'));
    assert.equal(bl2.don_id, d.id);
    assert.match(theCua('Lan Anh').noi_dung || '', /không cộng thêm/);
  });

  await t.test('"thêm 1 cái 12 đen M" → 2 cái', async () => {
    await binhLuan('Lan Anh', 'thêm 1 cái 12 đen M');
    assert.equal(soCai(don.danhSach()[0]), 2);
  });

  await t.test('số lượng khác câu trước ("chốt 12 đen M x2") → cộng; gõ lại y hệt → lặp', async () => {
    await binhLuan('Hà', 'chốt 12 đen M');
    await binhLuan('Hà', 'chốt 12 đen M x2');
    const dHa = don.layDon('DH-0002');
    assert.equal(soCai(dHa), 3);
    await binhLuan('Hà', 'chốt 12 đen M x2');
    assert.equal(soCai(dHa), 3);
  });

  await t.test('sau 5 phút chốt lại → hỏi trong tin nhắn, không tự cộng', async () => {
    const d = don.danhSach().find((x) => x.ma === 'DH-0001');
    csdl().prepare("UPDATE binh_luan_live SET luc_nhan = '2020-01-01T00:00:00.000Z' WHERE don_id = ?").run(d.id);
    const bl = await binhLuan('Lan Anh', 'chốt 12 đen M');
    assert.equal(soCai(d), 2);
    assert.ok(bl.nhan.includes('chot_lap'));
    assert.match(theCua('Lan Anh').noi_dung || '', /muốn lấy thêm 1 cái nữa/);
  });
});

test('F-138 sửa tồn khi đang giữ hàng', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const don = require('../server/nghiep-vu/don');
  const kho = require('../server/nghiep-vu/kho');
  const mau = taoSanPhamMau(); // mỗi ô tồn 5
  const pl = mau.pl('Đen', 'M').id;
  const tao = () => don.taoDon({ mon: [{ phan_loai_id: pl, so_luong: 1 }], nguon: 'nguoi' });
  const ds = [tao(), tao(), tao(), tao()]; // giữ 4

  kho.dieuChinh([{ phan_loai_id: pl, ton: 2 }], { ghiChu: 'kiểm kê' });
  const o = kho.conHang(mau.san_pham.id).find((x) => x.id === pl);
  assert.equal(o.ton, 2, 'ghi được tồn thật');
  assert.equal(o.con_ban_duoc, 0);
  assert.equal(o.thieu, 2);
  const th = kho.thieuChoDonGiu();
  assert.equal(th.length, 1);
  assert.equal(th[0].thieu, 2);
  assert.deepEqual(th[0].don.map((x) => x.ma), ds.map((x) => x.ma), 'đơn cũ trước');
  assert.deepEqual(kho.doiChieu(), [], 'đối chiếu kho vẫn khớp');
  assert.throws(() => tao(), (e) => e.ma === 'HET_HANG', 'không bán thêm khi còn thiếu');

  // Báo khách hết hàng 2 đơn mới nhất → hết thiếu; đơn chỉ có món đó thì hủy.
  for (const d of ds.slice(2)) assert.equal(don.boMonHetHang(d.id, pl).huy, true);
  assert.deepEqual(kho.thieuChoDonGiu(), []);
  assert.equal(kho.conHang(mau.san_pham.id).find((x) => x.id === pl).con_ban_duoc, 0);
  // Đơn hai món: chỉ bỏ món hết.
  const d2 = don.taoDon({ mon: [{ phan_loai_id: mau.pl('Trắng', 'L').id, so_luong: 1 }], nguon: 'nguoi' });
  kho.nhap([{ phan_loai_id: pl, so: 1 }]);
  don.themMon(d2.id, pl, 1, { boi: 'nguoi' });
  kho.dieuChinh([{ phan_loai_id: pl, ton: 2 }]);
  const kq = don.boMonHetHang(d2.id, pl);
  assert.equal(kq.huy, false);
  assert.deepEqual(kq.don.dong.map((x) => x.phan_loai_id), [mau.pl('Trắng', 'L').id]);
  // Gửi đơn còn giữ vẫn trừ tồn đúng.
  don.datThongTinGiao(ds[0].id, { ten: 'Lan', sdt: '0912345678', diaChi: '12 Lý Thái Tổ, Bắc Ninh' }, { boi: 'nguoi' });
  don.doiTrangThai(ds[0].id, 'da_xac_nhan');
  don.doiTrangThai(ds[0].id, 'da_gui');
  assert.equal(kho.conHang(mau.san_pham.id).find((x) => x.id === pl).ton, 1);
  assert.deepEqual(kho.doiChieu(), []);
});

test('F-139 đã nhận bao nhiêu tiền: thu hộ = tổng − đã nhận; sổ trả lại', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  require('../server/nghiep-vu/cai-dat').datBanHang({ phi_ship: '0' });
  const don = require('../server/nghiep-vu/don');
  const xvc = require('../server/nghiep-vu/xuat-van-chuyen');
  const a = taoSanPhamMau({ gia: '300k', ton: 20 });
  const b = taoSanPhamMau({ so: 15, ten: 'Quần', danhMuc: 'quan_jean', gia: '200k', mau: ['Xanh'], co: ['M'], ton: 20 });
  let d = don.taoDon({ mon: [{ phan_loai_id: a.pl('Đen', 'M').id, so_luong: 1 }], nguon: 'nguoi', tenNhan: 'Lan', sdtNhan: '+84912345678', diaChiNhan: '12 Lý Thái Tổ, Bắc Ninh' });
  don.datThongTinGiao(d.id, { thanhToan: 'chuyen_khoan' }, { boi: 'nguoi' });

  d = don.nhanTien(d.id); // mặc định = tổng
  assert.equal(d.tien.da_nhan, 300000);
  assert.equal(d.tien.thu_ho, 0);
  d = don.themMon(d.id, b.pl('Xanh', 'M').id, 1, { boi: 'nguoi' });
  assert.equal(d.tong_tien, 500000);
  assert.equal(d.tien.chenh, 200000, 'Còn thiếu 200k');
  assert.equal(d.tien.thu_ho, 200000, 'trả trước 300k, thêm món 200k → thu hộ 200k');
  const f = xvc.truongCua(d);
  assert.equal(f.thu_ho, 200000);
  assert.equal(f.da_nhan_tien, 'Thiếu 200.000đ');
  assert.deepEqual(don.danhSach({ chuaNhanTien: true }).map((x) => x.id), [d.id], 'nhận thiếu vẫn ở lọc chưa nhận đủ');

  // Bớt món → thừa → ghi trả lại (chỉ ghi sổ); không trả quá số đã nhận.
  d = don.nhanTien(d.id, '200k');
  d = don.botMon(d.id, b.pl('Xanh', 'M').id, null, { boi: 'nguoi' });
  assert.equal(d.tien.chenh, -200000);
  assert.throws(() => don.traLai(d.id, '600k'), /không trả lại quá/);
  d = don.traLai(d.id);
  assert.equal(d.tien.da_nhan, 300000);
  assert.equal(d.tien.chenh, 0);
  assert.deepEqual(don.soTien(d.id).map((x) => [x.loai, x.so_tien]), [['nhan', 300000], ['nhan', 200000], ['tra_lai', 200000]]);
  assert.equal(don.soTraLai().length, 1);

  // COD giao xong → sổ ghi tiền thu hộ; hủy đơn đã trả → thừa toàn bộ.
  let c = don.taoDon({ mon: [{ phan_loai_id: a.pl('Đen', 'M').id, so_luong: 1 }], nguon: 'nguoi', tenNhan: 'Hà', sdtNhan: '+84912345679', diaChiNhan: '1 Trần Phú, Bắc Ninh' });
  don.doiTrangThai(c.id, 'da_xac_nhan');
  don.doiTrangThai(c.id, 'da_gui');
  c = don.doiTrangThai(c.id, 'da_giao');
  assert.equal(c.tien.da_nhan, 300000);
  assert.equal(c.tien.thu_ho, 0);
  let e = don.taoDon({ mon: [{ phan_loai_id: a.pl('Đen', 'M').id, so_luong: 1 }], nguon: 'nguoi' });
  don.nhanTien(e.id);
  e = don.doiTrangThai(e.id, 'da_huy');
  assert.equal(e.tien.chenh, -300000);
});

test('F-143 nhả hàng sớm trong lúc live (#157); F-141 bom theo số điện thoại; F-140 hàng loạt; F-142 phí ship đỏ', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  const caiDat = require('../server/nghiep-vu/cai-dat');
  const don = require('../server/nghiep-vu/don');
  const kho = require('../server/nghiep-vu/kho');
  const live = require('../server/nghiep-vu/live');
  const kichBan = require('../server/nghiep-vu/kich-ban');
  const mau = taoSanPhamMau({ ton: 200 });
  const pl = mau.pl('Đen', 'M').id;

  await t.test('F-143: tua 31 phút trong live — chưa bấm → nhả; đã bấm → giữ 24 giờ; nhả rồi vẫn đặt lại được', () => {
    const p = live.taoPhien({ kich_ban_id: kichBan.taoNhanh().id, che_do_ai: 'goi_y' });
    const tao = (u) => don.taoDon({ mon: [{ phan_loai_id: pl, so_luong: 1 }], nguon: 'binh_luan_live', phienLiveId: p.id, nguoiFbId: u, dienTap: true });
    const a = tao('u_a');
    const b = tao('u_b');
    const phut = (d) => (new Date(don.layDon(d.id).giu_den) - Date.now()) / 60e3;
    assert.ok(phut(a) > 29.5 && phut(a) <= 30);
    don.batDauGiuDai(b.id);
    assert.ok(phut(b) > 23.9 * 60);
    const huy = don.huyQuaGio(new Date(Date.now() + 31 * 60e3));
    assert.deepEqual(huy.map((d) => d.id), [a.id]);
    assert.equal(don.layDon(b.id).trang_thai, 'cho_xac_nhan');
    const lai = don.datLai(a.id);
    assert.equal(lai.trang_thai, 'cho_xac_nhan');
    caiDat.datBanHang({ phut_giu_trong_live: 45 });
    assert.ok(phut(tao('u_c')) > 44.5, 'sửa được ở Cài đặt');
    caiDat.datBanHang({ phut_giu_trong_live: 30 });
    live.ketThucPhien(p.id);
  });

  await t.test('F-141: nick mới, số cũ từng hoàn 2 lần → AI không tự xác nhận; gợi ý gộp cùng số + địa chỉ', () => {
    const tt = { tenNhan: 'Bom', sdtNhan: '+84987654321', diaChiNhan: '5 Ngô Quyền, Bắc Ninh' };
    for (const u of ['nick_1', 'nick_2']) {
      const d = don.taoDon({ mon: [{ phan_loai_id: pl, so_luong: 1 }], nguon: 'nguoi', nguoiFbId: u, ...tt });
      don.doiTrangThai(d.id, 'da_xac_nhan');
      don.doiTrangThai(d.id, 'da_gui');
      don.doiTrangThai(d.id, 'hoan');
    }
    const moi = don.taoDon({ mon: [{ phan_loai_id: pl, so_luong: 1 }], nguon: 'nguoi', nguoiFbId: 'nick_3', ...tt });
    assert.equal(don.soHoanCua(moi), 2);
    assert.throws(() => don.doiTrangThai(moi.id, 'da_xac_nhan', { nguon: 'ai', bangChung: 'x' }), (e) => ['CAN_GOI_XAC_NHAN', 'THIEU_BANG_CHUNG'].includes(e.ma));
    assert.equal(don.danhSach({ trangThai: 'cho_xac_nhan' }).find((x) => x.id === moi.id).so_hoan_khach, 2, 'nhãn Từng hoàn theo số');
    const hai = don.taoDon({ mon: [{ phan_loai_id: pl, so_luong: 1 }], nguon: 'nguoi', nguoiFbId: 'nick_4', ...tt, diaChiNhan: '5 ngô quyền,  Bắc Ninh' });
    assert.deepEqual(don.goiYGopCungSdt(hai), { id: moi.id, ma: moi.ma });
    const khac = don.taoDon({ mon: [{ phan_loai_id: pl, so_luong: 1 }], nguon: 'nguoi', ...tt, diaChiNhan: '9 Lý Thái Tổ, Bắc Ninh' });
    assert.equal(don.goiYGopCungSdt(khac), null, 'khác địa chỉ → không gợi ý');
    const gop = don.gopDon(hai.id, moi.id, { boi: 'nguoi' });
    assert.equal(gop.dong.reduce((s, x) => s + x.so_luong, 0), 2);
    for (const id of [gop.id, khac.id]) don.doiTrangThai(id, 'da_huy');
  });

  await t.test('F-140: 100 đơn → 3 thao tác hàng loạt; dán mã vận đơn, dòng lạ liệt kê không ghi', () => {
    const ids = [];
    for (let i = 0; i < 100; i += 1) {
      const d = don.taoDon({ mon: [{ phan_loai_id: pl, so_luong: 1 }], nguon: 'nguoi', tenNhan: `K${i}`, sdtNhan: `+8491200${String(i).padStart(4, '0')}`, diaChiNhan: `${i} Trần Phú, Bắc Ninh` });
      if (i % 2) don.datThongTinGiao(d.id, { thanhToan: 'chuyen_khoan' }, { boi: 'nguoi' });
      don.doiTrangThai(d.id, 'da_xac_nhan');
      ids.push(d.id);
    }
    const ck = ids.filter((_, i) => i % 2);
    let kq = don.lamNhieu(ck, 'nhan_tien');
    assert.ok(kq.every((x) => x.ok));
    assert.ok(ck.every((id) => don.layDon(id).tien.chenh === 0), 'đúng tổng từng đơn');
    don.guiNhieu(ids.map((id) => ({ id })));
    const mas = ids.map((id) => don.layDon(id).ma);
    const tep = ['Mã đơn hàng,Người nhận,SĐT,Mã vận đơn,Thu hộ', ...mas.map((m, i) => `${m},K${i},0912000${i},GHN${100000 + i},159000`), 'DH-9999,X,0,GHN999999,0', 'dòng rác'].join('\n');
    const vd = don.ganMaVanDonTuChu(tep);
    assert.equal(vd.ghi.length, 100);
    assert.equal(don.layDon(ids[5]).ma_van_don, 'GHN100005');
    assert.deepEqual(vd.khong_khop.map((x) => x.dong), [102, 103]);
    kq = don.lamNhieu(ids.slice(0, 95), 'da_giao');
    assert.ok(kq.every((x) => x.ok));
    kq = don.lamNhieu(ids.slice(95), 'hoan');
    assert.ok(kq.every((x) => x.ok));
    assert.ok(ids.slice(0, 95).every((id) => don.layDon(id).tien.chenh === 0), 'COD giao xong: sổ ghi tiền thu hộ');
    assert.ok(don.lamNhieu(['khong_co'], 'da_giao')[0].ok === false);
    assert.deepEqual(kho.doiChieu(), []);
  });

  await t.test('F-142: phí ship trống → đỏ (chặn) khi live thật; buổi tập vẫn vàng', () => {
    const ss = require('../server/san-sang');
    caiDat.datBanHang({ phi_ship: '' });
    const pt = live.taoPhien({ kich_ban_id: kichBan.taoNhanh().id, che_do_ai: 'goi_y', dien_tap: true });
    assert.ok(ss.kiem({ phienId: pt.id }).vang.some((x) => x.ma === 'phi_ship'));
    assert.ok(!ss.kiem({ phienId: pt.id }).do.some((x) => x.ma === 'phi_ship'));
    live.ketThucPhien(pt.id);
    const p = live.taoPhien({ kich_ban_id: kichBan.taoNhanh().id, che_do_ai: 'goi_y', dien_tap: false });
    const d = ss.kiem({ phienId: p.id }).do.find((x) => x.ma === 'phi_ship');
    assert.ok(d && d.chan);
    caiDat.datBanHang({ phi_ship: '30k' });
    assert.ok(!ss.kiem({ phienId: p.id }).do.some((x) => x.ma === 'phi_ship'));
    live.ketThucPhien(p.id);
  });
});

test('chuỗi 400 thao tác ngẫu nhiên: kho khớp lịch sử; sổ tiền khớp; tất toán: tổng thu − trả lại = tổng đơn', async (t) => {
  const { dong } = await moCSDLTam();
  t.after(dong);
  require('../server/nghiep-vu/cai-dat').datBanHang({ phi_ship: '20k', mien_phi_tu: '500k' });
  const don = require('../server/nghiep-vu/don');
  const kho = require('../server/nghiep-vu/kho');
  const { csdl } = require('../server/db/ket-noi');
  const a = taoSanPhamMau({ gia: '159k', ton: 6 });
  const b = taoSanPhamMau({ so: 15, ten: 'Quần', danhMuc: 'quan_jean', gia: '259k', mau: ['Xanh'], co: ['S', 'M'], ton: 4 });
  const cacPl = [...a.phan_loai, ...b.phan_loai].map((p) => p.id);
  let hat = 11;
  const ngau = (n) => { hat = (hat * 1103515245 + 12345) % 2147483648; return hat % n; };
  const ds = [];
  const chon = () => ds[ngau(ds.length)];
  const MA_DUOC = ['HET_HANG', 'KHONG_DU_HANG', 'CHUYEN_KHONG_HOP_LE', 'THIEU_THONG_TIN_GIAO', 'DON_KHONG_SUA_DUOC', 'DU_LIEU_KHONG_HOP_LE', 'PHAN_LOAI_KHONG_CO'];
  for (let i = 0; i < 400; i += 1) {
    const v = ngau(14);
    try {
      if (v <= 2) ds.push(don.taoDon({ mon: [{ phan_loai_id: cacPl[ngau(cacPl.length)], so_luong: 1 + ngau(2) }], nguon: 'nguoi', tenNhan: 'N', sdtNhan: `+8491234500${ngau(5)}`, diaChiNhan: 'Z' }).id);
      else if (!ds.length) continue;
      else if (v === 3) don.doiTrangThai(chon(), 'da_xac_nhan');
      else if (v === 4) don.doiTrangThai(chon(), ['da_gui', 'da_huy', 'da_giao'][ngau(3)]);
      else if (v === 5) { const id = chon(); don.doiTrangThai(id, 'hoan'); don.nhanHoan(id); }
      else if (v === 6) don.themMon(chon(), cacPl[ngau(cacPl.length)], 1, { boi: 'nguoi' });
      else if (v === 7) { const id = chon(); const d = don.layDon(id); if (d.dong[0]) don.botMon(id, d.dong[0].phan_loai_id, 1, { boi: 'nguoi' }); }
      else if (v === 8) don.nhanTien(chon(), ngau(2) ? null : String(50000 * (1 + ngau(8))));
      else if (v === 9) don.traLai(chon());
      else if (v === 10 && ds.length > 1) don.gopDon(chon(), chon());
      else if (v === 11) don.lamNhieu([chon(), chon()], ['nhan_tien', 'da_giao', 'hoan'][ngau(3)]);
      else if (v === 12) kho.dieuChinh([{ phan_loai_id: cacPl[ngau(cacPl.length)], ton: ngau(8) }]);
      else kho.nhap([{ phan_loai_id: cacPl[ngau(cacPl.length)], so: 1 + ngau(3) }]);
    } catch (e) {
      assert.ok(MA_DUOC.includes(e.ma), `lỗi lạ bước ${i}: ${e.ma} ${e.message}`);
    }
    assert.deepEqual(kho.doiChieu(), [], `lệch kho ở bước ${i}`);
    const lech = csdl().prepare(`SELECT d.ma, d.da_nhan_tien, COALESCE(SUM(CASE t.loai WHEN 'nhan' THEN t.so_tien ELSE -t.so_tien END), 0) AS so
                                 FROM don d LEFT JOIN tien_don t ON t.don_id = d.id GROUP BY d.id HAVING d.da_nhan_tien <> so OR d.da_nhan_tien < 0`).all();
    assert.deepEqual(lech, [], `lệch sổ tiền ở bước ${i}`);
  }
  for (const id of ds) {
    const d = don.layDon(id);
    if (d.tien.chenh > 0) don.nhanTien(id);
    else if (d.tien.chenh < 0) don.traLai(id);
  }
  const tong = (loai) => csdl().prepare('SELECT COALESCE(SUM(so_tien), 0) AS n FROM tien_don WHERE loai = ?').get(loai).n;
  const phaiThu = ds.reduce((s, id) => s + don.layDon(id).tien.phai_thu, 0);
  assert.equal(tong('nhan') - tong('tra_lai'), phaiThu, 'tổng thu − trả lại = tổng đơn còn hiệu lực');
  assert.ok(ds.every((id) => don.layDon(id).tien.chenh === 0));
  assert.equal(csdl().prepare('SELECT COUNT(*) AS n FROM phan_loai WHERE ton < 0').get().n, 0);
});
