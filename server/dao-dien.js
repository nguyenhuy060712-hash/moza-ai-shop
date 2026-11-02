'use strict';

/**
 * Đạo diễn hình (HT1 — docs/16 mục 4.1, 4.4, 4.9, 4.14): quyết định LỚP CHỮ nào lên Thanh chữ, lúc nào. 0 đồng, không gọi AI,
 * chỉ dữ liệu thật. Không gọi OBS trực tiếp — chỉ phát `mhsp.*` (trang OBS chỉ nghe `mhsp.*`, ws.js).
 *
 *  - Thẻ thay phiên vùng Z2 (`mhsp.the`): Cách đặt hàng (F-147), Câu hỏi của khách (F-149), Hết hàng / thay thế (F-148).
 *    Hàng đợi theo ưu tiên: thẻ đứng tối thiểu 6 giây, tối đa 3 thẻ chờ, cùng loại trong 90 giây thì bỏ.
 *  - Phụ đề vùng Z5 (`mhsp.phu_de`, F-146): lời Mai canh theo tiếng đã phát (`phatDen`), lời Đội AI từng lượt có tên người nói.
 *  - Gom báo "vừa chốt" (F-150): `GomChot` — tối đa 2 thông báo / 10 giây, còn lại gộp "5 bạn vừa chốt".
 *  - Dừng mọi thứ / AI tắt → không phụ đề, không thẻ tự động (thẻ món, còn hàng vẫn hiện — dữ liệu thật).
 *
 * Phần quyết định là hàm / lớp thuần nhận `bayGio` (test bằng đồng hồ giả); lớp `DaoDien` chỉ nối sự kiện và hẹn giờ.
 */

const UU_TIEN = { binh_luan: 90, het_hang: 70, cach_dat: 60, tiep_theo: 40 };
const GIAY_THE = { binh_luan: 8, het_hang: 10, cach_dat: 10, tiep_theo: 10 };
const DUNG_TOI_THIEU_MS = 6000;
const TRUNG_LOAI_MS = 90 * 1000;
const CHO_TOI_DA = 3;
const CACH_DAT_SAU_BAT_DAU_MS = 20 * 1000;

const PHU_DE_MOI_MS = 250; // ≤ 4 lần / giây
const PHU_DE_XONG_MS = 2500; // không có chữ mới 2,5 giây → xong
const PHU_DE_DONG = 42;
const KY_TU_GIAY_DOI = 14; // Đội AI: không có mốc tiếng từng lượt → ước theo độ dài chữ

const GOM_CHOT_MS = 10 * 1000;
const GOM_CHOT_TOI_DA = 2;

// HT2 (F-151, docs/16 4.9): thứ tự thắng — người dẫn (khóa 20 giây, ở man-hinh-san-pham) > nguy cấp > kịch bản > luật > Mai.
const UU = { nguy_cap: 80, kich_ban: 60, luat: 40, mai: 20 };
const GIU_TAY_MS = 20 * 1000;
const CANH_VE = ['ca_hai', 'phong']; // luồng yếu: máy vẫn được đưa về cảnh chính, không được đưa đi chỗ khác
const cfgDaoDien = () => ({ doi_canh_toi_thieu_giay: 8, doi_noi_dung_toi_thieu_giay: 6, video_tu_chieu_sau_giay: 25, can_canh_giay: 12, im_lang_binh_chon_giay: 90,
  ...(require('./cau-hinh/mac-dinh.json').dao_dien || {}) });

/** L6: bình luận hỏi màu của món đang nói. @returns {{mau:string|null}|null}  mau: màu cụ thể khách hỏi (đúng tên phân loại) */
function hoiMau(noiDung, dsMau = []) {
  const tk = require('./nghiep-vu/tu-khoa');
  const g = ` ${tk.gon(noiDung)} `;
  if (/ (chot|lay|dat|mua|ib|inbox) /.test(g)) return null; // bình luận chốt / hỏi mua không phải hỏi xem màu
  const hoi = / (con|co|xem|nhin|the nao|ra sao|khong|ko|hong|hem|k|dep) /.test(g) || String(noiDung).includes('?');
  for (const m of [...dsMau].sort((a, b) => b.length - a.length)) {
    const k = tk.gon(m);
    if (k && hoi && g.includes(` mau ${k} `)) return { mau: m };
  }
  if (/ (mau gi|may mau|mau nao|bao nhieu mau|nhung mau|co mau|con mau|mau khac) /.test(g)) return { mau: null };
  return null;
}

