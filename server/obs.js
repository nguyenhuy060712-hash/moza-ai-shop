'use strict';

/**
 * Nối OBS Studio (SPEC.md #90) qua obs-websocket v5 — có sẵn trong OBS từ bản 28, cổng mặc định 4455, có mật khẩu.
 * MOZA chỉ nói chuyện với OBS trên CHÍNH máy này (127.0.0.1). Việc làm được:
 *  - chuyển cảnh lên sóng (SetCurrentProgramScene), nghe khi người dùng tự đổi cảnh trong OBS (CurrentProgramSceneChanged);
 *  - "Tạo cảnh Moza": cảnh Phòng live / Sản phẩm / Cả hai + (HT2, F-154) Sắp bắt đầu / Cận / Cảm ơn, chuyển cảnh mờ dần 0,3 giây,
 *    bộ lọc tự hạ nhạc khi có tiếng nói; nguồn trình duyệt là Màn hình sản phẩm và Thanh chữ của MOZA;
 *  - (HT2, F-153, F-155) phát / dừng, đo sức khỏe luồng, đọc cấu hình để kiểm trước live, đặt địa chỉ phát một lần (cách A) rồi trả lại;
 *  - tự nối lại khi mất OBS: lùi dần 1 → 2 → 5 → 10 giây; chưa từng nối thì thử mỗi 15 giây (chỉ khi người dùng đã bật OBS).
 * Camera phòng live người dùng tự thêm vào cảnh "Moza · Phòng live" (chọn đúng thiết bị) — cảnh "Cả hai" dùng lại cảnh đó, cảnh "Cận"
 * thêm thẳng các nguồn camera đó rồi phóng to (chạy lại "Tạo cảnh Moza" sau khi đổi camera).
 * Giao thức: https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md (tra 26/9/2026, 28/10/2026).
 */

const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const WebSocket = require('ws');

const CANH = { phong: 'Moza · Phòng live', san_pham: 'Moza · Sản phẩm', ca_hai: 'Moza · Cả hai', sap_bat_dau: 'Moza · Sắp bắt đầu', can: 'Moza · Cận', cam_on: 'Moza · Cảm ơn' };
const NGUON = { man_hinh: 'Moza · Màn hình sản phẩm', thanh_chu: 'Moza · Thanh chữ', khung_anh: 'Moza · Khung ảnh' };
// #171: cỡ trang + chỗ đặt khung ảnh Z3 ở cảnh Cả hai (tỉ lệ 0,5 — trang gấp đôi cho nét).
const KHUNG_Z3 = { doc: { rong: 712, cao: 1268, x: 700, y: 380 }, ngang: { rong: 1160, cao: 652, x: 40, y: 100 } };
const DA_CO = 601; // ResourceAlreadyExists
// Khung hình buổi live (8/10/2026): live bán hàng trên Facebook phần lớn xem bằng điện thoại → mặc định dọc 9:16.
const KHUNG = { doc: { rong: 1080, cao: 1920 }, ngang: { rong: 1920, cao: 1080 } };
// eventSubscriptions: General (1<<0, OBS sắp tắt) | Scenes (1<<2) | Outputs (1<<6, StreamStateChanged).
const SU_KIEN = (1 << 0) | (1 << 2) | (1 << 6);
const BO_LOC_NHAC = 'Moza · Hạ nhạc';
const BO_LOC_NHAC_MAY = 'Moza · Hạ nhạc (tiếng máy)';
const PHONG_CAN = 1.6; // cảnh Cận: phóng camera 1,6× quanh giữa khung (#166 — không cần camera thứ hai)
// Nén có nguồn điều khiển (docs/16 4.8): nhạc tự hạ khi micro có tiếng. Một bộ lọc chỉ nhận MỘT nguồn điều khiển (tra 28/10/2026)
// → tiếng máy (Mai phát qua loa, OBS thu "Âm thanh máy tính") là bộ lọc thứ hai nối tiếp.
const NEN_NHAC = { ratio: 10, threshold: -35, attack_time: 10, release_time: 700, output_gain: 0 };
const LUI_NOI_LAI_MS = [1000, 2000, 5000, 10000];
const CHO_NOI_MS = 15000;

const bam = (s) => crypto.createHash('sha256').update(s).digest('base64');

/** Chuỗi xác thực obs-websocket v5: base64(sha256(base64(sha256(mật khẩu + salt)) + challenge)). */
function chuoiXacThuc(matKhau, salt, challenge) {
  return bam(bam(matKhau + salt) + challenge);
}

