-- 028: TV2 "Live cả ngày" (SPEC.md #172, #173; docs/18 mục 5.1, 5.9).
-- Mỗi dòng là một phiên của một ngày: giờ, mẫu kịch bản, các món, cách dẫn. Lịch tuần (cai_dat 'lich_live') vẫn là "giờ mở cửa";
-- ngày có lịch ngày thì lịch ngày thắng (lich-live.cacBuoi đọc bảng này trước).
-- `che_do`: mai_dan | doi_ai | nguoi_that. `mon`: JSON số món. `trang_thai`: de_xuat → da_soan → da_duyet → da_dang_fb → dang_live → xong,
-- hoặc huy / bo_lo (quá giờ 15 phút chưa ai bấm Lên sóng — MOZA không bao giờ tự phát). Không CHECK (#126).
-- `phien_sau_chu`: câu hẹn phiên sau đã điền vào kịch bản (để điền lại khi phiên sau đổi giờ / hủy). `fb_live_id`: buổi hẹn giờ trên Page.
CREATE TABLE lich_ngay (
  id            TEXT PRIMARY KEY,
  ngay          TEXT NOT NULL,
  gio           TEXT NOT NULL,
  phut          INTEGER NOT NULL,
  mau           TEXT NOT NULL,
  che_do        TEXT NOT NULL,
  mon           TEXT NOT NULL DEFAULT '[]',
  nhap_id       TEXT,
  kich_ban_id   TEXT,
  fb_live_id    TEXT,
  phien_id      TEXT,
  trang_thai    TEXT NOT NULL,
  ly_do         TEXT,
  phien_sau_chu TEXT,
  tao_luc       TEXT NOT NULL,
  sua_luc       TEXT NOT NULL
);
CREATE INDEX lich_ngay_ngay ON lich_ngay (ngay, gio);