/**
 * Dòng "Hình:" của một đoạn → lệnh màn hình, đọc bằng `docLenh` sẵn có (cùng ngữ pháp người dẫn nói — R4). "(sau N giây)" đã cắt trước.
 * @returns {{sau_giay:number, cau:string, lenh:object}[]}  bỏ dòng không hiểu được
 */
function docHinhDoan(loiNhac, soMon = null) {
  const { docLenh } = require('./man-hinh-san-pham');
  return require('./nghiep-vu/kich-ban').tachHinh(loiNhac).hinh
    .map((h) => ({ ...h, lenh: docLenh(`chiếu ${h.cau}`, { soDangNoi: soMon }) }))
    .filter((h) => h.lenh && (h.lenh.chieu || h.lenh.canh));
}

/** L7: bình luận hỏi chất liệu / dày mỏng / co giãn. */
function hoiChatLieu(noiDung) {
  const g = ` ${require('./nghiep-vu/tu-khoa').gon(noiDung)} `;
  return / (chat lieu|vai gi|vai the nao|vai ra sao|chat vai|vai co|loai vai|day khong|mong khong|day hay mong|co day|co mong|co gian|co dan|gian khong|nong khong|thoang khong|xu khong|nhan khong) /.test(g);
}

/** Bỏ nhãn tiếng `[..]` và dòng "Hình…:" (lời dặn hình của kịch bản — F-152) trước khi lên hình. */
function locChuLenHinh(chu) {
  return String(chu || '')
    .split('\n').filter((d) => !/^\s*h[iì]nh[^:\n]{0,30}:/i.test(d)).join(' ')
    .replace(/\[[^\]\n]{1,24}\]\s*/g, '')
    .replace(/\s+/g, ' ').trim();
}

/**
 * Hai dòng cuối (≤ 42 ký tự / dòng, cắt theo từ) của câu cuối đang nói — phụ đề kiểu trực tiếp.
 * @returns {string}  hai dòng nối bằng "\n"
 */
function haiDongCuoi(chu, rong = PHU_DE_DONG) {
  const sach = locChuLenHinh(chu);
  if (!sach) return '';
  // Câu cuối: sau dấu kết câu gần nhất (trừ khi câu cuối còn quá ngắn — giữ cả câu trước cho đủ nghĩa).
  const cau = sach.split(/(?<=[.!?…])\s+/).filter(Boolean);
  let lay = cau.at(-1) || '';
  if (lay.length < 12 && cau.length > 1) lay = `${cau.at(-2)} ${lay}`;
  const tu = lay.split(' ');
  const dong = [];
  let hien = '';
  for (const w of tu) {
    const thu = hien ? `${hien} ${w}` : w;
    if (thu.length > rong && hien) { dong.push(hien); hien = w; } else hien = thu;
  }
  if (hien) dong.push(hien);
  return dong.slice(-2).map((d) => (d.length > rong ? `${d.slice(0, rong - 1)}…` : d)).join('\n');
}

/**
 * Hàng thẻ Z2 — thuần, đồng hồ truyền vào.
 * them() → { hien } khi thẻ lên ngay, { xep } khi chờ, { bo } khi bỏ. buoc() gọi đều đặn → { hien } / { an } / null.
 */
class HangThe {
  constructor() {
    this.dang = null;
    this.cho = [];
    this.lanCuoi = new Map();
  }

  static khoa(t) {
    if (t.loai === 'binh_luan') return `binh_luan|${t.binh_luan_id || t.noi_dung}`;
    if (t.loai === 'het_hang') return `het_hang|${t.so}`;
    return t.loai;
  }

