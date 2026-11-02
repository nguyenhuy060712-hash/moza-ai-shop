'use strict';

/**
 * Trên sóng (HT2 — docs/16 mục 4.7, 4.10, 4.14): trông chừng luồng phát của OBS, kiểm trước khi lên sóng, nút "Lên sóng" / "Kết thúc".
 * Dùng chung một kết nối OBS với Màn hình sản phẩm (`manHinh.obs`). 0 đồng tiền AI.
 *
 *  - Sức khỏe luồng (F-153): mỗi 2 giây khi OBS đang phát, đọc GetStreamStatus + GetStats, xét trên cửa sổ 10 giây:
 *      đỏ  — OBS đang nối lại với Facebook · OBS không phát mà buổi đang live > 5 giây · mất kết nối OBS;
 *      vàng — nghẽn > 0,3 suốt ≥ 6 giây · rớt khung (đầu ra) > 2 % · rớt khung khi vẽ > 2 % · CPU > 85 % · khung hình / giây < 25;
 *      xanh — còn lại; từ vàng / đỏ về xanh cần xanh liên tục 20 giây (tránh nhấp nháy).
 *    Phát `obs.suc_khoe {muc, ly_do, so_lieu}` cho Màn hình người dẫn; vàng / đỏ → `mhsp.hieu_ung {kieu:'it'}` (Thanh chữ bớt chuyển động).
 *  - Kiểm trước khi lên sóng: OBS nối được, khung, khung hình / giây, tốc độ bit, khung khóa, dịch vụ phát (không đọc khóa), camera, micro,
 *    Facebook (cách A). ✗ ở "OBS nối được" / "Camera" → không cho Lên sóng (trừ buổi tập — OBS mô phỏng); ⚠ vẫn cho, người quyết.
 */

const crypto = require('node:crypto');
const caiDat = require('./nghiep-vu/cai-dat');
const { LoiNghiepVu } = require('./nghiep-vu/chung');
const { KHUNG, cheKhoa } = require('./obs');

const VONG_MS = 2000;
const CUA_SO_MS = 10 * 1000;
const NGHEN_NGUONG = 0.3;
const NGHEN_LAU_MS = 6000;
const ROT_NGUONG = 0.02;
const CPU_NGUONG = 85;
const FPS_NGUONG = 25;
const KHONG_PHAT_MS = 5000;
const HOI_PHUC_MS = 20 * 1000;
const NANG = { xanh: 0, vang: 1, do: 2 };

const LY_DO = {
  noi_lai: 'OBS đang nối lại với Facebook — giữ nguyên, đừng tắt OBS',
  khong_phat: 'OBS không phát mà buổi đang live — bấm Lên sóng lại hoặc Start Streaming trong OBS',
  mat_obs: 'Mất kết nối OBS — kiểm OBS trên máy này',
  nghen: 'Mạng tải lên yếu — tắt bớt ứng dụng / đứng gần cục phát wifi / cắm dây mạng',
  rot_khung: 'Mạng tải lên yếu, đang rớt khung — tắt bớt ứng dụng / cắm dây mạng',
  rot_ve: 'Máy đang quá tải, rớt khung khi vẽ — đóng trình duyệt khác',
  cpu: 'Máy đang quá tải — đóng trình duyệt khác',
  fps: 'Hình bị giật (dưới 25 khung / giây) — đóng bớt ứng dụng',
};

/**
 * Đánh giá sức khỏe — hàm thuần.
 * @param {Array<{t:number, ket_noi:boolean, phat:boolean, noi_lai:boolean, nghen:number, rot:number, tong:number, rot_ve:number, tong_ve:number, cpu:number, fps:number}>} mau  mẫu cũ → mới
 * @param {number} bayGio
 * @param {{canPhat:boolean, khongPhatTu:number|null}} o  canPhat: buổi đang live (OBS phải đang phát)
 * @returns {{muc:'xanh'|'vang'|'do', ly_do:string[]}}
 */
function danhGia(mau, bayGio, { canPhat = false, khongPhatTu = null } = {}) {
  const ds = mau.filter((m) => bayGio - m.t <= CUA_SO_MS);
  const cuoi = ds.at(-1);
  if (!cuoi) return { muc: 'xanh', ly_do: [] };
  const doo = [];
  if (!cuoi.ket_noi) { if (canPhat) doo.push('mat_obs'); } else {
    if (cuoi.noi_lai) doo.push('noi_lai');
    if (canPhat && !cuoi.phat && khongPhatTu !== null && bayGio - khongPhatTu > KHONG_PHAT_MS) doo.push('khong_phat');
  }
  if (doo.length) return { muc: 'do', ly_do: doo };
  if (!cuoi.ket_noi || !cuoi.phat) return { muc: 'xanh', ly_do: [] };
  const vang = [];
  // Nghẽn > 0,3 suốt ≥ 6 giây: mọi mẫu trong 6 giây gần nhất đều nghẽn, và có mẫu từ ≥ 6 giây trước.
  const gan = ds.filter((m) => bayGio - m.t <= NGHEN_LAU_MS);
  const coCu = ds.some((m) => bayGio - m.t >= NGHEN_LAU_MS && m.nghen > NGHEN_NGUONG);
  if (coCu && gan.length && gan.every((m) => m.nghen > NGHEN_NGUONG)) vang.push('nghen');
  const dau = ds[0];
  const tiLe = (a, b) => (b > 0 ? a / b : 0);
  if (ds.length > 1 && tiLe(cuoi.rot - dau.rot, cuoi.tong - dau.tong) > ROT_NGUONG) vang.push('rot_khung');
  if (ds.length > 1 && tiLe(cuoi.rot_ve - dau.rot_ve, cuoi.tong_ve - dau.tong_ve) > ROT_NGUONG) vang.push('rot_ve');
  if (cuoi.cpu > CPU_NGUONG) vang.push('cpu');
  if (cuoi.fps && cuoi.fps < FPS_NGUONG) vang.push('fps');
  return { muc: vang.length ? 'vang' : 'xanh', ly_do: vang };
}

