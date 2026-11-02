'use strict';

/**
 * F-135 (#158) — sao lưu đủ, tự động, chép ra thư mục chọn (Google Drive cho máy tính / OneDrive / USB), giữ 14 bản, khôi phục.
 *
 * - Một bản = một tệp `moza-AAAAMMNN-GGpp[-nhãn].zip` trong `data/sao-luu`: bản chụp cơ sở dữ liệu (`backup()` của SQLite, an toàn
 *   khi đang mở) + ảnh sản phẩm, ảnh khách, giọng, video, tiếng Đội AI. **Không bao giờ** gồm `.env` (khóa), thư mục thử, nhật ký.
 * - Chép thêm ra `<thư mục chọn>\MOZA-sao-luu\` — chỉ chép tệp, không gọi API Google, không đăng nhập Google trong MOZA:
 *   Google Drive cho máy tính tự đưa tệp lên mạng.
 * - Giữ 14 bản mỗi nơi (chỉ xóa tệp đúng mẫu tên của MOZA). Bản cũ kiểu `.db` (trước VH2, trước nâng cấp) cũng giữ 14.
 * - Khôi phục: chặn khi đang live → giải nén ra `data/khoi-phuc-tam` → kiểm cơ sở dữ liệu mở được → sao lưu bản hiện tại →
 *   ghi dấu `data/khoi-phuc-cho.json` → khởi động lại. Lúc khởi động, `apDungKhoiPhucCho` thay dữ liệu (dời bản cũ sang
 *   `data/khoi-phuc-cu` trước, lỗi giữa chừng thì dời ngược lại) rồi mới mở cơ sở dữ liệu.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync, backup } = require('node:sqlite');
const { csdl, thuMucDuLieu, danhSachNangCap } = require('./db/ket-noi');
const { ghiZip, docMucLuc, giaiNenZip, docMot } = require('./nen-zip');
const { LoiNghiepVu, gio } = require('./nghiep-vu/chung');

const THU_MUC_GOM = ['anh', 'anh-khach', 'giong', 'video', 'doi-ai'];
const BO_QUA = [/^anh\/tam\//];
const GIU = 14;
const MAU_ZIP = /^moza-\d{8}-\d{4}(-\d+)?(-[a-z-]+)?\.zip$/;
const MAU_DB_CU = /^moza-\d{8}-\d{4}(-\d+)?\.db$/;
const MAU_TRUOC = /^truoc-.+\.db$/;
const TEN_NGOAI = 'MOZA-sao-luu';
const TEP_CHO = 'khoi-phuc-cho.json';
// Cài đặt của chính máy này: khôi phục bản cũ không được kéo lùi (mã PIN, nơi chép, giờ sao lưu cuối).
const KHOA_GIU = ['pin', 'sao_luu_ngoai', 'sao_luu_chep', 'sao_luu_cuoi'];

const caiDat = () => require('./nghiep-vu/cai-dat');
const p2 = (n) => String(n).padStart(2, '0');

function thuMucSaoLuu(du = thuMucDuLieu()) {
  const p = path.join(du, 'sao-luu');
  fs.mkdirSync(p, { recursive: true });
  return p;
}

/** Thư mục chép thêm thật (đã gắn `MOZA-sao-luu`) hoặc null. */
function thuMucNgoai() {
  const chon = caiDat().doc('sao_luu_ngoai')?.thu_muc;
  if (!chon) return null;
  return path.basename(chon) === TEN_NGOAI ? chon : path.join(chon, TEN_NGOAI);
}

function dangLive() {
  try { return require('./nghiep-vu/live').phienDangMo()?.trang_thai === 'dang_live'; } catch { return false; }
}

/** Mọi tệp cần gom (đường dẫn trong zip dạng "anh/sp_1/a.jpg"). */
function gomTep(du) {
  const ds = [];
  const di = (thuMuc, tienTo) => {
    let muc;
    try { muc = fs.readdirSync(thuMuc, { withFileTypes: true }); } catch { return; }
    for (const m of muc) {
      const ten = `${tienTo}/${m.name}`;
      if (m.isDirectory()) di(path.join(thuMuc, m.name), ten);
      else if (m.isFile() && !BO_QUA.some((r) => r.test(ten))) ds.push({ ten, tep: path.join(thuMuc, m.name) });
    }
  };
  for (const t of THU_MUC_GOM) di(path.join(du, t), t);
  return ds;
}