  /** @param {{dung?:boolean}} [o]  dung: khung ảnh Z3 đang hiện (#171, tối đa 3 lớp) → thẻ chỉ vào hàng chờ */
  them(t, bayGio, { dung = false } = {}) {
    const k = HangThe.khoa(t);
    if (this.dang && bayGio >= this.dang.het) this.dang = null; // thẻ cũ đã hết giờ (vòng chưa kịp chạy)
    if (bayGio - (this.lanCuoi.get(k) ?? -Infinity) < TRUNG_LOAI_MS) return { bo: 'trung' };
    if (t.loai === 'binh_luan') {
      // Bình luận khác nhau có thể liền nhau; nhưng không quá một thẻ bình luận đang chờ cùng lúc (khách mới nhất thay).
      this.cho = this.cho.filter((x) => x.loai !== 'binh_luan');
    } else if (this.dang?.loai === t.loai || this.cho.some((x) => x.loai === t.loai)) return { bo: 'trung' };
    this.lanCuoi.set(k, bayGio);
    const the = { ...t, uu_tien: UU_TIEN[t.loai] ?? 10, giay: t.giay || GIAY_THE[t.loai] || 8 };
    if (!dung && (!this.dang || bayGio - this.dang.luc >= DUNG_TOI_THIEU_MS)) return { hien: this.datDang(the, bayGio) };
    this.cho.push(the);
    this.cho.sort((a, b) => b.uu_tien - a.uu_tien);
    if (this.cho.length > CHO_TOI_DA) this.cho.pop(); // bỏ thẻ ưu tiên thấp nhất
    return { xep: true };
  }

  datDang(the, bayGio) {
    this.dang = { ...the, luc: bayGio, het: bayGio + the.giay * 1000 };
    return this.dang;
  }

  buoc(bayGio, { dung = false } = {}) {
    if (!this.dang) return !dung && this.cho.length ? { hien: this.datDang(this.cho.shift(), bayGio) } : null;
    if (!dung && this.cho.length && bayGio - this.dang.luc >= DUNG_TOI_THIEU_MS) return { hien: this.datDang(this.cho.shift(), bayGio) };
    if (bayGio >= this.dang.het) { const cu = this.dang; this.dang = null; return { an: cu.loai }; }
    return null;
  }

  an(loai) {
    this.cho = this.cho.filter((x) => x.loai !== loai);
    if (this.dang?.loai !== loai) return false;
    this.dang = null;
    return true;
  }

  xoa() { this.dang = null; this.cho = []; }
}

/**
 * Gom báo chốt (F-150): trong 10 giây tối đa 2 thông báo; phần dư gộp thành một "N bạn vừa chốt <món>" khi cửa sổ trống.
 */
class GomChot {
  constructor() { this.daBao = []; this.cho = []; }

  them(c, bayGio) {
    this.daBao = this.daBao.filter((t) => bayGio - t < GOM_CHOT_MS);
    if (this.daBao.length < GOM_CHOT_TOI_DA && !this.cho.length) { this.daBao.push(bayGio); return c; }
    this.cho.push(c);
    return null;
  }

  buoc(bayGio) {
    this.daBao = this.daBao.filter((t) => bayGio - t < GOM_CHOT_MS);
    if (!this.cho.length || this.daBao.length >= GOM_CHOT_TOI_DA) return null;
    const ds = this.cho;
    this.cho = [];
    this.daBao.push(bayGio);
    if (ds.length === 1) return ds[0];
    const so = [...new Set(ds.map((c) => String(c.mon || '').match(/\d+/)?.[0]).filter(Boolean))];
    return { gom: ds.length, ten: null, mon: so.length === 1 ? `số ${so[0]}` : '', luc: ds.at(-1).luc };
  }
}

/** Nội dung thẻ "Cách đặt hàng" (F-147, Y8): 3 bước, ví dụ từ `viDuChot` / `live.nhac_cach_chot`. */
function theCachDat(viDu) {
  if (!viDu) return null;
  // #171 (HT3): 2 bước cho người xem điện thoại đọc kịp trong 8–10 giây (bỏ bước "nhận hàng").
  return {
    loai: 'cach_dat',
    tieu_de: 'Cách đặt hàng',
    dong: [
      { so: '1', chu: 'Bình luận', dam: viDu },
      { so: '2', chu: 'Shop nhắn Messenger xác nhận' },
    ],
  };
}

