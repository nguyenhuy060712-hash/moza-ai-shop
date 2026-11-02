# Rà soát: chỗ còn bất cập khi vận hành thật

Ngày 28/10/2026 · Trạng thái: **chủ dự án "Duyệt khuyến nghị" 28/10/2026** (mục E: 1a, 2a, sao lưu ra Google Drive, thứ tự VH1 → VH2 → VH3 → KB1;
ghi `SPEC.md` 3.17 #155 → #160, F-130 → F-144), **chưa code** · Cách rà: đọc mã ba mảng (buổi live · đơn – kho – tiền – giao · cài đặt
– sao lưu – chi phí), các lỗi mức Cao đã kiểm lại trực tiếp trong mã. Không chạy AI tốn tiền.

Ký hiệu: 🔴 nên sửa trước buổi live thật đầu tiên · 🟠 nên sửa trong tháng đầu · 🟢 để sau. "Đã kiểm" = đã thấy trong mã;
"Nghi" = cần thử thật để chắc.

---

## A. Trong lúc đang live

| # | Mức | Chuyện xảy ra ngoài đời | Nguyên nhân | Cách sửa đề xuất |
| --- | --- | --- | --- | --- |
| A1 | 🔴 | Điện thoại rớt mạng vài giây, hoặc Facebook trả về trống một lần → **phần mềm coi như buổi live đã hết**: tắt Mai, tắt nghe micro, rút ngắn giờ giữ hàng mọi đơn. Live phát lại cũng không nối lại được | Máy hỏi Facebook mỗi ~1 giây, chỉ cần một lần không thấy live là kết thúc ngay (`phong-live.js:84`) — **đã kiểm** | Chỉ kết thúc khi mất liền 90 giây; trong lúc chờ hiện "Mất tín hiệu live — đang chờ…"; live mới cùng Page trong 10 phút thì hỏi "Nối vào buổi đang dở?" |
| A2 | 🔴 | Laptop **tự ngủ / khóa màn hình** giữa buổi 2 tiếng (bàn phím không ai chạm) → mọi kết nối đứt cùng lúc; khi thức dậy có thể tự hủy đơn "quá giờ" | Phần mềm không giữ máy thức — **đã kiểm** | Tự giữ máy thức khi đang live; thêm dòng "Máy có thể tự ngủ" vào bảng Sẵn sàng lên sóng |
| A3 | 🟠 | Wi-Fi chập chờn: luồng bình luận "chết lâm sàng" ~5 phút mà màn hình vẫn báo đang đọc trực tiếp → **không ai chốt được, không ai biết** | Không có đồng hồ canh luồng im lặng — nghi | Im quá 30 giây thì tự chuyển sang hỏi định kỳ và báo vàng |
| A4 | 🟠 | Phần mềm sập rồi tự mở lại (mất ~5 giây) → **bình luận trong lúc đó bị bỏ sót** | Mốc "bình luận cuối" chỉ nằm trong bộ nhớ — đã kiểm | Lấy mốc từ dữ liệu đã lưu, khởi động lại luôn đọc bù một lần |
| A5 | 🟠 | Chạm hết trần chi phí → Mai **im giữa buổi**; người dẫn đang nhìn điện thoại không thấy | Màn hình người dẫn (chế độ sân khấu) không hiện báo động riêng, không có tiếng — đã kiểm | Báo đỏ lớn trên màn người dẫn + tiếng "ting"; cảnh báo sớm ở 80% trần |
| A6 | 🟠 | Lỡ bấm F5 / đóng tab Màn hình người dẫn → đơn và buổi vẫn còn, nhưng **micro tắt**, "Mai ơi" không nghe nữa | Trình duyệt bắt người bấm lại để mở micro — đã kiểm | Hiện nút to "Bật lại micro" ngay khi mở lại trang trong lúc đang live |
| A7 | 🟠 | Trần chi phí mặc định 8 USD/giờ, mà bật đủ tính năng giọng nói đã ~4,6 USD/giờ → **dễ chạm trần giữa buổi** | Ước tính từ bảng giá — nghi (cần đo ở buổi thật) | Hiện "buổi này ước tốn ~X USD" trước khi bấm Bắt đầu; trần theo buổi thay vì theo giờ; thêm trần tháng |
| A8 | 🟢 | Lỗi xảy ra mà không có dấu vết để tìm nguyên nhân; lỡ bấm chuột vào cửa sổ đen làm phần mềm "đơ" | Nhật ký chỉ in ra cửa sổ, không ghi tệp | Ghi nhật ký ra tệp (giữ 14 ngày); tắt chế độ bấm-chọn của cửa sổ |
| A9 | 🟢 | Sau khi sập, Mai có thể trả lời lại câu đã trả lời | Trí nhớ ngắn của Mai trong buổi chỉ ở bộ nhớ | Lưu lại những bình luận đã trả lời |
| A10 | 🟢 | Ổ C đầy → không ghi được đơn | Không kiểm chỗ trống ổ đĩa | Thêm dòng "Ổ đĩa còn < 2 GB" vào bảng Sẵn sàng |

