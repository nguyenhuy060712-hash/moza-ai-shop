# Thiết kế chi tiết HT1 + HT2 — "Màn live cuốn hút" và "Đạo diễn hình tự động"

> Soạn 28/10/2026 (Claude Code). Trạng thái: **chờ chủ dự án duyệt** (câu hỏi mục 3). Chưa code.
> Nền: `docs/15` (nghiên cứu, đã duyệt), `SPEC.md` 3.18 (#162 → #169, F-145 → F-156). **Khi duyệt: tài liệu này đè lên phần F-145 → F-156
> của `SPEC.md` và phiếu `phieu-ht1.md`, `phieu-ht2.md` nếu khác.**
> Cách đọc: mục 0 cho chủ dự án; mục 1–2 vì sao thiết kế như vậy; mục 4 cho người code (**mục 4.14 — chỉnh sau khi rà độc lập với mã — đè lên phần khác**);
> mục 5 là thứ tự làm.

## 0. Tóm tắt một trang

**Mục tiêu.** Người xem trên điện thoại — thường tắt tiếng, vào giữa chừng — trong 3 giây phải thấy đủ *món gì · giá · còn gì · đặt thế nào*;
hình trên sóng tự đổi đúng lúc như có đạo diễn; người dẫn chỉ bấm **một nút "Lên sóng"** là OBS phát, không phải chép khóa luồng.

**Ba phát hiện công nghệ đổi cách làm (mục 1):**
1. **MOZA tự tạo buổi live trên Facebook bằng API** (`POST /{page}/live_videos?status=LIVE_NOW`, quyền `pages_manage_posts`), lấy địa chỉ phát
   rồi **đặt thẳng vào OBS** (`SetStreamServiceSettings`, kiểu `rtmp_custom`) và bấm phát (`StartStream`). Hết cảnh chép khóa từ Live Producer,
   hết cảnh quên bấm "Phát trực tiếp"; MOZA biết ngay mã buổi live (không phải dò). Tiêu đề, mô tả có cú pháp chốt — MOZA tự điền.
2. **OBS ép khung 1920×1080 khi chọn dịch vụ "Facebook Live"** (nhiều người dùng báo) — đó là lý do live dọc hay bị méo. Dùng `rtmp_custom` thì
   **không bị ép** → giữ được khung dọc 9:16. Cách cũ (chép khóa) thì MOZA kiểm và chỉ cách tắt "khuyến nghị của dịch vụ".
3. **OBS 33 (CEF 150) cho phát video có tiếng không cần bấm** (cờ `autoplay-policy=no-user-gesture-required`, đã đọc mã nguồn), có sẵn bộ lọc
   **nén có nguồn điều khiển** (`compressor_filter` + `sidechain_source`) để nhạc tự hạ khi có người nói, có kiểu chuyển cảnh `fade_transition`,
   có `GetStreamStatus` / `GetStats` để đo sức khỏe luồng — **không cần cài thêm gì, không thêm thư viện**.

**Làm gì (12 tính năng, 2 mốc, 0 USD tiền AI — riêng thử KB1 dòng hình ≤ 0,02 USD):**

| Mốc | Tính năng | Khách thấy gì |
| --- | --- | --- |
| HT1 | F-145 bố cục vùng an toàn · F-146 phụ đề · F-147 thẻ cách đặt + cú pháp mẫu · F-148 còn hàng thật · F-149 bình luận lên sóng · F-150 tiến trình + hiệu ứng chốt · F-156 video | Màn rõ, đủ 4 điều, video phát trọn có tiếng, thấy câu hỏi của mình được trả lời |
| HT2 | F-151 đạo diễn hình bằng luật · F-152 hình ghi trong kịch bản · F-153 sức khỏe luồng + kiểm trước live · F-154 Tạo cảnh nâng cấp · F-155 nút Lên sóng / Kết thúc | Mở đầu có đếm ngược, hình đổi đúng lúc, cận cảnh, chuyển mượt, kết thúc có tổng kết; live ít gãy |

**Thêm một việc an toàn (F-157, làm đầu HT1, 15 phút):** tệp báo lỗi khi máy sập (và ảnh bộ nhớ khi gần tràn) đang ghi cả mật khẩu OBS ra đĩa →
bỏ các cờ gỡ lỗi đó, tắt chép biến môi trường vào báo lỗi, xóa tệp cũ (hỏi trước), đổi mật khẩu WebSocket của OBS.

**Đã rà độc lập với mã** (mục 4.14): sửa 6 chỗ sẽ hỏng — nặng nhất là dòng "Hình:" có thể bị Mai đọc lên sóng, và nút Lên sóng phải đi qua đúng đường
gắn live sẵn có để không mất bình luận.

## 1. Tra công nghệ ngày 28/10/2026 — và nó đổi thiết kế thế nào

| Điều tra được (nguồn mục 9) | Đổi thiết kế |
| --- | --- |
| **OBS Studio 33.0.0** ra 23/10/2026 (GitHub releases). CEF 127 → **150**; sửa "nguồn trình duyệt trắng khi làm mới"; **chế độ an toàn không bật WebSocket**; phím tắt theo dõi tiếng mới | Yêu cầu OBS ≥ 32 (giữ), khuyên 33. Báo rõ khi OBS mở chế độ an toàn (F-153). Trang OBS dùng CSS hiện đại (CEF 150 ~ Chrome 150) |
| **obs-websocket 5.7** (kèm OBS): `GetStreamStatus` (`outputActive`, `outputReconnecting`, `outputCongestion`, `outputSkippedFrames`, `outputTotalFrames`), `GetStats` (`cpuUsage`, `activeFps`, `renderSkippedFrames`, `outputSkippedFrames`…), sự kiện `StreamStateChanged` (nhóm Outputs `1<<6`), `StartStream` / `StopStream`, `SetStreamServiceSettings` (`rtmp_custom` + `server`, `key`), `GetVideoSettings`, `GetProfileParameter`, `SetSceneItemTransform` (có cắt `cropLeft`…), `CreateSourceFilter`, `SetInputVolume`, `SetCurrentSceneTransition` + `…Duration`, `GetInputList`; Canvases (5.7.0 — không dùng) | `obs.js` thêm các lệnh này qua `yeuCau` sẵn có; đăng ký thêm Outputs. Không thư viện |
| Mã nguồn OBS: bộ lọc nén id **`compressor_filter`**, khóa `ratio`, `threshold`, `attack_time`, `release_time`, `output_gain`, **`sidechain_source`**; chuyển cảnh **`fade_transition`**; trình duyệt nhúng chạy với **`autoplay-policy=no-user-gesture-required`**; đường phát hỗ trợ `rtmps://` | Nhạc tự hạ bằng bộ lọc của chính OBS (không tự viết xử lý âm thanh). Video có tiếng phát được ngay. Dùng RTMPS (bảo mật) |
| Trình duyệt nhúng OBS có sự kiện `obsSourceActiveChanged`, `obsSourceVisibleChanged`, `obsStreamingStarted/Stopped` (README obs-browser) | Video trên Màn hình sản phẩm **bắt đầu lại từ đầu khi nguồn lên sóng** (không phát dở từ giữa vì trang đã chạy ngầm) |
| **Meta Live Video API**: tạo live trên Page `POST /{page-id}/live_videos?status=LIVE_NOW` (token Page, quyền `pages_read_engagement` + **`pages_manage_posts`**) → trả `secure_stream_url` (RTMPS); live hiện lên khi có dữ liệu; kết thúc `POST /{live-id}?end_live_video=true`. Cấu hình khuyến nghị 1080p30 **4.500–6.000 kbps** (bảng mới), khung khóa **2 giây (≤ 4)**, H.264 Level 4.1, AAC 128 kbps 44,1/48 kHz; **"Aim for 16:9; if you are too far from this ratio we may not be able support your stream"**; live ≤ 8 giờ; **Page phải ≥ 100 người theo dõi, tài khoản ≥ 60 ngày** | Cách A "MOZA tạo live" (F-155). Khung dọc vẫn [CHƯA KIỂM] → bước thử bằng **xem trước** (không công khai). Kiểm trước live đọc bitrate / khung khóa. Báo trước điều kiện 100 người theo dõi |
| Diễn đàn OBS: dịch vụ "Facebook Live" **ép 1920×1080**, phải tích "Bỏ qua khuyến nghị cài đặt của dịch vụ phát" mới giữ 9:16 | Cách A dùng `rtmp_custom` → hết lỗi. Cách B: kiểm và chỉ chỗ tích |
| Phụ đề kín CEA-608 qua OBS lên Facebook: báo cáo không ổn định, người xem phải tự bật | **Phụ đề in thẳng lên hình** (luôn thấy khi tắt tiếng) — không dùng `SendStreamCaption` |
| Node 26: `process.report.excludeEnv` / cờ `--report-exclude-env` có sẵn (đã chạy thử trên máy) | F-157: báo lỗi sập không chép `.env` |

**Tự kiểm "còn cái mới nào làm việc này dễ hơn?":** Facebook không còn giỏ hàng / ghim sản phẩm trong live (#128 — không làm Tech Provider) →
không có lớp đặt hàng sẵn của nền tảng, phải dạy cú pháp bằng hình (F-147). Canvases / plugin Aitum Vertical (phát cùng lúc ngang + dọc)
— không cần cho một shop chỉ Facebook. Model AI mới — không cần: mọi lớp hình dùng dữ liệu sẵn có; chữ Mai đã có từ máy đọc.

## 2. Đọc mã hiện tại — những điều thiết kế phải theo

1. **Kênh tới OBS chỉ chắc chắn với sự kiện `mhsp.*`** (`server/ws.js:59-65`, khi bật PIN trang OBS chỉ nhận `mhsp.*`). Mọi lớp mới phát bằng `mhsp.<tên>`.
   Trang OBS **chỉ nghe, không gửi** — giữ nguyên (không mở đường ghi cho trang OBS; `khoa-mo.js` `DUONG_OBS` không thêm đường POST).
2. **Chữ Mai tới máy chủ cùng nhịp tiếng, không trước** (`mieng.js:633-657` → `live.mai_noi {chu, moi}`, đã bỏ nhãn `[..]`). Đội AI: `live.doi_noi {luot:[{ai,loi}]}`
   lúc bắt đầu phát, `luot:[]` khi xong. → Phụ đề **chạy theo lời** (kiểu phụ đề trực tiếp), không phải "hiện trước".
3. **`mhsp.hien.san_pham` đã có `con_hang[{nhan,con,sap_het}]`, `cu_phap`, `het`, `nguoi_chot`** (`man-hinh-san-pham.js:85-108`) và tự dựng lại khi `kho.cap_nhat`,
   `live.chot`, `don.cap_nhat` (trễ 1 giây). → F-148 chủ yếu là phần hiển thị.
4. **Số người xem chỉ có mỗi 60 giây** (`phong-live.js:27,287-300`, sự kiện `live.so_lieu`, có thể `null`). → điều kiện "người xem tăng" so 2 phút liền nhau.
5. **Kịch bản chỉ có `{san_pham_id, loi_nhac}` mỗi đoạn** (`nghiep-vu/kich-ban.js:14-32`, chủ ý ít trường); `nhap-kich-ban.js duyet` chỉ chép hai trường đó;
   đoạn đổi **chỉ bằng tay / Mai / Đội AI** (`live.doiDoan` → `live.doan`), không theo đồng hồ; **không có ước tính thời lượng**.
   → Dòng hình ghi **trong chữ `loi_nhac`** (F-152), không thêm cột; thanh tiến trình không ghi "còn ~2 phút".
6. **Video:** `san_pham.video[] = {tep, mau, dung_thu?}`, tối đa 3, chỉ MP4/WebM nhận theo byte đầu tệp (`san-pham.js:190-238`); trang phát `muted loop` (`man-hinh-san-pham.js:121-126`);
   về cảnh "Cả hai" bằng mốc cứng 35 giây (`VE_CA_HAI_VIDEO_MS`). Không có thời lượng trong dữ liệu.
7. **`obs.js` chỉ đăng ký nhóm Scenes**, không có lệnh phát / đo; tự nối lại nhờ vòng 15 giây trong `ManHinhSanPham` (`:250`). OBS giả trong test là hàm nội tuyến
   `obsGia()` ở `test/man-hinh-san-pham.test.js:17-53`.
8. **MOZA không tạo live, không có khóa luồng** (grep `stream_url` = 0). Buổi `cho_live` → `phong-live.js quet()` dò live trên Page → `gan()` → `live.bat_dau`.
   Quyền Facebook đang xin: `QUYEN_CAN` (`facebook/ket-noi.js:27`) — **chưa có `pages_manage_posts`**.
9. **"Dừng mọi thứ" (`khanCap`) không chặn bộ đổi cảnh** (`man-hinh-san-pham.js` không đọc) → HT2 phải thêm.
10. **Màn hình người dẫn cấm hộp thoại che màn khi live** (`nguoi-dan.js:7`) → xác nhận bằng **bấm hai lần / giữ nút** ngay trên trang, không `confirm()`.
11. **Báo động đỏ / vàng** có sẵn: `datNguy(khoa, chu)` / `datVang` (`nguoi-dan.js:118-131`), đèn OBS ở `veDen()` (`nguoi-dan.js:437-446`) hiện chỉ theo "đã nối socket".
12. **Lọc thông tin cá nhân có sẵn:** `nghiep-vu/nhan-binh-luan.js` (`SO_DIEN_THOAI`, `CCCD`, `coThongTinCaNhan`), `gia-shop.js` (dãy số, link). **Chưa có lọc lời tục.**
13. **Bảo mật:** `.claude/launch.json` chạy Node với `--report-on-fatalerror --report-uncaught-exception --diagnostic-dir=data/tam-test/bao-cao-sap` → báo cáo sập
    chép **toàn bộ biến môi trường, gồm `OBS_MAT_KHAU`** (nhóm phụ thấy trong một tệp ngày 28/10). Thư mục `data/` không lên Git (đã kiểm), nhưng khóa nằm trên đĩa.

## 3. Cần chủ dự án chọn (mỗi câu có khuyến nghị)

| # | Câu hỏi | Lựa chọn | Khuyến nghị |
| --- | --- | --- | --- |
| Q1 | **Cách "Lên sóng"** | **A. MOZA tạo live qua API** (thêm quyền `pages_manage_posts`; một nút là phát; tiêu đề / mô tả tự điền; khung dọc không bị ép) · B. Như cũ: chép khóa từ Live Producer vào OBS, MOZA chỉ bấm phát OBS (có thể vẫn phải bấm "Phát trực tiếp" trên Facebook) | **Làm cả hai, A là mặc định khi đã có quyền; thiếu quyền tự lùi về B.** Quyền `pages_manage_posts` dùng được ngay với người có vai trò trong ứng dụng (một shop) [CHƯA KIỂM — kiểm đầu HT2 trên Facebook giả + một lần thật] |
| Q2 | Đếm ngược mở đầu (cảnh "Sắp bắt đầu" đã lên sóng) | 0 · 30 · **60** · 120 giây (sửa ở Cài đặt) | **60 giây** — đủ để người theo dõi nhận thông báo và vào, Mai chào trong lúc chờ |
| Q3 | Lọc lời tục cho bình luận lên sóng | **Danh sách từ ngắn (~80 từ) trong `cau-hinh/tu-tuc.json`, so bằng mã, shop sửa được** · dùng AI phân loại (tốn tiền, chậm) | **Danh sách bằng mã** — 0 đồng, tức thì; nghi ngờ thì không đưa lên (chỉ mất một lần hiện, không mất đơn) |
| Q4 | Phụ đề cho Đội AI (nhiều giọng AI) | Có, ghi tên người nói ("Mai: …", "Linh: …") · Không | **Có** |
| Q5 | Tiếng "ting" khi chốt đơn trên sóng | Bật · **Tắt mặc định** | **Tắt mặc định** — tiếng lặp gây khó chịu, chen lời Mai; shop muốn thì bật |

## 4. Thiết kế chi tiết

### 4.1 Kiến trúc — thêm một "Đạo diễn", giữ nguyên các lớp cũ

```
sự kiện (live.doan, live.binh_luan, live.so_lieu, kho.cap_nhat, live.chot, live.mai_noi, live.doi_noi, obs.*, khan_cap …)
          │
          ▼
 server/dao-dien.js  ── quyết định thuần (hàm quyetDinh(trangThai, suKien, bayGio) → hành động[]) ── dễ test bằng đồng hồ giả
          │                    ▲ người dẫn (boi:'nguoi') luôn thắng — khóa 20 giây giữ nguyên
          ▼
 ManHinhSanPham (đã có: chieu / chuyenCanh / goiY / hai chế độ)   ─►  OBS (obs.js)            ─► Facebook
          │                                                     └►  trang OBS: thanh-chu.html, man-hinh-san-pham.html (mhsp.*)
 server/song-obs.js (MỚI: Lên sóng / Kết thúc, sức khỏe luồng, kiểm trước live)
```

- `dao-dien.js` **không gọi OBS trực tiếp** — chỉ gọi `manHinh.chieu(...)`, `manHinh.chuyenCanh(...)`, `phat('mhsp.the', ...)`. Mọi luật cũ (Director `man_hinh`,
  công cụ `chieu_man_hinh`, thẻ nhắc, bình chọn) vẫn đi đường cũ; Đạo diễn chỉ thêm luật mới và **cổng nhịp** chung (mục 4.9).
- `song-obs.js` sở hữu vòng đo sức khỏe và luồng Lên sóng / Kết thúc; dùng `manHinh.obs` (một kết nối OBS duy nhất, như `nhin-mon.js`).
- Nối dây trong `server/dich-vu.js` cạnh `ManHinhSanPham` (dòng ~45) và tắt trong `dong()` (~190).

### 4.2 Bố cục khung dọc 1080×1920 (F-145) — tọa độ cố định, token CSS

Vùng Facebook đè trên điện thoại (ước theo ảnh chụp ứng dụng; kiểm lại ở bước thử thật): **trên 0–200** (tên Page, nút đóng, số xem), **dưới 1440–1920**
(ô bình luận nổi, nút thả cảm xúc). **Vùng nội dung: y 200 → 1440.**

| Vùng | Tọa độ (x, y, rộng × cao) | Nội dung | Ở cảnh |
| --- | --- | --- | --- |
| Z1 dải trạng thái | 24, 208, 1032 × 56 | `● LIVE` · `Món 3/8` · nhãn AI (giữ luật Điều 11) | mọi cảnh |
| Z2 thẻ thay phiên | 24, 290, 640 × 380 | một thẻ mỗi lúc: Cách đặt hàng · Câu hỏi của khách · Hết hàng / thay thế · Tiếp theo · Bình chọn | Phòng live, Cả hai |
| Z3 màn hình sản phẩm nhỏ | 700, 290, 356 × 634 (tỉ lệ 0,33) | ảnh / bảng size / video | Cả hai (đổi từ `positionY:700` hiện tại) |
| Z4 thẻ món | 24, 960, 1032 × 236 | `12` · tên · **giá** / giá gốc gạch · "Còn: Đỏ M·L · Trắng S (2)" · "💬 Bình luận: **chốt 12 đỏ M**" · người mẫu mặc size | mọi cảnh trừ Sắp bắt đầu / Cảm ơn |
| Z5 phụ đề | 24, 1210, 1032 × 130 | 2 dòng, 40 px, chữ trắng viền tối trên nền mờ | khi có lời AI |
| Z6 người vừa chốt | 24, 1352, 1032 × 76 | "✔ Hà… vừa chốt 12 đỏ M" (gom ≥ 3 / 10 giây) | mọi cảnh |

Khung ngang 1920×1080 ("cột giữa", dùng khi Facebook không nhận dọc): camera giữa (x 660–1260); trái x 40–620: màn hình sản phẩm nhỏ + Z2; phải x 1300–1880:
Z4, Z5, Z6 xếp dọc. Z1 trên cùng giữa. Tọa độ cụ thể đặt trong token CSS `--z*-x/y/w/h` cho cả `html.doc` và mặc định ngang.

**Token chữ:** `--co-gia: 72px; --co-ten: 48px; --co-phu: 34px; --co-phu-de: 40px; --nen-the: rgba(20,14,12,.82); --chu: #fff; --nhan: #ffb4a2; --nhan-do: #e8505b`.
Không chữ mảnh dưới 600. Mọi thẻ có `max-width` + cắt `…` 2 dòng, không tràn.

**Một điểm động:** lớp `#dong` duy nhất cho hiệu ứng vào / ra; thẻ mới vào Z2 khi thẻ cũ đã đứng ≥ 6 giây (hàng đợi tối đa 3, quá thì bỏ thẻ ưu tiên thấp).
Chế độ "ít hiệu ứng" (`mhsp.hieu_ung {kieu:'it'}` — khi luồng yếu, F-153): tắt trượt / chạy ngang, chỉ đổi tức thì.

### 4.3 Sự kiện mới cho trang OBS (đều `mhsp.*`)

| Sự kiện | Dữ liệu | Ai phát | Trang nghe |
| --- | --- | --- | --- |
| `mhsp.trang_thai` | `{dang_live, mon_thu, tong_mon, tiep:{so,ten}|null}` | `ManHinhSanPham` khi `live.bat_dau/doan/ket_thuc` | thanh-chu (Z1) |
| `mhsp.phu_de` | `{chu, ai:'Mai'|tên, xong:bool}` | `dao-dien` từ `live.mai_noi` / `live.doi_noi` (đã lọc) | thanh-chu (Z5) |
| `mhsp.the` | `{loai:'cach_dat'|'binh_luan'|'het_hang'|'tiep_theo', ..., giay, uu_tien}` | `dao-dien` | thanh-chu (Z2) |
| `mhsp.an_the` | `{loai}` | nút ẩn của người dẫn | thanh-chu |
| `mhsp.hieu_ung` | `{kieu:'day_du'|'it'}` | `song-obs` (sức khỏe) | cả hai trang |
| `mhsp.chot` | thêm `gom: n` | sẵn có, thêm gom | thanh-chu (Z6) |
| `mhsp.hien` | thêm `san_pham.cu_phap_mau`, `video.{giay,co_tieng,loai}`, mẫu mới `sap_bat_dau`, `cam_on_buoi` | sẵn có | cả hai trang |

`mhsp.tiep_theo` cũ chuyển thành `mhsp.the {loai:'tiep_theo'}` (giữ tên cũ phát song song một mốc cho bản cache cũ của OBS, bỏ ở HT2).

### 4.4 HT1 — từng tính năng

**F-145 Bố cục** — như 4.2. `thanh-chu.html` viết lại phần CSS + bố trí (giữ tên id cũ nơi được để test cũ còn đúng); `man-hinh-san-pham.html` thêm hai mẫu
`sap_bat_dau` (logo / tên shop, đồng hồ đếm tới giờ live, lưới tối đa 8 món: ảnh + số + giá) và `cam_on_buoi` (số đơn đã chốt trong buổi, 3 món được chốt nhiều nhất,
lịch buổi sau nếu có, "Cảm ơn cả nhà"). Mẫu dùng ở HT2 nhưng vẽ ở HT1 để chụp ảnh duyệt.

**F-146 Phụ đề**
- `dao-dien` nghe `live.mai_noi {chu, moi}`: chữ là **cả câu đang nói** → gửi `mhsp.phu_de {chu: haiDongCuoi(chu), ai:'Mai', xong:false}` tối đa 4 lần / giây (gộp).
  Không có chữ mới 2,5 giây hoặc `live.mai_ngat` → `xong:true` → trang mờ dần sau 1,5 giây.
- Đội AI: `live.doi_noi {luot}` → hiện từng lượt theo thứ tự, mỗi lượt `ai: tên` (Q4), thời gian hiện = độ dài ước (`chu.length / 14` giây, tối thiểu 2) vì không có mốc tiếng từng lượt.
- **Lọc trước khi lên hình:** bỏ nhãn `[..]`, bỏ dòng `Hình:` (F-152), cắt ≤ 2 dòng × 42 ký tự (cắt theo từ). Không phụ đề lời người dẫn (không chép chính xác được).
- Cài đặt `obs.phu_de` (mặc định bật). `khanCap` / Dừng AI → không phụ đề.

**F-147 Thẻ "Cách đặt hàng" + cú pháp mẫu**
- Nội dung thẻ lấy từ cú pháp của shop (`sp.cuPhapChot`, `cachChotChung`) + cách xác nhận (Messenger) — **không phải chữ cố định**: 3 dòng
  "① Bình luận: **chốt 12 đỏ M**" · "② Shop nhắn Messenger xác nhận" · "③ Nhận hàng, kiểm rồi trả tiền" (dòng ③ theo cài đặt thanh toán: COD / chuyển khoản).
- Bật khi (luật `dao-dien`, mỗi lần qua cổng nhịp 4.9): (a) 20 giây sau `live.bat_dau`; (b) mỗi 5 phút (cài được 3–10); (c) `live.so_lieu.nguoi_xem` tăng ≥ 30 % và ≥ 5 người so với phút trước;
  (d) bình luận khớp mẫu hỏi cách mua (`/(dat|mua|chot) (sao|the nao|o dau|kieu gi)|lam sao (de )?mua|inbox|ib gia/` sau khi bỏ dấu — mẫu đặt trong `tu-khoa.js`);
  (e) bình luận chốt sai cú pháp (Bộ nhận chốt trả "không chắc") ≥ 2 lần trong 1 phút. Không bật lại trong 90 giây; đứng 10 giây.
- **Cú pháp mẫu đúng món** (`cu_phap_mau`): từ `con_hang` chọn phân loại còn nhiều nhất → "chốt 12 đỏ M" (theo `cuPhapChot`: món chỉ màu → "chốt 12 đỏ"; theo kg → "chốt 12 + 5kg"). Hết sạch → không ghi.

**F-148 Còn hàng thật**
- Thẻ món dòng "Còn:" dựng từ `con_hang`: nhóm theo màu, liệt kê size còn; `con ≤ 5` → ghi số "(2)"; `sap_het` → chữ cam; phân loại hết → không ghi. Hơn 3 màu → "Còn 5 màu · 4 size" + màn hình sản phẩm tự cho xem ảnh màu (luật F-151).
- Món hết sạch (`het`) → thẻ món đổi "Hết hàng" + `mhsp.the {loai:'het_hang', thay:[{so,ten}]}` (món cùng danh mục, Đang bán, còn hàng, gần giá nhất — tối đa 2) và báo Mai qua
  `doiAi.chenBanHang` / hàng gợi ý sẵn có. **Không bao giờ ghi số không đến từ kho.**

**F-149 Bình luận khách lên sóng**
- Điểm phát (một hàm `baoBinhLuanLenSong({binh_luan_id | ten, noi_dung})` trong `dao-dien`):
  - người dẫn bấm "Mai nói" cho gợi ý có `binh_luan_id` (`phong-ai.noiGoiY`, `phong-ai.js:568`) → tra bình luận theo id;
  - Mai dẫn chính bắt đầu trả lời câu hỏi đã xếp hàng (`mieng.xepCauHoi`, có `ten`, câu hỏi) → phát khi lấy câu ra nói;
  - Đội AI `doiAi.traLoi({cauHoi, ten})`.
- **Lọc (đều bằng mã, nghi thì không hiện):** `coThongTinCaNhan` (số điện thoại, CCCD), `gia-shop` (dãy số dài, link), danh sách lời tục (Q3), bình luận của chính Page, ẩn danh
  → tên "Một bạn"; độ dài ≤ 90 ký tự (dài hơn → cắt "…"). Tên: **từ cuối + "…"** (giống `tenGoi`), người đã xin ẩn tên (danh sách sẵn có trong `camOn`) → "Một bạn".
- Thẻ Z2 `loai:'binh_luan'`, đứng 8 giây, ưu tiên cao nhất (khách được trả lời là lúc tương tác tăng). Màn hình người dẫn: thẻ đang hiện có nút **"Ẩn"** → `mhsp.an_the`.
- Cài đặt `obs.binh_luan_len_song` (mặc định **bật**, #164). Ghi nhật ký `man_hinh` (id bình luận, không chép nội dung).

**F-150 Tiến trình + hiệu ứng chốt**
- `mhsp.trang_thai` → Z1 "Món 3/8" (đếm đoạn có món, không đếm mở đầu / kết); thẻ "Tiếp theo" (đã có, chuyển sang Z2) **không ghi thời gian** (không có dữ liệu ước — mục 2.5).
- `mhsp.chot` gom: máy chủ đếm trong cửa sổ 10 giây; ≥ 3 → một thông báo "3 chị vừa chốt 12" thay vì 3 lần; tối đa 2 thông báo / 10 giây. Tiếng "ting" (Q5, tắt mặc định) phát
  trong trang OBS bằng âm thanh ngắn có sẵn trong mã (không tải tệp ngoài), chỉ khi `obs.ting` bật.

**F-156 Video sản phẩm** (#169)
- **Dữ liệu** (trong JSON `san_pham.video`, không nâng cấp bảng): `{tep, mau, dung_thu?, loai, co_tieng, giay}`. `loai ∈ mac_thu | can_chat_lieu | xoay_360 | so_mau | khac`
  (mặc định `khac`); `co_tieng` mặc định `false`; `giay` = thời lượng **đo ở trình duyệt khi tải lên** (thẻ `<video>` đọc `duration` từ tệp — không cần thư viện), lưu cùng.
  `kiemDanhSachVideo`: tối đa **5** (`TOI_DA_VIDEO`), `giay` 1–600 hoặc `null` (video cũ).
- **Định dạng:** nhận thêm `.mov` khi là H.264 (byte đầu `ftyp` + nhãn `qt  `) — [CHƯA KIỂM đầu HT1: CEF 150 của OBS phát được MOV/H.264; HEVC thì báo]. Trình duyệt tải lên
  thử phát 1 khung (`canPlayType` + `loadeddata`); không phát được → báo "Video này OBS không phát được. Trên iPhone: Cài đặt → Camera → Định dạng → **Tương thích nhất**, quay lại."
- **Phát trên sóng:** `veVideo` bỏ `loop`; `muted = !co_tieng`; khi nguồn trình duyệt **lên sóng** (`obsSourceActiveChanged` = true) hoặc nội dung mới → `currentTime = 0; play()`.
  Hết video → giữ khung cuối + thẻ món, không đen màn. Màn hình người dẫn xem trước: luôn `muted`.
- **Về cảnh trước:** `saukhiAiChieu` dùng `giay` của video (+1 giây, trần 60) thay `VE_CA_HAI_VIDEO_MS`; video cũ không có `giay` → 35 giây như cũ. Người dẫn tự chiếu video → không tự về (như cũ).
- **Video có tiếng:** khi chiếu video `co_tieng` trên cảnh có tiếng → `mieng.tamNghe(giay)` (Mai không bắt đầu câu mới, câu đang nói nói nốt — dùng cờ sẵn có `boTiengCho` / `maiDangNoi`),
  Đội AI dời lượt kế (`dangPhat` chờ), và `song-obs.haNhac(giay)` (HT2, F-154). Người dẫn vẫn nói được.
- **Chọn video:** `dung('video', {so, mau_sac, loai})` chọn theo màu rồi loại, rồi cái đầu. `docLenh` hiểu "video mặc thử / cận vải / chất liệu / xoay / so màu" (+ màu).
  Màn Sản phẩm: mỗi video một dòng [ô chọn loại] [công tắc "Phát cả tiếng"] [màu] [thời lượng tự hiện].
- Video dựng thử (F-81) giữ luật cũ (không chiếu ở live thật).

**F-157 Báo lỗi sập không chép khóa** (mới, an toàn)
- `server/index.js` đầu tệp: `process.report.excludeEnv = true` (Node 26 có, đã chạy thử). `.claude/launch.json` thêm `--report-exclude-env`. Test: sinh báo cáo bằng
  `process.report.getReport()` → không có khóa `environmentVariables` chứa `OBS_MAT_KHAU`.
- Xóa các tệp cũ trong `data/tam-test/bao-cao-sap/` (**hỏi chủ dự án trước khi xóa**). Khuyên đổi mật khẩu WebSocket của OBS sau đó (OBS → Công cụ → Cài đặt WebSocket → tạo mật khẩu mới,
  dán lại ở Cài đặt → OBS).

### 4.5 HT2 — Đạo diễn hình bằng luật (F-151)

`server/dao-dien.js`: lớp `DaoDien({phat, bus, manHinh, caiDat, dongHo})`, phần quyết định là **hàm thuần** `quyetDinh(tt, sk, bayGio) → [hanhDong]` để test.

| # | Khi (sự kiện / điều kiện) | Hành động | Ưu tiên |
| --- | --- | --- | --- |
| L1 | Buổi `cho_live`, còn ≤ đếm ngược (Q2) tới giờ phát, đã bấm Lên sóng | cảnh **Sắp bắt đầu** + mẫu `sap_bat_dau` | kịch bản |
| L2 | `live.doan` có món, đoạn có dòng `Hình:` (F-152) | chiếu đúng hình đó | kịch bản |
| L3 | `live.doan` có món, không có dòng Hình | `gioi_thieu` (như cũ); 25 giây sau nếu món có video `mac_thu` → chiếu video đó (một lần mỗi đoạn) | luật |
| L4 | `live.doan` không món (mở đầu, giao lưu) | cảnh Phòng live (như cũ) | luật |
| L5 | Bình luận hỏi size / cân / cao (đã có `tu-van-size.js`) | bảng size tô dòng (giữ đường cũ) | luật |
| L6 | Bình luận hỏi màu ("có màu gì", "màu X còn không") của món đang nói | `anh` đúng màu (đã có dữ liệu `mau_sac`); nhiều màu → `trinh_chieu` | luật |
| L7 | Bình luận hỏi chất liệu / dày mỏng / co giãn | `chi_tiet`; có video `can_chat_lieu` → video | luật |
| L8 | F-147 điều kiện (a)–(e) | thẻ Cách đặt hàng | luật |
| L9 | Mai / Đội AI bắt đầu trả lời bình luận | thẻ bình luận (F-149) | luật (cao) |
| L10 | Phân loại / món hết | thẻ Hết hàng + thay thế (F-148) | luật (cao) |
| L11 | 90 giây không có bình luận nào trong lúc live | thẻ bình chọn nhanh ("Chị thích màu nào? Bình luận 1 hay 2") — dùng `binh-chon.js` sẵn có, tối đa 1 lần / 5 phút | luật (thấp) |
| L12 | Người dẫn / Mai nói "cận", "nhìn kỹ", "zoom" (docLenh mở rộng) | cảnh **Cận** 12 giây rồi về | người dẫn / Mai |
| L13 | Luồng yếu (F-153 vàng) | `mhsp.hieu_ung {kieu:'it'}`, không đổi cảnh tự động (chỉ người) | nguy cấp |
| L14 | Hết món cuối + đoạn kết thúc | mẫu `cam_on_buoi` (cảnh Cảm ơn khi bấm Kết thúc — F-155) | kịch bản |

Luật L5–L7 chỉ chạy cho **món đang giới thiệu** (đoạn hiện tại) — hỏi món khác thì để Director / Mai như cũ. Nhận biết câu hỏi bằng mẫu chữ bỏ dấu đặt trong `tu-khoa.js`, 0 đồng.

### 4.6 HT2 — Hình ghi trong kịch bản (F-152)

- **Không thêm trường.** Một dòng trong `loi_nhac` của đoạn: `Hình: bảng size` · `Hình: video mặc thử màu đỏ` · `Hình: cận cảnh` · `Hình: camera` · `Hình: cả hai` · `Hình: ảnh màu be` …
  Câu sau `Hình:` **đọc bằng `docLenh` sẵn có** (cùng ngữ pháp người dẫn nói) → không thêm bộ hiểu mới. Có thể thêm mốc: `Hình (sau 30 giây): video mặc thử` — tối đa 2 dòng Hình mỗi đoạn.
- `nghiep-vu/kich-ban.js`: hàm `tachHinh(loi_nhac) → {hinh:[{sau_giay, lenh}], loi_nhac_sach}`. **Mọi chỗ đọc `loi_nhac` để nói phải dùng `loi_nhac_sach`**:
  `tachLoiNhac`, `mieng.js` (`live.mai_kich_ban` ~459, `noiNguyenVan`), `doi-ai/dan-doi.js`, `tieng-gia.js` (làm sẵn tiếng), `kiem-noi` — test riêng: **chữ "Hình:" không bao giờ tới máy đọc**.
- KB1: lời dặn việc `viet` và `sua` (`ban-kich-ban.js`) thêm 1 luật: "mỗi đoạn có món, thêm tối đa 2 dòng `Hình:` chọn trong danh sách …, chỉ dùng video có thật của món (danh sách video
  kèm loại có trong thẻ sản phẩm gửi AI)". `kiemNhap` thêm lỗi vàng: dòng Hình không hiểu được / video không có. AI giả `gia-mau.js phieuSoanCungMai` thêm dòng Hình mẫu.
- Màn soạn kịch bản: dòng `Hình:` tô màu riêng (chip 🎬), bấm vào → ô chọn nhanh từ danh sách (không phải gõ).
- Lúc live: `dao-dien` nghe `live.doan` → đọc `hinh` của đoạn → L2 (và hẹn `sau_giay`). Người dẫn bấm khác → thắng như mọi khi.

### 4.7 HT2 — Sức khỏe luồng và kiểm trước live (F-153)

- `obs.js`: `eventSubscriptions = Scenes | Outputs | General` (`1<<2 | 1<<6 | 1<<0`); phát `'phat_doi'` từ `StreamStateChanged {outputActive, outputState}`; thêm hàm
  `trangThaiPhat()` (`GetStreamStatus`), `soLieu()` (`GetStats`), `batDauPhat()`, `dungPhat()`, `datDiaChiPhat(server, key)`, `kiemCauHinh()`.
  **Tự nối lại** chuyển từ vòng 15 giây của `ManHinhSanPham` vào `obs.js`: lùi dần 1 → 2 → 5 → 10 giây khi mất, 15 giây khi rảnh.
- `song-obs.js` vòng đo **mỗi 2 giây khi đang phát** (dừng khi không phát): tính trên cửa sổ 10 giây
  - **đỏ**: `outputReconnecting` · OBS không phát mà phiên `dang_live` > 5 giây · mất socket OBS;
  - **vàng**: `outputCongestion` > 0,3 trong ≥ 6 giây · khung rớt (output) > 2 % · khung rớt khi vẽ (render) > 2 % · `cpuUsage` > 85 % · `activeFps` < 25;
  - **xanh**: còn lại. Hồi phục cần xanh liên tục 20 giây (tránh nhấp nháy).
  - Phát `obs.suc_khoe {muc, ly_do, so_lieu}` cho Màn hình người dẫn → đèn OBS 3 màu (`nguoi-dan.js veDen`), `datNguy('obs_phat', …)` / `datVang('obs_phat', …)` với câu dễ hiểu:
    "Mạng tải lên yếu — tắt bớt ứng dụng / đứng gần cục phát wifi / cắm dây mạng" · "Máy đang quá tải — đóng trình duyệt khác" · "OBS đang nối lại với Facebook".
- **Kiểm trước khi lên sóng** (`GET /obs/kiem-tra-truoc-live`, nút ở khối Lên sóng và Cài đặt → OBS; chạy tự động khi bấm Lên sóng):

  | Mục | Cách đọc | Đạt khi | Sai thì chỉ |
  | --- | --- | --- | --- |
  | OBS nối được | `noi()` | có | mở OBS; nếu đang chế độ an toàn → mở lại bình thường |
  | Khung | `GetVideoSettings` | base = output = khung đã chọn | bấm "Tạo cảnh Moza" (đặt lại khung) |
  | Khung hình / giây | `GetVideoSettings` (fpsNumerator/Denominator) | 30 (chấp nhận 25–30) | Cài đặt → Video → FPS 30 |
  | Tốc độ bit | `GetProfileParameter` (`Output`/`Mode` → `SimpleOutput`/`VBitrate` hoặc chế độ Nâng cao) [CHƯA KIỂM tên khóa nâng cao] | 4.500–6.000 (dọc 1080×1920 coi như 1080p) | Cài đặt → Đầu ra → Tốc độ bit 4500 |
  | Khung khóa | chế độ Nâng cao: tham số bộ mã hóa [CHƯA KIỂM]; chế độ Đơn giản OBS tự 2 giây | 2 giây | Cài đặt → Đầu ra → Khoảng khung khóa 2 |
  | Dịch vụ phát | `GetStreamServiceSettings` — **chỉ lấy `streamServiceType` và tên dịch vụ, bỏ ngay `key`, không ghi đâu** | Cách A: không cần. Cách B: nếu dịch vụ "Facebook Live" và khung dọc → nhắc tích "Bỏ qua khuyến nghị…" | (hình chỉ chỗ tích) |
  | Camera | `GetSceneItemList` cảnh Phòng live có nguồn không phải của MOZA | có | thêm camera vào cảnh "Moza · Phòng live" |
  | Micro | `GetInputList` (kiểu `wasapi_input_capture`) + `GetInputMute` | có, không tắt tiếng | — |
  | Facebook | quyền Page, Page ≥ 100 người theo dõi (`GET /{page}?fields=followers_count`) | có | (giải thích điều kiện của Meta) |

  Mỗi mục: ✓ / ⚠ / ✗ + một câu sửa. ✗ ở "OBS nối được", "Camera" → không cho Lên sóng; ⚠ vẫn cho (người quyết).

### 4.8 HT2 — "Tạo cảnh Moza" nâng cấp (F-154)

Giữ chạy lại không nhân đôi (`taoNeuChua`, mã 601). Thêm:

| Thứ | Làm bằng | Ghi chú |
| --- | --- | --- |
| Cảnh **Moza · Sắp bắt đầu** | `CreateScene` + nguồn Màn hình sản phẩm toàn khung + Thanh chữ | nội dung do mẫu `sap_bat_dau` |
| Cảnh **Moza · Cận** | `CreateSceneItem` lồng cảnh Phòng live, `SetSceneItemTransform` phóng 1,6 × lấy giữa (dọc: vùng y 25 %–75 %), + Thanh chữ | không cần camera thứ hai (#166) |
| Cảnh **Moza · Cảm ơn** | như Sắp bắt đầu | mẫu `cam_on_buoi` |
| Chuyển cảnh | `SetCurrentSceneTransition('Fade' — tìm theo kiểu `fade_transition` qua `GetSceneTransitionList`)`, `SetCurrentSceneTransitionDuration(300)` | |
| Nhạc nền (#167) | Cài đặt → OBS: ô chọn **"Nguồn nhạc"** và **"Micro người nói"** từ `GetInputList` (MOZA đoán sẵn: tên có "nhạc/music/bgm"; micro là `wasapi_input_capture` đầu tiên). Có nguồn nhạc → `CreateSourceFilter` trên nguồn nhạc: `compressor_filter` `{ratio:10, threshold:-35, attack_time:10, release_time:700, output_gain:0, sidechain_source:<micro>}` tên "Moza · Hạ nhạc" | Không có nhạc → bỏ qua. Cảnh báo bản quyền ngay cạnh ô |
| Hạ nhạc khi video có tiếng | `song-obs.haNhac(giay)`: `GetInputVolume` → `SetInputVolume(-18 dB tương đối)` → hẹn trả lại; mất kết nối giữa chừng → khi nối lại trả mức cũ | Tiếng Mai: Mai phát qua loa máy (`HttpAudio` tới trình duyệt người dẫn) → nếu shop thu tiếng Mai bằng "Âm thanh máy tính" thì chọn nguồn đó làm điều khiển thứ hai [CHƯA KIỂM: một bộ lọc chỉ nhận 1 nguồn điều khiển → tạo 2 bộ lọc nối tiếp] |
| Màn hình sản phẩm nhỏ ở Cả hai | tọa độ Z3 (4.2) | sửa `positionY:700` cũ |

### 4.9 Cổng nhịp và quyền ưu tiên (chung F-151 → F-155)

- Thứ tự thắng: **người dẫn** (`boi:'nguoi'`, khóa 20 giây — giữ) > **nguy cấp** (L10, L13, Dừng mọi thứ) > **kịch bản** (L1, L2, L14) > **luật** > **Mai** (`chieu_man_hinh`, Director).
- **Đổi cảnh OBS:** ≤ 1 lần / 8 giây do máy (người thì không giới hạn). **Đổi nội dung màn hình sản phẩm:** ≤ 1 lần / 6 giây do máy, trừ ưu tiên cao hơn.
- **Thẻ Z2:** hàng đợi ưu tiên; thẻ đứng tối thiểu 6 giây; trùng loại trong 90 giây bỏ.
- **Dừng mọi thứ (`khanCap`) hoặc Dừng AI:** Đạo diễn ngừng mọi luật tự động + Mai không đổi hình; chỉ người dẫn đổi. Phụ đề tắt. Đồng hồ, thẻ món, còn hàng vẫn hiện (dữ liệu thật).
- **Hai chế độ (#90) giữ nguyên:** chế độ gợi ý (người thật dẫn) → luật đổi **nội dung** màn hình sản phẩm và thẻ, **không tự đổi cảnh OBS** (chỉ gợi ý như cũ); Mai / Đội AI dẫn → tự đổi cảnh.
- **Buổi tập:** mọi thứ chạy, OBS mô phỏng nếu chưa nối; F-155 không gọi Facebook, không phát thật.

### 4.10 HT2 — Nút "Lên sóng" / "Kết thúc" (F-155, #163)

**Trạng thái** (`song-obs.trangThai().len_song`): `chua` → `dang_kiem` → `cho_xac_nhan` → `dang_tao_live` → `dang_noi` → `dem_nguoc` → `tren_song` → `dang_ket_thuc` → `xong` | `loi`.

**Lên sóng — cách A (có quyền `pages_manage_posts`):**
1. Bấm **Lên sóng** (khối Lên sóng / chỗ "Bắt đầu live") → chạy kiểm (4.7). ✗ → dừng, chỉ chỗ sửa.
2. Nút đổi thành **"Phát ngay — bấm lần nữa"** (đếm 5 giây, hết thì trở lại) = bước người xác nhận. Không có đường API nào tới bước 3 mà thiếu mã xác nhận một lần
   (`POST /song/len {xac_nhan: <mã từ bước 1>}`, mã hết hạn 10 giây, dùng một lần).
3. `POST /{page-id}/live_videos?status=LIVE_NOW` với `title` = "{Tên shop} — {n} món hôm nay", `description` = "Bình luận theo mẫu: {cú pháp chung}. Shop nhắn Messenger xác nhận." + danh sách
   món (số · tên · giá) — **dựng bằng mã từ kịch bản**, không tốn AI. Nhận `id`, `secure_stream_url`.
4. Tách `secure_stream_url` → `server` (đến hết `/rtmp/`) + `key` → `SetStreamServiceSettings({streamServiceType:'rtmp_custom', streamServiceSettings:{server, key, use_auth:false}})`.
   **Khóa chỉ sống trong bộ nhớ của lời gọi này**: không ghi nhật ký, không cơ sở dữ liệu, không gửi về trình duyệt; lỗi in ra đã che.
5. Cảnh **Sắp bắt đầu** → `StartStream` → chờ `StreamStateChanged outputActive=true` (≤ 20 giây).
6. Gắn phiên với live vừa tạo (`live.ganLive(phienId, id)` trực tiếp — không phải dò `quet()`), phát `live.bat_dau`. Đếm ngược (Q2) trên mẫu `sap_bat_dau`; Mai chào chờ người vào
   (nếu chế độ Mai dẫn — dùng đoạn `mo_dau` như cũ).
7. Hết đếm ngược → cảnh chính (Cả hai nếu đoạn đầu có món, không thì Phòng live) → `tren_song`.
- Hỏng ở 3 (thiếu quyền `FB_THIEU_QUYEN`, Page < 100 người theo dõi…) → báo câu dễ hiểu, gợi ý cách B. Hỏng ở 4–5 sau khi đã tạo live → `POST /{id}?end_live_video=true` để không để lại live
  treo; báo lỗi. Đã có live đang phát trên Page (do người tự mở) → không tạo thêm, hỏi "Dùng buổi đang phát?".

**Lên sóng — cách B (không có quyền / shop chọn):** bước 1–2 như trên → cảnh Sắp bắt đầu → `StartStream` (dùng khóa người đã dán trong OBS) → như hiện nay `phong-live` dò ra live
(nếu Facebook đòi bấm "Phát trực tiếp" trên Live Producer, màn hình nhắc). OBS đã phát sẵn (người tự bấm trong OBS) → không gọi `StartStream` lần hai.

**Kết thúc:** nút **Kết thúc** (giữ 2 giây — thanh chạy trên nút; không hộp thoại) → mẫu `cam_on_buoi` + cảnh **Cảm ơn** + Mai chào kết (đoạn `ket_thuc`) → 20 giây (cài được) →
`StopStream` → cách A: `end_live_video=true` → `live.ketThucPhien` (đường cũ). Mất mạng giữa chừng → `phong-live` tự kết thúc như VH1 (giữ).

**API mới** (`server/api/song.js`, gắn `/api`): `GET /song` (trạng thái), `POST /song/kiem` (kiểm + mã xác nhận), `POST /song/len {xac_nhan, cach?:'a'|'b'}`, `POST /song/ket-thuc {giu_ms}`,
`GET /obs/nguon-am-thanh` (cho ô chọn nhạc / micro), `PUT /obs` thêm `nguon_nhac`, `nguon_noi`, `phu_de`, `binh_luan_len_song`, `ting`, `dem_nguoc_giay`, `cam_on_giay`.
Mã lỗi mới: `OBS_CHE_DO_AN_TOAN`, `OBS_KHONG_PHAT`, `SONG_CHUA_XAC_NHAN`, `SONG_DANG_PHAT`, `FB_PAGE_CHUA_DU_DIEU_KIEN`.

**Facebook giả** (`server/facebook/meta-gia.js` + `gia.js`): thêm `POST /{page}/live_videos` (trả id + `secure_stream_url` giả), `end_live_video`, và kịch bản lỗi thiếu quyền / Page nhỏ.
**OBS giả:** chuyển `obsGia()` ra `test/ho-tro-obs.js`, thêm `StartStream/StopStream` (phát `StreamStateChanged`), `GetStreamStatus` (đặt nghẽn / rớt khung theo test),
`GetStats`, `GetVideoSettings`, `GetProfileParameter`, `SetStreamServiceSettings` (ghi lại để test kiểm `rtmp_custom`, **và kiểm khóa không xuất hiện trong nhật ký**), `GetInputList`, `CreateSourceFilter`.

### 4.11 Dữ liệu, cài đặt — không nâng cấp bảng

- Video: JSON sẵn có (4.4 F-156). Kịch bản: dòng `Hình:` trong `loi_nhac` (4.6). Live: `phien_live` đã có cột mã live Facebook (dùng `ganLive`).
- Cài đặt khóa `obs` thêm: `nguon_nhac`, `nguon_noi`, `phu_de` (true), `binh_luan_len_song` (true), `ting` (false), `dem_nguoc_giay` (60), `cam_on_giay` (20), `cach_len_song` ('tu_dong' = A nếu có quyền).
  `mac-dinh.json` khóa mới `dao_dien`: `{cach_dat_moi_phut:5, the_toi_thieu_giay:6, doi_canh_toi_thieu_giay:8, im_lang_binh_chon_giay:90, video_tu_chieu_sau_giay:25, can_canh_giay:12, nguoi_xem_tang:0.3}`.
- Facebook: `QUYEN_CAN` thêm `pages_manage_posts` **dạng tùy chọn** (thiếu không đỏ — chỉ báo "Lên sóng một nút cần quyền này"); `cai-dat-facebook.js` thêm tên quyền dễ hiểu.
- Chỉ thêm tệp nâng cấp `027` nếu bước nào thật cần (dự kiến **không**).

### 4.12 Giao diện người dùng (tệp)

| Tệp | Thay đổi |
| --- | --- |
| `public/thanh-chu.html` | bố cục 4.2, Z1–Z6, nghe `mhsp.trang_thai/phu_de/the/an_the/hieu_ung`, chế độ ít hiệu ứng, tiếng ting |
| `public/man-hinh-san-pham.html` + `public/js/man-hinh-san-pham.js` | mẫu `sap_bat_dau`, `cam_on_buoi`; video phát một lần, có tiếng theo cờ, chạy lại khi lên sóng (`obsSourceActiveChanged`); nghe `mhsp.hieu_ung` |
| `public/js/man-hinh/san-pham.js` | video: tối đa 5, loại, công tắc tiếng, đo thời lượng, thử phát, nhận `.mov` |
| `public/js/man-hinh/len-song.js` | nút **Lên sóng / Kết thúc** (bấm 2 lần / giữ 2 giây), danh sách kiểm ✓⚠✗, phím `4` = Cận, nút Ẩn thẻ bình luận |
| `public/js/man-hinh/nd-thanh.js` + `nguoi-dan.js` | đèn OBS 3 màu theo `obs.suc_khoe`, báo đỏ / vàng mới |
| `public/js/man-hinh/cai-dat-obs.js` | mục "Trên sóng" (4 công tắc + 2 ô số), ô chọn Nguồn nhạc / Micro, nút Kiểm tra trước khi lên sóng, cách lên sóng A/B; bỏ bước "chép khóa" khỏi hướng dẫn khi có quyền |
| `public/js/man-hinh/soan-kich-ban.js` | chip 🎬 cho dòng Hình, chọn nhanh |

### 4.13 Chi phí

0 USD lúc live (mọi quyết định bằng mã; chữ phụ đề có sẵn). KB1 thêm ~40 token / đoạn cho dòng Hình → < 0,001 USD mỗi kịch bản. Phép thử thật ≤ **0,02 USD** (một nháp ngắn).
Facebook API: miễn phí. OBS: miễn phí.

### 4.14 Chỉnh sau khi rà độc lập với mã (28/10/2026) — **bắt buộc theo, đè lên chỗ khác của mục 4 nếu mâu thuẫn**

Một nhóm rà riêng đọc lại mã đối chiếu từng chỗ thiết kế: 6 lỗi đỏ (sẽ hỏng), 11 vàng (nên sửa). Đã sửa thiết kế như sau.

**Đỏ**

| # | Chỗ | Vấn đề trong mã | Chốt |
| --- | --- | --- | --- |
| R1 | 4.6 F-152 | Dòng không nhãn được gộp vào lời người nói trước: `tachLoiNhac` (`nghiep-vu/kich-ban.js:59-71`), `tachThoai` (`nghiep-vu/doi-ai.js:217-283`, dòng 276); Mai dẫn chính còn đọc cả lời người dẫn (`yDoan`, `mieng.js:124-135`, `tenDoan` :140, :282). Danh sách "chỗ phải sửa" ở 4.6 sai: tiếng làm sẵn là `doi-ai/phong-thu.js` (`lamTiengDoan` :425, `coSan` :455), `dan-doi.js:328 phatDanDoan`, `api/doi-ai.js:109-155` (nghe thử); `tieng-gia.js` là giọng người dẫn giả; không có `kiem-noi` | **Lọc dòng `Hình…:` ngay trong 3 hàm gốc** `tachLoiNhac`, `tachThoai` và bản phía trình duyệt `public/js/man-hinh/nd-mon.js tachLoiNhac` — mọi nơi gọi tự sạch, không bắt từng nơi dùng `loi_nhac_sach`. Chỗ hiện chữ thô (`director.js:119`, `phong-ai.js:339`, `bat-dau-live.js:158`, `api/dien-tap.js:211`) dùng `tachHinh().loi_nhac_sach`. Test: `yDoan`, `cauMaiTheoKichBan`, `tachThoai().luot`, `phatDanDoan`, `lamTiengDoan` không chứa "Hình" |
| R2 | 4.6 KB1 | `viet` / `sua` trả JSON chặt (`LUOC_DO`, `additionalProperties:false`, `soan-kich-ban.js:35-48, 314-331`); chữ dựng lại bằng `vietMotDoan` (:209); `sua` thay cả đoạn (`ban-kich-ban.js:457-458`) → dòng Hình viết tay bị xóa | **Thêm trường `hinh: string[]` (≤ 2) vào hai lược đồ đoạn** (Mai cùng dẫn + Đội AI / Radio), `vietMotDoan` in ra thành dòng `Hình: …`; `sua` trả `hinh` rỗng / thiếu → **giữ dòng Hình cũ** của đoạn. Kịch bản lưu vẫn chỉ `{san_pham_id, loi_nhac}` (không thêm cột) |
| R3 | 4.6 `kiemNhap` | `NHAN_DONG` (`soan-kich-ban.js:532`) bắt "Hình:" → lỗi đỏ "không phải nhân vật Đội AI" (:599-603), chặn Duyệt; "(sau 30 giây)" → `cacSo` báo vàng "số 30 lạ" | Bỏ qua dòng Hình trong vòng `NHAN_DONG` và `chuDeKiemSo`; dòng Hình được kiểm riêng bằng `tachHinh` (không hiểu được / video không có → vàng) |
| R4 | 4.6 / L2 | `docLenh` cần động từ đầu (`man-hinh-san-pham.js:200`); không hiểu "cận cảnh", "mặc thử"; "(sau 30 giây)" bị đọc thành món số 30; `lamLenh` đặt `boi:'nguoi'` + khóa 20 giây; `khiCoSuKien` (:425-427) tự chiếu `gioi_thieu` mỗi `live.doan` | `tachHinh` **cắt "(sau N giây)" trước**, rồi gọi `docLenh('chiếu ' + phần còn lại, {soDangNoi: số món của đoạn})`; mở rộng `docLenh`: "cận / cận cảnh / zoom" → `{canh:'can'}`, loại video ("mặc thử", "cận vải / chất liệu", "xoay", "so màu"); thêm `can` vào `CANH`, `TEN_CANH`. Kết quả chạy bằng `chieu(..., {boi:'tu_dong'})` / `chuyenCanh(..., {boi:'ai'})`, **không qua `lamLenh`**. Đoạn có dòng Hình → **thay** `gioi_thieu` tự động (không chiếu hai lần) |
| R5 | 4.10 F-155 | `live.ganLive` (`live.js:135`) chỉ ghi CSDL; `phongLive.gan()` (`phong-live.js:211`) còn mở luồng bình luận, số xem, hẹn tự nhận AI, đọc bù F-132, phát `live.bat_dau`, chạy `khiGan` (F-73, F-97, `dich-vu.js:161`). `quet()` (15 giây + webhook `live_videos`, `dich-vu.js:105`) có thể gắn trước → `live.bat_dau` hai lần; live cũ còn → `nhieu_live`; gắn trước khi Facebook liệt kê LIVE → "mất tín hiệu" (:122-141). `live.bat_dau` lập tức đổi hình / Mai mở lời / Đội AI phát → **đè đếm ngược** | Thêm **`phongLive.ganLiveMoza(phienId, liveFb)` đi qua `gan()`**; nhớ `liveFbMoza` để `quet()` chỉ gắn đúng live đó và không báo `nhieu_live` vì live cũ; tạm hoãn "mất tín hiệu" 60 giây đầu. **Đếm ngược chạy TRƯỚC khi gắn:** OBS đã phát cảnh Sắp bắt đầu (khách vào thấy đồng hồ), MOZA chỉ gọi `ganLiveMoza` khi hết đếm ngược → `live.bat_dau` đúng lúc vào cảnh chính. Bình luận trong lúc đếm ngược được đọc bù nhờ F-132 |
| R6 | 4.8 Cận | Thanh chữ nằm trong cảnh Phòng live (`obs.js:154`) → lồng cảnh đó phóng 1,6× làm chữ phóng to, bị cắt | Cảnh Cận **thêm trực tiếp các nguồn camera** (mục trong cảnh Phòng live không phải của MOZA) với cắt / phóng, **cộng Thanh chữ giữ nguyên cỡ** ở trên cùng. Chạy lại "Tạo cảnh Moza" sau khi đổi camera (như hiện nay) |

**Vàng**

| # | Chỗ | Chốt |
| --- | --- | --- |
| Y1 | 4.11 `PUT /obs` | Hiện gọi `obs.dong()` mỗi lần lưu (`api/man-hinh.js:72`) → bật / tắt phụ đề giữa live làm rớt OBS. **Chỉ ngắt khi đổi `cong` hoặc `mat_khau`** |
| Y2 | 4.7 tự nối lại | `obs.dong()` dùng cho cả "nối lại" và "tắt hẳn" → thêm `dong({vinhVien})`; vòng tự nối dừng khi tắt hẳn / trong test. OBS giả thứ hai ở `nhin-mon.test.js:40` cũng chuyển sang `test/ho-tro-obs.js` |
| Y3 | 4.10 khóa luồng | `SetStreamServiceSettings` **lưu khóa vào hồ sơ OBS** (`service.json`) và ghi đè dịch vụ "Facebook Live" người đã cài. Chốt: trước khi đặt, MOZA **đọc và nhớ trong bộ nhớ kiểu dịch vụ cũ** (không đọc khóa cũ ra ngoài — giữ nguyên đối tượng để trả lại); sau Kết thúc **trả lại cài đặt cũ** → khóa live vừa dùng (đã hết hiệu lực khi live kết thúc) không còn trong OBS và cách B vẫn chạy. Ghi rõ trong hướng dẫn: "khóa một lần, hết buổi là vô hiệu" |
| Y4 | 4.4 F-157 | `.claude/launch.json` (đang sửa, chưa lưu Git) còn `--heapsnapshot-near-heap-limit=1` và `--require=./data/tam-test/do-sap.js` — ảnh bộ nhớ chứa **mọi** khóa trong bộ nhớ, `excludeEnv` không chặn được. **Chốt: bỏ các cờ gỡ lỗi này** (hỏi chủ dự án vì tệp đang sửa dở), giữ `--report-exclude-env` nếu còn cần báo cáo sập; xóa ảnh bộ nhớ / báo cáo cũ trong `data/tam-test/` (hỏi trước) |
| Y5 | 4.11 quyền | Thêm vào `QUYEN_CAN` làm Page đỏ (`ket-noi.js:277` đòi đủ mọi quyền) → **danh sách riêng `QUYEN_TUY_CHON = ['pages_manage_posts']`**. Hàm Facebook mới `taoLive`, `ketThucLive` thêm vào `BAT_BUOC` (`giao-dien.js:20`), `gia.js`, `that.js`, `meta-gia.js`, `hanh-vi-meta.json`; sửa `hop-dong-facebook.test.js:119` (26 → 28), `facebook-nen.test.js:61` |
| Y6 | 4.4 F-156 Mai chờ video | `boTiengCho` là **bỏ** tiếng đang chờ, không phải tạm dừng; ở chế độ Mai cùng dẫn tiếng micro chảy liên tục vào máy đọc (`guiAm` :583) và nhiều đường gọi `m.ket.hoi` trực tiếp (`nhipDan` / `giaoLuot`, đính chính, chạm trả lời, tự nhận AI, `mai_kich_ban` :452). Chốt: cổng **`m.tamNgheDen`** trong `mieng.js` — trong thời gian đó bỏ `nhipDan`, **giữ hàng** `hoi` / `duaNguCanh` (gửi sau), **ngừng `guiAm`**; video có tiếng **chỉ bắt đầu khi `!maiDangNoi()`** (máy chủ chờ tối đa 3 giây rồi mới phát `mhsp.hien` video). Đội AI: thêm `s.choDen` kiểm trong `nhipDan` (`dan-doi.js:625`) trước khi chọn lượt kế |
| Y7 | 4.4 F-149 | `xepCauHoi` / `doiAi.traLoi` không mang mã bình luận; `ten` đã rút gọn; `cauHoi` là lời Director diễn lại, không phải bình luận gốc; hai hàm chỉ **xếp hàng**. Chốt: truyền thêm **`binhLuanIds`** suốt đường (Director → `giaoMai` → `xepCauHoi` / `traLoi` / `mieng.hoi` ở `phong-ai.js:446`); **phát thẻ lúc thật sự bắt đầu nói**: `layCauHoi` (`mieng.js:1031`, có thể gộp nhiều câu → hiện bình luận đầu) và `batDauPhat` của Đội AI với `loai==='trả lời người xem'`; chữ hiện là **bình luận gốc** tra theo id; `noiGoiY` đi qua `traLoi(tuNguoiDan:true)` → **không phát hai lần** (bỏ qua `tuNguoiDan` ở `traLoi`, phát ở `noiGoiY`) |
| Y8 | 4.4 F-147 | Trùng F-70: `ChotDon.nhacCachChot` (`chot-don.js:371`) đã có ngưỡng (người bình luận mới, người xem +20 % / 3 phút, hỏi mà chưa chốt; ≤ 1 lần / 5 phút), phát `live.nhac_cach_chot {vi_du}`, `viDuChot` (:694); `tu-khoa.laIb` có sẵn. **Chốt: thẻ Cách đặt hàng hiện khi có `live.nhac_cach_chot` (+ 20 giây sau khi bắt đầu), dùng `viDuChot`** — bỏ bộ ngưỡng (a)–(e) riêng; chỉ thêm điều kiện "chốt sai cú pháp ≥ 2 lần / phút" vào chính `nhacCachChot` nếu chưa có |
| Y9 | 4.2 bố cục | Thiếu chỗ cho lớp đang có: `#dinh-chinh` (đính chính F-105 — quan trọng về luật), `#binh-chon`, `#cam-on`, `#tren-mon`. Chốt: **đính chính → Z2 ưu tiên cao nhất (đè mọi thẻ)**; bình chọn → thẻ Z2; cảm ơn chạy ngang → dải ngay trên Z6 (y 1300); `#tren-mon` ("Tiếp theo") → thẻ Z2. Trang OBS không biết cảnh hiện tại (`canh.cap_nhat` không phải `mhsp.*`) → `mhsp.trang_thai` thêm `canh` để ẩn Z4 ở Sắp bắt đầu / Cảm ơn. Ở cảnh Sản phẩm, thanh dưới của màn hình sản phẩm (`thanhDuoi`) trùng Z4 → bỏ `thanhDuoi` khi có Thanh chữ (thẻ món Z4 thay) |
| Y10 | 4.4 F-146 | `live.mai_noi` phát theo từng mẩu chữ (nhiều lần / giây), chữ là **cả lời từ lần nghỉ > 2 giây trước**, và chữ tới **trước tiếng** (tiếng còn đệm, `phatDen`). Chốt: phụ đề **canh theo `phatDen`** — chữ hiện theo tỉ lệ thời gian tiếng đã phát (ước ký tự / giây từ độ dài chữ và `phatDen`), gộp ≤ 4 lần / giây; chỉ lấy câu cuối của lời dài |
| Y11 | 4.4 F-156 | Kiểm `ftyp` hiện tại (`san-pham.js:198`) **đã nhận MOV và lưu thành `.mp4`**; HEVC không phân biệt được bằng byte đầu; `canPlayType` của trình duyệt tải lên không phải CEF của OBS. Chốt: bỏ việc "nhận thêm .mov" (đã có); thông báo HEVC chỉ là **gợi ý** khi trình duyệt không phát được; kiểm thật trên OBS ở phép thử thật. Ô xem trước ở `len-song.js:23` → thêm `?xem_truoc=1`, **luôn tắt tiếng** (nếu không, tiếng video ra loa phòng và lọt micro Mai) |
| Y12 | 4.5 L11 | Bình chọn có giới hạn `toi_da_moi_buoi: 2` (F-86, `binh-chon.js`) → L11 tuân theo giới hạn đó (≤ 2 / buổi), không phải 1 / 5 phút |

**Test sẽ phải sửa:** `man-hinh-san-pham.test.js:240` (video có thêm `loai`, `co_tieng`, `giay` mặc định), `:168-193` (giữ — cổng nhịp đặt trong `dao-dien`, **không** trong `chieu` /
`chuyenCanh`), `so-lieu-nhip.test.js:100-106` (giữ phát `mhsp.tiep_theo`), `nhan-ai.test.js:46` (giữ `id="nhan-ai"` ở cả hai trang), `facebook-nen.test.js:61`, `hop-dong-facebook.test.js:119`.

**Đặc tả (theo `SPEC.md`):** Cách A (MOZA **tạo** live Facebook, đặt tiêu đề / mô tả) **vượt #163** (chỉ cho bấm phát / dừng OBS) và "Ngoài phạm vi" (SPEC 1368) → nếu chủ dự án chọn A ở Q1,
ghi quyết định mới mở rộng #163 khi duyệt tài liệu này.

**Đã kiểm đúng:** `ws.js:59-65` (dưới PIN trang OBS chỉ nhận `mhsp.*`), `DUONG_OBS` chỉ GET; `khanCap` không được `man-hinh-san-pham.js` đọc; `stream_url` = 0 kết quả; `obs.js` chỉ Scenes, vòng 15 giây ở
`ManHinhSanPham:250`; video tối đa 3, MP4/WebM, `muted loop`, 35 giây; đoạn kịch bản `{san_pham_id, loi_nhac}`; `live.doi_noi`; `nguoi-dan.js:7`; `coThongTinCaNhan`, `cuPhapChot`,
`cachChotChung`, `tenGoi`, `phieuSoanCungMai` có; nguồn trình duyệt đã `reroute_audio:true`; tên lệnh obs-websocket khớp giao thức 5.x.

## 5. Kế hoạch triển khai — mỗi bước chạy test liên quan rồi commit

**HT1** (Sonnet 5.5 · Medium; bước 4, 7 Opus · Medium) — tag trước `truoc-ht1`, tag xong `ht1-man-live`:

| Bước | Việc | Test |
| --- | --- | --- |
| 0 | F-157 báo lỗi sập không chép khóa; xin phép xóa tệp cũ | `test/ht1-man-live.test.js` (báo cáo không có env) |
| 1 | Tra [CHƯA KIỂM]: MOV/HEVC trên CEF 150 (vài lượt tìm); ghi ngày tra `SPEC.md` mục 6 | — |
| 2 | F-145 bố cục + token + hai mẫu `sap_bat_dau`, `cam_on_buoi` (vẽ) | ảnh xem thử dọc + ngang |
| 3 | `dao-dien.js` khung sườn (hàm thuần + cổng nhịp 4.9 phần thẻ) + `mhsp.trang_thai`, `mhsp.the` | đồng hồ giả: hàng đợi, 6 giây, 90 giây |
| 4 | F-156 video (dữ liệu, tải lên, phát một lần, về theo thời lượng, tiếng → Mai chờ) | `man-hinh-san-pham.test.js` mở rộng; 5 video; `.mov`; video cũ 35 giây |
| 5 | F-148 còn hàng + hết hàng / thay thế; F-147 thẻ cách đặt + cú pháp mẫu | 5 điều kiện bật; không bật lại 90 giây; cú pháp đổi khi hết |
| 6 | F-146 phụ đề (Mai + Đội AI), lọc nhãn | gộp 4 lần / giây; `xong` sau 2,5 giây; Dừng AI tắt |
| 7 | F-149 bình luận lên sóng + lọc + nút Ẩn + `tu-tuc.json`; F-150 tiến trình + gom chốt | số điện thoại / link / tục không lên; 10 đơn / 5 giây → ≤ 2 thông báo |
| 8 | `npm test` đủ; bản xem thử `moza-ai-gia` buổi tập Đội AI dẫn: ảnh dọc + ngang (thẻ món, còn hàng, cú pháp, phụ đề, thẻ cách đặt, bình luận, video); ghi Kết quả HT1, `BAN-GIAO.md`, `CLAUDE.md` | |

**HT2** (Opus 5.5 · Medium) — tag trước `truoc-ht2`, tag xong `ht2-dao-dien-hinh`:

| Bước | Việc | Test |
| --- | --- | --- |
| 0 | Tra [CHƯA KIỂM]: tên khóa bitrate / khung khóa chế độ Nâng cao (`GetProfileParameter`); `pages_manage_posts` cho người có vai trò ứng dụng; một bộ lọc nén có 1 nguồn điều khiển | — |
| 1 | `test/ho-tro-obs.js` (OBS giả mở rộng) + `obs.js` lệnh mới, Outputs, tự nối lại lùi dần | nối / mất / nối lại; chế độ an toàn |
| 2 | F-153 `song-obs.js` sức khỏe + kiểm trước live + đèn 3 màu | nghẽn → vàng, rớt khung → vàng, nối lại → đỏ, hồi 20 giây |
| 3 | F-154 Tạo cảnh nâng cấp (3 cảnh, Cận, mờ dần, hạ nhạc, chọn nguồn âm thanh) | chạy 2 lần không nhân đôi; có / không nhạc |
| 4 | F-151 luật L1–L14 trong `dao-dien.js` + cổng nhịp + khanCap + hai chế độ | mỗi luật một test; người dẫn thắng; ≤ 1 cảnh / 8 giây |
| 5 | F-152 `tachHinh` + mọi chỗ đọc `loi_nhac` dùng bản sạch + lời dặn KB1 + `kiemNhap` + chip 🎬 + AI giả | **"Hình:" không tới máy đọc** (mieng, Đội AI, làm sẵn tiếng); đổi đoạn → đúng hình; hẹn 30 giây |
| 6 | F-155 Lên sóng / Kết thúc cách A + B, Facebook giả `live_videos`, mã xác nhận một lần | không có đường tới `StartStream` thiếu xác nhận; khóa không vào nhật ký; lỗi sau khi tạo → end_live_video; OBS đã phát → không gọi lại |
| 7 | Phép thử thật KB1 dòng Hình ≤ 0,02 USD (báo trước khi chạy; chưa có khóa → hoãn) | sổ chi phí mục 12 |
| 8 | `npm test` đủ; bản xem thử buổi tập Đội AI dẫn với kịch bản có dòng Hình (ảnh khối Lên sóng, đèn OBS, cảnh mô phỏng); Kết quả HT2, `BAN-GIAO.md`, `CLAUDE.md`, việc chủ dự án | |

## 6. Những chỗ dễ sai — đã tính trước

1. **"Hình:" bị đọc lên sóng** — một chỗ quên dùng `loi_nhac_sach` là Mai đọc "Hình bảng size". Chặn bằng test quét mọi đường tới máy đọc (bước HT2-5) và `kiem-loi-noi` coi "Hình:" là lỗi đỏ.
2. **Khóa luồng rò rỉ** — qua nhật ký, thông báo lỗi, `trangThai()` gửi trình duyệt, báo cáo sập. Chặn: khóa không bao giờ gán vào đối tượng sống lâu; hàm che `cheKhoa()` cho mọi lỗi từ Facebook / OBS;
   F-157; test quét nhật ký + dữ liệu WebSocket sau Lên sóng.
3. **Live treo trên Facebook** (đã tạo nhưng OBS không phát) — luôn `end_live_video` khi bước sau hỏng; khi mở lại MOZA thấy live `LIVE_NOW` không có dữ liệu của mình → hỏi kết thúc.
4. **Phát hai lần** — người bấm Start trong OBS rồi bấm Lên sóng: kiểm `GetStreamStatus.outputActive` trước `StartStream`.
5. **OBS bỏ khung dọc khi dùng dịch vụ "Facebook Live"** — cách A tránh; cách B kiểm và nhắc.
6. **Video có tiếng chồng tiếng Mai** — Mai chờ; nếu Mai đang giữa câu thì video chờ câu xong (≤ 3 giây) rồi mới phát tiếng.
7. **Trang OBS đang chạy ngầm** — video bắt đầu dở: dùng `obsSourceActiveChanged` để phát lại từ đầu; trang mở ngoài OBS (xem trước) không có `window.obsstudio` → phát ngay.
8. **Đổi cảnh quá nhiều** gây chóng mặt: cổng nhịp 4.9; luật thấp không chen luật cao; chế độ gợi ý không tự đổi cảnh.
9. **Số liệu sai trên sóng** (luật bảo vệ người tiêu dùng): còn hàng chỉ từ kho (trễ ≤ 1 giây); khi mất kết nối máy chủ trang OBS **ẩn dòng "Còn:"** thay vì giữ số cũ.
10. **Bình luận xấu lên sóng**: lọc nhiều lớp + chỉ bình luận đã được chọn trả lời + nút Ẩn + công tắc tắt.
11. **Test chậm / treo** vì vòng 2 giây: vòng đo dùng `dongHo` tiêm vào, test dùng `t.mock.timers`; `dong()` dừng mọi hẹn giờ.
12. **Bản OBS cũ cache trang** — giữ phát `mhsp.tiep_theo` song song suốt HT1; `Tạo cảnh Moza` đặt `shutdown:false` sẵn có, thêm tham số `?v=<phiên bản>` vào URL nguồn để OBS tải bản mới.

## 7. Phép thử thật

- **Không tốn tiền, cần chủ dự án (sau HT2, khi có OBS):** (1) Lên sóng cách A ở **chế độ xem trước** — tạo live `status=PREVIEW` [CHƯA KIỂM: Page có cho xem trước trong Live Producer] hoặc
  phát lên một **Page thử** ít người theo dõi; xem khung dọc trên điện thoại; (2) video có tiếng + nhạc tự hạ; (3) rút dây mạng 10 giây xem đèn vàng / đỏ và tự nối lại.
- **Tốn tiền:** chỉ KB1 dòng Hình ≤ 0,02 USD (OpenAI, cần khóa).

## 8. Xong khi

- HT1: `npm test` đạt; ảnh dọc + ngang có đủ Z1–Z6; video phát trọn rồi về, có tiếng thì Mai không chen; còn hàng đổi trong 1 giây khi kho đổi; bình luận có số điện thoại không lên;
  báo cáo sập không chứa biến môi trường.
- HT2: `npm test` đạt; OBS giả: kiểm trước live chỉ đúng chỗ sai, nghẽn → vàng, Tạo cảnh 2 lần không nhân đôi, Lên sóng cách A đặt `rtmp_custom` rồi phát, không đường nào phát thiếu xác nhận,
  khóa không xuất hiện ở nhật ký / WebSocket / lỗi; kịch bản có dòng Hình đổi hình đúng và "Hình:" không tới máy đọc; Dừng mọi thứ → máy thôi đổi hình.

## 9. Nguồn (tra 28/10/2026)

- [OBS Studio — các bản phát hành (33.0.0, 23/10/2026; CEF 150; chế độ an toàn không bật WebSocket)](https://github.com/obsproject/obs-studio/releases) ·
  [Tin OBS](https://obsproject.com/blog)
- [Giao thức obs-websocket v5 — bản trên nhánh chính (5.7: GetStreamStatus, GetStats, SetStreamServiceSettings `rtmp_custom`, GetCanvasList…)](https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md)
- Mã nguồn OBS: [bộ lọc nén `compressor_filter` / `sidechain_source`](https://github.com/obsproject/obs-studio/blob/master/plugins/obs-filters/compressor-filter.c) ·
  [`fade_transition`](https://github.com/obsproject/obs-studio/blob/master/plugins/obs-transitions/transition-fade.c) ·
  [obs-browser: autoplay-policy](https://github.com/obsproject/obs-browser/blob/master/browser-app.cpp) ·
  [obs-browser README: sự kiện `obsSourceActiveChanged`…](https://github.com/obsproject/obs-browser/blob/master/README.md)
- [Meta — Live Video API reference (cấu hình phát, 16:9, 100 người theo dõi / 60 ngày)](https://developers.facebook.com/documentation/live-video-api/reference) ·
  [Meta — Live Video API: Go live / streaming (`POST /{page}/live_videos`, `pages_manage_posts`, `end_live_video`)](https://developers.facebook.com/docs/live-video-api/guides/streaming)
- [OBS forum — Facebook Live ép 1920×1080, khung dọc bị kéo giãn](https://obsproject.com/forum/threads/obs-facebook-live-forces-1920%C3%971080-instead-of-1080%C3%971920-vertical-stream-stretched.193930/) ·
  [OBS forum — phụ đề CEA-608 qua OBS](https://obsproject.com/forum/threads/passing-608-embedded-closed-captions-to-a-live-stream.120692) ·
  [OBS forum — không phát được nếu không mở Live Producer](https://obsproject.com/forum/threads/cannot-stream-to-facebook-without-opening-producer-page.158909)
- Định hướng trình bày (blog ngành, chỉ tham khảo): xem `docs/15` mục 10.
