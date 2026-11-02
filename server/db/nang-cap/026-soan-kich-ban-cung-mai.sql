-- 026: KB1 "Soạn kịch bản cùng Mai" (SPEC.md F-144, docs/14 mục 4.2, 4.10 R3, R14).
-- Quy ước #126: không thêm giá trị vào cột có CHECK — dùng bảng / cột mới.

-- Nháp đang bàn: chưa phải kịch bản chính thức, không hiện ở ô chọn kịch bản khi live. Duyệt → thành `kich_ban`, nháp bị xóa.
-- `doan`: [{ma, san_pham_id, loai:'mo_dau'|'mon'|'chen'|'ket_thuc', loi_nhac, ghim, ai_doi_luc, truoc}] — `ma` cố định để AI chỉ sửa đúng đoạn.
-- `tin_nhan`: [{vai:'nguoi'|'mai'|'may', chu, nut?, cau_hoi?, luc, run_id?}] — giữ 200 tin. `lich_su`: 20 bản trước để Hoàn tác.
-- `phien_ban` tăng mỗi lần ghi; ghi kèm số cũ → XUNG_DOT (hai cửa sổ cùng sửa).
CREATE TABLE nhap_kich_ban (
  id          TEXT PRIMARY KEY,
  ten         TEXT NOT NULL,
  buoc        TEXT NOT NULL CHECK (buoc IN ('ban_y', 'nhap', 'sua')),
  nguon       TEXT NOT NULL,
  kich_ban_id TEXT,
  dan_y       TEXT NOT NULL DEFAULT '{}',
  doan        TEXT NOT NULL DEFAULT '[]',
  tin_nhan    TEXT NOT NULL DEFAULT '[]',
  lich_su     TEXT NOT NULL DEFAULT '[]',
  phien_ban   INTEGER NOT NULL DEFAULT 1,
  tao_luc     TEXT NOT NULL,
  sua_luc     TEXT NOT NULL
);
CREATE INDEX nhap_kich_ban_sua ON nhap_kich_ban (sua_luc);

-- Dàn ý lúc duyệt (để "Bàn sửa với Mai" mở lại đúng hướng). Kịch bản cũ để trống: dựng lại từ danh sách đoạn.
ALTER TABLE kich_ban ADD COLUMN dan_y TEXT;

-- Bản chính thức bị thay khi duyệt bản mới đè lên; giữ 5 bản gần nhất mỗi kịch bản.
CREATE TABLE kich_ban_cu (
  id          TEXT PRIMARY KEY,
  kich_ban_id TEXT NOT NULL,
  ten         TEXT NOT NULL,
  doan        TEXT NOT NULL,
  dan_y       TEXT,
  luc         TEXT NOT NULL
);
CREATE INDEX kich_ban_cu_kb ON kich_ban_cu (kich_ban_id, luc);

-- R3: token đọc / ghi lưu đệm câu lệnh (OpenAI `input_tokens_details.cached_tokens`, `cache_write_tokens`) — tính tiền đúng, đo tỷ lệ đệm.
ALTER TABLE agent_run ADD COLUMN token_doc_dem INTEGER NOT NULL DEFAULT 0;
ALTER TABLE agent_run ADD COLUMN token_ghi_dem INTEGER NOT NULL DEFAULT 0;

-- Q1 (#161): model soạn kịch bản gpt-6.1-terra (hãng xếp cho việc viết, 1 / 5 USD) — chỉ khi người dùng chưa tự đổi.
UPDATE agent SET model = 'gpt-6.1-terra' WHERE id = 'soan_kich_ban' AND model = 'gpt-6-sol';
UPDATE agent SET muc_tieu = 'Soạn kịch bản live cùng chủ shop: bàn dàn ý, viết nháp theo dàn ý, sửa đúng đoạn được nhắc. Chỉ khi người bấm Duyệt mới thành kịch bản chính thức.'
  WHERE id = 'soan_kich_ban';
