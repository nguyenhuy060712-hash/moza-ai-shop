'use strict';

/**
 * OBS giả dùng chung cho test (HT2 — docs/16 mục 4.10): máy chủ obs-websocket v5 trên cổng ngẫu nhiên. Hello có xác thực, ghi lại
 * mọi lệnh, trả lời như OBS 33. Có phát / dừng (phát `StreamStateChanged`), đo sức khỏe luồng (test đặt nghẽn / rớt khung), cài đặt
 * video / hồ sơ, dịch vụ phát (ghi lại để test kiểm `rtmp_custom` và khóa không lọt ra ngoài), nguồn âm thanh, bộ lọc, chuyển cảnh.
 */

const { WebSocketServer } = require('ws');
const { chuoiXacThuc } = require('../server/obs');

function obsGia(matKhau = 'bi-mat', { phienBan = '33.0.0' } = {}) {
  const wss = new WebSocketServer({ port: 0 });
  const lenh = [];
  const canh = new Map(); // tên cảnh → [{sourceName, sceneItemId, inputKind, transform}]
  const loiLenh = new Map(); // requestType → mã lỗi (test đặt)
  let id = 1;
  const salt = 'muoi';
  const challenge = 'thach-thuc';
  const st = {
    phat: false,
    noiLai: false,
    nghen: 0,
    rotKhung: 0, // tổng khung bỏ (đầu ra)
    tongKhung: 0,
    rotVe: 0,
    tongVe: 0,
    cpu: 10,
    fps: 30,
    video: { baseWidth: 1080, baseHeight: 1920, outputWidth: 1080, outputHeight: 1920, fpsNumerator: 30, fpsDenominator: 1 },
    hoSo: { 'Output|Mode': 'Simple', 'SimpleOutput|VBitrate': '4500' },
    dichVu: { streamServiceType: 'rtmp_common', streamServiceSettings: { service: 'Facebook Live', server: 'default', key: 'KHOA-CU-CUA-SHOP' } },
    nguon: [
      { inputName: 'Mic/Aux', inputKind: 'wasapi_input_capture', unversionedInputKind: 'wasapi_input_capture' },
      { inputName: 'Nhạc nền', inputKind: 'ffmpeg_source', unversionedInputKind: 'ffmpeg_source' },
    ],
    tatTieng: {},
    amLuong: {},
    boLoc: new Map(), // nguồn → [{filterName, filterKind, filterSettings}]
    chuyenCanh: [{ transitionName: 'Cắt', transitionKind: 'cut_transition' }, { transitionName: 'Mờ dần', transitionKind: 'fade_transition' }],
    chuyenCanhHien: null,
    thoiGianChuyen: null,
  };
  const phatSuKienRaw = (eventType, eventData) => { for (const c of wss.clients) c.send(JSON.stringify({ op: 5, d: { eventType, eventData } })); };
  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ op: 0, d: { obsWebSocketVersion: '5.6.0', obsStudioVersion: phienBan, rpcVersion: 1, authentication: { salt, challenge } } }));
    ws.on('message', (du) => {
      const m = JSON.parse(String(du));
      if (m.op === 1) {
        if (m.d.authentication !== chuoiXacThuc(matKhau, salt, challenge)) { ws.close(4009, 'sai'); return; }
        ws.eventSubscriptions = m.d.eventSubscriptions;
        ws.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }));
        return;
      }
      if (m.op !== 6) return;
      const { requestType: t, requestId, requestData: d = {} } = m.d;
      lenh.push({ t, d });
      const tra = (ok, du2 = {}, code = 100) => ws.send(JSON.stringify({ op: 7, d: { requestType: t, requestId, requestStatus: { result: ok, code }, responseData: du2 } }));
      if (loiLenh.has(t)) return tra(false, {}, loiLenh.get(t));
      if (t === 'CreateScene') { if (canh.has(d.sceneName)) return tra(false, {}, 601); canh.set(d.sceneName, []); return tra(true); }
      if (t === 'CreateInput' || t === 'CreateSceneItem') {
        const ten = d.inputName || d.sourceName;
        if (t === 'CreateInput' && [...canh.values()].flat().some((x) => x.sourceName === ten)) return tra(false, {}, 601);
        const goc = [...canh.values()].flat().find((x) => x.sourceName === ten);
        const x = { sourceName: ten, sceneItemId: id++, inputKind: d.inputKind || goc?.inputKind || null, transform: { ...(goc?.transform || {}) } };
        canh.get(d.sceneName).push(x);
        return tra(true, { sceneItemId: x.sceneItemId });
      }
      if (t === 'GetSceneItemList') return tra(true, { sceneItems: canh.get(d.sceneName) || [] });
      if (t === 'RemoveSceneItem') {
        const ds = canh.get(d.sceneName) || [];
        const i = ds.findIndex((y) => y.sceneItemId === d.sceneItemId);
        if (i < 0) return tra(false, {}, 600);
        ds.splice(i, 1);
        return tra(true);
      }
      if (t === 'GetSceneItemTransform') {
        const x = (canh.get(d.sceneName) || []).find((y) => y.sceneItemId === d.sceneItemId);
        return x ? tra(true, { sceneItemTransform: { positionX: 0, positionY: 0, scaleX: 1, scaleY: 1, ...x.transform } }) : tra(false, {}, 600);
      }
      if (t === 'SetSceneItemTransform') {
        const x = (canh.get(d.sceneName) || []).find((y) => y.sceneItemId === d.sceneItemId);
        if (x) Object.assign(x.transform, d.sceneItemTransform);
        return tra(true);
      }
      if (t === 'GetCurrentProgramScene') return tra(true, { sceneName: 'Cảnh 1' });
      if (t === 'GetSceneList') return tra(true, { scenes: [...canh.keys()].map((sceneName, i) => ({ sceneName, sceneIndex: i })) });
      if (t === 'GetStreamStatus') {
        return tra(true, { outputActive: st.phat, outputReconnecting: st.noiLai, outputCongestion: st.nghen, outputSkippedFrames: st.rotKhung, outputTotalFrames: st.tongKhung,
          outputBytes: 0, outputDuration: 0, outputTimecode: '00:00:00.000' });
      }
      if (t === 'GetStats') {
        return tra(true, { cpuUsage: st.cpu, activeFps: st.fps, renderSkippedFrames: st.rotVe, renderTotalFrames: st.tongVe, outputSkippedFrames: st.rotKhung, outputTotalFrames: st.tongKhung });
      }
      if (t === 'StartStream') {
        if (st.phat) return tra(false, {}, 500); // OutputRunning
        st.phat = true;
        tra(true);
        setTimeout(() => phatSuKienRaw('StreamStateChanged', { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED' }), 5);
        return undefined;
      }
      if (t === 'StopStream') {
        if (!st.phat) return tra(false, {}, 501); // OutputNotRunning
        st.phat = false;
        tra(true);
        setTimeout(() => phatSuKienRaw('StreamStateChanged', { outputActive: false, outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPED' }), 5);
        return undefined;
      }
      if (t === 'GetVideoSettings') return tra(true, { ...st.video });
      if (t === 'SetVideoSettings') { Object.assign(st.video, d); return tra(true); }
      if (t === 'GetProfileParameter') {
        const k = `${d.parameterCategory}|${d.parameterName}`;
        return tra(true, { parameterValue: st.hoSo[k] ?? null, defaultParameterValue: null });
      }
      if (t === 'GetStreamServiceSettings') return tra(true, JSON.parse(JSON.stringify(st.dichVu)));
      if (t === 'SetStreamServiceSettings') { st.dichVu = { streamServiceType: d.streamServiceType, streamServiceSettings: { ...d.streamServiceSettings } }; return tra(true); }
      if (t === 'GetInputList') return tra(true, { inputs: st.nguon.filter((x) => !d.inputKind || x.inputKind === d.inputKind) });
      if (t === 'GetInputMute') return tra(true, { inputMuted: !!st.tatTieng[d.inputName] });
      if (t === 'GetInputVolume') return tra(true, { inputVolumeDb: st.amLuong[d.inputName] ?? 0, inputVolumeMul: 1 });
      if (t === 'SetInputVolume') { st.amLuong[d.inputName] = d.inputVolumeDb; return tra(true); }
      if (t === 'GetSourceFilterList') return tra(true, { filters: st.boLoc.get(d.sourceName) || [] });
      if (t === 'CreateSourceFilter') {
        const ds = st.boLoc.get(d.sourceName) || [];
        if (ds.some((f) => f.filterName === d.filterName)) return tra(false, {}, 601);
        ds.push({ filterName: d.filterName, filterKind: d.filterKind, filterSettings: d.filterSettings });
        st.boLoc.set(d.sourceName, ds);
        return tra(true);
      }
      if (t === 'SetSourceFilterSettings') {
        const f = (st.boLoc.get(d.sourceName) || []).find((x) => x.filterName === d.filterName);
        if (f) Object.assign(f.filterSettings, d.filterSettings);
        return tra(true);
      }
      if (t === 'GetSceneTransitionList') return tra(true, { transitions: st.chuyenCanh, currentSceneTransitionName: st.chuyenCanhHien });
      if (t === 'SetCurrentSceneTransition') { st.chuyenCanhHien = d.transitionName; return tra(true); }
      if (t === 'SetCurrentSceneTransitionDuration') { st.thoiGianChuyen = d.transitionDuration; return tra(true); }
      return tra(true);
    });
  });
  const cong = () => wss.address().port;
  const phatSuKien = (sceneName) => phatSuKienRaw('CurrentProgramSceneChanged', { sceneName });
  /** Ngắt mọi kết nối (OBS tắt / mạng rớt) nhưng máy chủ vẫn chạy (OBS mở lại). */
  const ngat = () => { for (const c of wss.clients) c.terminate(); };
  /** Mọi chữ máy khách đã gửi tới OBS (để kiểm khóa chỉ đi đúng một lời gọi). */
  const daGui = () => JSON.stringify(lenh);
  return { wss, lenh, canh, st, loiLenh, cong, phatSuKien, phatSuKienRaw, ngat, daGui,
    dong: () => new Promise((r) => { for (const c of wss.clients) c.terminate(); wss.close(r); }) };
}

module.exports = { obsGia };
