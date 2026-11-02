'use strict';

/**
 * F-131: giữ Windows không ngủ, không tắt màn hình trong lúc có phiên `dang_live` (cả buổi tập); hết buổi thì trả lại.
 * Không đổi cài đặt nguồn của Windows: một tiến trình con PowerShell gọi SetThreadExecutionState(ES_CONTINUOUS |
 * ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED) rồi ngồi chờ; tắt tiến trình đó (hoặc MOZA tắt — nó tự thoát khi không thấy
 * tiến trình cha) là Windows ngủ lại bình thường. Đã thử trên Windows 11 ngày 28/10/2026 (không cần cài thêm).
 * Lệnh thật bọc trong `moGiuThuc` để test thay bằng lệnh giả.
 */

const { spawn } = require('node:child_process');

const ES = 2147483651; // 0x80000003 — viết số thập phân: PowerShell 5.1 đọc 0x80000003 thành số âm

/** Mở tiến trình giữ thức thật. Trả `{ tat() }`. Không phải Windows → không làm gì. */
function moGiuThuc() {
  if (process.platform !== 'win32' || process.env.NODE_TEST_CONTEXT) return { tat() {} }; // test: không mở tiến trình thật
  const lenh = `Add-Type -Namespace MozaGiuThuc -Name May -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint esFlags);'
[MozaGiuThuc.May]::SetThreadExecutionState([uint32]${ES}) | Out-Null
$cha = ${process.pid}
while (Get-Process -Id $cha -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 20 }`;
  const c = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(lenh, 'utf16le').toString('base64')],
    { windowsHide: true, stdio: 'ignore' });
  c.on('error', (e) => console.error('  [giữ máy thức] không mở được PowerShell: ' + e.message));
  c.unref();
  return { tat() { try { c.kill(); } catch { /* đã thoát */ } } };
}

class GiuThuc {
  /** @param {{ mo?: () => {tat: () => void}, coLive?: () => boolean }} o */
  constructor({ mo = moGiuThuc, coLive } = {}) {
    this.mo = mo;
    this.coLive = coLive || (() => require('./nghiep-vu/live').phienDangMo()?.trang_thai === 'dang_live');
    this.dang = null;
  }

  /** Theo trạng thái phiên: có buổi đang live → giữ; hết → thả. Gọi định kỳ. */
  capNhat() {
    let can = false;
    try { can = this.coLive(); } catch { /* cơ sở dữ liệu đã đóng */ }
    if (can && !this.dang) {
      this.dang = this.mo();
      console.log('  [giữ máy thức] đang live — giữ máy không ngủ, không tắt màn hình');
    } else if (!can && this.dang) {
      this.tha();
      console.log('  [giữ máy thức] hết buổi live — máy ngủ lại bình thường');
    }
    return !!this.dang;
  }

  tha() {
    this.dang?.tat();
    this.dang = null;
  }

  batDau(chuKyMs = 10000) {
    this.capNhat();
    this.hen = setInterval(() => this.capNhat(), chuKyMs);
    this.hen.unref?.();
  }

  dung() {
    clearInterval(this.hen);
    this.tha();
  }
}

/**
 * F-131: đồng hồ nhảy (máy vừa ngủ dậy — khoảng cách giữa hai lần chạy > `nguongMs`) → hoãn việc tự hủy đơn quá giờ
 * `hoanMs` cho kết nối hồi lại. Trả hàm `nenChay(bayGio)`.
 */
function canhDongHoNhay({ nguongMs = 2 * 60000, hoanMs = 5 * 60000 } = {}) {
  let cuoi = null;
  let hoanDen = 0;
  return (bayGio = Date.now()) => {
    if (cuoi != null && bayGio - cuoi > nguongMs) {
      hoanDen = bayGio + hoanMs;
      console.warn(`  [đơn] đồng hồ nhảy ${Math.round((bayGio - cuoi) / 1000)} giây (máy vừa ngủ dậy?) — hoãn tự hủy đơn quá giờ ${Math.round(hoanMs / 60000)} phút`);
    }
    cuoi = bayGio;
    return bayGio >= hoanDen;
  };
}

module.exports = { GiuThuc, moGiuThuc, canhDongHoNhay };