## B. Đơn hàng – kho – tiền – giao hàng

| # | Mức | Chuyện xảy ra ngoài đời | Nguyên nhân | Cách sửa đề xuất |
| --- | --- | --- | --- | --- |
| B1 | 🔴 | Khách sốt ruột bình luận "chốt 12 đen M" **hai lần** → đơn thành **2 cái**, khách không hề hỏi. Khách nhận hàng thì bom hoặc khiếu nại | Bình luận chốt lần sau cộng dồn vào đơn đang mở (`chot-don.js:157`) — **đã kiểm** | Trùng y hệt món trong vài phút → **không cộng**, chỉ ghi nhận; cùng món nhưng câu có "thêm", "2 cái", "cho bạn" mới cộng. **Cần chủ dự án chọn** (câu hỏi 1 cuối trang) |
| B2 | 🔴 | Bán ở cửa hàng / Shopee / Zalo nên kệ chỉ còn 2, máy ghi 5 và 4 cái đang giữ cho đơn → **không sửa được số tồn**, phải đi hủy đơn trước | Máy cấm tồn thấp hơn số đang giữ (`kho.js:31`) — **đã kiểm** | Cho sửa, rồi máy liệt kê "4 đơn đang giữ nhưng chỉ còn 2 cái" để chọn đơn nào được giữ, đơn nào báo khách hết hàng |
| B3 | 🔴 | Khách **đã chuyển khoản**, sau đó nhắn thêm món → tổng tiền tăng nhưng phiếu giao hàng ghi **thu hộ 0đ** → mất tiền phần thêm. Mã QR cũ (số tiền cũ) vẫn nằm trong tin nhắn | Chỉ lưu "đã nhận tiền lúc nào", không lưu **đã nhận bao nhiêu** — **đã kiểm** (`xuat-van-chuyen.js`) | Lưu số tiền đã nhận; thu hộ = tổng − đã nhận; đơn có tiền chênh hiện nhãn "Còn thiếu X đ / Thừa X đ"; sửa đơn thì tự gửi QR mới cho phần chênh |
| B4 | 🟠 | Một buổi 100 đơn → sau live phải bấm **từng đơn**: "Đã nhận tiền", nhập mã vận đơn, "Đã giao" — vài trăm cú bấm | Chỉ có thao tác hàng loạt cho Gửi, Xuất tệp, In phiếu | Chọn nhiều đơn → Đã nhận tiền / Đã giao hàng loạt; dán cả cột mã vận đơn từ tệp hãng vận chuyển |
| B5 | 🟠 | Phải tự xem sao kê ngân hàng để đối chiếu từng khoản chuyển khoản | Không nối ngân hàng | Bước 1 (rẻ): dán / tải sao kê → máy tự khớp theo nội dung chuyển khoản (đã có mã đơn trong QR). Bước 2 (sau): dịch vụ báo biến động số dư (Casso, SePay…) — **tra lại khi làm** |
| B6 | 🟠 | Không nối hãng vận chuyển: tự tạo vận đơn trên web hãng, tự cập nhật đã giao / hoàn. 4/6 mẫu tệp hãng còn chờ tệp mẫu | Chỉ có xuất tệp CSV + in phiếu | Gửi tệp mẫu 4 hãng còn thiếu (việc chủ dự án); để sau: nối API 1 hãng shop dùng nhiều nhất (GHN hoặc GHTK) |
| B7 | 🟠 | Khách không mở tin nhắn chờ → hàng nóng bị giữ tới hết buổi + 2 giờ; khách bấm rồi bỏ → giữ 24 giờ, đủ địa chỉ thì thêm 12 giờ | Giờ giữ mặc định dài | Đề xuất: giữ ngắn hơn **trong lúc live** (30 phút chưa mở tin thì nhả cho người chờ) — chủ dự án chọn (câu hỏi 2) |
| B8 | 🟠 | Khách bom hàng đổi nick Facebook khác là "sạch tội" | Đánh dấu bom theo tài khoản Facebook, không theo số điện thoại | Đếm hoàn theo cả số điện thoại; khách từng bom 2 lần → bắt chuyển khoản trước / đặt cọc |
| B9 | 🟢 | Một người hai nick → hai đơn, ship hai lần | Gộp đơn chỉ khi khách xin hoặc làm tay | Cùng số điện thoại + địa chỉ trong 24 giờ → gợi ý "Gộp 2 đơn?" |
| B10 | 🟢 | Chưa đặt phí ship → đơn tính ship 0đ mà không ai chặn | Phí trống tính là 0 | Chưa đặt phí ship thì không cho "Bắt đầu live" (đỏ, không chỉ vàng) |
| B11 | 🟢 | Khách đòi hoàn tiền: phần mềm chỉ nhập lại kho, không ghi tiền đã trả lại | Không có sổ tiền | Đi chung với B3 (ghi khoản trả lại) |