/**
 * Giữ mức đã báo: xấu đi thì đổi ngay; đỏ → vàng đổi ngay; về xanh cần xanh liên tục 20 giây.
 * @returns {{muc:string, ly_do:string[], xanhTu:number|null}}
 */
function giuMuc(cu, moi, bayGio) {
  if (NANG[moi.muc] >= NANG[cu.muc] || moi.muc !== 'xanh') return { ...moi, xanhTu: null };
  const xanhTu = cu.xanhTu ?? bayGio;
  if (bayGio - xanhTu >= HOI_PHUC_MS) return { ...moi, xanhTu: null };
  return { muc: cu.muc, ly_do: cu.ly_do, xanhTu };
}

const caiDatObs = () => caiDat.doc('obs', {}) || {};
const soGiay = (v, macDinh) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? macDinh : Number(v));

class SongObs {
  /**
   * @param {object} o
   * @param {Function} o.phat
   * @param {object} o.manHinh            ManHinhSanPham (có .obs)
   * @param {object} [o.bus]
   * @param {Function} [o.gio]
   * @param {boolean} [o.henGio]           false: test tự gọi buocSucKhoe
   */
  constructor({ phat, manHinh, bus = null, gio = Date.now, henGio = true, layDv = () => require('./dich-vu').dichVu(), thoiGian = {} }) {
    Object.assign(this, { phat, manHinh, bus, gio, henGio, layDv });
    // Mốc giờ của Lên sóng / Kết thúc (test đặt ngắn). dem / cam_on null → đọc Cài đặt → OBS mỗi lần.
    this.tg = { choPhatMs: 20000, xacNhanMs: 10000, dem: null, cam_on: null, ...thoiGian };
    this.ls = { trang_thai: 'chua' };
    this.xacNhan = null;
    this.mau = [];
    this.sk = { muc: 'xanh', ly_do: [], xanhTu: null };
    this.khongPhatTu = null;
    this.daBao = null;
    const obs = this.obs;
    this.khiPhatDoi = (e) => { if (e.outputActive) this.batVong(); this.buocSucKhoe().catch(() => {}); };
    this.khiMat = () => { this.buocSucKhoe().catch(() => {}); };
    // Hạ nhạc dở dang mà mất OBS → khi nối lại trả mức cũ (docs/16 4.8).
    this.khiNoi = () => { if (this.nhacGoc && !this.henTraNhac) this.traNhac().catch(() => {}); };
    obs.on?.('phat_doi', this.khiPhatDoi);
    obs.on?.('mat', this.khiMat);
    obs.on?.('noi', this.khiNoi);
    this.nghe = (type) => { if (type === 'live.bat_dau' || type === 'live.ket_thuc') this.batVong(); };
    bus?.on('su_kien', this.nghe);
  }

  get obs() { return this.manHinh.obs; }

  dong() {
    clearInterval(this.vong);
    this.vong = null;
    this.obs.off?.('phat_doi', this.khiPhatDoi);
    this.obs.off?.('mat', this.khiMat);
    this.obs.off?.('noi', this.khiNoi);
    clearTimeout(this.henTraNhac);
    this.bus?.off('su_kien', this.nghe);
  }

  /* ---------------- sức khỏe luồng (F-153) ---------------- */

  /** Buổi đang live thật (không phải buổi tập chưa nối OBS) → OBS phải đang phát. */
  canPhat() {
    let p = null;
    try { p = require('./nghiep-vu/live').phienDangMo(); } catch { p = null; }
    // Buổi tập không bao giờ phát thật (docs/16 4.9) → không đòi OBS đang phát.
    return !!p && p.trang_thai === 'dang_live' && p.dien_tap === false;
  }

  /** Vòng 2 giây chạy khi OBS đang phát hoặc buổi đang live; dừng khi không cần. */
  batVong() {
    if (!this.henGio) return;
    const can = this.obs.trangThai().dang_phat || this.canPhat();
    if (can && !this.vong) {
      this.vong = setInterval(() => this.buocSucKhoe().catch(() => {}), VONG_MS);
      this.vong.unref?.();
    } else if (!can && this.vong) {
      clearInterval(this.vong);
      this.vong = null;
    }
  }

  async layMau(bayGio) {
    const ket = !!this.obs.trangThai().ket_noi;
    if (!ket) return { t: bayGio, ket_noi: false, phat: false };
    const [s, l] = await Promise.all([this.obs.trangThaiPhat(), this.obs.soLieu().catch(() => ({}))]);
    return { t: bayGio, ket_noi: true, phat: !!s.outputActive, noi_lai: !!s.outputReconnecting, nghen: Number(s.outputCongestion) || 0,
      rot: Number(s.outputSkippedFrames) || 0, tong: Number(s.outputTotalFrames) || 0,
      rot_ve: Number(l.renderSkippedFrames) || 0, tong_ve: Number(l.renderTotalFrames) || 0, cpu: Number(l.cpuUsage) || 0, fps: Number(l.activeFps) || 0 };
  }

