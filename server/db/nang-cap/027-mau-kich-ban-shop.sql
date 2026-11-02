-- 027: TV1 "Thư viện mẫu kịch bản" (SPEC.md #172, #173; docs/18 mục 4.2, 4.6).
-- Mẫu gốc là tệp SKILL.md ở server/cau-hinh/mau-kich-ban/ (đi theo mã, không vào bảng). Bảng này chỉ giữ MẪU CỦA SHOP:
-- rút khung từ một kịch bản đã duyệt ("Lưu làm mẫu"). `noi_dung` là chữ SKILL.md đầy đủ (cùng bộ đọc với mẫu gốc).
-- `bat` = 0: ẩn khỏi ô chọn, không xóa. `so_lan_dung` tăng khi một nháp theo mẫu này được Duyệt.
CREATE TABLE mau_kich_ban_shop (
  id             TEXT PRIMARY KEY,
  ma             TEXT NOT NULL UNIQUE,
  ten            TEXT NOT NULL,
  noi_dung       TEXT NOT NULL,
  tu_kich_ban_id TEXT,
  so_lan_dung    INTEGER NOT NULL DEFAULT 0,
  bat            INTEGER NOT NULL DEFAULT 1,
  tao_luc        TEXT NOT NULL,
  sua_luc        TEXT NOT NULL
);
