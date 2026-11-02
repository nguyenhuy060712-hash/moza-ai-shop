# Phương án: Thư viện mẫu kịch bản live + chuỗi phiên live cả ngày

> 01/11/2026 · Claude Code · **Để bàn — chưa code, chưa sửa `SPEC.md`.** Chờ chủ dự án chọn (mục 9).
> Nối vào luồng "Soạn kịch bản cùng Mai" đã có (KB1, `docs/12`, `docs/14`): bàn ý → dàn ý → nháp → sửa → duyệt.

## 0. Tóm tắt một trang

**Vấn đề.** Hiện mỗi kịch bản bắt đầu từ trang trắng: Mai hỏi ý, tự nghĩ khung. Kết quả phụ thuộc vào lần trò chuyện, khó đều tay, khó
làm nhanh nhiều phiên trong một ngày, và dễ quên những nhịp quan trọng cho việc **mua hàng** (nhắc cách đặt, gỡ băn khoăn, chốt).

**Giải pháp.** Một **Thư viện mẫu kịch bản**: mỗi mẫu là một **khung nhịp đã kiểm chứng** cho một kiểu buổi live (không phải lời viết
cứng). Khi soạn kịch bản, **Mai tự gợi ý 3 mẫu hợp nhất** với món đang bán và giờ live; chủ shop bấm chọn một mẫu → Mai dựng **dàn ý theo
mẫu** với món thật → bàn → nháp → duyệt như bây giờ. Thêm **Lịch live cả ngày**: chọn khung giờ, Mai xếp chuỗi phiên nối tiếp nhau, mỗi
phiên một mẫu khác nhau, món xoay vòng, lời không lặp, cuối phiên nào cũng "mời hẹn" phiên kế.

**Ba nguyên tắc xuyên suốt:**
1. **Mọi mẫu đi theo hành trình mua hàng của khách** — thu hút → hiểu món → tin món → hết băn khoăn → biết cách đặt → đặt ngay → yên tâm
   sau khi đặt. Mẫu nào thiếu nhịp "cách đặt" hay "gỡ băn khoăn" thì máy **không cho duyệt**.
2. **Mẫu là tệp chữ đơn giản** (mỗi mẫu một tệp, kiểu "Skill" của Agent): AI đọc thẳng, người đọc được, thêm mẫu = thêm tệp, không sửa mã.
3. **Ít ô nhập:** chủ shop không điền gì để chọn mẫu — Mai tự xem món, giờ, buổi trước để gợi ý; chủ shop chỉ bấm chọn.

**Khuyến nghị: cách B** (mục 8) — thư viện ~30 mẫu gốc + Mai gợi ý mẫu + lịch cả ngày; phần "học từ kết quả bán" để sau khi có live thật.
Tiền AI gần như không tăng (mẫu chỉ là khung, dàn ý vẫn một lượt soạn như nay).

## 1. Mẫu kịch bản là gì — "khung nhịp", không phải lời cứng

Một buổi live bán hàng hiệu quả luôn có các **nhịp** (khoảnh khắc) giống nhau, chỉ khác thứ tự, độ dài, cách nói. Mẫu ghi lại **nhịp nào,
để làm gì, dài bao lâu, hình gì trên sóng, khách được mời làm gì** — còn lời cụ thể Mai viết theo món thật và giọng của shop.

**Các nhịp chuẩn của hành trình mua hàng** (mẫu chọn và sắp xếp từ bộ này):

| Nhịp | Mục đích với khách | Gợi ý hình (dòng "Hình:") | Khách được mời làm |
| --- | --- | --- | --- |
| **Móc mở đầu** | 5 giây đầu giữ người lướt qua: nỗi lo / ước muốn của khách | camera | thả tim, bình luận "có" |
| **Hôm nay có gì** | Biết buổi này đáng xem: số món, điểm nổi bật | danh sách | bình luận món muốn xem trước |
| **Giới thiệu món** | Biết món là gì, giá bao nhiêu | camera + thẻ món, trình chiếu | — |
| **Chứng minh** | Tin món: cận chất liệu, mặc thử, video, so màu | cận cảnh, video, ảnh màu | hỏi chi tiết |
| **Hợp với tôi không** | Chọn đúng: size, màu, người dùng hợp | bảng size, ảnh khách mặc | bình luận số đo |
| **Gỡ băn khoăn** | Trả lời câu hay hỏi: giặt, bảo quản, đổi trả, giao hàng | camera | hỏi thêm |
| **Cách đặt** | Biết đặt thế nào, cú pháp đúng món | thẻ cách đặt | bình luận chốt |
| **Chốt** | Đặt ngay, tự nhiên, không ép | camera + thẻ món | chốt |
| **Nhắc người mới vào** | Người vào giữa chừng không bị lạc | trình chiếu, thẻ cách đặt | — |
| **Tương tác** | Giữ khán giả: bình chọn màu, câu đố nhỏ | bình chọn | bình chọn |
| **Cảm ơn và hẹn** | Yên tâm đơn đã giữ; biết phiên kế lúc nào, có gì | cảm ơn | theo dõi Page |

