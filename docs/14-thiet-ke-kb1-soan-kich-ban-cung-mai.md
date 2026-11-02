# Thiết kế chi tiết KB1 — "Soạn kịch bản cùng Mai"

Ngày 28/10/2026 · Trạng thái: **ĐÃ DUYỆT 28/10/2026 ("Duyệt khuyến nghị": Q1–Q5 theo khuyến nghị, `SPEC.md` #161) — chưa code, chờ lệnh** · Đặc tả: `SPEC.md` #159, #160, F-144 · Phương án gốc: `docs/12` (cách A, đã chốt)
· Phiếu giao việc sẽ sửa theo bản này: `docs/phieu-kb1.md`

Mục 0–3 viết cho chủ dự án (lời thường). Mục 4 trở đi cho người lập trình.

---

## 0. Tóm tắt một trang

- **Bấm "✨ Soạn kịch bản cùng Mai"** → mở màn hai nửa: trái **trò chuyện với Mai**, phải **bản đang bàn**. Trên đầu thanh bước
  **① Bàn ý → ② Viết nháp → ③ Sửa cho ưng → Duyệt**.
- **① Bàn ý:** Mai tự xem món Đang bán + số liệu buổi trước rồi **mở lời bằng một đề xuất** (không bắt người dùng gõ trước). Mỗi lượt Mai
  hỏi tối đa 2 câu, kèm **nút trả lời nhanh** và nút 🎙 nói (nhận giọng của trình duyệt, miễn phí). Bên phải là **dàn ý**: kiểu dẫn, độ dài,
  khách hướng tới, giọng, **thứ tự món** (kéo thả, bỏ món, thêm món), chỗ chèn giao lưu / phối đồ / so kè / đố vui, câu móc mở đầu.
  Chưa viết bài nào cho tới khi bấm **"Chốt dàn ý — viết nháp"**.
- **② Viết nháp:** Mai viết cả bài theo dàn ý. Màn hình hiện **"Đang viết đoạn 6/14…"** (chữ chạy dần, không phải chờ trắng một phút).
- **③ Sửa cho ưng:** nói "đoạn 3 vui hơn", "rút còn 30 phút", "đổi chỗ món 5 và 9"… → Mai **chỉ viết lại đoạn bị nhắc**, chỗ đổi **tô màu**,
  có **Hoàn tác**. Sửa tay từng đoạn được, **tự lưu**. Đoạn đã ưng thì **📌 Ghim** — Mai không đụng tới.
- **Máy tự kiểm** sau mỗi lần sửa: thiếu lời mời chốt, ghi số lượng còn, kể "đã mặc thử", món đã ngừng bán → **đỏ, chưa duyệt được**; con số
  không có trong thẻ sản phẩm → **vàng** ("kiểm lại trước khi nói").
- **Duyệt** → thành **kịch bản chính thức** (chỉ bản chính thức hiện ở ô chọn kịch bản khi live). Bản chính thức cũ được cất lại (5 bản gần nhất).
- **Chi phí ước tính một lần soạn trọn** (3 lượt bàn + viết 14 món + 2 lần sửa): **≈ 0,09–0,12 USD (≈ 2.300–3.100 đ)** với model mới
  `gpt-6.1-terra`. Hiện nay một lần bấm soạn (model `gpt-6-sol`) đã ≈ 0,10 USD — **bàn nhiều lượt mà gần như không đắt hơn**, nhờ lưu đệm.
- Bản thiết kế đã được **rà độc lập đối chiếu với mã**: 14 chỗ chỉnh, ghi ở mục 4.10 (đè lên chỗ khác nếu mâu thuẫn).
- **Khối lượng:** 1 mốc, chia 8 bước, mỗi bước có test; 0 USD khi làm (AI giả), phép thử thật ≤ 0,10 USD cuối mốc.

## 1. Tra công nghệ ngày 28/10/2026 (nguồn chính thức) — và nó đổi thiết kế thế nào

| # | Sự thật | Dùng thế nào trong KB1 |
| --- | --- | --- |
| C1 | Bảng model OpenAI hiện có 4 model chữ chính: `gpt-6-astra` (10 / 50 USD mỗi 1 triệu token vào / ra), `gpt-6.1-sol` (2 / 10, ra 29/9/2026), **`gpt-6.1-terra` (1 / 5) — hãng ghi rõ dành cho "visual reasoning, computer use, and writing"**, `gpt-6-luna` (0,10 / 0,50). Không thấy model mới tháng 10 (developers.openai.com/api/docs/models) | **Đổi model soạn kịch bản**: hiện `soan_kich_ban` chạy `gpt-6-sol` (bản cũ, cùng giá 6.1-sol). Đề xuất **`gpt-6.1-terra`** — hãng xếp cho việc viết, rẻ một nửa. Dự phòng giữ nhà khác (`gemini-3.8-flash`) để một hãng sập vẫn soạn được. Chất lượng tiếng Việt **chưa kiểm** → phép thử cuối mốc (mục 7) |
| C2 | Lưu đệm câu lệnh **tự động**; từ GPT-5.6: phần đầu ≥ 1.024 token giống hệt thì dùng lại; mặc định giữ **30 phút**; ghi đệm 1,25 × giá vào; **đọc đệm chỉ 0,05 × với GPT-6.1 Sol và Terra** (0,1 × model khác) (guides/prompt-caching) | Xếp yêu cầu sao cho **phần lớn (lời dặn + thẻ sản phẩm + sổ tay) đứng đầu và giống hệt mọi lượt**; phần đổi (dàn ý, tin nhắn, việc lượt này) để sau. Cuộc bàn nhiều lượt gần như chỉ trả tiền phần mới |
| C3 | Giữ hội thoại: tự gửi lại lịch sử, hoặc `previous_response_id`, hoặc Conversations API. **`previous_response_id` vẫn tính tiền toàn bộ token cũ**; lưu phía OpenAI 30 ngày trừ khi `store:false` (guides/conversation-state). Có thêm "compaction" (nén ngữ cảnh dài) | **MOZA tự giữ cuộc bàn** (gửi lại dàn ý + 12 tin gần nhất), giữ `store:false` như hiện nay: không để dữ liệu shop nằm ở OpenAI, đổi sang nhà dự phòng giữa chừng vẫn nối được, và **không đắt hơn** (C2). Cuộc bàn ngắn → không cần compaction |
| C4 | Structured Outputs (`text.format` `json_schema`, `strict`) **chạy được khi stream**; sự kiện `response.output_text.delta`, `response.completed`; giới hạn lược đồ 5.000 thuộc tính, 10 tầng, 1.000 giá trị enum (guides/structured-outputs) | Lượt viết nháp (~40–90 giây) **stream** để hiện tiến độ "đoạn 6/14"; phiếu cuối vẫn là JSON đúng lược đồ. Lược đồ KB1 ≤ 4 tầng — trong giới hạn |
| C5 | Đã có từ trước (`docs/11` T8): `prompt_cache_options.ttl` "30m" / "12h" | Dùng mặc định 30 phút (một cuộc bàn); không cần 12 giờ |
| C6 | Nhận giọng nói của trình duyệt (Chrome, Edge — `SpeechRecognition`) đã dùng ở "Nói với Mai" | Nút 🎙 trong khung trò chuyện, **0 đồng** |

Tự kiểm "có cách mới nào làm việc này dễ hơn không": đã xét (a) để OpenAI giữ hội thoại (Conversations) — không rẻ hơn, lưu dữ liệu ở hãng,
khó đổi nhà dự phòng → không dùng; (b) Agents SDK của OpenAI — MOZA đã có lõi agent riêng (đếm tiền, nhật ký, công tắc dừng, nhà dự phòng),
thêm SDK là hai lõi song song → không dùng; (c) Decisions API (đầu ra miễn phí) — chỉ chọn trong danh sách, không viết được kịch bản → không
hợp; (d) Claude Sonnet 5.5 / Gemini 3.8 Flash — đã có trong bảng chọn model, người dùng tự đổi ở Cài đặt được, không cần sửa mã.

Nguồn: developers.openai.com/api/docs/models · /guides/prompt-caching · /guides/conversation-state · /guides/compaction · /guides/structured-outputs
(đọc 28/10/2026).

## 2. Đọc mã hiện tại — những điều thiết kế phải theo

| # | Phát hiện (đã kiểm trong mã) | Hệ quả |
| --- | --- | --- |
| M1 | AI soạn xong **lưu thẳng** thành kịch bản (`soan-kich-ban.js:228`, `:494` gọi `kichBan.taoKichBan`) | Tách phần "viết" khỏi phần "lưu": viết trả về bản nháp, chỉ **Duyệt** mới lưu |
| M2 | Kịch bản lưu dạng **chữ** mỗi đoạn (`loi_nhac`: "Người dẫn: … / Mai: (cách nói) …" hoặc "Tên: (cách nói) lời"); phần có cấu trúc AI trả về bị bỏ | Nháp giữ **chữ của từng đoạn làm gốc** (người sửa tay được, mọi chỗ khác đọc được như cũ), kèm mã đoạn cố định để AI chỉ sửa đúng đoạn |
| M3 | Bộ kiểm hiện có làm trên **phiếu cấu trúc** (`tichSai`, `tichSaiDoi`) nhưng các luật lõi làm được trên **chữ**: `loiNoiDung(chu, ten, so)` (mời chốt, số còn, mặc thử), `cacSo` (số lạ), `demNhe` | Bộ kiểm nháp `kiemNhap` chạy trên chữ → kiểm được cả đoạn sửa tay |
| M4 | "Đủ món" hiện kiểm **mọi món Đang bán**; với dàn ý người dùng có thể **bỏ bớt món** | Kiểm đủ món theo **dàn ý đã chốt**, không theo cả kho |
| M5 | Lõi agent (`runtime.js`) mỗi lần chạy độc lập, một tin đầu (`tinDau`), không stream; bộ nối OpenAI `store:false`; lượt chữ (`docTraLoi`) không đọc `cached_tokens` / `cache_write_tokens` (chỉ Decisions đọc — `openai.js:107`); `agent_run` không có cột token đệm | Thêm tùy chọn `khiCoChu` (stream, chỉ OpenAI); đọc token đệm để **tính tiền đúng** và **đo được** tỷ lệ đệm (mục 4.10 R3) |
| M6 | Agent `soan_kich_ban`: `gpt-6-sol`, suy nghĩ thấp, dự phòng `gemini-3.8-flash` (bản thật) / `gpt-6-luna` (bản xem thử), tối đa 2 bước, 180 giây | KB1 truyền giới hạn riêng từng việc (bàn 30 giây, sửa 60 giây, viết 180 giây) |
| M7 | Phòng diễn tập tự gọi AI soạn và **lưu thành kịch bản** khi chưa có kịch bản hợp (`api/dien-tap.js:181-198`) | Phải đổi, nếu không vẫn có "bấm là thành bản chính thức" — **câu hỏi Q2** |
| M8 | Tiếng Đội AI làm sẵn được nhận theo **nội dung đoạn** (`phong-thu.coSan(doan)`, băm chữ) và `lamTiengDoan({doan})` nhận thẳng đoạn | ▶ Nghe dùng được ngay trong nháp; duyệt xong **dùng lại tiếng** đoạn không đổi — không tốn lại |
| M9 | Màn "Mai đề xuất kịch bản buổi sau" (BH12) dựng kịch bản từ thứ tự món, lưu khi người bấm "Lưu thành kịch bản" (`bao-cao.js:98`) — chỉ có thứ tự + số phút, không có lời; dùng chung agent `soan_kich_ban` | Đổi thành **mở màn bàn** với dàn ý từ đề xuất BH12 (giữ số phút từng món); đổi lời dặn / model của agent cũng đổi BH12 → test lại BH12 |
| M10 | Buổi live chụp kịch bản lúc bắt đầu (`live.js:63-92`) | Duyệt trong lúc đang live **không ảnh hưởng** buổi đang chạy |
| M11 | Trình sửa kịch bản tay đang sửa thẳng bản chính thức (`man-hinh/live.js:361-450`) | Theo nguyên tắc mới, sửa bản chính thức cũng qua nháp — **câu hỏi Q3** |

## 3. Cần chủ dự án chọn (mỗi câu có khuyến nghị)

| # | Câu hỏi | Khuyến nghị | Lựa chọn khác |
| --- | --- | --- | --- |
| **Q1** | Model viết kịch bản | **(a) `gpt-6.1-terra`** — hãng xếp cho việc viết, rẻ một nửa; thử thật cuối mốc, chưa ưng thì đổi | (b) `gpt-6.1-sol` (bản mới của model đang dùng, cùng giá cũ); (c) giữ `gpt-6-sol` |
| **Q2** | Phòng diễn tập khi **chưa có** kịch bản chính thức hợp | **(a)** Không tự soạn nữa: dùng "Tạo nhanh" (khung trống, không AI) và hiện nút "Soạn cùng Mai"; chế độ Đội AI dẫn báo "chưa có kịch bản Đội AI đã duyệt" | (b) Vẫn tự soạn như cũ nhưng lưu thành **nháp**, buổi tập dùng tạm, sau buổi hỏi "Duyệt?" (phức tạp hơn) |
| **Q3** | Sửa tay một kịch bản chính thức (sửa chữ nhỏ) | **(a)** Cũng qua nháp: bấm "Sửa" mở nháp ngay (không AI), sửa xong bấm "Duyệt" — hai cú bấm, giữ được bản cũ | (b) Cho sửa thẳng như hiện nay, chỉ phần AI mới qua nháp |
| **Q4** | Ngân sách thử thật | **≤ 0,10 USD** (#160) cho một cuộc soạn trọn bằng model Q1; muốn so thêm model thứ hai thì hỏi lại trước | — |
| **Q5** | Nút "Tạo nhanh" (khung trống: mở đầu + mỗi món một đoạn + kết, **không AI**) — hiện tạo thẳng kịch bản chính thức, Phòng diễn tập còn tạo mới mỗi lần thiếu kịch bản | **(a)** Giữ "Tạo nhanh" thành bản chính thức (người tự bấm, không có lời AI), nhưng Phòng diễn tập **dùng lại** bản "Tạo nhanh" sẵn có đủ món thay vì tạo thêm — danh sách không bị rác | (b) "Tạo nhanh" cũng thành nháp, phải duyệt (thêm một cú bấm trước mỗi buổi) |

## 4. Thiết kế chi tiết

### 4.1 Luồng màn hình

```
Livestream › Kịch bản
┌───────────────────────────────┬──────────────────────────────────────────────┐
│ [✨ Soạn kịch bản cùng Mai]    │  (bên phải đổi theo thứ được chọn bên trái)  │
│ [+ Kịch bản trống] [Tạo nhanh] │                                              │
│ NHÁP ĐANG BÀN                  │                                              │
│  • Phối đồ thứ Bảy  ③ · 10:42  │                                              │
│ KỊCH BẢN CHÍNH THỨC            │                                              │
│  • Live sáng T2 · 14 đoạn      │                                              │
└───────────────────────────────┴──────────────────────────────────────────────┘

Màn bàn (chọn một nháp):
 ① Bàn ý ─── ② Viết nháp ─── ③ Sửa cho ưng ─── [Duyệt]          Đã tự lưu 10:42
┌──────── Trò chuyện ─────────┬──────────── Dàn ý / Bản nháp ─────────────────┐
│ Mai: Hôm nay shop có 14 mẫu │ Kiểu: Mai cùng dẫn ▾   Độ dài: 40 phút ▾       │
│ Đang bán. Buổi trước váy số │ Khách: dân văn phòng   Giọng: MC vừa ▾          │
│ 7 ra nhiều đơn nhất…        │ Móc câu: "Váy số 7 vừa về thêm màu…"            │
│ [Mai cùng dẫn][Đội AI][Radio]│ Thứ tự món (kéo để đổi):                      │
│ [40 phút][Bỏ áo khoác]       │  ≡ 1. Số 7 · Váy midi  [✕]                    │
│                              │  ≡ 2. Số 12 · Sơ mi linen [✕]                 │
│ Bạn: bỏ mấy mẫu áo khoác     │  ── Giao lưu ──                               │
│ …                            │  ≡ 3. …          [+ Thêm món]                 │
│ [Gõ hoặc 🎙 nói…]   [Gửi]    │ [Làm luôn theo đề xuất] [Chốt dàn ý — viết nháp]│
└──────────────────────────────┴───────────────────────────────────────────────┘
```

- Bước ③ bên phải là **danh sách đoạn**: mỗi đoạn hiện chữ như Màn hình người dẫn sẽ thấy, nhãn đỏ / vàng nếu có, nút ✏ Sửa tay, 📌 Ghim,
  ▶ Nghe (đoạn Đội AI / Radio), ↑ ↓, ✕. Đoạn vừa bị AI đổi có viền màu + nút "Xem đổi gì" (so sánh dòng — `so-sanh.js`). Trên đầu: "Hoàn tác"
  (lùi một lần thay đổi, tối đa 20 lần), tên kịch bản (sửa được), tổng thời lượng ước tính.
- Thanh bước bấm được để **quay lại ① bàn dàn ý**; quay lại thì nháp cũ vẫn giữ trong lịch sử, đoạn đã ghim được giữ nếu món còn trong dàn ý.
- Nút **Duyệt**: xám kèm số lỗi đỏ khi còn lỗi; bấm khi hết đỏ → hỏi xác nhận một lần nếu còn vàng → lưu → thông báo "Đã thành kịch bản chính
  thức — chọn ở Bắt đầu live". Kịch bản Đội AI / Radio: sau duyệt hiện nút "🎙 Làm sẵn tiếng".
- Đang chờ AI: khung trò chuyện hiện "Mai đang nghĩ…" / "Đang viết đoạn 6/14…", nút Dừng; các ô sửa tạm khóa (tránh hai bên cùng sửa).
- Rời trang giữa chừng: không hỏi gì (đã tự lưu); quay lại mở đúng nháp, đúng bước.

### 4.2 Dữ liệu — nâng cấp `026-soan-kich-ban-cung-mai.sql`

(Số tệp theo thứ tự làm thật — R14: mốc làm trước lấy 025. Thêm cột đệm `agent_run` — R3.)

```sql
CREATE TABLE nhap_kich_ban (
  id          TEXT PRIMARY KEY,
  ten         TEXT NOT NULL,
  buoc        TEXT NOT NULL CHECK (buoc IN ('ban_y','nhap','sua')),
  nguon       TEXT NOT NULL,            -- 'moi' | 'buoi_sau:<phien_id>' | 'sua:<kich_ban_id>' | 'trong'
  kich_ban_id TEXT,                     -- có khi đang sửa một bản chính thức
  dan_y       TEXT NOT NULL DEFAULT '{}',   -- JSON, mục 4.3
  doan        TEXT NOT NULL DEFAULT '[]',   -- JSON [{ma, san_pham_id, loai, loi_nhac, ghim, ai_doi_luc}]
  tin_nhan    TEXT NOT NULL DEFAULT '[]',   -- JSON [{vai:'nguoi'|'mai'|'may', chu, nut?, luc, run_id?}] — giữ 200 tin
  lich_su     TEXT NOT NULL DEFAULT '[]',   -- JSON [{luc, ly_do, dan_y, doan, ten}] — giữ 20 bản để Hoàn tác
  phien_ban   INTEGER NOT NULL DEFAULT 1,   -- tăng mỗi lần ghi; ghi với phien_ban cũ → lỗi XUNG_DOT (hai tab)
  tao_luc     TEXT NOT NULL,
  sua_luc     TEXT NOT NULL
);
ALTER TABLE kich_ban ADD COLUMN dan_y TEXT;        -- dàn ý lúc duyệt (để "Bàn sửa với Mai" mở lại đúng hướng)
CREATE TABLE kich_ban_cu (                          -- bản chính thức bị thay khi duyệt bản mới; giữ 5 bản mỗi kịch bản
  id TEXT PRIMARY KEY, kich_ban_id TEXT NOT NULL, ten TEXT NOT NULL, doan TEXT NOT NULL, dan_y TEXT, luc TEXT NOT NULL
);
UPDATE agent SET model = 'gpt-6.1-terra' WHERE id = 'soan_kich_ban' AND model = 'gpt-6-sol';   -- theo Q1; chỉ khi người dùng chưa tự đổi
```

- Không thêm cột vào `phien_live`, không đổi `doan` của `kich_ban` (mọi chỗ đọc kịch bản — miệng Mai, Director, Đội AI, Màn hình người dẫn —
  chạy y như cũ).
- Nháp đã duyệt bị **xóa** khỏi `nhap_kich_ban` (bản chính thức + `kich_ban_cu` là đủ). Nháp không đụng tới 30 ngày → tự xóa (chạy lúc mở máy).
- Dữ liệu nháp không chứa thông tin khách (chỉ thẻ sản phẩm, số liệu gộp).

### 4.3 Dàn ý (ít trường nhất có thể)

```json
{ "kieu": "mai|doi|radio", "phut": 40, "khach": "dân văn phòng, 25–35 tuổi", "giong": "mc_vua",
  "moc_cau": "một câu", "mon": [{"so": 7, "y": "nhấn màu mới"}, {"so": 12, "y": ""}],
  "chen": [{"sau_so": 12, "loai": "giao_luu|phoi_do|so_ke|do_vui|loi_nhan|alo", "y": ""}],
  "mong_muon": ["bỏ áo khoác", "đẩy xả hàng hè"] }
```

- `giong` lấy đúng danh sách tông giọng có sẵn (F-127); `kieu` quyết định viết kiểu Mai / Đội AI / Radio như hiện nay.
- `mong_muon` = những điều người dùng đã nói, Mai tự ghi lại (người dùng không gõ vào ô nào) — đây là "trí nhớ" của cuộc bàn.
- Người dùng sửa dàn ý bằng nói hoặc bằng tay (kéo thả, ✕, chọn danh sách); mọi ô chọn từ danh sách, không ô gõ trừ "khách" và móc câu.

### 4.4 Agent — một vai `soan_kich_ban`, ba việc

Tệp mới `server/agent/agents/ban-kich-ban.js` (bàn, sửa) và tách `soan-kich-ban.js` thành **viết phiếu** (không lưu) + bọc cũ.

**Thứ tự phần của mỗi yêu cầu (để lưu đệm — C2):**
1. Lời dặn vai (sẵn có, `loi-dan-mau.json` → thêm phần "cách bàn với chủ shop").
2. **Khối nguồn cố định:** thẻ mọi món Đang bán xếp theo số (không tồn kho), mục Bán hàng, Sổ tay (≤ 8 mục), danh sách nhân vật Đội AI, luật
   chung (`luatChung`) — **giống hệt nhau** giữa các lượt của một cuộc bàn (dựng một lần, lưu theo nháp trong bộ nhớ 30 phút; đổi khi sản
   phẩm đổi `phien_ban`).
3. Phần đổi: dàn ý hiện tại, đoạn hiện tại (bước ③), 12 tin gần nhất, việc lượt này.

| Việc | Khi nào | Phiếu trả về (strict) | Giới hạn | Suy nghĩ |
| --- | --- | --- | --- | --- |
| `ban_y` | Bước ①, mỗi tin người dùng; lượt mở đầu khi tạo nháp | `{tra_loi, cau_hoi[≤2], nut_nhanh[≤6, mỗi nút ≤ 24 ký tự], dan_y, san_sang_viet}` | 30 giây, 1 bước | thấp |
| `viet_nhap` | Bấm "Chốt dàn ý — viết nháp" / "Làm luôn theo đề xuất" | Lược đồ hiện có (`LUOC_DO` hoặc `luocDoDoi`) — món giới hạn theo dàn ý; thêm hướng dẫn từ dàn ý vào lời việc | 180 giây, 2 bước (1 lần làm lại khi bộ kiểm trả lỗi — như nay) | vừa |
| `sua` | Bước ③, mỗi tin người dùng | `{tra_loi, thay:[{ma, ...phần đoạn theo kiểu}], them:[{sau_ma, so, ...}], bo:[ma], thu_tu:[ma], ban_lai_dan_y}` | 60 giây, 2 bước | thấp |

- **Lượt mở đầu `ban_y`** nhận thêm: bảng đoạn buổi thật gần nhất trong 30 ngày (`tong-ket-phien.bangDoan` — chỉ số và số món, không tên khách),
  món bán chạy 30 ngày (`bao-cao.theoSanPham({tu})`, không tính buổi tập). Không có số liệu thì đề xuất theo thẻ (điểm hút, hàng mới).
- **`sua` không được đụng đoạn ghim:** mã bỏ mọi thay đổi vào đoạn ghim và báo "Đoạn 4 đang ghim — bỏ ghim nếu muốn Mai sửa". Mã đoạn lạ → bỏ.
  `ban_lai_dan_y = true` (ví dụ "đổi sang Radio") → không đổi đoạn, hiện nút "Quay lại bàn dàn ý".
- **Chèn món mới ở bước ③** ("thêm món 21"): `them` với `so` phải là món Đang bán; mã thêm món vào dàn ý.
- Đoạn do AI trả về được dựng thành chữ bằng **đúng hàm đang dùng** (`loiNhac`, `loiNhacDoi`) → định dạng không đổi.
- **Không có công cụ** (như nay): mọi dữ liệu đưa sẵn; AI không ghi gì vào kho, đơn.
- Người dùng tự bấm nên chạy cả khi "Dừng mọi thứ" / "Dừng AI" đang bật (`boQuaKhanCap` — **đúng luật hiện có** F-72 cho việc người tự bấm
  như "Nói với Mai", `runtime.js:132`). Khi "Dừng AI" đang bật, khung trò chuyện ghi thêm một dòng "Đang vượt trần chi phí — mỗi lượt vẫn tính tiền".

### 4.5 Bộ kiểm nháp `kiemNhap(nhap)` — chạy trên chữ, sau mọi thay đổi

| Mức | Luật | Nguồn mã |
| --- | --- | --- |
| Đỏ | Đoạn món thiếu lời mời chốt đúng số; ghi số lượng còn; kể đã mặc thử | `loiNoiDung` |
| Đỏ | Món không còn Đang bán / đã xóa; đoạn trống | mới (như cảnh báo trình sửa hiện có) |
| Đỏ | Thoại Đội AI / Radio: dòng không đúng dạng "Tên: lời", tên không phải nhân vật; Radio thiếu đoạn Lời nhắn gửi | `doiAi.tachThoai`, `tichSaiDoi` (phần dùng được trên chữ) |
| Đỏ | Món trong dàn ý chưa có đoạn; một món hai đoạn | mới, theo **dàn ý** (M4) |
| Vàng | Con số không có trong thẻ món / mục Bán hàng (giá lạ) | `cacSo` + thẻ (như `soLa`) |
| Vàng | Quá 3 chữ "nhé"; quá nhiều đoạn giao lưu; tổng thời lượng lệch dàn ý > 25% | `demNhe`, mới |

Kết quả lưu kèm mỗi đoạn (không lưu DB — tính lại khi đọc), hiện ngay dưới đoạn.

### 4.6 API (`server/api/kich-ban.js`, thêm)

| Lệnh | Việc |
| --- | --- |
| `GET /kich-ban/nhap` | Danh sách nháp (tên, bước, giờ sửa) |
| `POST /kich-ban/nhap` `{nguon: 'moi' \| 'trong' \| 'buoi_sau', phien_id?, kich_ban_id?}` | Tạo nháp; `moi` / `buoi_sau` chạy lượt mở đầu `ban_y` (`buoi_sau` dựng dàn ý từ `de-xuat-kich-ban.deXuat`, lời mở do mã viết — không thêm lượt AI); `sua:<id>` mở thẳng bước ③ |
| `GET /kich-ban/nhap/:id` | Nháp + kết quả `kiemNhap` |
| `PUT /kich-ban/nhap/:id` `{phien_ban, ten?, dan_y?, doan?}` | Sửa tay / kéo thả / ghim — tự lưu (giao diện gửi sau 1,5 giây ngừng gõ) |
| `POST /kich-ban/nhap/:id/noi` `{phien_ban, cau}` | Một tin trò chuyện → `ban_y` hoặc `sua` theo bước |
| `POST /kich-ban/nhap/:id/viet` `{phien_ban}` | Viết nháp; tiến độ qua `/ws` `kich_ban.viet {nhap_id, doan, tong}` |
| `POST /kich-ban/nhap/:id/hoan-tac` | Lùi một bản |
| `POST /kich-ban/nhap/:id/duyet` `{phien_ban}` | Kiểm → lưu chính thức (cất bản cũ) → xóa nháp → trả kịch bản |
| `DELETE /kich-ban/nhap/:id` | Bỏ nháp (hỏi xác nhận ở giao diện) |
| `POST /doi-ai/tieng-doan` `{nhap_id, ma}` | ▶ Nghe một đoạn nháp (máy chủ tự lấy đoạn, bọc `lamTiengDoan({doan})` sẵn có — R9) |

- `GET /kich-ban` vẫn **chỉ bản chính thức** → ô chọn ở Bắt đầu live, Phòng diễn tập, soạn bài đăng (`soan-bai.js`) tự đúng, không sửa.
- `POST /kich-ban/soan-ai` giữ cho tương thích nhưng **không còn nút gọi**; theo Q2 Phòng diễn tập thôi gọi nó.
- `POST/PUT /kich-ban` (lưu thẳng) theo Q3: (a) chỉ còn dùng nội bộ cho "Tạo nhanh".
- Ghi đè đồng thời: mọi lệnh ghi kèm `phien_ban`; lệch → 409 `XUNG_DOT` "Nháp vừa đổi ở cửa sổ khác — tải lại".

### 4.7 Thay đổi lõi (nhỏ, có test riêng)

- `openai.js`: `docTraLoi` đọc `usage.input_tokens_details.cached_tokens` → `tokenDem`; khi `o.khiCoChu` có, gọi `responses.create({...,
  stream: true})`, cộng dồn `response.output_text.delta` gọi `khiCoChu(chuDaCo)`, lấy phản hồi cuối ở `response.completed` → `docTraLoi`.
- `runtime.js`: nhận `khiCoChu` (chuyển xuống nhà cung cấp; nhà khác bỏ qua), cộng `tokenDem`; `chi-phi.tinhChiPhi(model, vao, ra, dem)` tính phần
  đệm theo hệ số trong `gia-model.json` (thêm ô `doc_dem`: 0,05 cho 6.1-sol / 6.1-terra, 0,1 mặc định). Không đổi hành vi agent khác.
- `gia-mau.js` (AI giả): đáp án mẫu cho 3 việc — `ban_y` trả dàn ý đủ món Đang bán + 2 nút nhanh; `viet_nhap` trả đoạn mẫu có lời mời chốt
  đúng số; `sua` đổi câu Mai của đoạn được nhắc ("đoạn N") thành câu mẫu khác.

### 4.8 Giao diện (tệp)

- Mới `public/js/man-hinh/soan-kich-ban.js` (màn bàn) + phần CSS trong `app.css` theo token GD1. `live.js` tab "Kịch bản": danh sách hai nhóm
  (Nháp / Chính thức) + mở màn bàn; **bỏ 3 nút AI cũ**; trình sửa cũ thay bằng xem bản chính thức + nút "Sửa" (mở nháp, Q3) và "Bàn sửa với Mai".
- Dùng lại: `so-sanh.js` (xem đổi gì), cách nhận giọng của `noi-voi-mai.js`, `dangLam`, `toast`.
- `bao-cao.js` `veBangDoan`: nút "Mai đề xuất kịch bản buổi sau" → tạo nháp `buoi_sau` rồi chuyển sang màn bàn (bỏ bảng sửa tạm hiện có).
- `bat-dau-live.js:176`: "Tự soạn kịch bản" → "Soạn cùng Mai".
- Cỡ màn 1366 × 768 không cuộn ngang; dưới 1000 px hai nửa xếp dọc (trò chuyện trên, bản đang bàn dưới).

### 4.9 Chi phí ước tính (gpt-6.1-terra: vào 1, ra 5 USD / 1 triệu token; ghi đệm 1,25 ×, đọc đệm 0,05 ×)

| Lượt | Token vào (đệm / mới) | Token ra | ≈ USD |
| --- | --- | --- | --- |
| Mở đầu `ban_y` (14 món) | 12.000 ghi đệm | 700 | 0,019 |
| 2 lượt bàn | 12.000 đọc đệm + 2.000 mới, mỗi lượt | 600 | 0,006 × 2 |
| `viet_nhap` | 12.000 đọc đệm + 1.500 mới | 7.000 (gồm suy nghĩ) | 0,037 |
| 2 lượt `sua` | 12.000 đọc đệm + 6.000 mới | 1.200 | 0,013 × 2 |
| **Cộng** | | | **≈ 0,09** |

Số token là ước tính (thẻ ~800 token / món, tiếng Việt); phép thử cuối mốc đo thật và ghi sổ. Ít món thì rẻ hơn tương ứng.

### 4.10 Chỉnh sau khi rà độc lập với mã (28/10/2026) — **bắt buộc theo, đè lên chỗ khác của mục 4 nếu mâu thuẫn**

Một nhóm phụ đọc lại toàn bộ thiết kế đối chiếu với mã; các điểm nặng Claude Code đã tự kiểm lại.

| # | Vấn đề tìm ra (bằng chứng) | Cách làm đúng |
| --- | --- | --- |
| R1 | `tinhChiPhi(model, vao, ra, bayGio)` — tham số thứ 4 đã là ngày (`chi-phi.js:31`, test `facebook-nen.test.js:74`) | Đổi thành `tinhChiPhi(model, vao, ra, { bayGio, dem, ghiDem })`; giữ chấp nhận `Date` ở vị trí 4 cho nơi gọi cũ |
| R2 | Duyệt gọi `taoKichBan` / `suaKichBan` bên trong giao dịch → **BEGIN lồng lỗi** (`ket-noi.js:82`, BAN-GIAO mục 8) | Thêm `taoKichBanTrong(db, …)`, `suaKichBanTrong(db, …)`; duyệt = một giao dịch: lưu chính thức + cất `kich_ban_cu` + xóa nháp |
| R3 | `input_tokens` đã gồm token đệm; SDK 7.45.1 có cả `cached_tokens` và **`cache_write_tokens`** (`responses.d.ts:7437-7442`); `agent_run` không có cột đệm | Tiền = (vào − đọc đệm − ghi đệm) × giá + đọc đệm × giá × `doc_dem` + ghi đệm × giá × `ghi_dem` (thêm 2 ô vào `gia-model.json`: `doc_dem` 0,05 cho 6.1-sol / 6.1-terra, 0,1 mặc định; `ghi_dem` 1,25). Nâng cấp thêm `agent_run.token_doc_dem`, `token_ghi_dem`, ghi qua `nhatKy.xongRun`. Sửa chú thích cũ `openai.js:41` cho khớp |
| R4 | Lược đồ phiếu (`text.format`) gửi mỗi lần và **ba việc dùng ba lược đồ** → đổi việc là trượt lưu đệm; thẻ có "còn N" (`hook/nap-muc-luc.js:30`); `luatChung` có `homNay()` (`soan-kich-ban.js:390`); `dongCaiDat` có lịch live "buổi kế" (`kiem-tra.js:49`) | (a) **Một lược đồ cho cả cuộc bàn** theo kiểu dẫn: `{viec, ban_y \| null, viet \| null, sua \| null}` (dùng `anyOf` với `null` ở cấp thuộc tính — hợp lệ ở chế độ strict), dựng một lần khi chốt kiểu; (b) `prompt_cache_key = nhap:<id>`; (c) **không** nạp `mucLuc.sanPham`; thẻ dùng `theKhongTon`; (d) chuyển ngày và lịch live xuống phần đổi. [CHƯA KIỂM] lược đồ có nằm trong phần đệm hay không — phép thử đo bằng `cached_tokens` |
| R5 | `kiemNhap` trên chữ: dòng "Kiểm lại… số X" lặp lại số lạ, "[Chờ bình luận 20 giây]", "hôm nay có 14 mẫu", "chốt 12" ở đoạn giao lưu → báo nhầm; tên nhân vật lạ bị `tachThoai` nối im vào lượt trước (`doi-ai.js:268`); luật Đội AI cần khóa tiết mục | Trước `cacSo` bỏ dòng "Kiểm lại", dòng `[…]`, dòng "Đáp án:"; đoạn món so với thẻ của nó, đoạn chung so với `phong-thu.nguonSo` (mọi thẻ được nhắc + Sổ tay + Bán hàng); thêm luật riêng "dòng `Tên:` mà tên không phải nhân vật" → đỏ; đổi tên tiết mục hiển thị về khóa bằng `TIET_MUC` / `tietMucRadio()`. `loiNoiDung` dùng thẳng được |
| R6 | `GET /kich-ban/nhap` sẽ bị `GET /kich-ban/:id` bắt trước (`api/kich-ban.js:37`) | Khai báo mọi đường `/kich-ban/nhap…` **trước** `/kich-ban/:id` (như `tao-nhanh`) |
| R7 | Test cũ sẽ đỏ: `csdl.test.js:67` (model `gpt-6-sol`), `tieng-gia.test.js:195` (cảnh báo "AI chưa soạn được kịch bản" ở diễn tập), `soan-kich-ban.test.js` (bọc cũ — giữ hành vi thì vẫn đạt) | Sửa hai test đầu theo quyết định Q1, Q2 trong cùng bước; ghi rõ ở bước 1 và 6 |
| R8 | BH12: `deXuat` **là một lượt AI** (`de-xuat-kich-ban.js:72`); dàn ý thiếu số phút từng món | `POST /kich-ban/nhap {nguon:'buoi_sau', de_xuat}` nhận **kết quả trình duyệt đã có** (không gọi lại AI); dàn ý thêm `mon[].phut` (không bắt buộc) |
| R9 | `POST /doi-ai/tieng-doan {loi_nhac}` thiếu `san_pham_id` → `nguonSo` sai, tiếng khác, không dùng lại được sau duyệt (`phong-thu.js:431, 460`); lại mở một đường TTS tốn tiền nhận chữ tùy ý | Đổi thành `{nhap_id, ma}` — máy chủ tự lấy đoạn (có `san_pham_id`) |
| R10 | "Tạo nhanh" vẫn tạo bản chính thức ở 3 chỗ (`dien-tap.js:194`, `bat-dau-live.js:169`, `live.js:248`) | Theo **Q5** |
| R11 | Kiểu Mai không có tiết mục (`LUOC_DO`) → `chen` loại phối đồ / so kè / đố vui không viết được; lời dặn cũ bảo AI "xếp món hấp dẫn trước", không ai kiểm thứ tự | `chen` lọc theo kiểu (Mai: chỉ `giao_luu`; Đội AI: giao_luu, phoi_do, so_ke, do_vui; Radio: thêm loi_nhan, alo); bỏ câu "xếp món hấp dẫn trước" khi viết theo dàn ý và **mã tự xếp lại đúng thứ tự dàn ý** sau khi AI trả |
| R12 | Stream: còn sự kiện `response.failed`, `response.incomplete`, `error`; làm lại phiếu (`lamLaiPhieu`) mở stream mới | Xử lý đủ ba sự kiện (→ lỗi lượt, sang nhà dự phòng); tiến độ đếm `"so":` trong chữ đã nhận, gửi `/ws` tối đa 2 lần / giây; lần làm lại hiện "Mai đang soát lại…"; nhà dự phòng / AI giả: tiến độ không số |
| R13 | `SELECT *` của kịch bản đưa cột mới `dan_y` ra giao diện dạng chuỗi (`kich-ban.js:103, 120`); mức suy nghĩ từng việc chưa nói cách truyền | `doc()` đọc `dan_y` thành đối tượng; mức suy nghĩ truyền qua `thayModel: { ...agent, muc_suy_nghi }` (`runtime.js:124`) — không nâng model đắt |
| R14 | Nâng cấp chỉ chạy tệp số lớn hơn số đã chạy (`ket-noi.js:40`) | **Số tệp theo thứ tự làm thật**: mốc nào làm trước lấy 025. Gộp mọi thay đổi KB1 (bảng nháp, `kich_ban.dan_y`, `kich_ban_cu`, cột đệm `agent_run`, model) vào một tệp |

**Chi phí tính lại sau R4:** nếu một lược đồ chung giữ được đệm như dự tính → ≈ 0,09 USD; nếu lược đồ không nằm trong phần đệm mà đổi việc
vẫn trượt → thêm ≈ 0,03 USD (≈ 0,12). Phép thử Q4 dừng ở 0,10 USD: nếu chạm trần trước khi xong thì báo số đo và hỏi thêm, không tự vượt.

## 5. Kế hoạch triển khai — 8 bước, mỗi bước chạy test liên quan rồi commit

| Bước | Việc | Tệp chính | Test |
| --- | --- | --- | --- |
| 0 | Tag `truoc-kb1`; tra lại nhanh C1–C4 (model mới?) — có gì khác thì dừng hỏi | — | — |
| 1 | Nâng cấp 026 + `nghiep-vu/nhap-kich-ban.js` (tạo, đọc, ghi có `phien_ban`, lịch sử 20, hoàn tác, duyệt → chính thức + `kich_ban_cu` 5 bản, dọn 30 ngày) | `db/nang-cap/026-*.sql`, `nghiep-vu/nhap-kich-ban.js` | `test/nhap-kich-ban.test.js`: xung đột hai tab, hoàn tác, duyệt mới / duyệt đè, giữ 5 bản, không chạm `phien_live` đang chạy, nâng cấp trên bản chép DB thật |
| 2 | `kiemNhap` trên chữ (mục 4.5) | `agent/agents/soan-kich-ban.js` (xuất thêm), `nghiep-vu/nhap-kich-ban.js` | bảng ca: đúng / thiếu mời chốt / số còn / mặc thử / món ngừng bán / thiếu món dàn ý / số lạ (vàng) / thoại sai dạng |
| 3 | Lõi: stream + `tokenDem` + giá đệm | `openai.js`, `runtime.js`, `chi-phi.js`, `gia-model.json` | stream giả (sự kiện mẫu) → phiếu đúng; tiền có đệm đúng hệ số; agent khác không đổi (chạy lại test cũ) |
| 4 | Tách "viết phiếu" khỏi "lưu" trong `soan-kich-ban.js` (món theo dàn ý, chỉ dẫn từ dàn ý); bọc cũ giữ nguyên hành vi | `soan-kich-ban.js` | `soan-kich-ban.test.js` cũ vẫn đạt; viết theo dàn ý 3/14 món chỉ có 3 đoạn món |
| 5 | Agent bàn + sửa, khối nguồn cố định, AI giả 3 việc | `agents/ban-kich-ban.js`, `gia-mau.js`, `loi-dan-mau.json` (+ bản cũ vào `*-cu.json`) | phần đầu yêu cầu giống hệt giữa 2 lượt (kiểm lưu đệm); `sua` không đổi đoạn ghim; mã đoạn lạ bị bỏ; `ban_lai_dan_y`; không có tên / số điện thoại khách trong yêu cầu |
| 6 | API + `/ws` tiến độ; đổi Phòng diễn tập (Q2) và BH12 | `api/kich-ban.js`, `api/dien-tap.js`, `api/doi-ai.js` | API trọn: tạo → bàn → viết → sửa → duyệt → `GET /kich-ban` có bản mới; nháp không có trong `GET /kich-ban`; diễn tập không còn tự lưu kịch bản AI |
| 7 | Giao diện màn bàn + danh sách + nối BH12, Bắt đầu live | `man-hinh/soan-kich-ban.js`, `live.js`, `bao-cao.js`, `bat-dau-live.js`, `app.css` | test quét chữ GD1 (không mã kỹ thuật); xem thử `moza-ai-gia`: đi trọn ① → ② → ③ → duyệt → chọn ở buổi tập (ảnh 1366 × 768 và 1440 × 900); rời trang giữa chừng quay lại đúng bước |
| 8 | `npm test` đủ; phép thử thật (mục 7); ghi kết quả `SPEC.md` mục 12, `BAN-GIAO.md` (bản đồ mã, chỗ dễ vấp), `README.md` (cách dùng), `CLAUDE.md`; tag `kb1-soan-kich-ban` | — | — |

Model gợi ý khi code: **Opus 5.5 · Medium** (bước 1–6), **Sonnet 5.5 · Medium** được cho bước 7 (giao diện theo bản vẽ mục 4.1).

## 6. Những chỗ dễ sai — đã tính trước

1. **Lưu đệm không ăn** nếu khối nguồn khác nhau một ký tự (giờ, thứ tự món) → khối nguồn không chứa giờ; món xếp theo số; test so hai lần dựng.
2. **AI sửa lan sang đoạn khác** → AI chỉ trả đoạn đổi; mã áp vào đúng `ma`; đoạn ghim chặn bằng mã, không bằng lời dặn.
3. **Hai cửa sổ cùng sửa** → `phien_ban`; giao diện khóa ô khi đang chờ AI.
4. **Món đổi giữa chừng** (ngừng bán, đổi giá) → `kiemNhap` chạy lại khi mở nháp; giá lạ thành vàng.
5. **Duyệt khi đang live** → không ảnh hưởng buổi đang chạy (M10); test riêng.
6. **Kịch bản cũ không có dàn ý** ("Bàn sửa với Mai" trên bản cũ) → dựng dàn ý từ danh sách đoạn (món theo thứ tự, kiểu nhận bằng `laKichBanDoi` / `laKichBanRadio`).
7. **Chạm trần chi phí giữa cuộc bàn** → vẫn bàn được (việc người tự bấm, F-72) nhưng báo rõ trong khung trò chuyện; sửa tay và duyệt không cần AI.
8. **Stream đứt giữa chừng** → coi như lỗi lượt đó, thử nhà dự phòng (không stream), nháp không đổi.
9. **Nhãn "AI" của Mai**: lời dặn giữ luật nhân vật tự giới thiệu là trợ lý AI (#52, #71) — bộ kiểm cũ vẫn chạy.

## 7. Phép thử thật cuối mốc (≤ 0,10 USD — Q4; cần khóa OpenAI)

- Bản xem thử, 8–10 sản phẩm thật (hoặc bộ demo), model theo Q1. Kịch bản thử do Claude Code gõ: mở → "bỏ 2 mẫu áo khoác, nhắm dân văn
  phòng" → "40 phút, Mai cùng dẫn" → Chốt → viết → "đoạn 3 vui hơn" → "đổi chỗ món 5 và 9" → Duyệt.
- Chấm: Mai hỏi ≤ 2 câu / lượt; dàn ý theo đúng mong muốn; nháp đủ món dàn ý, không lỗi đỏ; lượt sửa chỉ đổi đoạn được nhắc; tỷ lệ token đọc
  đệm ≥ 60% ở các lượt sau lượt đầu; tổng tiền ghi sổ chi phí mục 12.
- Báo chi phí trước khi chạy; vượt 0,10 USD thì dừng.
- Gửi chủ dự án: ảnh từng bước + kịch bản đã duyệt để đọc thử giọng văn.

## 8. Xong khi

Tiêu chí `docs/12` mục 5, thêm: [ ] `npm test` đạt; [ ] chi phí lượt có đệm tính đúng hệ số; [ ] Phòng diễn tập không còn tự lưu kịch bản
AI (theo Q2); [ ] màn bàn đạt ở 1366 × 768; [ ] phép thử thật trong trần, có số liệu đệm.