  async buocSucKhoe(bayGio = this.gio()) {
    let m;
    try { m = await this.layMau(bayGio); } catch { m = { t: bayGio, ket_noi: !!this.obs.trangThai().ket_noi, phat: false }; }
    this.mau.push(m);
    this.mau = this.mau.filter((x) => bayGio - x.t <= CUA_SO_MS);
    const canPhat = this.canPhat();
    if (canPhat && m.ket_noi && !m.phat) this.khongPhatTu ??= bayGio; else this.khongPhatTu = null;
    const moi = danhGia(this.mau, bayGio, { canPhat, khongPhatTu: this.khongPhatTu });
    this.sk = giuMuc(this.sk, moi, bayGio);
    this.bao(m);
    this.batVong();
    return this.sucKhoe();
  }

  sucKhoe() {
    return { muc: this.sk.muc, ly_do: this.sk.ly_do.map((k) => LY_DO[k] || k), ma: [...this.sk.ly_do] };
  }

  bao(m) {
    const sk = this.sucKhoe();
    const khoa = `${sk.muc}|${sk.ma.join(',')}`;
    if (khoa === this.daBao) return;
    const cu = this.daBao?.split('|')[0] || 'xanh';
    this.daBao = khoa;
    this.phat('obs.suc_khoe', { ...sk, so_lieu: m?.ket_noi ? { nghen: m.nghen, cpu: Math.round(m.cpu), fps: Math.round(m.fps) } : null });
    // L13: luồng yếu → Thanh chữ bớt chuyển động; Đạo diễn thôi tự đổi cảnh (dao-dien.js đọc sucKhoe()).
    if ((sk.muc === 'xanh') !== (cu === 'xanh')) this.phat('mhsp.hieu_ung', { kieu: sk.muc === 'xanh' ? 'thuong' : 'it' });
  }

  /* ---------------- hạ nhạc khi video có tiếng (F-154) ---------------- */

  /**
   * Video sản phẩm có tiếng lên sóng → nhạc nền nhỏ đi 18 dB trong thời gian video, rồi trả mức cũ. Không chọn nguồn nhạc / chưa nối OBS → bỏ qua.
   * Gọi lại khi đang hạ → chỉ dời giờ trả (không hạ chồng).
   */
  async haNhac(ms) {
    const nguon = caiDatObs().nguon_nhac;
    if (!nguon || !this.obs.trangThai().ket_noi) return false;
    if (!this.nhacGoc) {
      const db = await this.obs.amLuong(nguon);
      this.nhacGoc = { nguon, db };
      await this.obs.datAmLuong(nguon, Math.max(-100, db - 18));
    }
    clearTimeout(this.henTraNhac);
    this.henTraNhac = setTimeout(() => { this.henTraNhac = null; this.traNhac().catch(() => {}); }, ms);
    this.henTraNhac.unref?.();
    return true;
  }

  async traNhac() {
    const g = this.nhacGoc;
    if (!g) return;
    clearTimeout(this.henTraNhac);
    this.henTraNhac = null;
    await this.obs.datAmLuong(g.nguon, g.db); // mất OBS → ném, giữ nhacGoc để trả khi nối lại
    this.nhacGoc = null;
  }

  /* ---------------- kiểm trước khi lên sóng (F-153) ---------------- */

  /** Kiểm theo phiên đang mở (buổi tập / thật, cách A / B). */
  async kiem() {
    let p = null;
    try { p = require('./nghiep-vu/live').phienDangMo(); } catch { p = null; }
    const dienTap = !p || p.dien_tap !== false;
    const cach = dienTap ? null : await this.chonCach(p);
    return { ...(await this.kiemTruocLive({ dienTap, cach: cach?.cach || null, facebook: cach?.facebook || null })), cach: cach?.cach || null, dien_tap: dienTap, phien_id: p?.id || null };
  }

  /**
   * Cách A / B cho phiên thật (#170): Cài đặt "tự động" → A khi Page có quyền pages_manage_posts và đủ 100 người theo dõi, không thì B.
   * Không bao giờ chặn Lên sóng vì Facebook (B vẫn chạy) — chỉ báo.
   * @returns {Promise<{cach:'a'|'b', facebook:{ket:string, chu:string}, pageId:string|null}>}
   */
  async chonCach(p) {
    const cd = caiDatObs().cach_len_song || 'tu_dong';
    const dv = this.layDv();
    let pageId = p?.page_id || null;
    try { pageId = pageId || dv.ketNoiFb?.pagesDangChay?.()[0]?.pageId || null; } catch { /* chưa nối */ }
    const B = (ket, chu) => ({ cach: 'b', pageId, facebook: { ket, chu } });
    if (cd === 'b') return B('dat', 'Lên sóng dùng khóa luồng đã dán trong OBS (cách B — đã chọn ở Cài đặt → OBS).');
    let co = false;
    try { co = !!(await dv.ketNoiFb?.coQuyenLive?.(pageId)); } catch { co = false; }
    if (!co) {
      return B(cd === 'a' ? 'canh_bao' : 'dat', 'Lên sóng dùng khóa luồng đã dán trong OBS (cách B). Muốn MOZA tự tạo buổi live: Cài đặt → Facebook → thêm quyền "pages_manage_posts".');
    }
    let dk = null;
    try { dk = await dv.layKetNoi(p).dieuKienLive?.({ page_id: pageId }); } catch { dk = null; }
    if (dk && Number.isFinite(dk.nguoi_theo_doi) && dk.nguoi_theo_doi < 100) {
      return B('canh_bao', `Page có ${dk.nguoi_theo_doi} người theo dõi — Meta cần từ 100 người mới cho tạo live bằng phần mềm; Lên sóng dùng khóa luồng trong OBS (cách B).`);
    }
    return { cach: 'a', pageId, facebook: { ket: 'dat', chu: 'MOZA tự tạo buổi live trên Page và đặt địa chỉ phát một lần vào OBS (khóa hết hiệu lực khi kết thúc).' } };
  }