## C. Cài đặt, sao lưu, an toàn, cập nhật

| # | Mức | Chuyện xảy ra ngoài đời | Nguyên nhân | Cách sửa đề xuất |
| --- | --- | --- | --- | --- |
| C1 | 🔴 | Laptop hỏng / mất / ổ cứng chết → **mất sạch khách, đơn, ảnh sản phẩm, giọng** | Sao lưu phải tự bấm; chỉ chép cơ sở dữ liệu, **không chép ảnh**; để **ngay trên cùng ổ**; **không có nút khôi phục** — **đã kiểm** | Tự sao lưu mỗi ngày + sau mỗi buổi live, gồm cả ảnh; chép thêm ra **Google Drive / OneDrive / USB** (chọn thư mục một lần); giữ 14 bản gần nhất; nút "Khôi phục từ bản sao lưu" |
| C2 | 🔴 | Thư mục sao lưu đã 188 MB và chỉ tăng, ổ C gần đầy | Không xóa bản cũ | Tự dọn (đi chung C1) |
| C3 | 🔴 | Chủ shop làm xong phần mềm nhưng **vài tuần không lên live thật được**: thiếu Page, ứng dụng Meta, xin quyền nhắn tin 2–4 tuần, xác minh doanh nghiệp, khóa AI | Việc bên ngoài; chưa có trang hướng dẫn theo thứ tự | Màn "Lần đầu dùng" liệt kê từng bước theo thứ tự, tick xong từng bước, nói rõ **trước khi Meta duyệt thì làm được gì** (live vẫn chạy, chỉ nhắn được tài khoản thử). Nộp xin quyền Meta **ngay hôm nay** vì mất nhiều tuần |
| C4 | 🟠 | Có bản mới thì chủ shop **không tự cập nhật được** (cần lệnh lập trình); bản mới lỗi thì không quay lại được | Cập nhật = lệnh git | Nút "Cập nhật phần mềm" (tự sao lưu trước, lỗi thì tự quay về bản cũ) |
| C5 | 🟠 | Người đóng gói / người trực tin nhắn **không mở được phần mềm từ máy khác hay điện thoại** | Chỉ mở được trên đúng laptop | Ngắn hạn: chấp nhận một máy. Muốn nhiều người → lên VPS có đăng nhập (đã có hướng dẫn, chưa thử thật) và cần **tài khoản riêng từng người + nhật ký ai làm gì** — làm thành mốc riêng nếu cần |
| C6 | 🟠 | Ai ngồi vào laptop cũng xem được hết tên, số điện thoại, địa chỉ khách | Không có mật khẩu mở phần mềm | Mã PIN khi mở + tự khóa sau 15 phút không dùng; khuyên bật mã hóa ổ đĩa của Windows (BitLocker) |
| C7 | 🟠 | Thư mục dự án đang chứa ~800 MB tệp thử, âm thanh bản tuyển dụng, dữ liệu xem thử; dữ liệu `moza.db` chép từ bản tuyển dụng | Còn sót từ lúc phát triển | Trước khi giao cho shop: bộ cài sạch (đã có `npm run demo`), kiểm `moza.db` không còn dữ liệu cũ. Xóa gì phải chủ dự án duyệt |
| C8 | 🟢 | Đổi đường hầm thất bại → tin nhắn Messenger chậm tới 60 giây | Không thử lại đăng ký webhook | Thử lại sau 30 giây |
| C9 | 🟢 | Tài liệu ghi số test lệch nhau (505 / 791 / 797), README cho chủ shop còn ngắn và nhiều chữ kỹ thuật | Chưa cập nhật | Sửa khi làm mốc kế |

