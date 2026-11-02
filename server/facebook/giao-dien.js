'use strict';

/**
 * Hợp đồng chung của bộ Kết nối Facebook (SPEC.md mục 5, nguyên tắc 5; bản 3.4 F-15 mở rộng: kiểm đủ MỌI hàm, kể cả Hộp thư).
 *
 * Có hai bản dùng CÙNG hợp đồng này, phần còn lại của phần mềm không cần biết đang dùng bản nào:
 *   - `gia.js`  : Facebook giả của Phòng diễn tập — chạy trên Meta giả (meta-gia.js), không có đoạn mã nào gọi ra mạng;
 *   - `that.js` : Graph API thật.
 * test/hop-dong-facebook.test.js chạy cùng kịch bản trên hai bản (bản thật nối fetch giả vào Meta giả) → cùng kết quả, cùng mã lỗi.
 *
 * Live:     ten · chuKyTimLiveMs · timLiveDangPhat() → [{id, tieu_de, bat_dau, video_id, nguoi_xem, fb_link, page_id}]
 *           trangThaiLive(liveId) → 'dang_phat' | 'da_ket_thuc' | 'khong_ro' (F-130)
 *           taoLive({page_id?, tieu_de, mo_ta}) → {id, page_id, secure_stream_url} · ketThucLive(liveId) (HT2 F-155, cách A — quyền tùy chọn pages_manage_posts)
 *           TV2 (#173 Q2): henLive({page_id?, tieu_de, mo_ta, bat_dau_luc}) → {id, page_id} · doiGioLive(id, luc) · huyLiveHen(id)
 *           · docLive(id) → {id, trang_thai, secure_stream_url} · phatLiveHen(id) (LIVE_NOW) — chỉ sau khi người xác nhận; không tự phát
 *           moLuongBinhLuan(liveId, fn, khiLoi, khiCoTin) → {dong()} · docBinhLuan(liveId, sauLuc) · anBinhLuan(id, pageId?)
 * Hộp thư:  guiTinNhan · guiAnh · guiThe · guiTheSp · guiLuaChon · guiUtility · taoMauUtility · trangThaiMau · taiAnhLen
 *           traLoiBinhLuan · coTheNhanRieng · nhanRieng · nhanRiengThe · layTenNguoi · docTinMoi
 * Page:     datHoSoMessenger (nút Bắt đầu, menu) · kiemHanChePage (Page Integrity)
 * Xem lại:  docBinhLuanVideo (bình luận trên video xem lại của live đã xong — F-94) · dangBinhLuan (Page bình luận mục lục lên video)
 */

const BAT_BUOC = ['ten', 'chuKyTimLiveMs', 'timLiveDangPhat', 'trangThaiLive', 'taoLive', 'ketThucLive', 'henLive', 'doiGioLive', 'huyLiveHen', 'docLive', 'phatLiveHen', 'moLuongBinhLuan', 'docBinhLuan', 'anBinhLuan',
  'guiTinNhan', 'guiAnh', 'guiThe', 'guiTheSp', 'guiLuaChon', 'guiUtility', 'taoMauUtility', 'trangThaiMau', 'taiAnhLen',
  'traLoiBinhLuan', 'coTheNhanRieng', 'nhanRieng', 'nhanRiengThe', 'layTenNguoi', 'docTinMoi', 'datHoSoMessenger', 'kiemHanChePage',
  'docBinhLuanVideo', 'dangBinhLuan'];

function kiemHopDong(ketNoi) {
  const thieu = BAT_BUOC.filter((k) => ketNoi[k] === undefined);
  if (thieu.length) throw new Error(`Bộ Kết nối Facebook thiếu: ${thieu.join(', ')}`);
  return ketNoi;
}

module.exports = { kiemHopDong, BAT_BUOC };