  /* ---------------- Lên sóng / Kết thúc (F-155, #163, #170) ---------------- */

  trangThai() {
    const { trang_thai: tt, cach = null, dien_tap: dienTap = null, den = null, loi = null, ghi_chu: ghiChu = null, het_ket_thuc: hetKt = null } = this.ls;
    return { len_song: tt, cach, dien_tap: dienTap, den, loi, ghi_chu: ghiChu, het_ket_thuc: hetKt, suc_khoe: this.sucKhoe() };
  }

  datLs(moi) {
    this.ls = { ...this.ls, ...moi };
    this.phat('song.trang_thai', this.trangThai());
  }

  phienMo() {
    try { return require('./nghiep-vu/live').phienDangMo(); } catch { return null; }
  }

  /**
   * Bước 1 của Lên sóng: kiểm trước live; đạt thì cấp MÃ XÁC NHẬN một lần (10 giây) — nút đổi thành "Phát ngay — bấm lần nữa".
   * Không có mã này thì không đường nào tới StartStream / tạo live.
   */
  async kiemLen() {
    const p = this.phienMo();
    if (!p) throw new LoiNghiepVu('KHONG_CO_LIVE', 'Mở buổi (Bắt đầu live → chờ live) trước khi Lên sóng.', 409);
    if (p.trang_thai === 'dang_live' || ['dang_tao_live', 'dang_noi', 'dem_nguoc', 'tren_song', 'dang_ket_thuc'].includes(this.ls.trang_thai)) {
      throw new LoiNghiepVu('SONG_DANG_PHAT', 'Buổi này đang lên sóng rồi.', 409);
    }
    if (caiDat.khanCap()) throw new LoiNghiepVu('KHAN_CAP', 'Đang "Dừng mọi thứ" — tắt trước khi Lên sóng.', 409);
    this.datLs({ trang_thai: 'dang_kiem', loi: null, ghi_chu: null, den: null });
    let kq;
    try { kq = await this.kiem(); } catch (e) { this.datLs({ trang_thai: 'chua', loi: cheKhoa(e.message) }); throw e; }
    if (!kq.cho_phep) {
      this.xacNhan = null;
      this.datLs({ trang_thai: 'chua', loi: 'Kiểm trước khi lên sóng chưa đạt — sửa chỗ ✗ rồi bấm lại.' });
      return { ...kq, xac_nhan: null };
    }
    const ma = crypto.randomBytes(16).toString('hex');
    this.xacNhan = { ma, het: this.gio() + this.tg.xacNhanMs, phienId: p.id, cach: kq.cach };
    this.datLs({ trang_thai: 'cho_xac_nhan', cach: kq.cach, dien_tap: kq.dien_tap });
    return { ...kq, xac_nhan: ma, het_giay: Math.round(this.tg.xacNhanMs / 1000) };
  }

  /**
   * Bước 2: người bấm lần nữa — mã xác nhận đúng, chưa hết hạn, dùng MỘT lần. Chạy tiếp ở nền (trạng thái báo qua `song.trang_thai`).
   * @returns {object} trạng thái lúc bắt đầu
   */
  len({ xac_nhan: ma } = {}) {
    const x = this.xacNhan;
    this.xacNhan = null; // một lần, kể cả khi sai
    const dung = x && typeof ma === 'string' && ma.length === x.ma.length && crypto.timingSafeEqual(Buffer.from(ma), Buffer.from(x.ma)) && this.gio() <= x.het;
    if (!dung) {
      if (this.ls.trang_thai === 'cho_xac_nhan') this.datLs({ trang_thai: 'chua' });
      throw new LoiNghiepVu('SONG_CHUA_XAC_NHAN', 'Bấm "Lên sóng", rồi bấm "Phát ngay" trong 10 giây để xác nhận.', 409);
    }
    const p = require('./nghiep-vu/live').layPhien(x.phienId);
    if (p.trang_thai !== 'cho_live') throw new LoiNghiepVu('SONG_DANG_PHAT', 'Buổi này đang lên sóng rồi.', 409);
    this.huy = false;
    this.chay = this.chayLen(p, x.cach).catch((e) => this.hongLen(e));
    return this.trangThai();
  }

