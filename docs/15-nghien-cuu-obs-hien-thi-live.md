# Nghiên cứu: OBS và cách hiển thị phiên live bán hàng (28/10/2026)

> Trạng thái: **ĐÃ DUYỆT 28/10/2026 ("Duyệt khuyến nghị" cả 6 câu mục 9)** → `SPEC.md` 3.18 (#162 → #169, F-145 → F-156), phiếu `docs/phieu-ht1.md`,
> `docs/phieu-ht2.md`. Chủ dự án thêm: **video sản phẩm phải phát lên được** → #169 / F-156 (phát trọn rồi về, tiếng gốc tùy video, loại video, tối đa 5).
> Người viết: Claude Code. Tra cứu ngày 28/10/2026 (nguồn ở mục 10).

## 0. Tóm tắt một đoạn

Phần mềm đã có nền tốt (#90): OBS lấy **Màn hình sản phẩm** và **Thanh chữ** của MOZA làm nguồn, MOZA tự đổi 3 cảnh
(Phòng live / Sản phẩm / Cả hai). Cái còn thiếu để live **cuốn hút và dễ đặt hàng** là: (1) màn hình luôn trả lời đủ
**4 câu khách hỏi** — *món gì, giá bao nhiêu, còn size/màu nào, đặt thế nào* — kể cả với người **vừa vào giữa chừng và đang
tắt tiếng**; (2) một **"Đạo diễn hình"** tự động bằng luật (không tốn tiền AI), lấy hình từ chính kịch bản Mai soạn ở KB1;
(3) MOZA **trông chừng sức khỏe luồng phát** của OBS và báo sớm khi mạng yếu. Đề xuất chia 2 mốc: **HT1 "Màn live cuốn hút"**
và **HT2 "Đạo diễn hình tự động"**, cả hai 0 USD tiền AI.

## 1. Hiện có gì (để không làm lại)

| Phần | Đã có |
| --- | --- |
| Nối OBS | obs-websocket v5, chỉ trên chính máy (127.0.0.1), mật khẩu ở `.env`; nút "Tạo cảnh Moza" tạo 3 cảnh, đặt khung **dọc 1080×1920** (mặc định) hoặc ngang |
| Màn hình sản phẩm | 10 mẫu: chờ, danh sách, giới thiệu, trình chiếu ảnh, khách mặc, ảnh màu, bảng size (tô dòng hợp chiều cao/cân), chi tiết, phối đồ, video |
| Thanh chữ (nền trong suốt) | ô món (số · tên · giá · cách chốt), người vừa chốt, bình chọn, dải "Tiếp theo", đính chính, cảm ơn chạy ngang, nhãn AI |
| Ai chọn hình | đổi đoạn kịch bản → thẻ món; Director theo bình luận; Mai gọi `chieu_man_hinh`; người dẫn nói/bấm, phím 1·2·3; người dẫn luôn thắng 20 giây |
| Chế độ | người dẫn dẫn → AI chỉ gợi ý; Mai/Đội AI dẫn → tự chuyển, 15 giây sau về "Cả hai" |
| MOZA nhìn (tắt mặc định) | chụp nguồn camera, gợi ý "Đang cầm áo 7?" |

**Chưa có:** phụ đề lời Mai, thẻ hướng dẫn đặt hàng, số còn hàng trên sóng, bình luận khách lên sóng, thanh tiến trình buổi,
cảnh mở đầu/kết thúc, cận cảnh, nhạc nền tự hạ, chuyển cảnh mượt, theo dõi sức khỏe luồng phát, kiểm cấu hình phát của OBS.

## 2. Tra công nghệ mới nhất (28/10/2026)

- **OBS Studio 33.0.0 — ra 23/10/2026** (mới 5 ngày). Đổi lớn: lõi trình duyệt (CEF) nâng từ 127 lên **150** — chính là thứ
  vẽ Màn hình sản phẩm và Thanh chữ, nên hiệu ứng CSS mới chạy tốt hơn; bản này sửa lỗi "nguồn trình duyệt trắng khi làm mới".
  Chế độ an toàn (Safe Mode) **không bật WebSocket** → nếu OBS mở ở chế độ an toàn, MOZA sẽ không nối được: cần câu báo rõ.
  `SPEC.md` đang ghi OBS 32.2 → sửa thành 33.0 khi code.
- **obs-websocket 5.7** (đi kèm OBS): có sẵn mọi thứ cần dùng, **không cần cài thêm gì**:
  `GetStreamStatus` (đang phát?, đang nối lại?, độ nghẽn, số khung rớt), `StreamStateChanged`, `GetStats` (CPU, khung rớt khi
  vẽ), `SetSceneItemEnabled` (bật/tắt từng lớp), `SetSourceFilterEnabled` / `CreateSourceFilter` (bộ lọc, vd. nhạc tự hạ),
  `SetCurrentSceneTransition` (kiểu chuyển cảnh), `TriggerMediaInputAction` (phát/dừng video), `StartStream` / `StopStream`,
  `SendStreamCaption` (phụ đề kín). Mới từ 5.7: **Canvases** (nhiều khung hình cùng lúc) — *không cần cho shop một laptop*.
- **Facebook Live (tài liệu Live Video API của Meta):** 1080p 30 khung/giây, hình 3.000–6.000 kbps, H.264, tiếng AAC 128 kbps,
  khung khóa 2 giây. **Lưu ý quan trọng [CHƯA KIỂM]:** tài liệu Meta viết theo khung **ngang 16:9** và nói khung lệch xa 16:9
  "có thể không được hỗ trợ", trong khi MOZA mặc định **dọc 9:16** (chọn 8/10/2026 vì khách xem bằng điện thoại). Nhiều shop
  vẫn live dọc qua OBS, nhưng phải **thử thật một lần**: phát 2 phút chế độ "Chỉ mình tôi" trên Page, xem bằng điện thoại.
  0 đồng. Nếu Facebook ép về ngang → giữ bố cục "ngang có cột dọc giữa" (mục 4.3).
- **Facebook không còn giỏ hàng trong live** (Live Shopping đã tắt từ 2022) → khách đặt bằng **bình luận theo cú pháp** và
  **nhắn Messenger** — đúng cách MOZA đang làm. Màn hình phải dạy khách cú pháp liên tục.

## 3. Nguyên tắc trình bày (vì sao chọn như vậy)

1. **Khách xem bằng điện thoại, phần lớn lúc đầu tắt tiếng, vào giữa chừng, quyết định ở lại trong ~3 giây.**
   → Lúc nào trên màn cũng phải đọc được **4 điều: món gì · giá · còn gì · đặt thế nào**, không cần nghe.
2. **Một lúc chỉ một điểm động.** Mắt người chỉ theo được một thứ chuyển động; nhiều lớp nhảy cùng lúc = rối, khách lướt đi.
   Luật: thẻ mới hiện thì thẻ cũ đứng yên; hiệu ứng chốt đơn gom lại nếu dồn dập.
3. **Vùng an toàn của khung dọc.** Facebook trên điện thoại đè lên **khoảng 1/5 dưới cùng** (ô bình luận, nút thả tim) và
   **dải trên cùng** (tên Page, số người xem). Thông tin quan trọng đặt ở **giữa khung**, không dán sát đáy.
4. **Chữ to, ít chữ.** Màn 1080 rộng xem trên điện thoại 6 inch: giá ≥ 64 px, tên món ≥ 44 px, chữ phụ ≥ 32 px; mỗi thẻ ≤ 8 chữ.
   Tương phản cao (chữ trắng trên nền tối mờ 85 %), không chữ mảnh.
5. **Chỉ số liệu thật.** Còn hàng, người vừa chốt, giá — đều lấy từ kho và sổ đơn. Không bịa "chỉ còn 2 cái" để hối thúc
   (vi phạm luật bảo vệ người tiêu dùng và làm mất uy tín khi khách đặt mà còn nhiều).
6. **Nhịp nhắc lại 4–6 phút.** Người mới vào liên tục → thẻ "Cách đặt hàng" và "Món đang bán" tự nhắc định kỳ, và ngay khi số
   người xem tăng vọt.

## 4. Bố cục đề xuất

### 4.1 Khung dọc 9:16 (mặc định) — cảnh "Cả hai"

```
┌──────────────────────────────┐
│ [vùng Facebook: tên Page, 👁] │  ← để trống ~140 px
│ ● LIVE  Món 3/8   [AI] Mai   │  ← dải trạng thái mảnh
│                              │
│        CAMERA NGƯỜI MẪU      │
│                     ┌──────┐ │
│                     │ ảnh/ │ │  ← Màn hình sản phẩm thu nhỏ
│                     │ size │ │     (bảng size, màu, video)
│                     └──────┘ │
│ ┌──────────────────────────┐ │
│ │ 12 │ Áo sơ mi lụa  │ 289k│ │  ← THẺ MÓN: số · tên · giá
│ │ Còn: Đỏ M·L  Trắng S(2)  │ │  ← còn hàng THẬT (≤5 thì ghi số)
│ │ 💬 Bình luận: 12 đỏ M     │ │  ← cú pháp mẫu đúng món này
│ └──────────────────────────┘ │
│ "Chất lụa mát, mặc đi làm…"  │  ← PHỤ ĐỀ lời Mai (2 dòng)
│ ✔ Chị Lan… vừa chốt 12 đỏ M  │  ← người vừa chốt (tên rút gọn)
│ [vùng Facebook: bình luận]   │  ← để trống ~1/5 khung
└──────────────────────────────┘
```

### 4.2 Các thẻ thay phiên (cùng chỗ, mỗi lúc một thẻ)

- **Cách đặt hàng (3 bước):** "1. Bình luận *mã + màu + size* · 2. Shop nhắn Messenger xác nhận · 3. Nhận hàng, kiểm rồi trả
  tiền". Tự hiện: phút đầu, mỗi ~5 phút, khi người xem tăng ≥ 30 % trong 1 phút, khi có bình luận hỏi "đặt sao", "mua ở đâu".
- **Câu hỏi của khách:** khi Mai trả lời một bình luận, bình luận đó hiện lên sóng ("Hà… hỏi: cao 1m55 mặc size gì?") —
  khách thấy mình được trả lời → bình luận nhiều hơn. Chỉ tên rút gọn, lọc số điện thoại / địa chỉ / lời thô.
- **Tiếp theo:** "Tiếp theo: Váy hoa nhí · 2 phút nữa" (đã có dải "Tiếp theo", nối thêm thời gian ước từ kịch bản).
- **Hết hàng:** món vừa hết màu/size → thẻ tự đổi "Đỏ M hết — còn Đỏ L, Trắng M" (không để khách chốt vào món đã hết).

### 4.3 Nếu Facebook buộc khung ngang

Giữ camera ở **cột giữa** (rộng ~600 px, người mẫu đứng giữa), hai bên là Màn hình sản phẩm (trái) và thẻ món + phụ đề
(phải). Người xem điện thoại thấy khung nhỏ hơn nhưng không mất thông tin.

## 5. Các lớp mới đề xuất

| # | Lớp | Ích lợi cho khách / shop | Nguồn dữ liệu | Tiền AI |
| --- | --- | --- | --- | --- |
| A1 | **Phụ đề lời Mai** (2 dòng, chạy theo câu) | Người tắt tiếng vẫn hiểu; tăng giữ chân | Chữ Mai đã có trước khi đọc | 0 |
| A2 | **Thẻ "Cách đặt hàng"** tự nhắc | Khách mới biết đặt ngay, giảm bình luận sai cú pháp | Cú pháp chốt của shop | 0 |
| A3 | **Còn hàng thật** theo màu/size trên thẻ món | Khách chọn đúng cái còn; tạo khan hiếm thật | Kho (đã có `kho.cap_nhat`) | 0 |
| A4 | **Cú pháp mẫu đúng món** ("12 đỏ M") | Khách chép theo, ít sai | Món + màu/size còn nhiều nhất | 0 |
| A5 | **Bình luận khách lên sóng** khi Mai trả lời | Khách thấy được quan tâm, tương tác tăng | Bình luận Facebook đã nhận | 0 |
| A6 | **Thanh tiến trình buổi** "Món 3/8 · Tiếp: …" | Khách biết còn món gì, chờ món mình thích | Kịch bản buổi | 0 |
| B1 | **Cảnh "Sắp bắt đầu"** (đếm ngược, danh sách món) và **cảnh "Cảm ơn"** (số đơn đã chốt, lịch buổi sau) | Mở đầu chuyên nghiệp, giữ người vào sớm; kết thúc gọn | Lịch buổi, sổ đơn | 0 |
| B2 | **Cận cảnh** — cảnh "Moza · Cận": phóng to vùng giữa camera chính (không cần camera thứ hai) | Khách xem rõ đường may, chất vải | Lệnh người dẫn / Mai / kịch bản | 0 |
| B3 | **Hiệu ứng chốt đơn** (tiếng "ting" nhỏ + thẻ bật lên; dồn dập thì gom "3 chị vừa chốt") | Hiệu ứng đám đông, khích lệ chốt | Sổ đơn | 0 |
| B4 | **Nhạc nền tự hạ khi có người nói** (bộ lọc của OBS, MOZA tự gắn) | Nghe rõ lời, không trống trải lúc chuyển món | — | 0 |
| B5 | **Chuyển cảnh mượt** (mờ dần 0,3 giây; tùy chọn đoạn chuyển có logo shop) | Trông chuyên nghiệp | — | 0 |
| C1 | Đồng hồ ưu đãi / "giờ vàng" | Hối thúc mua | — | — |
| C2 | Phát cùng lúc khung ngang + dọc (Canvases / plugin Aitum Vertical) | Lên được nhiều nền tảng | — | — |
| C3 | Mã QR trên sóng | — | — | — |

- **C1 đã nằm trong danh sách "Không làm" (#125)**; chỉ mở lại nếu chủ dự án muốn, và **chỉ cho ưu đãi có thật** (giá gốc
  thật, hết giờ là hết thật) — luật khuyến mại có quy định, nên nhờ người rành xem (#127).
- **C2 không cần:** một shop, một laptop, chỉ Facebook.
- **C3 không khuyến nghị:** khách xem bằng chính điện thoại thì không quét được mã trên màn của mình. Link Messenger đã có
  trong tin nhắn shop gửi.

## 6. Điều khiển OBS tự động — "Đạo diễn hình"

### 6.1 Ba tầng ra quyết định (rẻ trước, đắt sau)

1. **Luật bằng mã (0 đồng, phản ứng tức thì)** — bảng "khi nào → hình gì":

   | Khi | Hình |
   | --- | --- |
   | Còn 5 phút trước giờ live | Cảnh "Sắp bắt đầu" + đếm ngược |
   | Đổi đoạn / đổi món | Thẻ món mới; Màn hình sản phẩm hiện "giới thiệu" của món |
   | Bình luận hỏi size, cân nặng, chiều cao | Bảng size, tô dòng hợp (đã có) |
   | Bình luận hỏi màu | Ảnh đúng màu đó (đã có) |
   | Bình luận hỏi "đặt sao" / người xem tăng vọt / mỗi ~5 phút | Thẻ "Cách đặt hàng" |
   | Có đơn | Hiệu ứng chốt (gom nếu dồn) |
   | Màu/size vừa hết | Thẻ món tự cập nhật, Mai nhắc món thay thế |
   | 60 giây không ai bình luận | Thẻ câu hỏi bình chọn ("Chị thích màu nào? Bình luận 1 hay 2") |
   | Mạng yếu (nghẽn > 30 % hoặc rớt khung) | Tắt hiệu ứng động, báo người dẫn |
   | Hết món cuối | Cảnh "Cảm ơn" + số đơn + lịch buổi sau |

2. **Hình gắn sẵn trong kịch bản (tận dụng KB1, 0 đồng lúc live):** khi Mai soạn kịch bản cùng chủ shop, mỗi đoạn mang thêm
   một dòng hình gợi ý — vd. *"[hình: bảng size]"*, *"[hình: cận chất vải]"*, *"[hình: video mặc thử]"*. Chủ shop duyệt luôn
   cùng kịch bản. Lúc live, đến đoạn nào MOZA chiếu hình đó, đúng lúc, không cần AI nghĩ lại. Đây là cách các đạo diễn truyền
   hình làm ("kịch bản phân cảnh") — chuẩn bị trước thì lúc chạy nhẹ và chắc.
3. **Mai tự chọn khi gặp tình huống ngoài kịch bản** (đã có công cụ `chieu_man_hinh`): chỉ khi tầng 1–2 không có luật.

### 6.2 Luật ưu tiên và chống rối

- Thứ tự thắng: **người dẫn bấm/nói > báo nguy cấp > kịch bản > luật > Mai**. Người dẫn chọn tay thì AI không đè 20 giây (đã có).
- Không đổi **cảnh** quá 1 lần mỗi 8 giây; không quá **một thẻ động** cùng lúc; thẻ đứng ít nhất 6 giây để kịp đọc.
- Giữ "hai chế độ" sẵn có: người thật dẫn → AI chỉ gợi ý; Mai dẫn → tự chuyển.

### 6.3 Trông chừng OBS (sức khỏe luồng phát)

- Mỗi 2 giây hỏi OBS: đang phát chưa, đang nối lại không, độ nghẽn, số khung rớt; CPU máy. Đèn OBS trên thanh mảnh:
  **xanh** ổn · **vàng** nghẽn nhẹ (gợi ý tắt bớt ứng dụng, đứng gần cục phát wifi) · **đỏ** mất luồng / OBS tắt.
- OBS bị tắt ngang → MOZA tự nối lại khi OBS mở lại; OBS mở ở chế độ an toàn → báo "OBS đang ở chế độ an toàn, khởi động lại
  OBS bình thường".
- **Kiểm cấu hình trước buổi live** (nút "Kiểm tra trước khi lên sóng"): khung 1080×1920 (hoặc theo khung đã chọn), 30 khung/giây,
  hình 4.500 kbps, khung khóa 2 giây, có camera trong cảnh Phòng live, có tiếng micro. Sai chỗ nào → chỉ rõ chỉnh ở đâu.
  **MOZA không đọc khóa luồng Facebook** trong OBS.

### 6.4 "Tạo cảnh Moza" bản nâng cấp (một nút, chạy lại được)

Thêm cảnh **Sắp bắt đầu**, **Cận**, **Cảm ơn**; gắn bộ lọc **nhạc tự hạ** cho nguồn nhạc nền (nếu có); đặt chuyển cảnh **mờ dần
0,3 giây**; xếp Thanh chữ luôn trên cùng (đã có).

### 6.5 Bắt đầu / dừng phát — cần chủ dự án quyết

Hiện đặc tả ghi **MOZA không tự phát live** (OBS làm, người bấm). obs-websocket cho phép MOZA bấm "Bắt đầu phát" của OBS.
Đề xuất: **một nút "Lên sóng" trên MOZA** = (kiểm cấu hình → cảnh Sắp bắt đầu → bấm phát OBS → đếm ngược → vào cảnh chính),
luôn có **một bước xác nhận** của người, không bao giờ tự phát. Dừng: nút "Kết thúc" → cảnh Cảm ơn 20 giây → dừng phát.
Ích lợi: người dẫn chỉ nhìn một màn hình. Nếu chủ dự án muốn giữ như cũ thì bỏ mục này.

## 7. Rủi ro, luật (cần người rành xem trước khi live thật — #127)

- **Giá và khuyến mại:** giá trên sóng phải đúng giá chốt; "giá gốc / giảm giá" phải có thật. Không bịa khan hiếm.
- **Bình luận khách lên sóng:** là dữ liệu cá nhân → chỉ tên rút gọn, lọc số điện thoại / địa chỉ, có nút ẩn ngay.
- **Nhạc nền:** dùng nhạc **miễn phí bản quyền**; nhạc có bản quyền có thể khiến Facebook tắt tiếng hoặc ngắt live.
- **Nhãn AI** giữ nguyên, luôn hiện (đã có — Luật AI Điều 11).
- **Khung dọc** chưa chắc Facebook nhận đủ chất lượng → thử "Chỉ mình tôi" trước (mục 2).

## 8. Kế hoạch đề xuất (mỗi mốc dừng chờ duyệt)

| Mốc | Gồm | Tệp chính | Model gợi ý | Tiền AI |
| --- | --- | --- | --- | --- |
| **HT1 "Màn live cuốn hút"** | Bố cục 4.1 + A1 → A6 + B3; vùng an toàn; ảnh chụp bản xem thử khung dọc gửi chủ dự án | `thanh-chu.html`, `man-hinh-san-pham.js` (cả 2 phía), sự kiện `mhsp.*` mới | Sonnet 5.5 · Medium (theo bản vẽ); Opus Medium cho luật lọc bình luận | 0 |
| **HT2 "Đạo diễn hình tự động"** | 6.1 luật + hình gắn trong kịch bản KB1, 6.2, 6.3 sức khỏe luồng, 6.4 Tạo cảnh nâng cấp, B1 B2 B4 B5, (6.5 nếu duyệt) | `obs.js`, `man-hinh-san-pham.js`, `nhap-kich-ban.js`, `agents/ban-kich-ban.js`, `nd-thanh.js`, `len-song.js` | Opus 5.5 · Medium | 0 (KB1 thêm dòng hình → vài phần nghìn USD khi thử soạn) |

Kiểm: OBS giả (đã có máy chủ obs-websocket giả trong test) cho luật, sức khỏe, Tạo cảnh; bản xem thử cổng 5190 chụp khung dọc.
Chỉ khi chủ dự án có OBS thật: một buổi "Chỉ mình tôi" 2 phút.

## 9. Câu hỏi cho chủ dự án (trả lời một lần)

1. **Phạm vi:** làm cả HT1 + HT2 (khuyến nghị), hay chỉ HT1 trước?
2. **Nút "Lên sóng"** — cho MOZA bấm phát / dừng OBS (luôn có một bước người xác nhận)? *(khuyến nghị: có)*
3. **Bình luận khách lên sóng** khi Mai trả lời (tên rút gọn, lọc thông tin cá nhân)? *(khuyến nghị: có, bật mặc định)*
4. **Đồng hồ ưu đãi** (đang ở "Không làm" #125) — giữ không làm, hay mở lại? *(khuyến nghị: giữ không làm tới khi có người rành luật khuyến mại xem)*
5. **Cận cảnh:** phóng to camera chính (không mua gì, khuyến nghị) hay dùng thêm điện thoại thứ hai làm camera cận?
6. **Nhạc nền:** có dùng không? Nếu có, chủ dự án chọn bài (miễn phí bản quyền), MOZA tự hạ nhạc khi nói.

## 10. Nguồn (tra 28/10/2026)

- [OBS Studio — các bản phát hành (33.0.0, 23/10/2026)](https://github.com/obsproject/obs-studio/releases) ·
  [Tin OBS](https://obsproject.com/blog) · [OBS 32.1 release notes](https://obsproject.com/blog/obs-studio-32-1-release-notes)
- [Giao thức obs-websocket v5 (bản trên nhánh chính, có Canvases từ 5.7.0, `GetStreamStatus`…)](https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md)
- [Meta — Live Video API reference (cấu hình phát khuyến nghị)](https://developers.facebook.com/documentation/live-video-api/reference)
- Tham khảo cách trình bày live bán hàng (blog ngành, chỉ để định hướng, số liệu không kiểm):
  [Videowise — Best practices live commerce](https://videowise.com/live-commerce/best-practices-live-commerce-live-shopping-events-tips) ·
  [Stremify — overlay cho ecommerce](https://stremify.net/blog/creative-live-stream-overlays-for-ecommerce) ·
  [BigCommerce — livestream shopping](https://www.bigcommerce.com/articles/ecommerce/livestream-shopping/) ·
  [Influencer Marketing Hub — TikTok live-shopping playbook](https://influencermarketinghub.com/tiktok-live-shopping-drop-playbook/) ·
  [Sapo — livestream Facebook bằng OBS](https://www.sapo.vn/blog/cach-livestream-facebook-bang-obs)