/** Xóa bản cũ, giữ `giu` bản mới nhất theo giờ sửa. Chỉ đụng tệp khớp `mau`. */
function donCu(thuMuc, mau, giu = GIU) {
  let ds;
  try { ds = fs.readdirSync(thuMuc).filter((f) => mau(f)); } catch { return []; }
  const coGio = ds.map((f) => ({ f, t: fs.statSync(path.join(thuMuc, f)).mtimeMs })).sort((a, b) => b.t - a.t || (a.f < b.f ? 1 : -1));
  const xoa = coGio.slice(giu).map((x) => x.f);
  for (const f of xoa) {
    try { fs.rmSync(path.join(thuMuc, f), { force: true }); } catch (e) { console.error(`  [sao lưu] không xóa được bản cũ ${f}: ${e.message}`); }
  }
  return xoa;
}

function donNoiMay(noi) {
  return [
    ...donCu(noi, (f) => MAU_ZIP.test(f) || MAU_DB_CU.test(f)),
    ...donCu(noi, (f) => MAU_TRUOC.test(f)),
  ];
}

function tenMoi(noi, luc, nhan) {
  const goc = `moza-${luc.getFullYear()}${p2(luc.getMonth() + 1)}${p2(luc.getDate())}-${p2(luc.getHours())}${p2(luc.getMinutes())}`;
  const duoi = nhan ? `-${nhan}` : '';
  let ten = `${goc}${duoi}.zip`;
  for (let i = 2; fs.existsSync(path.join(noi, ten)); i++) ten = `${goc}-${i}${duoi}.zip`;
  return ten;
}

/** Chép một bản ra thư mục ngoài + dọn 14 bản ở đó. Ghi kết quả (lỗi → vàng ở Hôm nay). */
async function chepRaNgoai(tep) {
  const ngoai = thuMucNgoai();
  if (!ngoai) return null;
  const ten = path.basename(tep);
  try {
    await fs.promises.mkdir(ngoai, { recursive: true });
    const tam = path.join(ngoai, `${ten}.tam`);
    await fs.promises.copyFile(tep, tam);
    await fs.promises.rename(tam, path.join(ngoai, ten));
    donCu(ngoai, (f) => MAU_ZIP.test(f));
    return caiDat().ghi('sao_luu_chep', { luc: gio(), file: ten, noi: ngoai, loi: null });
  } catch (e) {
    console.error(`  [sao lưu] chép ra ${ngoai} lỗi: ${e.message}`);
    return caiDat().ghi('sao_luu_chep', { luc: gio(), file: ten, noi: ngoai, loi: e.message });
  }
}

/** Chép lại bản gần nhất ra thư mục ngoài (nút "Chép lại" khi lần trước lỗi). */
async function chepBanCuoi() {
  const ten = caiDat().doc('sao_luu_cuoi')?.file;
  if (!ten) return null;
  return chepRaNgoai(path.join(thuMucSaoLuu(), ten));
}

let _dangChay = null;

/**
 * Sao lưu đủ. Đang chạy dở thì trả lại đúng lần đang chạy (không chạy chồng).
 * @param {{lyDo?: string, nhan?: string|null, luc?: Date}} o  lyDo: 'tay' | 'hang_ngay' | 'sau_live' | 'truoc_khoi_phuc'
 */