  /** Tiêu đề, mô tả buổi live — dựng bằng mã từ kịch bản (không tốn AI). */
  tieuDe(p) {
    const sp = require('./nghiep-vu/san-pham');
    const ids = [...new Set((p.kich_ban?.doan || []).map((d) => d.san_pham_id).filter(Boolean))];
    const ds = ids.map((id) => { try { return sp.laySanPham(id); } catch { return null; } }).filter((s) => s && s.trang_thai === 'dang_ban');
    const shop = caiDat.tenShop();
    return {
      tieu_de: `${shop} — ${ds.length} món hôm nay`.slice(0, 255),
      mo_ta: [`Bình luận theo mẫu: chốt ${sp.cachChotChung(ds)}. Shop nhắn Messenger xác nhận.`, ...ds.slice(0, 40).map((s) => `Số ${s.so} · ${s.ten} · ${sp.hienGia(s)}`)].join('\n').slice(0, 5000),
    };
  }

  /** Chờ có thể hủy (Kết thúc giữa lúc đếm ngược). */
  cho(ms) {
    return new Promise((ok) => {
      const t = setTimeout(() => { this.huyCho = null; ok(!this.huy); }, ms);
      t.unref?.();
      this.huyCho = () => { clearTimeout(t); this.huyCho = null; ok(false); };
    });
  }

  /** OBS báo đang phát (StreamStateChanged / GetStreamStatus) trong `ms`. */
  async choPhat(ms) {
    const het = Date.now() + ms;
    while (Date.now() < het) {
      if (this.obs.trangThai().dang_phat) return true;
      try { if ((await this.obs.trangThaiPhat()).outputActive) return true; } catch { /* hỏi lại */ }
      await new Promise((ok) => { const t = setTimeout(ok, 250); t.unref?.(); });
    }
    return false;
  }

  async chayLen(p, cachChon) {
    const dv = this.layDv();
    const pl = dv.phongLive;
    const dienTap = p.dien_tap !== false;
    let cach = dienTap ? null : cachChon || 'b';
    const demMs = (this.tg.dem ?? soGiay(caiDatObs().dem_nguoc_giay, 60)) * 1000;
    this.liveTao = null;
    this.daBatPhat = false;
    pl?.giuChoLenSong(p.id); // R5: quét không tự gắn trong lúc đếm ngược
    this.manHinh.khoaHinh = 'sap_bat_dau'; // máy / Mai không đổi hình trong lúc chờ
    this.datLs({ trang_thai: 'dang_noi', cach, dien_tap: dienTap, loi: null });
    // TV2: phiên của lịch ngày đã đăng lên Page → dùng đúng buổi đã hẹn (khách bấm "Nhắc tôi" được báo), không tạo buổi mới.
    const hen = dienTap ? null : require('./nghiep-vu/lich-ngay').henCuaPhien(p.id);
    if (hen) cach = 'a';
    if (cach === 'a' && !hen) {
      const fb = dv.layKetNoi(p);
      // Page đang có live sẵn (người tự mở trong Live Producer) → không tạo thêm: đi đường quét như cũ.
      const dang = await fb.timLiveDangPhat().catch(() => []);
      if (dang.length) { cach = 'b'; this.datLs({ cach, ghi_chu: 'Page đang có buổi live — MOZA dùng buổi đó, không tạo thêm.' }); }
    }
    if (cach === 'a' && hen) {
      this.datLs({ trang_thai: 'dang_tao_live', ghi_chu: 'Dùng buổi live đã hẹn trên Page.' });
      const fb = dv.layKetNoi(p);
      // R7 cờ tuLich: lỗi giữa chừng KHÔNG kết thúc buổi hẹn (khách đang chờ) — chỉ trả OBS như cũ và báo.
      this.liveTao = { id: hen.fb_live_id, page_id: null, fb, tuLich: true };
      const r = await fb.docLive(hen.fb_live_id);
      let url = String(r.secure_stream_url || '');
      r.secure_stream_url = null;
      const i = url.indexOf('/rtmp/');
      if (i < 0) { url = ''; throw Object.assign(new Error('Facebook không trả địa chỉ phát của buổi đã hẹn (buổi có thể đã bị hủy trên Page).'), { ma: 'FB_LOI' }); }
      this.datLs({ trang_thai: 'dang_noi' });
      try { await this.obs.datDiaChiPhat(url.slice(0, i + 6), url.slice(i + 6)); } finally { url = ''; }
    } else if (cach === 'a') {
      this.datLs({ trang_thai: 'dang_tao_live' });
      const fb = dv.layKetNoi(p);
      const { pageId } = await this.chonCach(p).catch(() => ({ pageId: null }));
      let tao;
      try {
        tao = await fb.taoLive({ page_id: pageId || undefined, ...this.tieuDe(p) });
      } catch (e) {
        const nho = /follower|eligib/i.test(e.message || '');
        throw Object.assign(new Error(nho ? 'Page chưa đủ điều kiện lên live bằng phần mềm (Meta cần từ 100 người theo dõi). Dùng khóa luồng trong OBS (Cài đặt → OBS → Cách lên sóng: B).'
          : e.ma === 'FB_THIEU_QUYEN' ? 'Thiếu quyền tạo live (pages_manage_posts). Dùng khóa luồng trong OBS (Cài đặt → OBS → Cách lên sóng: B) hoặc thêm quyền ở Cài đặt → Facebook.'
            : `Facebook chưa tạo được buổi live: ${e.message}`), { ma: nho ? 'FB_PAGE_CHUA_DU_DIEU_KIEN' : e.ma || 'FB_LOI', goiYB: true });
      }
      this.liveTao = { id: tao.id, page_id: tao.page_id || pageId || null, fb };
      let url = String(tao.secure_stream_url || '');
      tao.secure_stream_url = null;
      const i = url.indexOf('/rtmp/');
      if (i < 0) { url = ''; throw Object.assign(new Error('Facebook không trả địa chỉ phát.'), { ma: 'FB_LOI' }); }
      this.datLs({ trang_thai: 'dang_noi' });
      try { await this.obs.datDiaChiPhat(url.slice(0, i + 6), url.slice(i + 6)); } finally { url = ''; }
    }
    // L1: cảnh Sắp bắt đầu + đồng hồ — OBS đã phát cảnh này (khách vào thấy đồng hồ), live CHƯA gắn (R5).
    const den = new Date(this.gio() + demMs).toISOString();
    try { this.manHinh.chieu({ mau: 'sap_bat_dau', den }, { boi: 'he_thong' }); } catch { /* không dựng được: vẫn lên */ }
    await this.manHinh.chuyenCanh('sap_bat_dau', { boi: 'he_thong' });
    if (!dienTap) {
      const r = await this.obs.batDauPhat(); // OBS đã phát sẵn (người tự bấm) → không gọi StartStream lần hai
      this.daBatPhat = !r.da_phat;
      if (!(await this.choPhat(this.tg.choPhatMs))) throw Object.assign(new Error('OBS chưa phát được (quá 20 giây). Kiểm mạng, dịch vụ phát trong OBS.'), { ma: 'OBS_KHONG_PHAT' });
    }
    this.datLs({ trang_thai: 'dem_nguoc', den });
    if (!(await this.cho(demMs))) return; // Kết thúc / hủy giữa chừng — chayKetThuc lo phần còn lại
    // Hết đếm ngược → gắn phiên với live (đi qua gan() sẵn có) → live.bat_dau.
    this.manHinh.khoaHinh = null; // trước khi gắn: live.bat_dau cho đoạn đầu chiếu món / đổi cảnh như thường
    if (dienTap) {
      const fbGia = dv.fbGia;
      const l = fbGia.live || fbGia.batDauLive(this.tieuDe(p).tieu_de);
      pl.ganLiveMoza(p.id, l);
    } else if (cach === 'a') {
      if (this.liveTao?.tuLich) await this.liveTao.fb.phatLiveHen(this.liveTao.id); // buổi hẹn → LIVE_NOW (OBS đã phát tới địa chỉ của buổi)
      const ds = await this.liveTao.fb.timLiveDangPhat().catch(() => []);
      const l = ds.find((x) => x.id === this.liveTao.id) || { id: this.liveTao.id, page_id: this.liveTao.page_id, bat_dau: new Date().toISOString() };
      pl.ganLiveMoza(p.id, l);
    } else {
      pl.giuChoLenSong(null);
      await pl.quet().catch(() => {}); // cách B: Facebook liệt kê live → gắn như cũ (nếu Facebook đòi bấm "Phát trực tiếp" trong Live Producer, bấm ở đó)
      if (require('./nghiep-vu/live').layPhien(p.id).trang_thai === 'cho_live') {
        this.datLs({ ghi_chu: 'OBS đang phát — chờ Facebook hiện buổi live. Nếu Live Producer đòi bấm "Phát trực tiếp" thì bấm ở đó.' });
      }
    }
    await this.manHinh.chuyenCanh('phong', { boi: 'he_thong' });
    this.datLs({ trang_thai: 'tren_song', den: null });
  }