/** Che khóa luồng trong mọi chữ báo lỗi (docs/16 mục 6.2): khóa, và mọi đoạn trông như khóa sau "/rtmp/". */
function cheKhoa(chu, ...khoa) {
  let s = String(chu ?? '');
  for (const k of khoa) if (k && String(k).length >= 4) s = s.split(String(k)).join('***');
  return s.replace(/(rtmps?:\/\/[^\s'"]*\/rtmp\/)[^\s'"]+/gi, '$1***').replace(/(stream_key|streamkey|key)(["'=:\s]+)[A-Za-z0-9_\-?&=.]{8,}/gi, '$1$2***');
}

const laMoza = (ten) => Object.values(NGUON).includes(ten) || Object.values(CANH).includes(ten);

class KetNoiObs extends EventEmitter {
  /** Cài đặt phát cũ của shop (cách A đặt địa chỉ một lần): chỉ nằm trong bộ nhớ, trường riêng — không vào trangThai / JSON / nhật ký. */
  #dichVuCu = null;

  /**
   * @param {object} o
   * @param {() => {cong:number, mat_khau:string}} o.layCauHinh
   * @param {typeof WebSocket} [o.WS]  (test)
   * @param {() => boolean} [o.nenNoi]  có thì tự nối lại (người dùng đã bật OBS); không có (test) → không vòng nào
   */
  constructor({ layCauHinh, WS = WebSocket, nenNoi = null }) {
    super();
    Object.assign(this, { layCauHinh, WS, nenNoi });
    this.ws = null;
    this.st = { ket_noi: false, dang_noi: false, loi: null, canh: null, phien_ban: null, dang_phat: null };
    this.cho = new Map();
    this.dem = 0;
    this.lanLui = -1; // -1: chưa mất kết nối (thử mỗi 15 giây); ≥ 0: đang lùi dần
    this.tatHan = false;
    if (nenNoi) this.henNoiLai(CHO_NOI_MS);
  }

  trangThai() { return { ...this.st }; }

  /** Hẹn lần nối kế. Nối được thì thôi; mất kết nối thì lùi dần 1 → 2 → 5 → 10 giây. */
  henNoiLai(ms) {
    clearTimeout(this.henNoi);
    if (this.tatHan || !this.nenNoi) return;
    this.henNoi = setTimeout(() => {
      if (this.tatHan || this.st.ket_noi) return;
      if (!this.nenNoi()) { this.henNoiLai(CHO_NOI_MS); return; }
      this.noi().catch(() => {
        if (this.lanLui >= 0) this.lanLui = Math.min(this.lanLui + 1, LUI_NOI_LAI_MS.length - 1);
        this.henNoiLai(this.lanLui >= 0 ? LUI_NOI_LAI_MS[this.lanLui] : CHO_NOI_MS);
      });
    }, ms);
    this.henNoi.unref?.();
  }

  /** Nối (nếu chưa). Trả khi đã xác thực xong; lỗi thì ném LoiNghiepVu-dạng { ma, message }. */
  noi({ toiDaMs = 5000 } = {}) {
    if (this.st.ket_noi) return Promise.resolve(this.trangThai());
    if (this.dangNoi) return this.dangNoi;
    const { cong = 4455, mat_khau: matKhau = '' } = this.layCauHinh() || {};
    this.st.dang_noi = true;
    this.dangNoi = new Promise((ok, loi) => {
      const xong = (e) => {
        clearTimeout(hen);
        this.st.dang_noi = false;
        this.dangNoi = null;
        if (e) { this.st.loi = e.message; this.emit('thay_doi', this.trangThai()); loi(e); } else ok(this.trangThai());
      };
      const hen = setTimeout(() => { try { ws.terminate(); } catch { /* bỏ */ } xong(Object.assign(new Error('OBS không trả lời. Mở OBS, bật Công cụ → Cài đặt WebSocket Server.'), { ma: 'OBS_KHONG_TRA_LOI' })); }, toiDaMs);
      let ws;
      try { ws = new this.WS(`ws://127.0.0.1:${Number(cong) || 4455}`); } catch (e) { xong(Object.assign(new Error(e.message), { ma: 'OBS_LOI' })); return; }
      this.ws = ws;
      // OBS 30+ mở ở "Chế độ an toàn" thì tắt WebSocket — từ ngoài không phân biệt được với OBS chưa mở → câu báo nói cả hai.
      ws.on('error', (e) => { if (this.st.dang_noi) xong(Object.assign(new Error(`Không nối được OBS (${e.code || e.message}). OBS đã mở và bật WebSocket Server chưa? Nếu OBS vừa mở ở "Chế độ an toàn" thì đóng và mở lại bình thường.`), { ma: 'OBS_KHONG_NOI_DUOC' })); });
      ws.on('close', (ma) => {
        const dangNoi = this.st.dang_noi;
        const cuaToi = this.ws === ws || this.ws === null;
        if (this.ws === ws) this.ws = null;
        if (!cuaToi) return; // kết nối cũ đóng muộn sau khi đã nối lại
        this.st.ket_noi = false;
        for (const c of this.cho.values()) c.loi(Object.assign(new Error('OBS đã ngắt kết nối.'), { ma: 'OBS_NGAT' }));
        this.cho.clear();
        if (dangNoi) xong(Object.assign(new Error(ma === 4009 ? 'Sai mật khẩu WebSocket của OBS.' : 'OBS từ chối kết nối.'), { ma: ma === 4009 ? 'OBS_SAI_MAT_KHAU' : 'OBS_TU_CHOI' }));
        else {
          this.st.dang_phat = null; // không biết nữa cho tới khi nối lại
          this.emit('mat');
          this.emit('thay_doi', this.trangThai());
          if (!this.tatHan) { this.lanLui = 0; this.henNoiLai(LUI_NOI_LAI_MS[0]); }
        }
      });
      ws.on('message', (du) => {
        let m;
        try { m = JSON.parse(String(du)); } catch { return; }
        if (m.op === 0) {
          const d = { rpcVersion: 1, eventSubscriptions: SU_KIEN };
          if (m.d.authentication) d.authentication = chuoiXacThuc(matKhau, m.d.authentication.salt, m.d.authentication.challenge);
          this.st.phien_ban = m.d.obsStudioVersion || null;
          ws.send(JSON.stringify({ op: 1, d }));
        } else if (m.op === 2) {
          this.st.ket_noi = true;
          this.st.loi = null;
          this.lanLui = -1;
          clearTimeout(this.henNoi);
          this.yeuCau('GetCurrentProgramScene').then((r) => { this.st.canh = r.sceneName || r.currentProgramSceneName || null; this.emit('thay_doi', this.trangThai()); }).catch(() => {});
          this.yeuCau('GetStreamStatus').then((r) => { this.st.dang_phat = !!r.outputActive; this.emit('phat_doi', { outputActive: !!r.outputActive, outputState: 'KHI_NOI' }); }).catch(() => {});
          xong();
          this.emit('noi');
        } else if (m.op === 7) {
          const c = this.cho.get(m.d.requestId);
          if (!c) return;
          this.cho.delete(m.d.requestId);
          if (m.d.requestStatus?.result) c.ok(m.d.responseData || {});
          else c.loi(Object.assign(new Error(m.d.requestStatus?.comment || `OBS lỗi ${m.d.requestStatus?.code}`), { ma: 'OBS_LOI', code: m.d.requestStatus?.code }));
        } else if (m.op === 5 && m.d.eventType === 'CurrentProgramSceneChanged') {
          this.st.canh = m.d.eventData?.sceneName || null;
          this.emit('doi_canh', this.st.canh);
          this.emit('thay_doi', this.trangThai());
        } else if (m.op === 5 && m.d.eventType === 'StreamStateChanged') {
          const e = m.d.eventData || {};
          this.st.dang_phat = !!e.outputActive;
          this.emit('phat_doi', { outputActive: !!e.outputActive, outputState: e.outputState || null });
          this.emit('thay_doi', this.trangThai());
        } else if (m.op === 5 && m.d.eventType === 'ExitStarted') {
          this.emit('obs_tat');
        }
      });
    });
    return this.dangNoi;
  }

  yeuCau(requestType, requestData = {}, { toiDaMs = 5000 } = {}) {
    if (!this.ws || this.ws.readyState !== 1) return Promise.reject(Object.assign(new Error('Chưa nối OBS.'), { ma: 'OBS_CHUA_NOI' }));
    const requestId = `moza${++this.dem}`;
    return new Promise((ok, loi) => {
      const hen = setTimeout(() => { this.cho.delete(requestId); loi(Object.assign(new Error('OBS không trả lời lệnh.'), { ma: 'OBS_KHONG_TRA_LOI' })); }, toiDaMs);
      this.cho.set(requestId, { ok: (v) => { clearTimeout(hen); ok(v); }, loi: (e) => { clearTimeout(hen); loi(e); } });
      this.ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }

  async chuyenCanh(khoa) {
    const ten = CANH[khoa];
    if (!ten) throw Object.assign(new Error(`Cảnh lạ: ${khoa}`), { ma: 'OBS_LOI' });
    await this.noi();
    await this.yeuCau('SetCurrentProgramScene', { sceneName: ten });
    this.st.canh = ten;
    return ten;
  }

  /** Bỏ qua lỗi "đã có" (601) — tạo cảnh lần hai không hỏng gì. */
  async taoNeuChua(requestType, requestData) {
    try { return await this.yeuCau(requestType, requestData); } catch (e) { if (e.code === DA_CO) return null; throw e; }
  }

  /**
   * Tạo các cảnh Moza và 2 nguồn trình duyệt của MOZA. Chạy lại được (thứ đã có thì giữ, không nhân đôi).
   * @param {number} congMoza  cổng giao diện MOZA (5173)
   * @param {'doc'|'ngang'} [khung]
   * @param {{nguon_nhac?:string|null, nguon_noi?:string|null}} [amThanh]  F-154 (#167): nguồn nhạc + micro người nói
   */
  async taoCanhMoza(congMoza, khung = 'doc', amThanh = {}) {
    await this.noi();
    const k = KHUNG[khung] || KHUNG.doc;
    const canhBao = [];
    // Khung OBS theo khung đã chọn. OBS đang phát / ghi hình thì không cho đổi → báo rõ, không làm hỏng cảnh.
    try {
      await this.yeuCau('SetVideoSettings', { baseWidth: k.rong, baseHeight: k.cao, outputWidth: k.rong, outputHeight: k.cao });
    } catch (e) {
      const loi = new Error(`OBS chưa đổi được khung ${k.rong}×${k.cao} (${e.message}). Dừng phát / ghi hình trong OBS rồi bấm lại "Tạo cảnh Moza".`);
      loi.ma = 'OBS_KHONG_DOI_KHUNG';
      throw loi;
    }
    const goc = `http://127.0.0.1:${congMoza}`;
    for (const ten of Object.values(CANH)) await this.taoNeuChua('CreateScene', { sceneName: ten });
    const trinhDuyet = (url) => ({ url, width: k.rong, height: k.cao, fps: 30, reroute_audio: true, shutdown: false });
    // Màn hình sản phẩm: toàn khung ở cảnh Sản phẩm.
    await this.taoNeuChua('CreateInput', { sceneName: CANH.san_pham, inputName: NGUON.man_hinh, inputKind: 'browser_source', inputSettings: trinhDuyet(`${goc}/man-hinh-san-pham.html`), sceneItemEnabled: true });
    // Cả hai: cảnh Phòng live toàn khung + màn hình sản phẩm thu nhỏ góc phải trên.
    const dsMuc = async (canh) => (await this.yeuCau('GetSceneItemList', { sceneName: canh })).sceneItems || [];
    const coItem = async (canh, nguon) => (await dsMuc(canh)).find((x) => x.sourceName === nguon);
    const themNeuChua = async (canh, nguon) => (await coItem(canh, nguon)) || { sceneItemId: (await this.yeuCau('CreateSceneItem', { sceneName: canh, sourceName: nguon })).sceneItemId };
    // Cảnh Phòng live lồng trong Cả hai luôn đặt lại toàn khung (OBS thật 29/10/2026: biến đổi cũ còn sót làm camera tụt xuống, trên để trắng).
    const phongTrongCaHai = await themNeuChua(CANH.ca_hai, CANH.phong);
    await this.yeuCau('SetSceneItemTransform', { sceneName: CANH.ca_hai, sceneItemId: phongTrongCaHai.sceneItemId, sceneItemTransform: {
      positionX: 0, positionY: 0, scaleX: 1, scaleY: 1, rotation: 0, alignment: 5, boundsType: 'OBS_BOUNDS_NONE',
      cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 } });
    // Khung ảnh Z3 (#171, bản vẽ 11): trang riêng /khung-anh.html — CHỈ ảnh / video đang chiếu phủ kín, viền trắng bo góc, số + màu.
    // Không cắt góc Màn hình sản phẩm nữa (OBS thật 29/10: thấy chip chữ bị cắt, nền kem thừa). Bản Tạo cảnh cũ có Màn hình sản phẩm
    // trong Cả hai → gỡ ra (chạy lại không nhân đôi). Dọc: trang 712×1268 ở (700, 380) tỉ lệ 0,5 → 356×634, trên phụ đề (~1092) và
    // thẻ món (1228). Ngang "cột giữa": trang 1160×652 ở (40, 100) tỉ lệ 0,5 → 580×326, camera giữa, thẻ món / phụ đề cột phải.
    for (const cu of (await dsMuc(CANH.ca_hai)).filter((x) => x.sourceName === NGUON.man_hinh)) {
      await this.yeuCau('RemoveSceneItem', { sceneName: CANH.ca_hai, sceneItemId: cu.sceneItemId });
    }
    const kz3 = KHUNG_Z3[khung] || KHUNG_Z3.doc;
    await this.taoNeuChua('CreateInput', { sceneName: CANH.ca_hai, inputName: NGUON.khung_anh, inputKind: 'browser_source',
      inputSettings: { ...trinhDuyet(`${goc}/khung-anh.html`), width: kz3.rong, height: kz3.cao }, sceneItemEnabled: true });
    const nho = await themNeuChua(CANH.ca_hai, NGUON.khung_anh);
    await this.yeuCau('SetSceneItemTransform', { sceneName: CANH.ca_hai, sceneItemId: nho.sceneItemId, sceneItemTransform: {
      positionX: kz3.x, positionY: kz3.y, scaleX: 0.5, scaleY: 0.5, rotation: 0, alignment: 5, boundsType: 'OBS_BOUNDS_NONE',
      cropTop: 0, cropBottom: 0, cropLeft: 0, cropRight: 0 } });
    // Thanh chữ (nền trong suốt) ở cảnh Phòng live — cảnh Cả hai lồng cảnh Phòng live nên có sẵn — và ở cảnh Sản phẩm.
    await this.taoNeuChua('CreateInput', { sceneName: CANH.phong, inputName: NGUON.thanh_chu, inputKind: 'browser_source', inputSettings: trinhDuyet(`${goc}/thanh-chu.html`), sceneItemEnabled: true });
    await themNeuChua(CANH.san_pham, NGUON.thanh_chu);
    // F-154: Sắp bắt đầu / Cảm ơn = màn hình sản phẩm toàn khung (mẫu sap_bat_dau / cam_on_buoi) + Thanh chữ.
    for (const canh of [CANH.sap_bat_dau, CANH.cam_on]) {
      await themNeuChua(canh, NGUON.man_hinh);
      await themNeuChua(canh, NGUON.thanh_chu);
    }
    // F-154 Cận (R6): thêm THẲNG các nguồn camera của cảnh Phòng live rồi phóng 1,6× quanh giữa khung; Thanh chữ giữ nguyên cỡ ở trên cùng
    // (lồng cả cảnh Phòng live thì chữ cũng bị phóng, bị cắt).
    const camPhong = (await dsMuc(CANH.phong)).filter((x) => !laMoza(x.sourceName));
    if (!camPhong.length) canhBao.push('Cảnh "Moza · Phòng live" chưa có camera — thêm camera rồi bấm lại "Tạo cảnh Moza" để có cảnh Cận.');
    const cx = k.rong / 2;
    const cy = k.cao / 2;
    for (const cam of camPhong) {
      const muc = await themNeuChua(CANH.can, cam.sourceName);
      let tf = {};
      try { tf = (await this.yeuCau('GetSceneItemTransform', { sceneName: CANH.phong, sceneItemId: cam.sceneItemId })).sceneItemTransform || {}; } catch { tf = {}; }
      const px = Number(tf.positionX) || 0;
      const py = Number(tf.positionY) || 0;
      // Chép đủ cách đặt của camera (căn lề, cắt, xoay, khung bao) rồi phóng quanh giữa khung. Camera thật thường đặt bằng "khung bao"
      // (Fit to screen): khi đó phải phóng khung bao chứ không phải tỉ lệ (OBS thật 29/10/2026: chỉ phóng tỉ lệ → lệch góc).
      const coKhungBao = tf.boundsType && tf.boundsType !== 'OBS_BOUNDS_NONE';
      const moi = {
        positionX: cx + (px - cx) * PHONG_CAN, positionY: cy + (py - cy) * PHONG_CAN,
        rotation: Number(tf.rotation) || 0,
        cropTop: tf.cropTop || 0, cropBottom: tf.cropBottom || 0, cropLeft: tf.cropLeft || 0, cropRight: tf.cropRight || 0,
      };
      if (tf.alignment !== undefined) moi.alignment = tf.alignment;
      if (coKhungBao) {
        Object.assign(moi, { boundsType: tf.boundsType, boundsAlignment: tf.boundsAlignment ?? 0,
          boundsWidth: (Number(tf.boundsWidth) || k.rong) * PHONG_CAN, boundsHeight: (Number(tf.boundsHeight) || k.cao) * PHONG_CAN });
      } else {
        Object.assign(moi, { boundsType: 'OBS_BOUNDS_NONE', scaleX: (Number(tf.scaleX) || 1) * PHONG_CAN, scaleY: (Number(tf.scaleY) || 1) * PHONG_CAN });
      }
      await this.yeuCau('SetSceneItemTransform', { sceneName: CANH.can, sceneItemId: muc.sceneItemId, sceneItemTransform: moi });
    }
    await themNeuChua(CANH.can, NGUON.thanh_chu);
    // Nguồn đã có từ lần trước: đổi cỡ theo khung mới.
    for (const ten of Object.values(NGUON)) {
      const co = ten === NGUON.khung_anh ? KHUNG_Z3[khung] || KHUNG_Z3.doc : k;
      await this.yeuCau('SetInputSettings', { inputName: ten, inputSettings: { width: co.rong, height: co.cao } });
      // Bắt OBS tải lại trang mới, bỏ bộ nhớ tạm (OBS thật 29/10/2026: MOZA đã cập nhật mà Thanh chữ vẫn chạy bản cũ).
      try { await this.yeuCau('PressInputPropertiesButton', { inputName: ten, propertyName: 'refreshnocache' }); } catch { /* bản OBS không có nút này: bỏ qua */ }
    }
    // Thanh chữ luôn trên cùng (camera thêm sau sẽ không che): chạy lại "Tạo cảnh Moza" sau khi thêm camera.
    for (const canh of [CANH.phong, CANH.san_pham, CANH.sap_bat_dau, CANH.can, CANH.cam_on]) {
      const ds = await dsMuc(canh);
      const tc = ds.find((x) => x.sourceName === NGUON.thanh_chu);
      if (tc) await this.yeuCau('SetSceneItemIndex', { sceneName: canh, sceneItemId: tc.sceneItemId, sceneItemIndex: ds.length - 1 });
    }
    // F-154: chuyển cảnh mờ dần 0,3 giây (tìm theo kiểu fade_transition — tên tùy ngôn ngữ OBS).
    try {
      const mo = ((await this.yeuCau('GetSceneTransitionList')).transitions || []).find((x) => x.transitionKind === 'fade_transition');
      if (mo) {
        await this.yeuCau('SetCurrentSceneTransition', { transitionName: mo.transitionName });
        await this.yeuCau('SetCurrentSceneTransitionDuration', { transitionDuration: 300 });
      } else canhBao.push('OBS chưa có kiểu chuyển cảnh "Mờ dần" (Fade) — thêm ở khung Chuyển cảnh của OBS.');
    } catch (e) { canhBao.push(`Chưa đặt được chuyển cảnh mờ dần (${e.message}).`); }
    const nhac = await this.datHaNhac(amThanh).catch((e) => { canhBao.push(`Chưa gắn được bộ lọc hạ nhạc (${e.message}).`); return null; });
    return { canh: Object.values(CANH), nguon: Object.values(NGUON), khung: { ten: khung === 'ngang' ? 'ngang' : 'doc', ...k }, nhac, canh_bao: canhBao };
  }

  /**
   * #167: bộ lọc nén trên nguồn nhạc, điều khiển bằng micro người nói (+ bộ lọc thứ hai điều khiển bằng âm thanh máy tính nếu có — tiếng Mai).
   * Không có nguồn nhạc → bỏ qua (không lỗi). Chạy lại: cập nhật nguồn điều khiển, không tạo thêm.
   */
  async datHaNhac({ nguon_nhac: nhac = null, nguon_noi: noi = null } = {}) {
    if (!nhac) return { gan: false, ly_do: 'Chưa chọn nguồn nhạc' };
    const ds = (await this.yeuCau('GetInputList')).inputs || [];
    if (!ds.some((x) => x.inputName === nhac)) return { gan: false, ly_do: `Không thấy nguồn "${nhac}" trong OBS` };
    const kieu = (x) => x.unversionedInputKind || x.inputKind;
    const micro = noi && ds.some((x) => x.inputName === noi) ? noi : ds.find((x) => kieu(x) === 'wasapi_input_capture' && x.inputName !== nhac)?.inputName || null;
    if (!micro) return { gan: false, ly_do: 'Chưa có micro trong OBS' };
    const gan = async (ten, dieuKhien) => {
      const caiDat = { ...NEN_NHAC, sidechain_source: dieuKhien };
      try { await this.yeuCau('CreateSourceFilter', { sourceName: nhac, filterName: ten, filterKind: 'compressor_filter', filterSettings: caiDat }); } catch (e) {
        if (e.code !== DA_CO) throw e;
        await this.yeuCau('SetSourceFilterSettings', { sourceName: nhac, filterName: ten, filterSettings: caiDat });
      }
    };
    await gan(BO_LOC_NHAC, micro);
    const may = ds.find((x) => kieu(x) === 'wasapi_output_capture' && x.inputName !== nhac)?.inputName || null;
    if (may) await gan(BO_LOC_NHAC_MAY, may);
    return { gan: true, nguon_nhac: nhac, micro, tieng_may: may };
  }

  /* ---------------- phát, đo (HT2 F-153, F-155) ---------------- */

  /** GetStreamStatus: {outputActive, outputReconnecting, outputCongestion, outputSkippedFrames, outputTotalFrames…} */
  trangThaiPhat() { return this.yeuCau('GetStreamStatus'); }

  /** GetStats: {cpuUsage, activeFps, renderSkippedFrames, renderTotalFrames…} */
  soLieu() { return this.yeuCau('GetStats'); }

  /** Bấm phát. OBS đang phát sẵn (người tự bấm trong OBS) → không gọi lần hai (docs/16 6.4). @returns {{da_phat:boolean}} */
  async batDauPhat() {
    await this.noi();
    const r = await this.trangThaiPhat();
    if (r.outputActive) return { da_phat: true };
    await this.yeuCau('StartStream');
    return { da_phat: false };
  }

  async dungPhat() {
    await this.noi();
    try { await this.yeuCau('StopStream'); } catch (e) { if (e.code !== 501) throw e; } // 501: đã dừng sẵn
  }

  /**
   * Cách A: đặt địa chỉ phát một lần kiểu rtmp_custom (không bị ép khung 1920×1080 như dịch vụ "Facebook Live").
   * Trước khi đặt nhớ cài đặt cũ TRONG BỘ NHỚ (giữ nguyên đối tượng, không đọc khóa cũ ra đâu) để trả lại sau buổi (Y3).
   * Khóa chỉ sống trong lời gọi này: không ghi nhật ký, không trả về, lỗi đã che.
   */
  async datDiaChiPhat(server, key) {
    await this.noi();
    if (!this.#dichVuCu) {
      try { this.#dichVuCu = await this.yeuCau('GetStreamServiceSettings'); } catch { this.#dichVuCu = null; }
    }
    try {
      await this.yeuCau('SetStreamServiceSettings', { streamServiceType: 'rtmp_custom', streamServiceSettings: { server, key, use_auth: false } });
    } catch (e) {
      throw Object.assign(new Error(cheKhoa(`OBS chưa nhận địa chỉ phát (${e.message}).`, key)), { ma: 'OBS_LOI' });
    }
  }

  /** Trả lại cài đặt phát cũ của shop (sau Kết thúc / khi Lên sóng hỏng). Không có gì để trả → false. */
  async traDiaChiPhatCu() {
    const cu = this.#dichVuCu;
    if (!cu) return false;
    await this.noi();
    await this.yeuCau('SetStreamServiceSettings', { streamServiceType: cu.streamServiceType, streamServiceSettings: cu.streamServiceSettings || {} });
    this.#dichVuCu = null;
    return true;
  }

  coDiaChiTam() { return !!this.#dichVuCu; }

  /**
   * Đọc cấu hình để kiểm trước live (docs/16 4.7). Dịch vụ phát chỉ lấy kiểu + tên, BỎ NGAY khóa.
   * Chế độ đầu ra Nâng cao: tốc độ bit / khung khóa nằm trong streamEncoder.json của hồ sơ, không đọc được qua WebSocket (tra 28/10/2026) → null.
   */
  async kiemCauHinh() {
    await this.noi();
    const lay = (p) => p.catch(() => null);
    const [video, cheDo, bit, dv, ds, nguon, dsCanh] = await Promise.all([
      lay(this.yeuCau('GetVideoSettings')),
      lay(this.yeuCau('GetProfileParameter', { parameterCategory: 'Output', parameterName: 'Mode' })),
      lay(this.yeuCau('GetProfileParameter', { parameterCategory: 'SimpleOutput', parameterName: 'VBitrate' })),
      lay(this.yeuCau('GetStreamServiceSettings')),
      lay(this.yeuCau('GetSceneItemList', { sceneName: CANH.phong })),
      lay(this.yeuCau('GetInputList')),
      lay(this.yeuCau('GetSceneList')),
    ]);
    const micro = [];
    for (const x of (nguon?.inputs || []).filter((n) => (n.unversionedInputKind || n.inputKind) === 'wasapi_input_capture')) {
      const m = await lay(this.yeuCau('GetInputMute', { inputName: x.inputName }));
      micro.push({ ten: x.inputName, tat_tieng: !!m?.inputMuted });
    }
    const cheDoDauRa = cheDo?.parameterValue || 'Simple';
    return {
      video: video ? { rong: video.baseWidth, cao: video.baseHeight, rong_ra: video.outputWidth, cao_ra: video.outputHeight, fps: video.fpsDenominator ? video.fpsNumerator / video.fpsDenominator : null } : null,
      che_do_dau_ra: cheDoDauRa,
      toc_do_bit: cheDoDauRa === 'Simple' ? Number(bit?.parameterValue) || null : null,
      dich_vu: dv ? { kieu: dv.streamServiceType || null, ten: dv.streamServiceSettings?.service || null } : null,
      camera: (ds?.sceneItems || []).map((x) => x.sourceName).filter((n) => !laMoza(n)),
      // Cảnh Moza còn thiếu (OBS chưa bấm lại "Tạo cảnh Moza" bản mới); null = không đọc được.
      canh_thieu: dsCanh?.scenes ? Object.values(CANH).filter((c) => !dsCanh.scenes.some((x) => x.sceneName === c)) : null,
      micro,
    };
  }

  /** Nguồn âm thanh cho ô chọn "Nguồn nhạc" / "Micro người nói" (#167). MOZA đoán sẵn. */
  async nguonAmThanh() {
    await this.noi();
    const kieu = (x) => x.unversionedInputKind || x.inputKind || '';
    const ds = ((await this.yeuCau('GetInputList')).inputs || []).filter((x) => !laMoza(x.inputName) && /wasapi|pulse|coreaudio|ffmpeg|vlc|audio|browser/.test(kieu(x)));
    return {
      nguon: ds.map((x) => ({ ten: x.inputName, kieu: kieu(x) })),
      doan: { nguon_nhac: ds.find((x) => /nhac|nhạc|music|bgm/i.test(x.inputName))?.inputName || null, nguon_noi: ds.find((x) => kieu(x) === 'wasapi_input_capture')?.inputName || null },
    };
  }

  /** Âm lượng (dB) của một nguồn — hạ nhạc khi video có tiếng (F-154). */
  async amLuong(ten) { return (await this.yeuCau('GetInputVolume', { inputName: ten })).inputVolumeDb; }
  datAmLuong(ten, db) { return this.yeuCau('SetInputVolume', { inputName: ten, inputVolumeDb: db }); }

  /** vinhVien: tắt hẳn (dừng phần mềm / test) — không tự nối lại nữa. Không vinhVien: ngắt để nối lại bằng cài đặt mới (Y2). */
  dong({ vinhVien = false } = {}) {
    if (vinhVien) { this.tatHan = true; clearTimeout(this.henNoi); }
    const ws = this.ws;
    this.ws = null;
    this.st.ket_noi = false;
    this.st.dang_phat = null;
    for (const c of this.cho.values()) c.loi(Object.assign(new Error('OBS đã ngắt kết nối.'), { ma: 'OBS_NGAT' }));
    this.cho.clear();
    try { ws?.close(); } catch { /* bỏ */ }
    if (!vinhVien && this.nenNoi) { this.lanLui = 0; this.henNoiLai(LUI_NOI_LAI_MS[0]); }
  }
}

module.exports = { KetNoiObs, CANH, NGUON, chuoiXacThuc, cheKhoa, KHUNG, BO_LOC_NHAC, BO_LOC_NHAC_MAY, PHONG_CAN };