class DaoDien {
  /**
   * @param {object} o
   * @param {Function} o.phat
   * @param {object} [o.bus]
   * @param {Function} [o.layMieng]   → MiengCuaMai (đọc `m.phatDen` để canh phụ đề)
   * @param {Function} [o.gio]        đồng hồ (test)
   * @param {boolean} [o.henGio]      false: không tự chạy vòng (test gọi buoc)
   */
  constructor({ phat, bus = null, layMieng = () => null, gio = Date.now, henGio = true, manHinh = null }) {
    Object.assign(this, { phat, bus, layMieng, gio, manHinh });
    this.hang = new HangThe();
    this.pd = null; // phụ đề Mai: { chu, batDau, lucChu, daGui, xong }
    this.doi = null; // phụ đề Đội AI: { luot, i, den }
    this.songObs = null; // gắn ở dich-vu.js (L13: sức khỏe luồng)
    this.noiDungMay = { luc: -Infinity, uu: 0 }; // lần máy đổi nội dung màn hình sản phẩm gần nhất
    this.canhMay = -Infinity; // lần máy đổi cảnh OBS gần nhất
    this.henHinh = []; // hẹn "Hình (sau N giây)" / L3 của đoạn đang nói
    this.lucBinhLuan = -Infinity; // L11
    this.lucThuBinhChon = -Infinity;
    this.layBinhChon = () => require('./dich-vu').dichVu().binhChon;
    this.nghe = (type, d) => { try { this.khiCoSuKien(type, d || {}); } catch (e) { console.error(`  [đạo diễn] ${type}: ${e.message}`); } };
    bus?.on('su_kien', this.nghe);
    if (henGio) {
      this.vong = setInterval(() => this.buoc(), PHU_DE_MOI_MS);
      this.vong.unref?.();
    }
  }

  dong() {
    this.bus?.off('su_kien', this.nghe);
    clearInterval(this.vong);
    clearTimeout(this.henCachDat);
    this.huyHenHinh();
  }

  /* ---------------- cài đặt, trạng thái ---------------- */

  caiDatSong() {
    const c = require('./nghiep-vu/cai-dat').doc('obs', {}) || {};
    return { phu_de: c.phu_de !== false, binh_luan_len_song: c.binh_luan_len_song !== false };
  }

  /** Dừng mọi thứ / Dừng AI, hoặc phiên đang mở mà AI tắt → máy không tự đưa lớp chữ nào lên, không tự đổi hình (4.9). */
  biChan() {
    const caiDat = require('./nghiep-vu/cai-dat');
    if (caiDat.khanCap() || caiDat.dungAi().bat) return true;
    try { return require('./nghiep-vu/live').phienDangMo()?.che_do_ai === 'tat'; } catch { return false; }
  }

  /* ---------------- cổng nhịp đổi hình (F-151, 4.9) ---------------- */

  /** Máy được đổi nội dung màn hình sản phẩm? ≤ 1 lần / 6 giây, trừ ưu tiên cao hơn lần trước. */
  choNoiDung(uu, bayGio = this.gio()) {
    if (this.biChan()) return false;
    const n = this.noiDungMay;
    return bayGio - n.luc >= cfgDaoDien().doi_noi_dung_toi_thieu_giay * 1000 || uu > n.uu;
  }

  /** Máy được đổi cảnh OBS? ≤ 1 lần / 8 giây; luồng yếu (L13) chỉ được về cảnh chính. */
  choDoiCanh(canh, bayGio = this.gio()) {
    if (this.biChan()) return false;
    if (this.songObs && this.songObs.sucKhoe().muc !== 'xanh' && !CANH_VE.includes(canh)) return false;
    return bayGio - this.canhMay >= cfgDaoDien().doi_canh_toi_thieu_giay * 1000;
  }

  ghiDoiCanh(bayGio = this.gio()) { this.canhMay = bayGio; }

  /** Người dẫn vừa chọn tay (20 giây) → máy không đè. */
  nguoiVuaChon() { return !!this.manHinh && this.gio() - Math.max(this.manHinh.tayLuc ?? -Infinity, this.manHinh.tayCanhLuc ?? -Infinity) < GIU_TAY_MS; }

  /**
   * Máy đặt hình theo một lệnh đã hiểu (`docLenh`): chiếu nội dung và / hoặc đổi cảnh, qua cổng nhịp. Không đi qua `lamLenh`
   * (lamLenh là của người dẫn — đặt khóa 20 giây).
   * @param {{chieu?:object, canh?:string}} lenh
   * @param {{uu:number, lyDo?:string, boQuaNhip?:boolean}} o  boQuaNhip: đầu đoạn mới (người / Mai vừa đổi đoạn — không phải máy lật hình)
   * @returns {{lam?:string, bo?:string}}
   */
  datHinh(lenh, { uu = UU.luat, lyDo = '', boQuaNhip = false } = {}) {
    const mh = this.manHinh;
    if (!mh || !lenh) return { bo: 'khong_co' };
    if (this.biChan()) return { bo: 'chan' };
    if (this.nguoiVuaChon()) return { bo: 'nguoi' };
    const bayGio = this.gio();
    if (lenh.chieu) {
      if (!boQuaNhip && !this.choNoiDung(uu, bayGio)) return { bo: 'nhip' };
      let kq;
      try { kq = mh.chieu(lenh.chieu, { boi: 'tu_dong', lyDo }); } catch { return { bo: 'khong_chieu_duoc' }; }
      if (kq?.bo_qua) return { bo: 'nguoi' };
      this.noiDungMay = { luc: bayGio, uu };
      return { lam: 'chieu' };
    }
    if (lenh.canh) {
      if (mh.cheDo() !== 'tu_chuyen') { mh.goiY(lenh.canh, lyDo); return { lam: 'goi_y' }; } // chế độ gợi ý: không tự đổi cảnh OBS (#90)
      if (!this.choDoiCanh(lenh.canh, bayGio)) return { bo: 'nhip' };
      mh.chuyenCanh(lenh.canh, { boi: 'ai' }).catch(() => {});
      return { lam: 'canh' };
    }
    return { bo: 'khong_co' };
  }