function saoLuuDayDu(o = {}) {
  if (_dangChay) return _dangChay;
  _dangChay = (async () => {
    const { lyDo = 'tay', nhan = null, luc = new Date() } = o;
    const du = thuMucDuLieu();
    const noi = thuMucSaoLuu(du);
    const ten = tenMoi(noi, luc, nhan);
    const dbTam = path.join(noi, `.chup-${process.pid}-${Date.now()}.db`);
    try {
      await backup(csdl(), dbTam);
      const ghiChu = { phan_mem: 'Moza AI Shop', luc: luc.toISOString(), ly_do: lyDo, user_version: csdl().prepare('PRAGMA user_version').get().user_version };
      const cacMuc = [
        { ten: 'moza.db', tep: dbTam, luc },
        { ten: 'moza-sao-luu.json', duLieu: Buffer.from(JSON.stringify(ghiChu, null, 2)), luc },
        ...gomTep(du),
      ];
      const kq = await ghiZip(path.join(noi, ten), cacMuc);
      // Kiểm lại bản vừa ghi trước khi dọn bản cũ: đọc được mục lục, đủ số tệp, có cơ sở dữ liệu.
      const ml = await docMucLuc(path.join(noi, ten));
      if (ml.length !== cacMuc.length || !ml.some((m) => m.ten === 'moza.db')) throw new Error('Bản sao lưu vừa ghi không đọc lại được.');
      donNoiMay(noi);
      const cuoi = caiDat().ghi('sao_luu_cuoi', { luc: gio(), file: ten, ly_do: lyDo, kich_thuoc: kq.kich_thuoc, so_tep: kq.so_tep });
      const chep = await chepRaNgoai(path.join(noi, ten));
      console.log(`  [sao lưu] ${ten} (${(kq.kich_thuoc / 1048576).toFixed(1)} MB, ${kq.so_tep} tệp)${chep ? (chep.loi ? ' — chép ra ngoài LỖI' : ` — đã chép ra ${chep.noi}`) : ''}`);
      return { ten, tep: path.join(noi, ten), ...kq, cuoi, chep };
    } finally {
      fs.rmSync(dbTam, { force: true });
    }
  })().finally(() => { _dangChay = null; });
  return _dangChay;
}

function lietKe(noi, ten) {
  try {
    return fs.readdirSync(noi).filter((f) => MAU_ZIP.test(f)).map((f) => {
      const st = fs.statSync(path.join(noi, f));
      return { ten: f, noi: ten, kich_thuoc: st.size, luc: st.mtime.toISOString() };
    });
  } catch { return []; }
}

/** Các bản có thể khôi phục: ở máy và ở thư mục chép thêm (trùng tên chỉ hiện bản ở máy). */
function danhSach() {
  const may = lietKe(thuMucSaoLuu(), 'may');
  const ngoai = thuMucNgoai();
  const ds = [...may, ...(ngoai ? lietKe(ngoai, 'ngoai').filter((x) => !may.some((m) => m.ten === x.ten)) : [])];
  return ds.sort((a, b) => (a.luc < b.luc ? 1 : -1));
}

/** Gợi ý thư mục chép thêm có trên máy: Google Drive cho máy tính (ổ ảo, mặc định "G:\My Drive"), thư mục gương, OneDrive. */
function goiYThuMuc({ env = process.env, coThuMuc = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } } } = {}) {
  const ds = [];
  const them = (p, ten) => { if (p && !ds.some((x) => x.thu_muc === p) && coThuMuc(p)) ds.push({ thu_muc: p, ten }); };
  if (process.platform === 'win32') {
    for (const o of 'DEFGHIJKLMNOPQRSTUVWXYZ') {
      them(`${o}:\\My Drive`, 'Google Drive');
      them(`${o}:\\Drive của tôi`, 'Google Drive');
    }
  }
  const nha = env.USERPROFILE || os.homedir();
  them(path.join(nha, 'My Drive'), 'Google Drive');
  them(path.join(nha, 'Google Drive'), 'Google Drive');
  them(env.OneDrive, 'OneDrive');
  return ds;
}

/** Chọn thư mục chép thêm (null = thôi chép). Kiểm có thật, ghi được, không nằm trong thư mục dữ liệu. */
function datThuMucNgoai(thuMuc) {
  if (thuMuc === null || thuMuc === '') {
    caiDat().ghi('sao_luu_ngoai', null);
    return null;
  }
  const p = path.resolve(String(thuMuc).trim().replace(/^"|"$/g, ''));
  if (!path.isAbsolute(String(thuMuc).trim().replace(/^"|"$/g, ''))) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Ghi đường dẫn đầy đủ, ví dụ G:\\My Drive.');
  let la;
  try { la = fs.statSync(p).isDirectory(); } catch { la = false; }
  if (!la) throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', `Không thấy thư mục ${p}. Google Drive cho máy tính đã cài và đăng nhập chưa?`);
  const du = path.resolve(thuMucDuLieu());
  if ((p + path.sep).toLowerCase().startsWith((du + path.sep).toLowerCase())) {
    throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', 'Chọn thư mục ngoài thư mục data của MOZA (Google Drive, OneDrive hoặc USB).');
  }
  const thu = path.join(path.basename(p) === TEN_NGOAI ? p : path.join(p, TEN_NGOAI), `.thu-ghi-${process.pid}`);
  try {
    fs.mkdirSync(path.dirname(thu), { recursive: true });
    fs.writeFileSync(thu, 'moza');
    fs.rmSync(thu, { force: true });
  } catch (e) {
    throw new LoiNghiepVu('DU_LIEU_KHONG_HOP_LE', `Không ghi được vào ${p}: ${e.message}`);
  }
  caiDat().ghi('sao_luu_ngoai', { thu_muc: p, luc: gio() });
  return p;
}