  /** Lên sóng hỏng: không để live treo (end_live_video), trả cài đặt phát cũ, dừng OBS nếu MOZA bấm phát. Lỗi đã che khóa. */
  async hongLen(e) {
    const chu = cheKhoa(e?.message || 'Lên sóng lỗi.');
    console.error(`  [lên sóng] ${chu}`);
    const dv = (() => { try { return this.layDv(); } catch { return null; } })();
    if (this.liveTao && !this.liveTao.tuLich) { try { await this.liveTao.fb.ketThucLive(this.liveTao.id); } catch (x) { console.error(`  [lên sóng] kết thúc live vừa tạo lỗi: ${cheKhoa(x.message)}`); } }
    if (this.daBatPhat) { try { await this.obs.dungPhat(); } catch { /* OBS mất */ } }
    try { await this.obs.traDiaChiPhatCu?.(); } catch { /* trả khi được */ }
    this.liveTao = null;
    this.daBatPhat = false;
    dv?.phongLive?.giuChoLenSong(null);
    this.manHinh.khoaHinh = null;
    this.datLs({ trang_thai: 'loi', loi: chu, ghi_chu: e?.goiYB ? 'Gợi ý: chọn cách B — dán khóa luồng trong OBS (Cài đặt → OBS).' : null, den: null });
  }

  /**
   * Kết thúc (giữ nút 2 giây — không hộp thoại): mẫu cam_on_buoi + cảnh Cảm ơn + Mai / Đội AI chào kết (đoạn kết) → 20 giây → StopStream →
   * cách A: end_live_video → trả cài đặt phát cũ → kết thúc phiên (đường cũ). Bấm khi còn đếm ngược = hủy Lên sóng (phiên vẫn chờ live).
   */
  ketThuc({ giu_ms: giu = 0 } = {}) {
    if (!(Number(giu) >= 2000)) throw new LoiNghiepVu('SONG_CHUA_XAC_NHAN', 'Giữ nút "Kết thúc" 2 giây để xác nhận.', 409);
    const p = this.phienMo();
    if (!p) throw new LoiNghiepVu('KHONG_CO_LIVE', 'Không có buổi nào đang mở.', 409);
    if (this.ls.trang_thai === 'dang_ket_thuc') return this.trangThai();
    this.huy = true;
    this.huyCho?.();
    this.xacNhan = null;
    const truoc = this.chay || Promise.resolve();
    this.chay = truoc.then(() => this.chayKetThuc(p)).catch((e) => this.hongLen(e));
    return this.trangThai();
  }