  /* ---------------- luật theo đoạn (L2, L3 — F-152) ---------------- */

  huyHenHinh() { for (const t of this.henHinh) clearTimeout(t); this.henHinh = []; }

  hen(ms, fn) {
    const t = setTimeout(() => { this.henHinh = this.henHinh.filter((x) => x !== t); fn(); }, ms);
    t.unref?.();
    this.henHinh.push(t);
  }

  /**
   * Đoạn mới bắt đầu (gọi từ ManHinhSanPham thay cho chiếu "giới thiệu" tự động). Đoạn có dòng "Hình:" → chiếu đúng hình đó (L2, kịch bản),
   * hẹn "Hình (sau N giây)"; không có → giới thiệu món như cũ (L3) và 25 giây sau chiếu video mặc thử (một lần mỗi đoạn).
   * @returns {boolean} true nếu đoạn có dòng Hình hiểu được (không chiếu "giới thiệu")
   */
  khiDoiDoan(p) {
    this.huyHenHinh();
    const doan = p?.kich_ban?.doan?.[p.doan_hien_tai];
    if (!doan) return false;
    const khoaDoan = `${p.id}|${p.doan_hien_tai}`;
    const vanDoan = () => { try { const q = require('./nghiep-vu/live').phienDangMo(); return q && `${q.id}|${q.doan_hien_tai}` === khoaDoan; } catch { return false; } };
    let so = null;
    try { so = doan.san_pham_id ? require('./nghiep-vu/san-pham').laySanPham(doan.san_pham_id).so : null; } catch { so = null; }
    const ds = docHinhDoan(doan.loi_nhac, so);
    if (ds.length) {
      for (const h of ds) {
        const lam = () => {
          if (!vanDoan()) return;
          const kq = this.datHinh(h.lenh, { uu: UU.kich_ban, lyDo: `Kịch bản: ${h.cau}`, boQuaNhip: h.sau_giay === 0 });
          // Vướng nhịp đổi cảnh: thử lại một lần khi hết nhịp.
          if (kq.bo === 'nhip' && !h.thuLai) { h.thuLai = true; this.hen(cfgDaoDien().doi_canh_toi_thieu_giay * 1000, lam); }
        };
        if (h.sau_giay > 0) this.hen(h.sau_giay * 1000, lam); else lam();
      }
      return true;
    }
    if (!so) return false;
    // L3: món có video "mặc thử" → 25 giây sau chiếu một lần (người / Mai đã đổi hình thì nhịp và khóa 20 giây tự chặn).
    let coVideo = false;
    try { coVideo = (require('./nghiep-vu/san-pham').laySanPham(doan.san_pham_id).video || []).some((v) => v.loai === 'mac_thu'); } catch { coVideo = false; }
    if (coVideo) {
      this.hen(cfgDaoDien().video_tu_chieu_sau_giay * 1000, () => {
        if (vanDoan()) this.datHinh({ chieu: { mau: 'video', so, loai: 'mac_thu' }, canh: 'san_pham' }, { uu: UU.luat, lyDo: 'Món có video mặc thử' });
      });
    }
    return false;
  }

  /* ---------------- luật theo bình luận (L6, L7) và im lặng (L11) ---------------- */