/** Kiểm một tệp cơ sở dữ liệu mở được và lành: { user_version, so_don, so_khach, so_san_pham }. */
function kiemCSDL(tep) {
  let db;
  try {
    db = new DatabaseSync(tep, { readOnly: true });
    const ok = db.prepare('PRAGMA quick_check').get();
    if (Object.values(ok)[0] !== 'ok') throw new Error('cơ sở dữ liệu bị hỏng');
    const dem = (bang) => { try { return db.prepare(`SELECT COUNT(*) AS n FROM ${bang}`).get().n; } catch { return null; } };
    const kq = { user_version: db.prepare('PRAGMA user_version').get().user_version, so_don: dem('don'), so_khach: dem('khach'), so_san_pham: dem('san_pham') };
    if (kq.so_don === null || kq.so_san_pham === null) throw new Error('không phải cơ sở dữ liệu của MOZA');
    return kq;
  } finally {
    db?.close();
  }
}

/** Đọc thông tin một bản (không giải nén ảnh): ghi chú + đếm đơn, khách, sản phẩm. */
async function xemBan({ ten, noi = 'may' }) {
  const tep = timTep(ten, noi);
  const ml = await docMucLuc(tep);
  const ghiChu = JSON.parse((await docMot(tep, 'moza-sao-luu.json'))?.toString('utf8') || '{}');
  return { ten, noi, so_tep: ml.length, so_anh: ml.filter((m) => /^(anh|anh-khach)\//.test(m.ten)).length, ghi_chu: ghiChu };
}

function timTep(ten, noi) {
  if (!MAU_ZIP.test(String(ten || ''))) throw new LoiNghiepVu('KHONG_TIM_THAY', 'Không có bản sao lưu này.', 404);
  const thuMuc = noi === 'ngoai' ? thuMucNgoai() : thuMucSaoLuu();
  const tep = thuMuc && path.join(thuMuc, ten);
  if (!tep || !fs.existsSync(tep)) throw new LoiNghiepVu('KHONG_TIM_THAY', 'Không thấy tệp sao lưu này nữa (thư mục chép thêm chưa mở, hoặc tệp đã bị xóa).', 404);
  return tep;
}

let _khoiDongLai = null;
/** index.js đặt hàm khởi động lại phần mềm (trong cùng tiến trình). */
function datKhoiDongLai(fn) {
  _khoiDongLai = fn;
}
function khoiDongLai() {
  if (!_khoiDongLai) return Promise.reject(new Error('Chưa đặt cách khởi động lại'));
  return _khoiDongLai();
}

/**
 * Chuẩn bị khôi phục một bản. Xong thì gọi `khoiDongLai()` để thay dữ liệu.
 * @returns {Promise<{ten, truoc_khoi_phuc: string, kiem: object}>}
 */
async function khoiPhuc({ ten, noi = 'may' } = {}) {
  const goc = timTep(ten, noi);
  if (dangLive()) throw new LoiNghiepVu('DANG_LIVE', 'Đang có buổi live — kết thúc buổi rồi mới khôi phục.', 409);
  const du = thuMucDuLieu();
  const tam = path.join(du, 'khoi-phuc-tam');
  fs.rmSync(tam, { recursive: true, force: true });
  fs.mkdirSync(tam, { recursive: true });
  try {
    // Tệp ở Google Drive (chế độ "phát trực tuyến") có thể chưa tải về máy: chép về trước rồi mới giải nén.
    let tep = goc;
    if (noi === 'ngoai') {
      tep = path.join(tam, '..', 'khoi-phuc-tam.zip');
      await fs.promises.copyFile(goc, tep);
    }
    const ml = await docMucLuc(tep);
    if (!ml.some((m) => m.ten === 'moza.db')) throw new Error('Tệp này không có cơ sở dữ liệu của MOZA.');
    await giaiNenZip(tep, tam, (t) => t === 'moza.db' || THU_MUC_GOM.includes(t.split('/')[0]));
    if (tep !== goc) fs.rmSync(tep, { force: true });
    const kiem = kiemCSDL(path.join(tam, 'moza.db'));
    const moiNhat = Math.max(0, ...danhSachNangCap().map((n) => n.so));
    if (kiem.user_version > moiNhat) throw new Error('Bản này do phiên bản MOZA mới hơn tạo ra — cập nhật phần mềm trước rồi khôi phục.');
    const truoc = await saoLuuDayDu({ lyDo: 'truoc_khoi_phuc', nhan: 'truoc-khoi-phuc' });
    fs.writeFileSync(path.join(du, TEP_CHO), JSON.stringify({ ten, noi, luc: gio(), truoc: truoc.ten }));
    return { ten, truoc_khoi_phuc: truoc.ten, kiem };
  } catch (e) {
    fs.rmSync(tam, { recursive: true, force: true });
    fs.rmSync(path.join(du, 'khoi-phuc-tam.zip'), { force: true });
    if (e instanceof LoiNghiepVu) throw e;
    throw new LoiNghiepVu('KHONG_KHOI_PHUC_DUOC', `Không khôi phục được bản ${ten}: ${e.message}. Dữ liệu hiện tại chưa bị đụng tới.`);
  }
}

function docKhoaGiu(tep) {
  if (!fs.existsSync(tep)) return {};
  let db;
  try {
    db = new DatabaseSync(tep);
    const kq = {};
    for (const k of KHOA_GIU) {
      const r = db.prepare('SELECT gia_tri FROM cai_dat WHERE khoa = ?').get(k);
      if (r) kq[k] = r.gia_tri;
    }
    return kq;
  } catch { return {}; } finally { db?.close(); }
}

function ghiKhoaGiu(tep, giu, them) {
  const db = new DatabaseSync(tep);
  try {
    const st = db.prepare('INSERT INTO cai_dat (khoa, gia_tri) VALUES (?, ?) ON CONFLICT(khoa) DO UPDATE SET gia_tri = excluded.gia_tri');
    for (const [k, v] of Object.entries(giu)) st.run(k, v);
    for (const [k, v] of Object.entries(them)) st.run(k, JSON.stringify(v));
  } finally { db.close(); }
}

/**
 * Gọi lúc khởi động, TRƯỚC khi mở cơ sở dữ liệu: có dấu khôi phục thì thay dữ liệu.
 * @returns {null | {ten: string} | {loi: string}}
 */
function apDungKhoiPhucCho(du) {
  const dau = path.join(du, TEP_CHO);
  if (!fs.existsSync(dau)) return null;
  const tam = path.join(du, 'khoi-phuc-tam');
  let thongTin = {};
  try { thongTin = JSON.parse(fs.readFileSync(dau, 'utf8')); } catch { /* dấu hỏng: vẫn thử nếu có thư mục tạm */ }
  if (!fs.existsSync(path.join(tam, 'moza.db'))) {
    fs.rmSync(dau, { force: true });
    fs.rmSync(tam, { recursive: true, force: true });
    return { loi: 'Không thấy dữ liệu đã giải nén — bỏ lần khôi phục này, dữ liệu giữ nguyên.' };
  }
  const giu = docKhoaGiu(path.join(du, 'moza.db'));
  const cu = path.join(du, 'khoi-phuc-cu');
  fs.rmSync(cu, { recursive: true, force: true });
  fs.mkdirSync(cu, { recursive: true });
  const daDoi = [];
  const doi = (a, b) => { fs.renameSync(a, b); daDoi.push([a, b]); };
  try {
    for (const f of ['moza.db', 'moza.db-wal', 'moza.db-shm']) if (fs.existsSync(path.join(du, f))) doi(path.join(du, f), path.join(cu, f));
    for (const d of THU_MUC_GOM) if (fs.existsSync(path.join(du, d))) doi(path.join(du, d), path.join(cu, d));
    doi(path.join(tam, 'moza.db'), path.join(du, 'moza.db'));
    for (const d of THU_MUC_GOM) if (fs.existsSync(path.join(tam, d))) doi(path.join(tam, d), path.join(du, d));
  } catch (e) {
    for (const [a, b] of daDoi.reverse()) { try { fs.renameSync(b, a); } catch { /* cố hết sức */ } }
    console.error(`  [khôi phục] thay dữ liệu lỗi, đã trả lại như cũ: ${e.message}`);
    return { loi: `Thay dữ liệu lỗi (${e.message}) — đã trả lại dữ liệu cũ. Đóng các chương trình đang mở ảnh / video của MOZA rồi thử lại.` };
  }
  try {
    ghiKhoaGiu(path.join(du, 'moza.db'), giu, { khoi_phuc_cuoi: { luc: gio(), ten: thongTin.ten || null, truoc: thongTin.truoc || null } });
  } catch (e) { console.error(`  [khôi phục] giữ cài đặt máy này lỗi: ${e.message}`); }
  fs.rmSync(cu, { recursive: true, force: true });
  fs.rmSync(tam, { recursive: true, force: true });
  fs.rmSync(dau, { force: true });
  console.log(`  [khôi phục] đã thay dữ liệu bằng bản ${thongTin.ten || '(không rõ tên)'}`);
  return { ten: thongTin.ten || null };
}

/* ---------------- lịch tự sao lưu ---------------- */

/** Cần tự sao lưu chưa: chưa có bản nào, bản cuối từ hôm trước, hoặc đã qua 23:00 mà bản cuối trước 23:00 hôm nay. */
function canTuSaoLuu(bayGio, cuoiLuc) {
  if (!cuoiLuc) return true;
  const c = new Date(cuoiLuc);
  if (c.toDateString() !== bayGio.toDateString()) return true;
  if (bayGio.getHours() >= 23) {
    const moc = new Date(bayGio);
    moc.setHours(23, 0, 0, 0);
    return c < moc;
  }
  return false;
}

class LichSaoLuu {
  /** @param {{bayGio?: () => Date, coLive?: () => boolean, chay?: (o) => Promise}} o */
  constructor({ bayGio = () => new Date(), coLive = dangLive, chay = saoLuuDayDu } = {}) {
    Object.assign(this, { bayGio, coLive, chay });
    this.hen = [];
  }

  /** Kiểm một lượt; tới giờ và không đang live thì sao lưu. Trả promise hoặc null. */
  kiem() {
    try {
      if (this.coLive()) return null;
      const cuoi = caiDat().doc('sao_luu_cuoi');
      if (!canTuSaoLuu(this.bayGio(), cuoi?.luc)) return null;
    } catch { return null; } // cơ sở dữ liệu đã đóng
    return this.chay({ lyDo: 'hang_ngay' }).catch((e) => { console.error('  [sao lưu] tự sao lưu lỗi: ' + e.message); });
  }

  /** Buổi live thật vừa kết thúc → sao lưu sau 1 phút (buổi tập thì thôi, để 14 bản không bị buổi tập đẩy hết). */
  sauLive(phien, treMs = 60000) {
    if (!phien || phien.dien_tap) return;
    const t = setTimeout(() => {
      this.chay({ lyDo: 'sau_live' }).catch((e) => console.error('  [sao lưu] sao lưu sau live lỗi: ' + e.message));
    }, treMs);
    t.unref?.();
    this.hen.push(t);
  }

  /** Lượt đầu sau 2 phút (lần mở đầu tiên trong ngày), rồi 5 phút kiểm một lần (bắt mốc 23:00). */
  batDau(dauMs = 120000, chuKyMs = 300000) {
    const a = setTimeout(() => this.kiem(), dauMs);
    const b = setInterval(() => this.kiem(), chuKyMs);
    a.unref?.(); b.unref?.();
    this.hen.push(a, b);
  }

  dung() {
    for (const t of this.hen) { clearTimeout(t); clearInterval(t); }
    this.hen = [];
  }
}

module.exports = {
  THU_MUC_GOM, GIU, TEN_NGOAI, MAU_ZIP,
  saoLuuDayDu, chepBanCuoi, danhSach, xemBan, khoiPhuc, apDungKhoiPhucCho, datKhoiDongLai, khoiDongLai,
  thuMucNgoai, datThuMucNgoai, goiYThuMuc, kiemCSDL, canTuSaoLuu, LichSaoLuu, gomTep, donNoiMay,
};
