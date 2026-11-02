# Thiết kế chi tiết TV1 + TV2 — "Thư viện mẫu kịch bản" và "Live cả ngày"

> 01/11/2026 · Claude Code · Trạng thái: **chờ chủ dự án duyệt** (câu hỏi mục 3). Chưa code.
> Nền: phương án `docs/17` (đã duyệt, `SPEC.md` #172). Nối vào KB1 "Soạn kịch bản cùng Mai" (`docs/12`, `docs/14`).
> Cách đọc: mục 0 cho chủ dự án; mục 1–2 vì sao làm vậy; mục 4–6 cho người code (**mục 5.9 — chỉnh sau khi rà độc lập với mã — đè lên phần
> khác**); mục 7 thứ tự làm. **Khi duyệt: tài liệu này đè lên `docs/17`
> ở phần chi tiết.**

## 0. Tóm tắt một trang

**Làm gì.**
- **TV1 "Thư viện mẫu"**: 30 mẫu kịch bản gốc (10 kiểu buổi × 5 / 15 / 30 phút) + 5 tệp "điểm nhấn lĩnh vực" (thời trang, giày & đồ thể thao,
  túi & phụ kiện, thực phẩm tươi, gia dụng). Khi bấm **Soạn kịch bản cùng Mai**, màn hình hiện **3 mẫu hợp nhất** (máy tự chấm điểm theo món,
  giờ, buổi trước — 0 đồng); bấm một mẫu → **dàn ý dựng sẵn theo mẫu với món thật** → bàn → nháp → duyệt như nay. Thêm trang **Thư viện mẫu**
  để xem / lọc / xem trước, nút **"Lưu làm mẫu"** ở kịch bản đã duyệt, và **bộ kiểm trải nghiệm mua hàng** (thiếu nhịp cách đặt, gỡ băn khoăn,
  chốt → không cho duyệt).
- **TV2 "Live cả ngày"**: màn **Lịch live hôm nay** — chọn giờ (mặc định 3 phiên: trưa 15', tối 30', khuya 15'), máy xếp chuỗi phiên (mẫu khác
  nhau, món xoay vòng), **"Soạn cả ngày"** (Mai soạn nháp từng phiên, không lặp câu, cuối phiên hẹn phiên kế), **"Duyệt cả ngày"** một lần.
  Khi có quyền Facebook: **đăng lịch các buổi live lên Page** (Facebook cho đặt trước tới 7 ngày) để khách thấy và chờ.

**Ba lựa chọn công nghệ chính (mục 1):**
1. **Mỗi mẫu viết theo chuẩn mở "Agent Skills"** (thư mục có tệp `SKILL.md`: vài dòng mô tả đầu tệp + hướng dẫn) — chuẩn mà Claude, OpenAI và
   hơn 40 nền tảng đã dùng chung từ cuối 2025. Lợi: AI nào cũng đọc được, người đọc được, sau này shop có thể nhờ bất kỳ công cụ AI nào viết
   thêm mẫu; thêm mẫu = thêm thư mục, không sửa mã.
2. **Nhớ tạm phần cố định 24 giờ** (prompt caching của OpenAI, `prompt_cache_key` + thời gian giữ) → soạn 3 phiên trong ngày dùng chung phần
   thẻ sản phẩm + thư viện, tiền AI giảm mạnh.
3. **Lịch live đăng thẳng lên Facebook** (Live Video API: buổi live hẹn giờ, trạng thái `SCHEDULED_UNPUBLISHED` + giờ bắt đầu) — dùng lại
   quyền `pages_manage_posts` của nút "Lên sóng" (#170).

**Tiền AI:** chọn mẫu 0 đồng (máy chấm điểm). Soạn mỗi phiên như KB1 hiện nay (~0,02–0,03 USD / phiên với `gpt-6.1-terra`, nhớ tạm làm rẻ hơn).
Thử thật: TV1 ≤ 0,05 USD, TV2 ≤ 0,10 USD (đã duyệt). **Lưu ý: tài khoản OpenAI đang âm tiền — phải nạp mới thử thật / dùng Mai được.**

## 1. Tra công nghệ ngày 01/11/2026 — và nó đổi thiết kế thế nào

| Điều tra được (nguồn mục 10) | Đổi thiết kế |
| --- | --- |
| **Agent Skills** — chuẩn mở (agentskills.io, công bố 18/12/2025): mỗi skill là thư mục có `SKILL.md` gồm phần đầu YAML (`name`, `description`, tùy chọn `metadata`) + nội dung Markdown; hơn 40 nền tảng hỗ trợ (Claude, OpenAI Codex / ChatGPT, GitHub Copilot…) | Mẫu kịch bản = thư mục `server/cau-hinh/mau-kich-ban/<mã>/SKILL.md`. Trường riêng của MOZA (kiểu, phút, giờ, lĩnh vực…) đặt trong `metadata` → vẫn đúng chuẩn. Đọc bằng một hàm nhỏ trong mã (không thêm thư viện YAML — chỉ đọc dạng `khóa: giá trị` và danh sách đơn giản) |
| **OpenAI prompt caching**: `prompt_cache_key` gom các yêu cầu cùng phần đầu; model mới (từ GPT-5.6) dùng `prompt_cache_options.ttl` (thời gian giữ tối thiểu) và điểm ngắt `prompt_cache_breakpoint`; phần cố định ≥ 1024 token mới được nhớ | MOZA đã có sẵn đường đi (`openai.js:44-46`, khóa `khoaDem`, `luuDem`). KB1 đang dùng khóa theo từng nháp `nhap:<id>` → **TV2 đổi sang khóa theo ngày `soan:<ngày>` + `luuDem: '24h'`** để 3 phiên trong ngày dùng chung phần thẻ sản phẩm. Thư viện mẫu là phần cố định thứ hai, đặt **sau** khối thẻ sản phẩm, **trước** phần thay đổi [CHƯA KIỂM: tên giá trị ttl hợp lệ cho `gpt-6.1-terra` — kiểm đầu TV2] |
| **Meta Live Video API — hẹn giờ phát**: `POST /{page}/live_videos` với `status=SCHEDULED_UNPUBLISHED` + `planned_start_time` (UNIX), tối đa **7 ngày** trước; đổi giờ bằng cách gửi giờ mới; tới giờ chuyển `LIVE_NOW`; có thể đẩy luồng trước giờ để xem trước; Page ≥ 100 người theo dõi | TV2: nút **"Đăng lịch lên Page"** (người bấm xác nhận — việc công khai) tạo các buổi hẹn giờ; tới giờ, "Lên sóng" cách A **phát vào đúng buổi đã hẹn** thay vì tạo buổi mới. Khách thấy "Sắp phát trực tiếp" trên Page [CHƯA KIỂM: nút "Nhắc tôi" cho người theo dõi có hiện với buổi tạo qua API không] |
| Buổi live Facebook tối đa 8 giờ; KB1 / HT2 đã có Lên sóng một nút, có xác nhận (#163, #170) | Lịch cả ngày luôn là **nhiều buổi live riêng**, mỗi buổi một lần "Lên sóng" |

**Tự kiểm "còn cái mới nào làm việc này dễ hơn?"**: OpenAI "reusable prompts" lưu trên máy chủ OpenAI — không dùng: khóa chặt vào một hãng, MOZA đang
chạy nhiều hãng (OpenAI / Gemini / Claude dự phòng); tệp SKILL.md cục bộ trung lập hơn. Model mới — không cần đổi: chọn mẫu bằng mã, soạn dùng
model KB1 đang dùng.

## 2. Đọc mã hiện tại — những điều thiết kế phải theo

1. **KB1** (`nghiep-vu/nhap-kich-ban.js`, `agents/ban-kich-ban.js`): nháp có `dan_y` (kiểu dẫn, phút, khách, giọng, câu móc, `mon[{so,y,phut}]`,
   `chen[]`, `mong_muon[]`), các bước `ban_y → nhap → sua`, **duyệt** chép `{san_pham_id, loi_nhac}` + `dan_y` sang `kich_ban`. Lời nhắc AI =
   khối cố định `khoiNguon()` (thẻ mọi món Đang bán, Sổ tay, tông giọng, luật viết) + phần thay đổi `phanDoi()`; khóa nhớ tạm `nhap:<id>`.
2. **Một món = một đoạn** (kiemNhap đỏ nếu món có > 1 đoạn); **tối đa 2 dòng `Hình:` mỗi đoạn** (`TOI_DA_HINH = 2`); dòng `Hình:` đã được lọc khỏi
   lời nói ở mọi chỗ (`tachLoiNhac`, `tachThoai`, `nd-mon.js`).
3. **Lịch live hiện có** chỉ là giờ mở cửa hằng tuần (`cai_dat.lich_live`, `nghiep-vu/lich-live.js`): không gắn kịch bản, không gắn món; phiên
   live không có giờ hẹn (`phien_live` không có cột giờ hẹn). **Không có bộ hẹn giờ tự mở phiên.**
4. **Phòng diễn tập "Tự chọn"** (`api/dien-tap.js:203-229`) lấy kịch bản gần nhất đủ món.
5. **Số liệu từng đoạn** có sẵn (`tong-ket-phien.bangDoan`: người xem đầu/cuối, người chốt, câu hỏi theo đoạn món) — dùng cho TV3 sau này.
6. **Lời Mai đã nói** lưu ở `nhat_ky_song` (loại `mai`, có chỉ mục theo thời gian) — đủ để lấy "câu đã nói hôm nay" chống lặp.
7. **Skill hiện có là bảng trong CSDL** (`skill`, `skill_ban_sua`, mẫu `cau-hinh/skill-mau.json`), chỉ cho 4 agent trên sóng; agent soạn kịch bản
   không dùng skill. → Thư viện mẫu là **cơ chế riêng**, không trộn vào Skill trên sóng (khác mục đích, khác vòng đời).
8. Nâng cấp dữ liệu kế tiếp là **027**; luật #126: không thêm giá trị vào cột có CHECK — dùng bảng / cột mới.
9. AI giả cho KB1 nằm ở `gia-mau.js phieuSoanCungMai` (đọc dòng `## Việc lượt này:` và `Dàn ý (JSON):`) — việc mới phải thêm nhánh.

## 3. Cần chủ dự án chọn (mỗi câu có khuyến nghị)

| # | Câu hỏi | Lựa chọn | Khuyến nghị |
| --- | --- | --- | --- |
| Q1 | Phiên không người dẫn (trưa, khuya): **ai bấm "Lên sóng"?** | A. Tới giờ MOZA báo, **người bấm một chạm** (như nay, #163) · B. **Duyệt cả ngày = xác nhận trước**, tới giờ MOZA tự lên sóng (vẫn kiểm trước live; lỗi thì không phát) | **A cho TV2.** B vượt quy tắc "luôn có người xác nhận lúc phát" (#163) và rủi ro phát nhầm khi không ai trông — để sau khi chạy A ổn vài tuần |
| Q2 | **Đăng lịch các buổi live lên Page** (khi có quyền)? Đây là **ngoại lệ** với luật cũ "MOZA không lên lịch phát" (#117, #163) | Có, qua nút "Đăng lịch lên Page" có xác nhận, vẫn không tự phát · Không | **Có** — khách thấy buổi sắp phát, tăng người xem đầu buổi |
| Q3 | **Thêm danh mục "Đồ gia dụng"** (lĩnh vực gia dụng chưa có danh mục nào) | Có · Không | **Có** — một dòng cấu hình, gọi trên sóng "món số …" |
| Q4 | **Ai viết 30 mẫu gốc?** | Claude Code soạn tay theo khung chuẩn, chủ dự án duyệt trên trang Thư viện · Cho AI tạo hàng loạt | **Claude Code soạn** — 0 đồng, đều tay, kiểm được từng mẫu |
| Q5 | Mẫu cho **mẹ & bé, mỹ phẩm** | Làm sẵn nhưng tắt · Chưa làm | **Chưa làm** — chờ chuyên gia (#127); khung đã chừa chỗ |

## 4. Thiết kế chi tiết TV1 — Thư viện mẫu

### 4.1 Tệp mẫu (chuẩn Agent Skills)

Thư mục `server/cau-hinh/mau-kich-ban/`:

```
mau-kich-ban/
  mot-mon-chuyen-sau-15/SKILL.md
  mot-mon-chuyen-sau-30/SKILL.md
  luot-nhanh-nhieu-mon-15/SKILL.md
  …                                   (30 mẫu: 10 kiểu × 5 / 15 / 30 phút)
  _linh-vuc/thoi-trang/SKILL.md       (điểm nhấn lĩnh vực — ghép vào khi soạn)
  _linh-vuc/giay-the-thao/SKILL.md
  _linh-vuc/tui-phu-kien/SKILL.md
  _linh-vuc/thuc-pham-tuoi/SKILL.md
  _linh-vuc/gia-dung/SKILL.md
```

Một tệp mẫu (rút gọn):

```markdown
---
name: mot-mon-chuyen-sau-15
description: Buổi 15 phút xoáy sâu 1–2 món mới hoặc giá cao, cần thuyết phục kỹ. Dùng khi món có nhiều điểm kỹ thuật, có video / ảnh chi tiết.
metadata:
  ten: Một món chuyên sâu — 15 phút
  kieu: mot_mon_chuyen_sau
  phut: 15
  so_mon: 1-2
  gio: [toi, khuya]
  nguoi_dan: [mai, nguoi_that_mai_phu, doi_ai]
  linh_vuc: tat_ca
  phien_ban: 1
---
## Nhịp 1 · moc · 0:30 · Hình: camera
Mục đích: chạm đúng nỗi lo / ước muốn của người dùng món này trong một câu.
Mời khách: bình luận "có" nếu từng gặp chuyện đó.
Tránh: hỏi chung chung "mọi người khỏe không".

## Nhịp 2 · gioi_thieu · 1:30 · Hình: camera → (sau 25 giây) trình chiếu
Mục đích: biết món là gì, giá bao nhiêu, dành cho ai.
Bắt buộc: nói giá đúng như thẻ sản phẩm.

## Nhịp 3 · chung_minh · 3:00 · Hình: cận cảnh → (sau 20 giây) chất liệu
…
## Nhịp 6 · cach_dat · 0:30 · Hình: (thẻ cách đặt tự hiện)
Bắt buộc: câu chốt mẫu đúng món (MOZA điền {cu_phap_mau}).
…
## Luật riêng
- Chứng minh ít nhất 3 góc khác nhau (cận, video, so màu / thông số).
```

- **11 loại nhịp** (mã cố định, dùng cho bộ kiểm và thống kê): `moc`, `hom_nay_co_gi`, `gioi_thieu`, `chung_minh`, `hop_voi_toi`, `go_ban_khoan`,
  `cach_dat`, `chot`, `nhac_nguoi_moi`, `tuong_tac`, `cam_on_hen`.
- **10 kiểu buổi** (`kieu`): `mot_mon_chuyen_sau`, `luot_nhanh`, `ra_mat_bst`, `phoi_do_combo`, `hoi_dap`, `so_sanh`, `mo_hop`, `cho_sang`,
  `toi_thu_gian`, `tri_an_khach_cu`. Bản 5 phút của mỗi kiểu dùng để tập / phiên chen ngắn.
- **Tệp lĩnh vực** ghi: điểm nhấn hay chứng minh (thời trang: mặc thử, phối; giày: video vận động, đế, size theo chiều dài chân…), 6–10 câu khách
  hay hỏi, lời nên tránh (ví dụ giày: không nói công dụng chữa bệnh), cách chọn size / cân.
- **Danh mục → lĩnh vực**: `danh-muc.json` thêm trường `linh_vuc` cho từng danh mục (áo, quần, đầm… → `thoi_trang`; `giay_dep`, `do_the_thao` →
  `giay_the_thao`; `phu_kien` → `tui_phu_kien`; `rau_la`, `cu_qua` → `thuc_pham_tuoi`; mới `do_gia_dung` → `gia_dung` nếu duyệt Q3).
- `server/nghiep-vu/mau-kich-ban.js` (mới): đọc thư mục lúc khởi động (đọc lại khi tệp đổi), **kiểm mỗi tệp** (phần đầu đủ trường; nhịp đúng mã;
  có đủ nhịp bắt buộc: `gioi_thieu`, `chung_minh`, `cach_dat`, `chot`, `go_ban_khoan`, `cam_on_hen`) — tệp sai thì bỏ qua và ghi nhật ký,
  test bắt lỗi trước khi phát hành.

### 4.2 Mẫu của shop — "Lưu làm mẫu"

- Nâng cấp **027**: bảng `mau_kich_ban_shop (id, ma, ten, noi_dung, tu_kich_ban_id, so_lan_dung, bat, tao_luc, sua_luc)` — `noi_dung` là **đúng
  định dạng SKILL.md** như mẫu gốc (một bộ đọc dùng chung).
- Nút **"Lưu làm mẫu"** trên kịch bản đã duyệt: máy rút khung **bằng mã** từ dòng `Nhịp:` (mục 4.4) + dòng `Hình:` + độ dài từng đoạn; lời riêng
  món bị bỏ, chỉ giữ "Mục đích" của nhịp. Tên mẫu máy đặt sẵn ("Mẫu của shop — Giày L042 chuyên sâu"), sửa được. 0 đồng.
- Mẫu gốc **không sửa được** trong phần mềm (sửa = Claude Code sửa tệp, Git giữ lịch sử); mẫu của shop sửa / tắt / xóa được.

### 4.3 Gợi ý 3 mẫu — chấm điểm bằng mã (0 đồng, tức thì)

`goiYMau({mon, gio, linhVuc, buoiTruoc})` → 3 mẫu + lý do một dòng. Điểm cộng:

| Tiêu chí | Cách chấm |
| --- | --- |
| Số món khớp `so_mon` của mẫu | 1 món mới / giá cao → chuyên sâu; ≥ 4 món → lướt nhanh / ra mắt BST |
| Giờ khớp `gio` | sáng → chợ sáng / lướt nhanh; trưa → lướt nhanh 15'; tối → chuyên sâu / phối đồ; khuya → hỏi đáp |
| Lĩnh vực khớp | thực phẩm tươi → chợ sáng; thời trang nhiều món → phối đồ |
| Món có video / nhiều màu | có video → kiểu có nhịp video; nhiều màu → so sánh |
| Không trùng kiểu 2 buổi gần nhất | trừ điểm kiểu vừa dùng (khán giả không chán) |
| Mẫu của shop có hiệu quả | (TV3) cộng theo số đơn / phút |

Lý do hiển thị dựng từ tiêu chí đạt điểm cao nhất ("1 món giá cao, có video → nên chuyên sâu").

### 4.4 Dàn ý và nháp theo mẫu

- `dan_y` thêm một trường **`mau`** (mã mẫu; rỗng = không dùng mẫu) — lưu cùng `kich_ban.dan_y` khi duyệt → sau này biết buổi nào dùng mẫu nào.
- Khi có mẫu: lời nhắc AI thêm **khối mẫu cố định** (nội dung SKILL.md của mẫu + tệp lĩnh vực của các món) đặt ngay sau `khoiNguon()` — cố định suốt
  một nháp → vẫn nhớ tạm được. Việc `ban_y` mở đầu được dặn "dựng dàn ý **theo đúng các nhịp của mẫu**, chia phút theo mẫu".
- **Dòng `Nhịp:`** (mới, giống dòng `Hình:`): khi viết nháp theo mẫu, đầu mỗi phần trong đoạn có một dòng `Nhịp: chung_minh` … — **không bao giờ
  được đọc lên** (mở rộng đúng bộ lọc sẵn có `laDongHinh` → `laDongMay` cho cả `Hình:` và `Nhịp:` ở `tachLoiNhac`, `tachThoai`, `nd-mon.js`, test như
  R1 của HT2). Dòng `Nhịp:` dùng cho: bộ kiểm (4.5), thanh tiến trình người dẫn (5.6), thống kê (TV3), "Lưu làm mẫu".
- **Giữ luật "một món = một đoạn"** (máy dẫn live chuyển theo đoạn). Nhiều nhịp nằm **trong** đoạn của món; vì vậy **nâng giới hạn dòng `Hình:` từ 2
  lên 4** mỗi đoạn với kịch bản có mẫu (đủ cho chứng minh 3 góc). Kịch bản không mẫu giữ 2.
- Màn soạn ③: dòng `Nhịp:` hiện thành nhãn nhỏ màu (chip "Chứng minh", "Cách đặt"…) như chip 🎬 của `Hình:`; bấm để đổi loại nhịp (chọn, không gõ).

### 4.5 Bộ kiểm "trải nghiệm mua hàng" (chạy trên nháp như `kiemNhap`, chỉ áp cho kịch bản có mẫu)

| Kiểm | Mức |
| --- | --- |
| Mỗi đoạn món có đủ nhịp `gioi_thieu`, `chung_minh`, (`cach_dat` hoặc `chot`) | **Đỏ** — không cho duyệt |
| Cả kịch bản có ≥ 1 `go_ban_khoan` và đoạn cuối có `cam_on_hen` | **Đỏ** |
| Khoảng cách giữa hai lần `cach_dat` / `chot` (ước theo phút từng nhịp) > 6 phút | Vàng |
| Nhịp "chốt" không có cú pháp chốt của món (MOZA điền `{cu_phap_mau}`) | Vàng (máy tự chèn khi duyệt) |
| Câu móc trùng câu móc đã dùng hôm nay / 3 buổi gần nhất (giống ≥ 70 %) | Vàng |
| Lời hối thúc khan hiếm ("sắp hết", "chỉ còn") khi kho thật còn nhiều | **Đỏ** (luật cũ không bịa khan hiếm, nay kiểm bằng mã) |

### 4.6 Giao diện TV1

| Chỗ | Thay đổi |
| --- | --- |
| Kịch bản → **Soạn kịch bản cùng Mai** | Trước khi Mai mở lời: **bước 0 "Chọn kiểu buổi"** — 3 thẻ mẫu gợi ý (tên, độ dài, lý do, nhịp tóm tắt 1 dòng), nút "Xem cả thư viện", "Không dùng mẫu" (như cũ). Chọn → Mai mở lời theo mẫu |
| Kịch bản → **Thư viện mẫu** (mới) | lưới thẻ, lọc theo lĩnh vực / kiểu / độ dài / giờ; bấm xem trước các nhịp (dạng dòng thời gian); "Dùng mẫu này" → mở màn soạn; mẫu của shop có sửa / tắt |
| Kịch bản đã duyệt | nút **"Lưu làm mẫu"** |
| Màn soạn ③ | chip nhịp; bộ kiểm mua hàng hiện cùng chỗ lỗi đỏ / vàng sẵn có |

### 4.7 API TV1

`GET /mau-kich-ban` (danh sách + lọc) · `GET /mau-kich-ban/:ma` · `GET /mau-kich-ban/goi-y?mon=…&gio=…` · `POST /mau-kich-ban/tu-kich-ban/:id`
(Lưu làm mẫu) · `PUT/DELETE /mau-kich-ban/shop/:id` · `POST /kich-ban/nhap` thêm `mau` (ngoài `nguon`).

## 5. Thiết kế chi tiết TV2 — Live cả ngày

### 5.1 Dữ liệu

Nâng cấp **028**: bảng `lich_ngay`

| Cột | Ý nghĩa |
| --- | --- |
| `id`, `ngay` (YYYY-MM-DD), `gio` (HH:MM), `phut` | khung phiên |
| `mau` | mã mẫu |
| `che_do` | `mai_dan` / `doi_ai` / `nguoi_that` (không CHECK — #126) |
| `mon` (JSON số món) | món của phiên |
| `nhap_id`, `kich_ban_id` | nháp đang soạn / kịch bản đã duyệt |
| `fb_live_id` | buổi live hẹn giờ trên Page (nếu đã đăng) |
| `phien_id` | phiên live thật khi đã phát |
| `trang_thai` | `de_xuat` → `da_soan` → `da_duyet` → `da_dang_fb` → `dang_live` → `xong` / `huy` |

Lịch tuần sẵn có (`cai_dat.lich_live`) vẫn là "giờ mở cửa"; nút **"Lấy giờ từ lịch tuần"** điền nhanh các khung của ngày.

### 5.2 Xếp chuỗi phiên — bằng mã (0 đồng)

`xepNgay({ngay, khung[]})`:
- **Mẫu theo giờ**: trưa → `luot_nhanh` 15'; tối → `mot_mon_chuyen_sau` / `phoi_do_combo` / `so_sanh` 30' (xoay theo ngày); khuya → `hoi_dap` 15'; sáng
  (nếu có, thực phẩm) → `cho_sang`. Không lặp kiểu giữa hai phiên liền nhau; dùng `goiYMau` (4.3) cho từng khung.
- **Món xoay vòng**: món chưa lên sóng lâu nhất trước; món bán chậm 7 ngày qua (từ `bao-cao.theoSanPham`) dồn vào phiên tối; không để một món ở hai
  phiên liền nhau; số món theo `so_mon` của mẫu; chỉ món Đang bán, còn hàng.
- **Chế độ dẫn**: trưa / khuya `mai_dan` (hoặc `doi_ai` nếu đã có giọng Đội AI), tối `nguoi_that` (+ Mai phụ) — theo #172.
- Chủ shop đổi mẫu / món / chế độ từng phiên bằng ô chọn; kéo thả đổi thứ tự.

### 5.3 "Soạn cả ngày"

- Với từng phiên theo thứ tự giờ: tạo nháp `nguon: 'lich'` với `dan_y.mau`, `dan_y.mon` → `banY(moDau)` → `vietNhap` (dùng lại KB1, không viết lại).
  Chạy **lần lượt** (một nháp một lúc — đúng luật `dangChay` hiện có), báo tiến độ "Đang soạn phiên 2/3".
- **Nhớ tạm theo ngày**: khóa `soan:<ngày>` + giữ 24 giờ cho các nháp của lịch (phần thẻ sản phẩm + mẫu dùng chung).
- **Chống lặp lời**: phần thay đổi của lời nhắc phiên k thêm "Câu đã dùng hôm nay" = câu móc + câu chốt + 2 câu mở đầu của các phiên trước trong ngày
  (lấy từ nháp / kịch bản) + tối đa 30 câu Mai đã nói hôm nay (`nhat_ky_song`, loại `mai`). Bộ kiểm 4.5 báo vàng nếu vẫn trùng.
- **Nối tiếp**: nhịp `cam_on_hen` có chỗ trống `{phien_sau}` — MOZA tự điền ("20 giờ tối nay, giày pickleball số 70") khi phát, **không để AI tự
  nghĩ giờ** (giống `{lich}` của bài nhá hàng). Phiên cuối ngày điền lịch hôm sau (nếu có) hoặc "hẹn cả nhà ngày mai".
- Lỗi một phiên (AI lỗi / hết tiền) → phiên đó `de_xuat` kèm lý do, các phiên khác vẫn soạn.

### 5.4 "Duyệt cả ngày"

- Một nút: duyệt lần lượt mọi nháp **không còn lỗi đỏ** (gọi `duyet` sẵn có); phiên còn lỗi đỏ giữ lại, báo rõ cần sửa gì. Sửa riêng một phiên = mở
  màn soạn như thường.

### 5.5 Đăng lịch lên Page (Q2)

- Nút **"Đăng lịch lên Page"** (chỉ khi có quyền `pages_manage_posts`, Page ≥ 100 người theo dõi): hiện danh sách buổi sẽ đăng (giờ, tiêu đề, mô tả
  dựng bằng mã như nút Lên sóng), người bấm **xác nhận** → tạo buổi hẹn giờ (`SCHEDULED_UNPUBLISHED`, `planned_start_time`), lưu `fb_live_id`.
- Đổi giờ phiên → gửi giờ mới cho buổi đã hẹn; hủy phiên → hủy buổi hẹn (`SCHEDULED_CANCELED`).
- Tới giờ: nút **Lên sóng** (cách A, #170) dùng `fb_live_id` có sẵn — lấy địa chỉ phát của buổi hẹn, đặt vào OBS, phát, chuyển `LIVE_NOW`.
- Không có quyền → bỏ qua bước này; Lên sóng vẫn chạy như hiện nay.
- Facebook giả (`meta-gia.js`) thêm các hành vi hẹn giờ / đổi giờ / hủy để test; hợp đồng Facebook +3 hành vi.

### 5.6 Khi tới giờ và trong buổi

- **5 phút trước giờ**: Màn hình người dẫn / Trang chủ hiện thẻ "Phiên 12:00 · Lướt nhanh 15' · 4 món · Mai dẫn — **Lên sóng**" (một chạm — Q1 cách A);
  máy chạy "Kiểm tra trước khi lên sóng" (HT2) sẵn. Quá giờ 15 phút chưa bấm → phiên chuyển "bỏ lỡ", không tự phát.
- Phiên tạo từ lịch dùng đúng kịch bản đã duyệt + chế độ dẫn của lịch (không cần chọn lại).
- **Thanh tiến trình nhịp**: Màn hình người dẫn hiện nhịp hiện tại của đoạn ("Chứng minh 2/3"), ước theo phút trong mẫu; tới mốc "Cách đặt" mà Mai /
  người dẫn chưa nói (không thấy cú pháp chốt trong lời 6 phút qua) → nhắc nhẹ màu vàng. Không đổi gì trên sóng.
- Hết phiên: thẻ "Phiên kế: 20:00 · Chuyên sâu · Giày L042 · đã duyệt".

### 5.7 Giao diện TV2

| Chỗ | Thay đổi |
| --- | --- |
| Trang chủ | thẻ "Lịch live hôm nay" (các phiên, trạng thái, phiên kế) thay cho thẻ "Chưa đặt lịch live" |
| Livestream → **Lịch live hôm nay** (mới) | bảng phiên (giờ · kiểu · món · chế độ · trạng thái), nút "Lấy giờ từ lịch tuần", "Xếp lại", "Soạn cả ngày", "Duyệt cả ngày", "Đăng lịch lên Page"; chọn ngày khác (tối đa 7 ngày tới) |
| Màn hình người dẫn | thanh nhịp; thẻ phiên kế |

### 5.8 API TV2

`GET /lich-ngay?ngay=` · `POST /lich-ngay/xep` · `PUT /lich-ngay/:id` · `POST /lich-ngay/soan` (cả ngày, chạy nền, báo tiến độ qua `/ws`) ·
`POST /lich-ngay/duyet` · `POST /lich-ngay/dang-fb {xac_nhan}` · `POST /lich-ngay/:id/len-song` (dùng lại F-155).

## 5.9 Chỉnh sau khi rà độc lập với mã (01/11/2026) — **bắt buộc theo, đè lên mục 4 và 5 nếu mâu thuẫn**

Một nhóm rà riêng đọc lại mã đối chiếu từng chỗ: 10 đỏ (sẽ hỏng), 11 vàng (nên sửa). Đã sửa thiết kế như sau.

**Đỏ**

| # | Chỗ | Vấn đề trong mã | Chốt |
| --- | --- | --- | --- |
| R1 | 4.4 | `chuanDanY` (`nhap-kich-ban.js:59-85`) trả bộ trường cố định → `dan_y.mau` bị xóa ở mọi lần ghi (`taoNhap :171`, `ghiNhap :235`, `danYTuKichBan :189`) | `chuanDanY` giữ `mau` (kiểm là mã mẫu có thật; giữ giá trị cũ khi không gửi). **Không** đưa `mau` vào lược đồ dàn ý của AI — AI không được đổi mẫu |
| R2 | 4.1 | `chuanDanY` chỉ nhận `phut` 10–180 (:79) → bản 5 phút bị lặng lẽ đổi thành 40 | Hạ mức dưới xuống **5** ở `chuanDanY` và mô tả `luocDoDanY` |
| R3 | 4.4 | Mai viết theo lược đồ JSON chặt (`LUOC_DO`, `luocDoDoi`, `phanDoan`); chữ dựng bằng `loiNhac()` (`soan-kich-ban.js:149-160`) → AI không có chỗ ghi nhiều nhịp | Khi có mẫu (cờ `coMau` truyền vào `luocDoChung`): mỗi đoạn có ô **`nhip: [{loai (11 mã), nguoi_dan[]}]`**; mã in dòng `Nhịp: <loại>` trước từng nhóm ý (như `themDongHinh` của HT2). `suaNhap` (:455-463) **giữ dòng Nhịp cũ** khi AI không trả, như đang giữ dòng Hình |
| R4 | 4.4 | Bộ lọc `Nhịp:` còn thiếu: `kiemNhap` NHAN_DONG (:597, 669) sẽ báo đỏ "Nhịp không phải nhân vật"; `tachThoai` (`doi-ai.js:217`) nối dòng không nhãn vào lượt trước → bị đọc và vào tiếng làm sẵn (`phong-thu`); `tachLoiNhac` (:89) → `yDoan`, `tinDoan`, `cauMaiTheoKichBan`, `director.js:119`; `chuDeKiemSo` / `phutThoai`; bản regex riêng ở trình duyệt (`nd-mon.js:10-55`, `soan-kich-ban.js:16-31`, `bat-dau-live.js:159`); `phong-ai.js:339`, `dien-tap.js:211` dùng `tachHinh().loi_nhac_sach` | **Một hàm `laDongMay`** (khớp cả `Hình:` và `Nhịp:`) ở `nghiep-vu/kich-ban.js` thay `laDongHinh` ở mọi chỗ máy chủ; xuất cùng biểu thức cho trình duyệt (một nguồn). `tachHinh` trả thêm `nhip[]` và `loi_nhac_sach` bỏ cả dòng Nhịp. **Dòng Nhịp không ghi giờ** (tránh `cacSo` báo số lạ). Riêng Mai dẫn chính: `tachLoiNhac` trả `nhip` riêng làm bối cảnh (Mai biết đang ở nhịp nào), không đọc lên. Test quét mọi đường tới máy đọc + tiếng làm sẵn |
| R5 | 4.4 | Hình 2 → 4 "chỉ cho kịch bản có mẫu" không làm được lúc live: phiên chỉ chụp `{ten, doan}` (`live.js:85`), `docHinhDoan` → `tachHinh` cắt sau dòng thứ 2 | **Nâng chung `TOI_DA_HINH = 4`** và đổi theo: `dongHinh .slice(0,2)` (:230), mô tả "0–2" của ô `hinh`, `LUAT_HINH`, câu "tối đa 2" của `kiemHinh` (:573), test `ht2-dao-dien-hinh.test.js:283`. Mốc "(sau N giây)" tính **từ đầu đoạn** → khi viết theo mẫu, giờ của từng nhịp đổi ra giây tính từ đầu đoạn |
| R6 | 5.3 | `{phien_sau}` "điền lúc phát" không được: tiếng Đội AI **làm sẵn trước live** từ đúng chữ; `soatSo` (`phong-thu.js:113-125`) bỏ mọi lượt có số lạ như "20 giờ"; với Mai chỗ trống tới tay AI nguyên ngoặc | **Điền ngay vào `loi_nhac` lúc "Duyệt cả ngày"** (giống `{lich}` của bài nhá hàng, `soan-bai.js:97`); `nguonSo` nhận thêm giờ trong lịch ngày; đổi giờ / hủy phiên sau → điền lại, làm lại tiếng, báo người dùng |
| R7 | 5.5 | `hongLen` (`song-obs.js:425`) gọi `ketThucLive` khi Lên sóng lỗi → dùng lại buổi đã hẹn thì một lỗi OBS là **giết luôn sự kiện khách đang chờ**; `meta-gia.taoLive` ném lỗi khi khác `LIVE_NOW` (:199) | Cờ **`tuLich`**: lỗi thì **không** kết thúc buổi hẹn, chỉ trả OBS về như cũ và báo; Facebook giả nhận trạng thái hẹn giờ |
| R8 | 5.5 | Dùng lại buổi hẹn cần thêm: lấy địa chỉ phát của buổi (`GET /{live}?fields=secure_stream_url`), chuyển `LIVE_NOW`, hẹn, đổi giờ, hủy | Hợp đồng Facebook **+5 hành vi**; hàm mới có ở cả `gia.js` và `that.js` nếu vào `BAT_BUOC` (`giao-dien.js:21`); sửa test `hop-dong-facebook.test.js:119` |
| R9 | 5.6 | `taoPhien` mặc định `dien_tap: true` (`live.js:63`); chưa nói cách dịch chế độ; `PHIEN_DANG_MO` (:69) chặn phiên kế khi phiên trước chưa kết thúc | Phiên từ lịch truyền **`dien_tap:false`**; dịch: `mai_dan` → `che_do_ai:'dan'`, `doi_ai` → `'doi'` (nháp phải soạn `dan_y.kieu='doi'` để `laKichBanDoi` đúng), `nguoi_that` → `'noi'`. Thẻ "5 phút trước" khi phiên trước còn mở: hiện "Kết thúc phiên trước rồi Lên sóng" (giữ 2 giây như nút Kết thúc), không tự kết thúc |
| R10 | 4.1, 4.5 | `{cu_phap_mau}` va luật hiện có: `coMoiChot` (`soan-kich-ban.js:87, 663`) báo **đỏ** nếu đoạn món không có "chốt <số>" thật; `duyet` không có chỗ chèn | Mẫu dặn **viết thẳng câu chốt có số món** ("chốt 70 xanh đậm 42") như luật F-45; bỏ chỗ trống `{cu_phap_mau}` và dòng kiểm "máy tự chèn khi duyệt" |

**Vàng**

| # | Chốt |
| --- | --- |
| Y1 (5.3) | `chayViec` đặt cứng `khoaDem: nhap:${id}` (`ban-kich-ban.js:305`), không truyền `luuDem` → thêm tùy chọn cho cả hai, chỉ nháp của lịch dùng khóa `soan:<ngày>`; giá trị đang dùng ở chỗ khác là `'12h'` (`cohost.js:109`) — dùng `'12h'` cho tới khi kiểm được `'24h'` |
| Y2 (5.3) | Không có đường `nguon:'lich'` (whitelist `api/kich-ban.js:52`; `taoVaMoDau` rơi về `moi`) → thêm nhánh `lich` **giống `buoi_sau`**: dàn ý dựng **bằng mã** từ `xepNgay` (mẫu + món), **không gọi AI `banY`** (rẻ hơn, AI không đổi món đã xếp), `nguon:'lich:<id>'`, rồi `vietNhap`. Khóa cấp ngày chặn bấm "Soạn cả ngày" hai lần |
| Y3 (5.3) | Trần `viet` 180 giây, `max_output_tokens` 8192 (`openai.js:18`), `loiNhac` cắt 2000 ký tự (:159) → đoạn nhiều nhịp mất dòng "Mai:" và lời chốt. Chốt: nâng `max_output_tokens` riêng cho việc `viet` có mẫu (16k), trần 300 giây; nâng giới hạn ký tự `loiNhac` lên 4000 (đúng giới hạn đoạn 4000 của nháp); test với mẫu 30 phút / 6 món |
| Y4 (5.4) | Duyệt xóa nháp (`nhap-kich-ban.js:295`) → cập nhật `lich_ngay.nhap_id → kich_ban_id` trong cùng giao dịch |
| Y5 (4.5) | Kiểm "sắp hết / chỉ còn" theo kho lúc soạn là vô nghĩa (kho đổi tới lúc live) → **cấm hẳn** các cụm này trong kịch bản (thêm vào `tu-cam`); báo khan hiếm để cho câu `con_it` lúc phát (đã có, theo kho thật) |
| Y6 (4.5) | Chưa có hàm đo câu giống nhau → viết hàm nhỏ (chồng lặp từ sau khi rút gọn bằng `tu-khoa.gon`); "câu đã nói" lấy cả loại `doi_ai` (`nhat-ky-song.js:13`) |
| Y7 (4.1) | Từ ngữ Hình trong mẫu phải đúng ngữ pháp `docLenh` ("chất liệu" / "chi tiết", không dùng "→" hay "thẻ cách đặt tự hiện") → **bộ đọc mẫu kiểm từng dòng Hình bằng `docLenh`**; mẫu ghi hai dòng `Hình:` riêng thay cho "→" |
| Y8 (5.5) | `tieuDe(p)` cần phiên và ghi giá (`song-obs.js:319`); hẹn trước tới 7 ngày thì giá công khai có thể cũ → tiêu đề / mô tả buổi hẹn **không ghi giá**, cập nhật mô tả đầy đủ lúc Lên sóng; tra [CHƯA KIỂM] Facebook tự hủy buổi hẹn sau bao lâu nếu không phát → khung "bỏ lỡ" ngắn hơn mốc đó |
| Y9 (Q2) | **Va luật**: #117 / #163 / Ngoài phạm vi ghi "không lên lịch phát". Q2 = **mở ngoại lệ có kiểm soát**: MOZA được **đăng lịch** (hẹn giờ) buổi live lên Page sau một bước người xác nhận, **vẫn không tự phát** — ghi quyết định mới nếu duyệt |
| Y10 (2.3) | Lịch tuần có ngoại lệ theo ngày (`doiBuoi`, `ngoai_le`), `buoiKe` / `dongLich` (vào lời nhắc) và `{lich}` của bài nhá hàng → **cho chúng đọc `lich_ngay` trước** (ngày có lịch ngày thì dùng giờ lịch ngày), tránh Mai / bài nhá hàng nói giờ khác lịch |
| Y11 (4.1) | `metadata` của chuẩn Agent Skills là bảng chữ → chữ → ghi danh sách dạng chữ phân cách bằng dấu phẩy (`gio: "toi,khuya"`, `phut: "15"`) để đúng chuẩn |

**Ghi chú:** "Tự chọn" của Phòng diễn tập đòi kịch bản đủ mọi món Đang bán → không chọn kịch bản từng phiên của TV2; diễn tập một phiên lịch thì chọn
đúng kịch bản trong ô (đã có). `do_the_thao` dùng bộ thông số quần áo → xếp lĩnh vực `thoi_trang` (mặc thử), chỉ `giay_dep` → `giay_the_thao`.
`lich_ngay.trang_thai` thêm `bo_lo`. Test phải sửa: `ht2` (`tachHinh` tối đa 2), hợp đồng Facebook (28), test hình dạng lược đồ / `chuanDanY`
(`soan-kich-ban.test.js`, `nhap-kich-ban.test.js`), test phần đầu nhớ tạm KB1 (khối mẫu chỉ thêm khi có mẫu → nháp không mẫu giữ nguyên phần đầu).

**Đã kiểm đúng:** `khoiNguon` / `phanDoi` / `khoaDem`; `openai.js:44-46` (`prompt_cache_options.ttl`, `prompt_cache_key`); `TOI_DA_HINH = 2` và dòng
thừa vào `thua`; `kiemNhap` đỏ khi món nhiều đoạn; lịch tuần + `phien_live` không có giờ hẹn; `bangDoan`; `nhat_ky_song` có chỉ mục `luc`; bảng
`skill` riêng; `phieuSoanCungMai`; nâng cấp kế tiếp 027 / 028, cột `nguon` không CHECK; `bao-cao.theoSanPham`; `timLiveDangPhat` chỉ lọc LIVE nên buổi
hẹn không làm rối `quet()`; `dangChay` khóa theo nháp; mã xác nhận một lần có sẵn (Q1 cách A làm được); không cần thư viện mới.

## 6. Rà theo luật dự án

- **Ít ô nhập**: chọn mẫu, chọn giờ, chọn món đều là bấm chọn; máy tự điền tên mẫu, tiêu đề buổi, lý do gợi ý.
- **Chỉ số liệu thật**: không mẫu nào có lời hối thúc cố định; giá, cú pháp, giờ phiên kế đều do MOZA điền.
- **#163**: không bao giờ tự phát (Q1 cách A). **#170**: tạo / hẹn / kết thúc buổi live Facebook chỉ sau một bước người xác nhận.
- **Không thêm thư viện** (đọc phần đầu SKILL.md bằng mã nhỏ). Nâng cấp dữ liệu 027 (mẫu của shop), 028 (lịch ngày).

## 7. Kế hoạch triển khai — mỗi bước test liên quan rồi commit

**TV1 "Thư viện mẫu"** (Opus 5.5 · Medium; viết 30 mẫu + 5 tệp lĩnh vực: Sonnet 5.5 · Medium) — tag `tv1-thu-vien-mau`:

| Bước | Việc | Test |
| --- | --- | --- |
| 1 | `mau-kich-ban.js` (đọc SKILL.md, kiểm, lọc) + 2 mẫu mẫu + `danh-muc.json` thêm `linh_vuc` (+ `do_gia_dung` nếu Q3) | đọc đúng phần đầu; tệp thiếu nhịp bắt buộc bị bỏ qua |
| 2 | Viết đủ **30 mẫu + 5 tệp lĩnh vực**; trang xem thư viện (đọc được ngay để chủ dự án duyệt nội dung) | mọi tệp qua bộ kiểm; không từ cấm (`tu-cam`) |
| 3 | `goiYMau` chấm điểm + API | 6 tình huống (1 món giá cao, 6 món, sáng thực phẩm, khuya, trùng kiểu vừa dùng…) |
| 4 | Dòng `Nhịp:` + mở rộng bộ lọc (không bao giờ đọc lên) + giới hạn Hình 4 cho kịch bản có mẫu | `yDoan`, `tachThoai`, làm sẵn tiếng không chứa "Nhịp" |
| 5 | KB1 nhận `mau`: khối mẫu cố định trong lời nhắc, `ban_y` / `viet` theo nhịp; AI giả có nhánh mẫu | nhớ tạm: phần đầu giống nhau giữa các lượt; dàn ý đúng nhịp |
| 6 | Bộ kiểm trải nghiệm mua hàng (4.5) | mỗi dòng bảng một test |
| 7 | Nâng cấp 027 + "Lưu làm mẫu" + giao diện (bước 0, Thư viện mẫu, chip nhịp) | rút khung đúng; mẫu shop đọc bằng cùng bộ đọc |
| 8 | Thử thật ≤ 0,05 USD (cần nạp tiền OpenAI): soạn kịch bản giày L042 từ mẫu "chuyên sâu 15'"; `npm test` đủ; ảnh màn chọn mẫu + thư viện; ghi Kết quả TV1 | |

**TV2 "Live cả ngày"** (Opus 5.5 · Medium; bước 5 Facebook hẹn giờ Opus · High) — tag `tv2-live-ca-ngay`:

| Bước | Việc | Test |
| --- | --- | --- |
| 0 | Tra [CHƯA KIỂM]: giá trị ttl nhớ tạm cho `gpt-6.1-terra`; nút "Nhắc tôi" với buổi hẹn tạo qua API | — |
| 1 | Nâng cấp 028 + `lich-ngay.js` + `xepNgay` | xoay món, không lặp kiểu / món liền nhau, chỉ món còn hàng |
| 2 | "Soạn cả ngày" (lần lượt, khóa nhớ tạm theo ngày, chống lặp, `{phien_sau}`) | phiên lỗi không chặn phiên khác; `{phien_sau}` điền đúng giờ |
| 3 | "Duyệt cả ngày" | phiên còn đỏ giữ lại |
| 4 | Thẻ 5 phút trước + Lên sóng theo lịch (một chạm) + "bỏ lỡ" | không có đường tự phát |
| 5 | Đăng lịch lên Page (Facebook giả: hẹn / đổi giờ / hủy) + Lên sóng phát vào buổi đã hẹn | có xác nhận; hợp đồng Facebook +3 |
| 6 | Thanh nhịp + thẻ phiên kế trên Màn hình người dẫn; thẻ lịch ở Trang chủ | nhắc "cách đặt" sau 6 phút |
| 7 | Thử thật ≤ 0,10 USD: soạn cả ngày 3 phiên; `npm test` đủ; ảnh; ghi Kết quả TV2 | |

## 8. Những chỗ dễ sai — đã tính trước

1. **Dòng `Nhịp:` bị đọc lên sóng** — dùng chung bộ lọc gốc với `Hình:` (bài học R1 của HT2), test quét mọi đường tới máy đọc.
2. **Kịch bản cũ bị khóa duyệt** vì bộ kiểm mới — bộ kiểm mua hàng chỉ áp cho kịch bản có `dan_y.mau`.
3. **Nhớ tạm hỏng** khi khối mẫu đặt sai chỗ — khối mẫu cố định đặt sau `khoiNguon()`, test so phần đầu giữa các lượt (như KB1 đã làm).
4. **Soạn cả ngày treo / tốn tiền** khi AI lỗi — chạy lần lượt, mỗi phiên có trần thời gian của KB1; hết tiền → dừng, báo rõ, không thử lại vô hạn.
5. **Giờ phiên kế sai trên sóng** — `{phien_sau}` do MOZA điền lúc phát từ `lich_ngay` thật; phiên kế bị hủy thì điền "lịch sẽ báo trên Page".
6. **Buổi hẹn trên Facebook lệch với lịch** — mọi đổi giờ / hủy ở MOZA đều gọi Facebook; mở MOZA mà thấy buổi hẹn không còn trong lịch → hỏi hủy.
7. **Mẫu gốc bị sửa hỏng** — mẫu gốc chỉ đọc; sai cú pháp thì bộ đọc bỏ qua + test chặn khi phát hành.

## 9. Xong khi

- **TV1:** 30 mẫu + 5 tệp lĩnh vực qua bộ kiểm; soạn kịch bản bắt đầu bằng 3 mẫu gợi ý; chọn mẫu → dàn ý đúng nhịp; nháp có dòng `Nhịp:` không bao giờ đọc
  lên; bộ kiểm mua hàng chặn duyệt khi thiếu nhịp bắt buộc; "Lưu làm mẫu" chạy; `npm test` đạt.
- **TV2:** xếp được lịch 3 phiên đúng #172; soạn cả ngày không lặp câu móc, cuối phiên hẹn đúng giờ phiên kế; duyệt cả ngày; thẻ 5 phút trước + Lên sóng
  một chạm; đăng / đổi / hủy lịch trên Facebook giả có xác nhận; `npm test` đạt.

## 10. Nguồn (tra 01/11/2026)

- [Agent Skills — tổng quan chuẩn mở, định dạng SKILL.md](https://inference.sh/blog/skills-agent-skills-overview) ·
  [env.dev — Agent Skills (ngày công bố, số nền tảng hỗ trợ)](https://env.dev/ai/agent-skills) ·
  [Atlan — What are Agent Skills](https://atlan.com/know/ai-agent/ai-agent-skills/what-are-agent-skills/)
- [OpenAI — Prompt caching (`prompt_cache_key`, `prompt_cache_options.ttl`, điểm ngắt)](https://developers.openai.com/api/docs/guides/prompt-caching?prompt-cache-api=chat-completions)
- [Meta — Live Video API: Schedule a Broadcast (`SCHEDULED_UNPUBLISHED`, `planned_start_time`, 7 ngày)](https://developers.facebook.com/docs/live-video-api/guides/scheduling) ·
  [Meta — LiveVideo reference](https://developers.facebook.com/docs/graph-api/reference/user/live_videos/)