  /** Bình luận hỏi màu / chất liệu của món ĐANG giới thiệu → hình đúng câu hỏi. Hỏi món khác: để Director / Mai như cũ. */
  khiBinhLuan(d) {
    const bl = d?.binh_luan;
    if (!bl || (bl.nhan || []).includes('cua_page')) return null;
    this.lucBinhLuan = this.gio();
    let p = null;
    try { p = require('./nghiep-vu/live').phienDangMo(); } catch { p = null; }
    const doan = p?.kich_ban?.doan?.[p.doan_hien_tai];
    if (!p || p.trang_thai !== 'dang_live' || !doan?.san_pham_id) return null;
    const sp = require('./nghiep-vu/san-pham');
    let s;
    try { s = sp.laySanPham(doan.san_pham_id); } catch { return null; }
    const ten = String(bl.noi_dung || '');
    const so = s.so;
    // Câu nhắc món khác ("áo 15 màu gì") → không phải món đang nói.
    const soKhac = ` ${require('./nghiep-vu/tu-khoa').gon(ten)} `.match(/ (?:ao|quan|vay|dam|so|sp|mon) (\d{1,4}) /)?.[1];
    if (soKhac && Number(soKhac) !== so) return null;
    const dsMau = [...new Set(sp.phanLoaiCua(s.id).filter((x) => !x.bo).map((x) => x.gt1).filter((x) => x && !/^mac dinh$/i.test(require('./nghiep-vu/chung').boDau(x))))];
    const hm = hoiMau(ten, dsMau);
    if (hm) {
      const lenh = hm.mau ? { chieu: { mau: 'anh', so, mau_sac: hm.mau }, canh: 'san_pham' }
        : { chieu: { mau: dsMau.length > 1 ? 'trinh_chieu' : 'anh', so }, canh: 'san_pham' };
      return this.datHinh(lenh, { uu: UU.luat, lyDo: hm.mau ? `Khách hỏi màu ${hm.mau}` : 'Khách hỏi có màu gì' });
    }
    if (hoiChatLieu(ten)) {
      const coVideo = (s.video || []).some((v) => v.loai === 'can_chat_lieu');
      return this.datHinh({ chieu: coVideo ? { mau: 'video', so, loai: 'can_chat_lieu' } : { mau: 'chi_tiet', so }, canh: 'san_pham' }, { uu: UU.luat, lyDo: 'Khách hỏi chất liệu' });
    }
    return null;
  }

  /** L11: 90 giây không bình luận nào lúc AI dẫn → bình chọn màu món đang nói (giới hạn ≤ 2 / buổi của binh-chon.js). */
  buocImLang(bayGio) {
    const c = cfgDaoDien();
    if (bayGio - this.lucBinhLuan < c.im_lang_binh_chon_giay * 1000 || bayGio - this.lucThuBinhChon < c.im_lang_binh_chon_giay * 1000) return null;
    let p = null;
    try { p = require('./nghiep-vu/live').phienDangMo(); } catch { p = null; }
    if (!p || p.trang_thai !== 'dang_live' || this.biChan() || this.manHinh?.cheDo() !== 'tu_chuyen') return null;
    this.lucThuBinhChon = bayGio;
    const doan = p.kich_ban.doan[p.doan_hien_tai];
    if (!doan?.san_pham_id) return null;
    const sp = require('./nghiep-vu/san-pham');
    const mau = [...new Set(sp.phanLoaiCua(doan.san_pham_id).filter((x) => !x.bo).map((x) => x.gt1))].slice(0, 2);
    if (mau.length < 2) return null;
    try { return this.layBinhChon()?.mo({ mau }) || null; } catch { return null; } // đủ 2 lần / đang có bình chọn → thôi
  }

  /* ---------------- thẻ Z2 ---------------- */

  /** Đưa một thẻ vào hàng. @returns {object} kết quả của HangThe.them */
  dua(the) {
    if (this.biChan()) return { bo: 'chan' };
    const kq = this.hang.them(the, this.gio(), { dung: this.z3Dang() });
    if (kq.hien) this.phat('mhsp.the', kq.hien);
    return kq;
  }

  /** Người dẫn bấm "Ẩn" trên thẻ đang hiện. */
  anThe(loai) {
    this.hang.an(loai);
    this.phat('mhsp.an_the', { loai });
    return { ok: true };
  }

  theDangHien() { return this.hang.dang; }

  /** #171: khung ảnh Z3 (cảnh Cả hai) đang lên sóng → thẻ Z2 chờ (tối đa 3 lớp: camera + thẻ món + một lớp thay phiên). */
  z3Dang() { return this.manHinh?.canh?.hien === 'ca_hai'; }