**Luật trải nghiệm mua hàng gắn vào mọi mẫu** (máy kiểm khi duyệt, ngoài luật cũ F-45 / từ cấm):
- Mỗi món phải có đủ: giới thiệu + ít nhất 1 chứng minh + cách đặt + chốt.
- "Cách đặt" lặp lại tối thiểu mỗi 5–6 phút và ngay sau mỗi món.
- Có ít nhất 1 nhịp "Gỡ băn khoăn" mỗi buổi; có "Cảm ơn và hẹn" cuối buổi.
- Không bịa khan hiếm, không bịa giảm giá, không ép ("mua ngay kẻo hết" chỉ khi kho thật sắp hết — máy tự kiểm với kho).
- Câu chốt luôn kèm cú pháp đúng của món (MOZA tự điền, không để Mai tự nghĩ).

## 2. Thư viện có gì — 3 trục phân loại, đa dạng

### 2.1 Theo lĩnh vực (mỗi lĩnh vực có điểm nhấn riêng)

| Lĩnh vực | Điểm nhấn trong mẫu | Lưu ý luật |
| --- | --- | --- |
| Thời trang nữ / nam | mặc thử, phối đồ, bảng size theo cao–nặng | — |
| Giày dép, đồ thể thao | thử trên sân / video vận động, công nghệ đế, size theo chiều dài chân | không nói công dụng y tế |
| Túi, phụ kiện | cận chất liệu, phối với trang phục, sức chứa | — |
| Rau củ, thực phẩm tươi | nguồn gốc, độ tươi, cách chế biến nhanh, bán theo kg | ghi đúng xuất xứ |
| Đồ gia dụng, bếp | trình diễn dùng thật, trước / sau, độ bền | không so sánh hạ thấp hãng khác |
| Mẹ và bé | an toàn chất liệu, độ tuổi | **nhạy cảm — cần chuyên gia xem** |
| Mỹ phẩm, chăm sóc | cách dùng, loại da | **nhạy cảm — không nói công dụng điều trị; cần chuyên gia** |

