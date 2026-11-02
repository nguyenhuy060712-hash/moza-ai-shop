# F-134: tắt chế độ bấm-chọn (QuickEdit) cho RIÊNG cửa sổ đen đang chạy MOZA — lỡ bấm chuột vào cửa sổ không làm phần mềm "đơ".
# start.bat gọi file này trước khi chạy node; tiến trình con dùng chung cửa sổ nên đổi chế độ nhập của chính cửa sổ đó.
# Không sửa registry, không đổi cài đặt chung của Windows. Lỗi gì cũng bỏ qua (cửa sổ Windows Terminal không có QuickEdit).
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -Namespace MozaCuaSo -Name Nhap -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern System.IntPtr GetStdHandle(int n);
[DllImport("kernel32.dll")] public static extern bool GetConsoleMode(System.IntPtr h, out uint m);
[DllImport("kernel32.dll")] public static extern bool SetConsoleMode(System.IntPtr h, uint m);
'@
$h = [MozaCuaSo.Nhap]::GetStdHandle(-10)
$m = 0
if ([MozaCuaSo.Nhap]::GetConsoleMode($h, [ref]$m)) {
  # bỏ ENABLE_QUICK_EDIT_MODE (0x40), giữ ENABLE_EXTENDED_FLAGS (0x80) để Windows nhận thay đổi
  [void][MozaCuaSo.Nhap]::SetConsoleMode($h, (($m -band (-bnot 0x40)) -bor 0x80))
}