  hienCachDat(viDu = null) {
    let vd = viDu;
    if (!vd) {
      try {
        const p = require('./nghiep-vu/live').phienDangMo();
        const doan = p?.kich_ban?.doan || [];
        const spId = doan[p.doan_hien_tai]?.san_pham_id || doan.find((d) => d.san_pham_id)?.san_pham_id;
        vd = require('./chot-don').viDuChot(spId)?.chu || null;
      } catch { vd = null; }
    }
    const the = theCachDat(vd);
    return the ? this.dua(the) : { bo: 'khong_vi_du' };
  }

  /** F-148: món đang nói vừa hết sạch → thẻ "Hết hàng" + tối đa 2 món thay (cùng danh mục, Đang bán, còn hàng, gần giá nhất). */
  hetHang(so) {
    const sp = require('./nghiep-vu/san-pham');
    const kho = require('./nghiep-vu/kho');
    let s;
    try { s = sp.layTheoSo(so); } catch { s = null; }
    if (!s) return { bo: 'khong_co' };
    const gia = Number(s.gia) || 0;
    const thay = sp.mucLucDangBan()
      .map((t) => { try { return sp.laySanPham(t.id); } catch { return null; } })
      .filter((x) => x && x.id !== s.id && x.trang_thai === 'dang_ban' && x.danh_muc === s.danh_muc && kho.conHang(x.id).some((p) => p.con_ban_duoc > 0))
      .sort((a, b) => Math.abs((Number(a.gia) || 0) - gia) - Math.abs((Number(b.gia) || 0) - gia))
      .slice(0, 2)
      .map((x) => ({ so: x.so, ten: x.ten, gia: sp.hienGia(x) }));
    return this.dua({ loai: 'het_hang', so: s.so, ten: s.ten, thay });
  }

  /**
   * F-149: bình luận khách lên sóng khi Mai / Đội AI / người dẫn BẮT ĐẦU trả lời nó (Y7). Chữ là bình luận gốc tra theo id,
   * lọc bằng mã — nghi thì không hiện.
   * @param {{binh_luan_id?:string, binhLuanIds?:string[]}} o
   */
  baoBinhLuanLenSong({ binh_luan_id = null, binhLuanIds = null } = {}) {
    if (!this.caiDatSong().binh_luan_len_song) return { bo: 'tat' };
    const id = binh_luan_id || (binhLuanIds || [])[0];
    if (!id) return { bo: 'khong_id' };
    const loc = require('./nghiep-vu/loc-len-song');
    const the = loc.theBinhLuan(id);
    if (!the) return { bo: 'loc' };
    const kq = this.dua(the);
    if (kq.hien || kq.xep) {
      try {
        const p = require('./nghiep-vu/live').phienDangMo();
        if (p) require('./nghiep-vu/nhat-ky-song').ghi({ phienId: p.id, loai: 'man_hinh', noiDung: `Bình luận lên sóng (mã ${id})` });
      } catch { /* không ghi được nhật ký: vẫn hiện */ }
    }
    return kq;
  }

  /* ---------------- phụ đề Z5 ---------------- */

  khiMaiNoi({ chu, moi }) {
    const bayGio = this.gio();
    if (moi || !this.pd || this.pd.xong) this.pd = { chu: '', batDau: bayGio, lucChu: bayGio, daGui: '', xong: false };
    this.pd.chu = String(chu || '');
    this.pd.lucChu = bayGio;
  }

  /** Phần chữ đã "nói ra loa": tỉ lệ thời gian tiếng đã phát (ký tự / giây ước từ độ dài chữ và `phatDen`). */
  chuDaPhat(bayGio) {
    const pd = this.pd;
    const phatDen = this.layMieng()?.m?.phatDen || 0;
    if (!phatDen || phatDen <= pd.batDau) return pd.chu; // không có số đo tiếng → hiện cả
    const tiLe = Math.min(1, Math.max(0, (bayGio - pd.batDau) / (phatDen - pd.batDau)));
    const n = Math.ceil(pd.chu.length * tiLe);
    const cat = pd.chu.slice(0, n);
    // Không cắt giữa từ.
    return n < pd.chu.length ? cat.replace(/\S*$/, '') : cat;
  }