Lĩnh vực nhạy cảm vẫn có mẫu nhưng **tắt mặc định**, mở khi người rành luật đã xem (giống #127).

### 2.2 Theo kiểu buổi (đây là phần làm buổi live khác nhau, khán giả không chán)

| Kiểu | Khi nào dùng | Khung nhịp chính |
| --- | --- | --- |
| **Một món chuyên sâu** | món mới, giá cao, cần thuyết phục (như giày L042) | móc → giới thiệu → chứng minh ×3 → hợp với tôi → gỡ băn khoăn → chốt → nhắc lại |
| **Lướt nhanh nhiều món** | giờ trưa, khách bận, nhiều món giá vừa | mỗi món 2–3 phút: giới thiệu → 1 chứng minh → chốt; cách đặt mỗi 2 món |
| **Ra mắt bộ sưu tập** | hàng về đợt mới | hôm nay có gì → từng món ngắn → bình chọn món thích nhất → chuyên sâu món thắng |
| **Phối đồ / combo** | thời trang, gia dụng | vấn đề "mặc gì đi đâu" → phối 3 kiểu → chốt từng món hoặc cả bộ |
| **Hỏi gì đáp nấy** | khách cũ, nhiều câu hỏi | mở ngỏ → trả lời theo bình luận → chốt khi khách sẵn sàng |
| **So sánh để chọn** | nhiều màu / size / mẫu gần nhau | đặt hai món cạnh nhau → khác nhau ở đâu → hợp ai → bình chọn |
| **Mở hộp hàng về** | hàng mới về kho | mở hộp thật → kiểm chất lượng → giá → chốt |
| **Chợ sáng** (thực phẩm) | sáng sớm | hôm nay có gì tươi → gợi ý bữa trưa → chốt theo kg |
| **Buổi tối thư giãn** | tối, khách có thời gian | trò chuyện → kể chuyện món → chuyên sâu → ưu đãi trong buổi (nếu có thật) |
| **Tri ân khách cũ** | cuối tuần | cảm ơn, khách kể trải nghiệm (đã đồng ý) → món mới hợp khách cũ |

### 2.3 Theo độ dài và người dẫn

- **Độ dài:** 5 · 15 · 30 · 60 phút — cùng kiểu buổi có các bản dài ngắn khác nhau (bản 5 phút để tập / lấp khoảng trống giữa hai phiên).
- **Người dẫn:** Mai dẫn chính · Người thật dẫn + Mai phụ · Đội AI (talk show 2 giọng) · Radio. Mẫu ghi rõ nhịp nào hợp người thật, nhịp nào
  để AI.

Bộ mẫu gốc đề xuất ban đầu: **~30 mẫu** = 10 kiểu × 3 độ dài phổ biến (5 / 15 / 30), viết chung; điểm nhấn lĩnh vực là **phần bổ sung**
ghép vào khi chọn (để không phải viết 10 × 7 × 4 = 280 mẫu).

## 3. Mỗi mẫu trông thế nào (tệp chữ đơn giản, AI đọc thẳng)

Mỗi mẫu một tệp Markdown, phần đầu là vài dòng mô tả (giống tệp Skill của Agent), phần sau là các nhịp. Ví dụ rút gọn:

```markdown
---
ten: Một món chuyên sâu — 15 phút
kieu: mot_mon_chuyen_sau
phut: 15
hop_voi: món mới, giá cao, cần thuyết phục
nguoi_dan: [mai, nguoi_that_mai_phu, doi_ai]
linh_vuc: tat_ca
---
## Nhịp 1 · Móc mở đầu · 0:30 · Hình: camera
Mục đích: chạm đúng nỗi lo của người dùng món này trong 1 câu.
Mời khách: bình luận "có" nếu từng gặp chuyện đó.
## Nhịp 2 · Giới thiệu món · 1:30 · Hình: camera → (sau 25 giây) trình chiếu
...
## Nhịp 7 · Cách đặt · 0:30 · Hình: thẻ cách đặt
Bắt buộc: cú pháp đúng món (MOZA điền).
...
## Luật riêng mẫu này
- Chứng minh ít nhất 3 góc (cận, video, so màu).
```

- **Mẫu gốc** (do Claude Code soạn, chủ dự án duyệt) nằm trong thư mục cấu hình, lưu Git, có số phiên bản.
- **Mẫu của shop**: nút **"Lưu làm mẫu"** ở kịch bản đã duyệt / buổi bán tốt → MOZA tự rút **khung nhịp** (bỏ lời riêng món) thành mẫu
  mới của shop. Không có ô nhập nào ngoài tên mẫu (Mai đặt tên sẵn).
- Mẫu chỉ là **chữ** → khi Mai soạn, MOZA gửi kèm mẫu đã chọn; phần mẫu cố định nên được **nhớ tạm** (prompt caching) — chi phí gần 0.

## 4. Dùng thế nào — luồng cho chủ shop

### 4.1 Soạn một kịch bản từ mẫu (thêm "bước 0" vào luồng KB1)

1. Bấm **Soạn kịch bản cùng Mai** → chọn món (như nay).
2. **Mai gợi ý 3 mẫu** hợp nhất, mỗi mẫu một thẻ: tên, độ dài, vì sao hợp ("2 món mới, giá cao → nên chuyên sâu"), nhịp tóm tắt
   1 dòng. Thêm nút **"Xem cả thư viện"** (lọc theo lĩnh vực / kiểu / độ dài) và **"Không dùng mẫu"** (như cũ).
3. Bấm một mẫu → **dàn ý dựng sẵn theo mẫu với món thật** hiện bên phải (đúng ô dàn ý KB1 đang có: món, ý nhấn, phút, đoạn chèn, câu móc).
4. Bàn với Mai như bây giờ ("bỏ nhịp so sánh", "thêm phần phối đồ") → nháp → sửa → **Duyệt**. Bộ kiểm báo đỏ nếu thiếu nhịp mua hàng bắt
   buộc (mục 1).

### 4.2 Lịch live cả ngày — các phiên nối tiếp

1. Màn **Lịch live hôm nay**: chọn các khung giờ (ví dụ 7:00 · 12:00 · 20:00 · 22:00) — bấm chọn, không gõ.
2. **Mai đề xuất cả chuỗi**: mỗi phiên một mẫu khác nhau hợp giờ đó (sáng: lướt nhanh / chợ sáng; trưa: lướt nhanh 15'; tối: chuyên sâu
   hoặc phối đồ 30'; khuya: hỏi gì đáp nấy), món xoay vòng (món bán chậm buổi sáng được đẩy lên buổi tối), ước số đơn theo buổi trước.
3. Bấm **"Soạn cả ngày"** → Mai soạn nháp từng phiên (chung một lượt bàn) → chủ shop duyệt **một lần cho cả lịch** hoặc từng phiên.
4. **Nối tiếp tự nhiên:** cuối mỗi phiên có nhịp "hẹn" nói rõ phiên kế ("20 giờ tối nay shop lên giày pickleball, nhớ ghé"); đầu phiên sau
   chào khách quay lại. Bài nhá hàng (đã có `soan-bai.js`) tự đăng trước mỗi phiên.
5. **Chống lặp lời:** Mai nhớ câu móc, ví dụ, câu chốt đã dùng trong ngày (bộ nhớ của buổi) → phiên sau đổi cách nói; khách xem nhiều phiên
   không nghe lặp.
6. Facebook giới hạn một buổi live ≤ 8 giờ — lịch cả ngày luôn là **nhiều buổi live riêng** (mỗi phiên một nút Lên sóng).

### 4.3 Khi đang live

Thanh tiến trình của Màn hình người dẫn hiện **nhịp hiện tại** của mẫu ("Chứng minh 2/3 · còn 1:20") → người dẫn biết đang ở đâu; nhịp
"Cách đặt" tới giờ mà chưa nói thì nhắc nhẹ.

## 5. Mẫu tốt lên theo thời gian (đo bằng số thật)

- MOZA đã có số liệu từng phút và bảng từng đoạn (BH12). Gắn thêm **mẫu + nhịp** vào mỗi đoạn → biết **nhịp nào ra đơn, nhịp nào người xem
  bỏ đi**, theo từng mẫu, từng lĩnh vực, từng khung giờ.
- Thẻ mẫu hiện **"Hiệu quả ở shop bạn"** (số đơn / phút trung bình) khi đã có ≥ 3 buổi dùng mẫu đó.
- Sau buổi live, ở Báo cáo → Tổng kết: "Nhịp 'So sánh màu' của mẫu này ra 40 % số đơn — Mai đề xuất thêm vào mẫu?" → chủ shop bấm đồng ý
  thì mẫu của shop được cập nhật (mẫu gốc không đổi).
- Phần này cần dữ liệu live thật → để mốc sau (cách C).

## 6. Kỹ thuật — gọn, dễ bàn giao (cho người code)

- **Mẫu gốc:** `server/cau-hinh/mau-kich-ban/<kieu>-<phut>.md` + `server/cau-hinh/mau-kich-ban/linh-vuc/<linh-vuc>.md` (phần bổ sung lĩnh
  vực). Đọc khi khởi động, kiểm cú pháp bằng test. Thêm mẫu = thêm tệp.
- **Mẫu của shop:** bảng mới `mau_kich_ban` (cùng nội dung chữ như tệp + nguồn + số lần dùng) — một nâng cấp dữ liệu.
- **Agent `ban_kich_ban` (KB1):** thêm việc `goi_y_mau` (trả 3 mã mẫu + lý do, đọc danh sách mẫu tóm tắt + món + giờ) và cho việc `ban_y`
  nhận "mẫu đã chọn" để dựng dàn ý. Lược đồ dàn ý **không đổi** (thêm 1 trường `mau` để biết nguồn).
- **Lịch cả ngày:** bảng `lich_live` (ngày, khung giờ, mẫu, món, kịch bản) — dùng lại `lich` sẵn có của bài nhá hàng nếu khớp.
- **Bộ kiểm "trải nghiệm mua hàng":** hàm thuần chạy trên nháp (như `kiemNhap`), báo đỏ khi thiếu nhịp bắt buộc.
- **Không thêm thư viện.** Chi phí AI: gợi ý mẫu ~1 lượt nhỏ (model rẻ), soạn như nay; lịch cả ngày = số phiên × một lần soạn.

## 7. Rủi ro và cách tránh

| Rủi ro | Tránh |
| --- | --- |
| Mẫu làm lời nói "giống nhau", khách chán | mẫu chỉ là khung; Mai viết lời theo món; chống lặp lời trong ngày; nhiều kiểu buổi xoay vòng |
| Thư viện quá nhiều, chủ shop rối | Mai chỉ gợi ý 3 mẫu; thư viện đầy đủ ẩn sau nút "Xem cả thư viện" |
| Live liên tục cả ngày mệt người dẫn | phiên đêm / trưa dùng "Mai dẫn chính" hoặc "Đội AI"; người thật vào phiên tối |
| Lĩnh vực nhạy cảm (mỹ phẩm, mẹ bé) nói sai luật | mẫu tắt mặc định, có cảnh báo, chờ chuyên gia (#127) |
| Facebook hạn chế live quá dày | giữ khoảng nghỉ giữa phiên; theo dõi số người xem — giảm số phiên nếu giảm mạnh [cần thử thật] |

## 8. Ba cách làm — khuyến nghị cách B

| Cách | Gồm | Ưu | Nhược |
| --- | --- | --- | --- |
| A. Thư viện tĩnh | ~30 mẫu gốc; chủ shop tự chọn mẫu trong danh sách khi soạn | làm nhanh nhất | chủ shop phải tự biết chọn; không có lịch cả ngày |
| **B. Thư viện + Mai gợi ý + lịch cả ngày** | A + Mai gợi ý 3 mẫu + "Lưu làm mẫu" + lịch live cả ngày nối tiếp + bộ kiểm trải nghiệm mua | đúng yêu cầu "nhiều phiên cả ngày", ít thao tác, chuyên nghiệp | nhiều việc hơn (2 mốc) |
| C. B + học từ kết quả | B + đo hiệu quả từng nhịp / mẫu, Mai đề xuất cải tiến mẫu | mẫu tự tốt lên | cần live thật nhiều buổi mới có số liệu → làm sau |

**Khuyến nghị B ngay, C sau khi có ≥ 10 buổi live thật.** Chia mốc:
- **TV1 "Thư viện mẫu"** — 30 mẫu gốc + phần bổ sung lĩnh vực (thời trang, giày & thể thao, phụ kiện, thực phẩm tươi, gia dụng), bước "chọn
  mẫu" trong Soạn kịch bản, Mai gợi ý 3 mẫu, "Lưu làm mẫu", bộ kiểm trải nghiệm mua hàng. Thử AI thật ≤ 0,05 USD.
- **TV2 "Live cả ngày"** — lịch live trong ngày, Mai đề xuất chuỗi phiên, soạn cả ngày, nối tiếp + chống lặp lời, nhịp hiện trên Màn hình
  người dẫn. Thử AI thật ≤ 0,10 USD.
- (Sau) **TV3 "Mẫu tự tốt lên"** — cách C.

## 9. Cần chủ dự án chọn

1. **Cách làm:** B (khuyến nghị) · A · C?
2. **Lĩnh vực làm trước** (chọn nhiều): thời trang · giày & đồ thể thao · túi, phụ kiện · thực phẩm tươi · gia dụng · mẹ & bé (nhạy cảm) · mỹ phẩm
   (nhạy cảm)? *(khuyến nghị 5 lĩnh vực đầu)*
3. **Một ngày live mấy phiên, mỗi phiên dài bao lâu?** *(khuyến nghị bắt đầu 3 phiên: trưa 15', tối 30', khuya 15')*
4. **Duyệt kịch bản:** duyệt **cả lịch một lần** (nhanh) hay **từng phiên** (chắc)? *(khuyến nghị cả lịch một lần, vẫn sửa được từng phiên)*
5. **Phiên không người dẫn** (Mai / Đội AI tự dẫn) có được không, hay phiên nào cũng phải có người thật? *(khuyến nghị: cho phép ở phiên
   trưa / khuya, phiên tối có người thật)*
