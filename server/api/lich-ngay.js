'use strict';

/**
 * TV2 "Live cả ngày" (SPEC.md #172, #173; docs/18 mục 5.8). Không đường nào tự phát: "Lên sóng" từ lịch chỉ tạo phiên live đúng kịch bản +
 * cách dẫn; phát vẫn qua nút Lên sóng sẵn có (/song/kiem → /song/len, mã xác nhận một lần — F-155).
 *  - GET  /lich-ngay?ngay=               các phiên của ngày (mặc định hôm nay)
 *  - GET  /lich-ngay/gio-tuan?ngay=      giờ của ngày theo lịch tuần (nút "Lấy giờ từ lịch tuần")
 *  - POST /lich-ngay/xep {ngay, khung}   xếp bằng mã (0 đồng)
 *  - PUT  /lich-ngay/:id {gio|mau|mon|che_do|huy}
 *  - POST /lich-ngay/soan {ngay}         chạy nền, tiến độ /ws lich_ngay.soan
 *  - POST /lich-ngay/duyet {ngay}
 *  - GET  /lich-ngay/se-dang?ngay=       xem trước buổi sẽ đăng lên Page
 *  - POST /lich-ngay/dang-fb {ngay, xac_nhan:true}
 *  - GET  /lich-ngay/sap-toi             thẻ "5 phút trước" + phiên kế
 *  - POST /lich-ngay/:id/tao-phien       người bấm "Lên sóng" trên thẻ → phiên live (chưa phát)
 */

const express = require('express');
const ln = () => require('../nghiep-vu/lich-ngay');

const r = express.Router();
const ngayCua = (q) => (q?.ngay ? String(q.ngay) : ln().ngayVN());

r.get('/lich-ngay', (req, res) => res.json({ ngay: ngayCua(req.query), phien: ln().layNgay(ngayCua(req.query)), che_do: ln().CHE_DO }));
r.get('/lich-ngay/gio-tuan', (req, res) => res.json({ gio: ln().gioTuLichTuan(ngayCua(req.query)) }));
r.get('/lich-ngay/sap-toi', (req, res) => res.json(ln().sapToi()));
r.get('/lich-ngay/se-dang', (req, res) => res.json({ se_dang: ln().seDang(ngayCua(req.query)) }));

r.post('/lich-ngay/xep', (req, res) => res.json({ phien: ln().xepNgay({ ngay: ngayCua(req.body), khung: req.body?.khung || [] }) }));

r.put('/lich-ngay/:id', async (req, res) => res.json({ phien: await ln().suaPhien(req.params.id, req.body || {}) }));

r.post('/lich-ngay/soan', (req, res) => {
  const ngay = ngayCua(req.body);
  const { phat } = require('../ws');
  // Chạy nền: mỗi phiên một lượt Mai viết (vài chục giây); bấm hai lần → 409 DANG_LAM ngay từ lần gọi thứ hai.
  const viec = ln().soanCaNgay(ngay, { phat });
  viec.catch((e) => { if (e.ma !== 'DANG_LAM') console.error(`  [lịch ngày] soạn cả ngày: ${e.message}`); });
  Promise.race([viec.then(() => null, (e) => e), new Promise((ok) => setTimeout(ok, 50, null))]).then((loi) => {
    if (loi?.ma === 'DANG_LAM') return res.status(409).json({ loi: { ma: loi.ma, thong_diep: loi.message } });
    res.status(202).json({ dang_soan: true, ngay });
  });
});

r.post('/lich-ngay/duyet', (req, res) => res.json(ln().duyetCaNgay(ngayCua(req.body))));

r.post('/lich-ngay/dang-fb', async (req, res) => res.json(await ln().dangLenPage(ngayCua(req.body), { xacNhan: req.body?.xac_nhan === true })));

r.post('/lich-ngay/:id/tao-phien', (req, res) => res.status(201).json(ln().taoPhienTuLich(req.params.id)));

module.exports = r;