  buocPhuDe(bayGio) {
    const tat = !this.caiDatSong().phu_de || this.biChan();
    if (this.pd && !this.pd.xong) {
      const phatDen = this.layMieng()?.m?.phatDen || 0;
      if (tat || (bayGio - this.pd.lucChu >= PHU_DE_XONG_MS && bayGio >= phatDen)) {
        this.pd.xong = true;
        if (this.pd.daGui) this.phat('mhsp.phu_de', { chu: '', ai: 'Mai', xong: true });
      } else {
        const chu = haiDongCuoi(this.chuDaPhat(bayGio));
        if (chu && chu !== this.pd.daGui) {
          this.pd.daGui = chu;
          this.phat('mhsp.phu_de', { chu, ai: 'Mai', xong: false });
        }
      }
    }
    const d = this.doi;
    if (d && bayGio >= d.den) {
      if (tat || d.i >= d.luot.length) {
        this.doi = null;
        this.phat('mhsp.phu_de', { chu: '', ai: '', xong: true });
      } else {
        const l = d.luot[d.i];
        d.i += 1;
        const chu = haiDongCuoi(l.loi);
        d.den = bayGio + Math.max(2, chu.length / KY_TU_GIAY_DOI) * 1000;
        if (chu) this.phat('mhsp.phu_de', { chu, ai: l.ai || 'Mai', xong: false });
      }
    }
  }

  khiDoiNoi({ luot }) {
    if (!luot?.length) {
      // Hết lượt phát: lượt cuối đứng hết thời gian ước rồi tắt.
      if (this.doi) this.doi.luot = this.doi.luot.slice(0, this.doi.i);
      return;
    }
    this.doi = { luot: luot.map((l) => ({ ai: l.ai, loi: locChuLenHinh(l.loi) })).filter((l) => l.loi), i: 0, den: 0 };
  }

  tatPhuDe() {
    const coHien = (this.pd && !this.pd.xong && this.pd.daGui) || this.doi;
    if (this.pd) this.pd.xong = true;
    this.doi = null;
    if (coHien) this.phat('mhsp.phu_de', { chu: '', ai: '', xong: true });
  }

  /* ---------------- vòng, sự kiện ---------------- */

  buoc(bayGio = this.gio()) {
    this.buocPhuDe(bayGio);
    if (this.manHinh) this.buocImLang(bayGio);
    const kq = this.hang.buoc(bayGio, { dung: this.z3Dang() });
    if (kq?.hien) this.phat('mhsp.the', kq.hien);
    else if (kq?.an) this.phat('mhsp.an_the', { loai: kq.an });
  }

  khiCoSuKien(type, d) {
    if (type === 'live.binh_luan') this.khiBinhLuan(d);
    if (type === 'live.bat_dau') {
      this.lucBinhLuan = this.gio();
      clearTimeout(this.henCachDat);
      this.henCachDat = setTimeout(() => this.hienCachDat(), CACH_DAT_SAU_BAT_DAU_MS);
      this.henCachDat.unref?.();
    } else if (type === 'live.ket_thuc') {
      clearTimeout(this.henCachDat);
      this.huyHenHinh();
      this.hang.xoa();
      this.phat('mhsp.an_the', { loai: '*' });
      this.tatPhuDe();
    } else if (type === 'live.nhac_cach_chot') this.hienCachDat(d.vi_du);
    else if (type === 'live.mai_noi') { if (this.caiDatSong().phu_de && !this.biChan()) this.khiMaiNoi(d); }
    else if (type === 'live.mai_ngat') { if (this.pd) this.pd.lucChu = -Infinity; }
    else if (type === 'live.doi_noi') { if (this.caiDatSong().phu_de && !this.biChan()) this.khiDoiNoi(d); else if (!d.luot?.length) this.tatPhuDe(); }
    else if (type === 'khan_cap' && d.bat) { this.tatPhuDe(); this.hang.xoa(); this.huyHenHinh(); this.phat('mhsp.an_the', { loai: '*' }); }
  }
}

/** Gọi từ miệng / Đội AI / Phòng AI lúc BẮT ĐẦU trả lời một bình luận (Y7). Dịch vụ chưa chạy (test lẻ) → bỏ qua. */
function baoBinhLuan(o) {
  try { return require('./dich-vu').dichVu()?.daoDien?.baoBinhLuanLenSong(o) || null; } catch { return null; }
}

module.exports = { baoBinhLuan, DaoDien, HangThe, GomChot, haiDongCuoi, locChuLenHinh, theCachDat, hoiMau, hoiChatLieu, docHinhDoan, UU, UU_TIEN, DUNG_TOI_THIEU_MS, TRUNG_LOAI_MS };