  async chayKetThuc(p0) {
    const dv = this.layDv();
    const live = require('./nghiep-vu/live');
    const p = live.layPhien(p0.id);
    const dienTap = p.dien_tap !== false;
    if (p.trang_thai === 'cho_live') {
      // Hủy giữa lúc đếm ngược: chưa gắn live → dừng OBS, kết thúc live vừa tạo, trả cài đặt; phiên vẫn chờ live.
      if (this.liveTao) { try { await this.liveTao.fb.ketThucLive(this.liveTao.id); } catch (e) { console.error(`  [kết thúc] ${cheKhoa(e.message)}`); } }
      if (!dienTap) { try { await this.obs.dungPhat(); } catch { /* OBS mất */ } }
      try { await this.obs.traDiaChiPhatCu?.(); } catch { /* bỏ */ }
      this.liveTao = null;
      dv.phongLive?.giuChoLenSong(null);
      this.manHinh.khoaHinh = null;
      this.datLs({ trang_thai: 'chua', den: null, ghi_chu: 'Đã hủy Lên sóng.' });
      return;
    }
    const camOnMs = (this.tg.cam_on ?? soGiay(caiDatObs().cam_on_giay, 20)) * 1000;
    this.datLs({ trang_thai: 'dang_ket_thuc', het_ket_thuc: new Date(this.gio() + camOnMs).toISOString() });
    // L14: mẫu Cảm ơn + cảnh Cảm ơn; máy / Mai không đổi hình nữa.
    try { this.manHinh.chieu({ mau: 'cam_on_buoi' }, { boi: 'he_thong' }); } catch { /* bỏ */ }
    this.manHinh.khoaHinh = 'cam_on';
    await this.manHinh.chuyenCanh('cam_on', { boi: 'he_thong' });
    // Mai / Đội AI chào kết: sang đoạn cuối nếu là đoạn chung (đoạn kết) và chưa ở đó.
    const cuoi = p.kich_ban.doan.length - 1;
    if (!p.kich_ban.doan[cuoi]?.san_pham_id && p.doan_hien_tai !== cuoi) {
      try { live.doiDoan(p.id, cuoi); this.phat('live.doan', { phien_id: p.id, doan: cuoi }); } catch { /* bỏ */ }
    }
    await this.cho(camOnMs).catch(() => {});
    if (!dienTap) {
      try { await this.obs.dungPhat(); } catch (e) { console.error(`  [kết thúc] dừng OBS lỗi: ${cheKhoa(e.message)}`); }
    }
    const liveId = live.layPhien(p.id).fb_live_video_id;
    if (this.liveTao && !dienTap) {
      try { await this.liveTao.fb.ketThucLive(this.liveTao.id); } catch (e) { console.error(`  [kết thúc] kết thúc live lỗi: ${cheKhoa(e.message)}`); }
    }
    try { await this.obs.traDiaChiPhatCu?.(); } catch (e) { console.error(`  [kết thúc] trả cài đặt phát lỗi: ${cheKhoa(e.message)}`); }
    if (dienTap && liveId) { try { dv.fbGia.ketThucLive(liveId); } catch { /* live giả đã tắt */ } }
    if (live.layPhien(p.id).trang_thai !== 'xong') { try { dv.phongLive.ketThuc(p.id, 'Người dẫn bấm Kết thúc'); } catch (e) { console.error(`  [kết thúc] ${e.message}`); } }
    this.liveTao = null;
    this.daBatPhat = false;
    this.manHinh.khoaHinh = null;
    this.datLs({ trang_thai: 'xong', het_ket_thuc: null });
  }

