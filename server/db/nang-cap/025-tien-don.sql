-- 025: VH3 "Đơn và tiền chặt" (SPEC.md F-139, docs/13 B3, B11).
-- Quy ước #126: không thêm giá trị vào cột có CHECK — dùng bảng / cột mới.

-- F-139: số tiền ĐÃ NHẬN của đơn (đồng, ròng = tổng các lần nhận − tổng đã trả lại khách). Trước đây chỉ có `da_nhan_tien_luc`
-- (lúc nhận) nên khách trả trước rồi thêm món thì phiếu giao ghi thu hộ 0đ. Thu hộ = tổng phải thu − da_nhan_tien (không âm).
ALTER TABLE don ADD COLUMN da_nhan_tien INTEGER NOT NULL DEFAULT 0;

-- Sổ tiền của đơn: mỗi lần người bấm "Đã nhận tiền" (loai 'nhan') hoặc ghi "Đã trả lại khách" khi hoàn / bớt món (loai 'tra_lai').
-- Chỉ ghi sổ — MOZA không nối ngân hàng, không tự chuyển tiền trả khách. Bất biến: don.da_nhan_tien = Σ nhan − Σ tra_lai.
CREATE TABLE tien_don (
  id        TEXT PRIMARY KEY,
  don_id    TEXT NOT NULL REFERENCES don(id),
  loai      TEXT NOT NULL CHECK (loai IN ('nhan', 'tra_lai')),
  so_tien   INTEGER NOT NULL CHECK (so_tien > 0),
  ghi_chu   TEXT NOT NULL DEFAULT '',
  boi       TEXT NOT NULL DEFAULT 'nguoi',
  luc       TEXT NOT NULL
);
CREATE INDEX tien_don_don ON tien_don (don_id, luc);
CREATE INDEX tien_don_loai ON tien_don (loai, luc);

-- Đơn đã đánh dấu nhận tiền trước VH3: không biết số → coi như nhận đủ tổng lúc đó (ghi một dòng sổ để bất biến vẫn đúng).
UPDATE don SET da_nhan_tien = tong_tien WHERE da_nhan_tien_luc IS NOT NULL AND tong_tien > 0;
INSERT INTO tien_don (id, don_id, loai, so_tien, ghi_chu, boi, luc)
  SELECT 'td_' || lower(hex(randomblob(8))), id, 'nhan', tong_tien, 'trước VH3: coi như nhận đủ tổng', 'he_thong', da_nhan_tien_luc
  FROM don WHERE da_nhan_tien_luc IS NOT NULL AND tong_tien > 0;