---

## D. Đề xuất gom thành mốc (chưa code)

| Mốc | Gồm | Vì sao trước |
| --- | --- | --- |
| **VH1 "Live không gãy"** | A1, A2, A3, A4, A5, A6, A10 | Một lần gãy giữa live = mất đơn, mất khách tại chỗ; sửa bằng mã, gần như 0 USD |
| **VH2 "Không mất dữ liệu"** | C1, C2, C6 (+ A8) | Mất laptop là mất cả shop |
| **VH3 "Đơn và tiền chặt"** | B1, B2, B3, B4, B8, B10, B11 | Đụng tiền thật — sau khi code nên nhờ người rành kế toán xem |
| **KB1 "Soạn kịch bản cùng Mai"** | `docs/12` (đã chốt cách A) | Tính năng mới; làm sau VH1 hoặc song song |
| Để sau | B5, B6 (API), B7, B9, C4, C5, A7, A9, C8, C9 | Cần dữ liệu buổi live thật hoặc tài khoản bên ngoài |

Thứ tự khuyến nghị: **VH1 → VH2 → VH3 → KB1**. VH1 và VH2 không tốn tiền AI. Mỗi mốc một cuộc trò chuyện mới, có phiếu
giao việc như các mốc trước.

## E. Câu hỏi cho chủ dự án

1. **B1 — khách bình luận chốt trùng:** (a) *khuyến nghị:* trùng y hệt trong 5 phút thì không cộng, chỉ nhắn "Shop đã giữ 1 cái
   cho bạn, muốn lấy thêm thì nhắn 'thêm 1'"; (b) cộng như hiện nay; (c) luôn hỏi lại trong tin nhắn.
2. **B7 — giữ hàng khi khách chưa mở tin nhắn:** (a) *khuyến nghị:* trong lúc live giữ 30 phút, chưa mở thì nhả cho người chờ;
   (b) giữ như hiện nay (hết buổi + 2 giờ).
3. **C1 — sao lưu ra đâu:** Google Drive / OneDrive (đồng bộ sẵn trên Windows) hay USB?
4. Thứ tự mốc **VH1 → VH2 → VH3 → KB1** — đồng ý?

Phần nào cũng cần thử thật để chắc (đánh dấu "nghi"): A3, A7, B5 (tra dịch vụ ngân hàng lúc làm), C3 (tùy tiến độ Meta).