  /**
   * @param {{dienTap?:boolean, cach?:'a'|'b'|null, facebook?:object|null}} o
   *   facebook: kết quả kiểm Facebook cho cách A (`kiemFacebook`), null = không xét
   * @returns {Promise<{cho_phep:boolean, muc:Array<{ma, ten, ket:'dat'|'canh_bao'|'loi', chu}>}>}
   */
  async kiemTruocLive({ dienTap = false, cach = null, facebook = null } = {}) {
    const muc = [];
    const them = (ma, ten, ket, chu) => muc.push({ ma, ten, ket, chu });
    let ch = null;
    try {
      await this.obs.noi({ toiDaMs: 3000 });
      ch = await this.obs.kiemCauHinh();
      them('obs', 'OBS nối được', 'dat', `Đã nối OBS${this.obs.trangThai().phien_ban ? ` ${this.obs.trangThai().phien_ban}` : ''}.`);
    } catch (e) {
      const chu = cheKhoa(e.message || 'Không nối được OBS.');
      if (dienTap) them('obs', 'OBS nối được', 'canh_bao', `Buổi tập: OBS chưa nối — MOZA mô phỏng cảnh. ${chu}`);
      else them('obs', 'OBS nối được', 'loi', `${chu} Mở OBS; nếu OBS đang "Chế độ an toàn" thì mở lại bình thường.`);
    }
    if (ch) {
      const khung = caiDatObs().khung === 'ngang' ? 'ngang' : 'doc';
      const k = KHUNG[khung];
      const v = ch.video;
      if (!v) them('khung', 'Khung hình', 'canh_bao', 'Không đọc được cài đặt video của OBS.');
      else if (v.rong === k.rong && v.cao === k.cao && v.rong_ra === k.rong && v.cao_ra === k.cao) them('khung', 'Khung hình', 'dat', `${k.rong}×${k.cao} (${khung === 'doc' ? 'dọc' : 'ngang'}).`);
      else them('khung', 'Khung hình', 'loi', `OBS đang ${v.rong}×${v.cao} → ${v.rong_ra}×${v.cao_ra}, cần ${k.rong}×${k.cao}. Bấm "Tạo cảnh Moza" (đặt lại khung).`);
      const fps = v?.fps;
      if (!fps) them('fps', 'Khung hình / giây', 'canh_bao', 'Không đọc được. Cài đặt → Video → FPS 30.');
      else if (fps >= 25 && fps <= 30) them('fps', 'Khung hình / giây', fps === 30 ? 'dat' : 'canh_bao', fps === 30 ? '30.' : `${fps} — nên 30: Cài đặt → Video → FPS 30.`);
      else them('fps', 'Khung hình / giây', 'canh_bao', `${Math.round(fps)} — đổi: Cài đặt → Video → FPS 30.`);
      if (ch.che_do_dau_ra !== 'Simple') {
        them('bit', 'Tốc độ bit', 'canh_bao', 'OBS đang chế độ đầu ra "Nâng cao" — MOZA không đọc được. Tự kiểm: Cài đặt → Đầu ra → Tốc độ bit 4500.');
        them('khung_khoa', 'Khung khóa', 'canh_bao', 'Chế độ "Nâng cao": tự kiểm Cài đặt → Đầu ra → Khoảng khung khóa 2.');
      } else {
        const b = ch.toc_do_bit;
        if (!b) them('bit', 'Tốc độ bit', 'canh_bao', 'Không đọc được. Cài đặt → Đầu ra → Tốc độ bit 4500.');
        else if (b >= 4500 && b <= 6000) them('bit', 'Tốc độ bit', 'dat', `${b} kbps.`);
        else them('bit', 'Tốc độ bit', 'canh_bao', `${b} kbps — Facebook khuyên 4.500–6.000: Cài đặt → Đầu ra → Tốc độ bit 4500.`);
        them('khung_khoa', 'Khung khóa', 'dat', 'Chế độ "Đơn giản": OBS tự đặt 2 giây.');
      }
      const dv = ch.dich_vu;
      if (cach === 'a') them('dich_vu', 'Dịch vụ phát', 'dat', 'MOZA tự đặt địa chỉ phát một lần khi Lên sóng (không cần khóa).');
      else if (!dv?.kieu) them('dich_vu', 'Dịch vụ phát', 'canh_bao', 'Chưa đọc được dịch vụ phát của OBS. Cài đặt → Phát trực tiếp: chọn Facebook Live và dán khóa luồng.');
      else if (dv.kieu === 'rtmp_common' && /facebook/i.test(dv.ten || '') && khung === 'doc') {
        them('dich_vu', 'Dịch vụ phát', 'canh_bao', 'Dịch vụ "Facebook Live" có thể ép khung ngang 1920×1080: Cài đặt → Phát trực tiếp → tích "Bỏ qua khuyến nghị cài đặt của dịch vụ phát trực tiếp".');
      } else them('dich_vu', 'Dịch vụ phát', 'dat', `${dv.ten || dv.kieu}.`);
      if (ch.canh_thieu?.length) them('canh', 'Cảnh Moza', 'canh_bao', `OBS chưa có cảnh ${ch.canh_thieu.map((c) => `"${c}"`).join(', ')} — bấm "Tạo cảnh Moza" (Cài đặt → OBS).`);
      else if (ch.canh_thieu) them('canh', 'Cảnh Moza', 'dat', 'Đủ 6 cảnh Moza.');
      if (ch.camera.length) them('camera', 'Camera', 'dat', ch.camera.slice(0, 3).join(', '));
      else them('camera', 'Camera', dienTap ? 'canh_bao' : 'loi', 'Chưa có camera trong cảnh "Moza · Phòng live" — thêm camera vào cảnh đó trong OBS rồi bấm "Tạo cảnh Moza".');
      const mic = ch.micro;
      if (!mic.length) them('micro', 'Micro', 'canh_bao', 'OBS chưa có micro — thêm "Thu âm thanh đầu vào" (micro).');
      else if (mic.every((x) => x.tat_tieng)) them('micro', 'Micro', 'canh_bao', `Micro "${mic[0].ten}" đang tắt tiếng trong OBS — bật lại.`);
      else them('micro', 'Micro', 'dat', mic.filter((x) => !x.tat_tieng).map((x) => x.ten).join(', '));
    }
    if (facebook) them('facebook', 'Facebook', facebook.ket, facebook.chu);
    else if (dienTap) them('facebook', 'Facebook', 'dat', 'Buổi tập: không phát lên Facebook thật.');
    const chan = muc.some((x) => x.ket === 'loi' && ['obs', 'camera'].includes(x.ma));
    return { cho_phep: !chan, muc };
  }
}

module.exports = { SongObs, danhGia, giuMuc, LY_DO, HOI_PHUC_MS, VONG_MS };
