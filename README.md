# Tủ Sách — đọc EPUB cá nhân trên iPhone

Web app một người dùng: lưu sách EPUB trong máy, đọc offline, đổi cỡ chữ, nền tối, đánh dấu nhiều màu, ghi chú, dịch Anh ↔ Việt khi bấm, xuất/nhập bản sao lưu JSON. Dữ liệu nằm trong IndexedDB trên máy; không có máy chủ, không có tài khoản.

## Chạy trên máy tính

Cần Node.js 22.12 trở lên.

```bash
npm install
npm run dev       # chạy thử: http://127.0.0.1:5173
npm run build     # tạo bản build trong dist/ (kèm service worker)
npm run preview   # xem bản build: http://127.0.0.1:4173
```

Thử nhanh:

- Hai sách thử nằm ở `public/test-books/`: `sach-mau.epub` (truyện ngắn) và `thu-nghiem-script.epub` (EPUB lành tính có script để kiểm tra chặn script). Tạo lại bằng `node scripts/build-test-books.mjs`.
- Chọn chữ trong sách, bấm “Đánh dấu” hoặc “Ghi chú”.
- Offline: chạy `npm run preview`, mở trang một lần cho service worker kích hoạt, tắt mạng rồi tải lại trang.
- Bản mới: khi build lại, app hiện thông báo “Có phiên bản mới”; bấm “Cập nhật ngay” để tải lại, “Để sau” để giữ phiên đang đọc.

## Cài lên iPhone

1. Mở URL GitHub Pages của repo bằng Safari.
2. Chia sẻ → “Thêm vào màn hình chính”.
3. Lần đầu cần mạng để tải app. Sau đó, bấm “Thêm sách” để chọn tệp EPUB trong ứng dụng Files.

Repo đẩy lên `main` sẽ được GitHub Actions build và phát hành lên GitHub Pages. Cấu hình base tự theo tên repo.

## Bảo mật và dữ liệu

- Không bật `allowScriptedContent`; iframe nội dung sách chỉ có quyền `allow-same-origin`.
- Mỗi chương được dọn `script`, thuộc tính `on*`, liên kết `javascript:`, `iframe`/`object`/`embed` trong bộ nhớ.
- Dịch chỉ gửi chữ tới Google Translate (công khai không chính thức) và MyMemory sau khi bạn đồng ý và bấm nút dịch. Có thể tắt lại và xóa cache dịch trong Thư viện.
- Service worker chỉ cache vỏ app và thư viện tĩnh (HTML, CSS, JS có hash, epub.js, JSZip, icon, manifest). Không cache sách, vị trí đọc, đánh dấu, ghi chú, bản dịch hay phản hồi của dịch vụ dịch.
- Không lưu khóa API hay thông tin cá nhân trong repo.

## Sao lưu và khôi phục JSON

- Thư viện → “Xuất tất cả (.json)” (hoặc nút “Xuất” của từng sách, hoặc “Xuất .json” trong màn hình đọc) để lưu ghi chú và đánh dấu.
- Thư viện → “Nhập từ JSON” để khôi phục sau khi cài lại. Cần thêm lại đúng tệp EPUB (cùng dấu vân tay) trước.
- Tệp JSON chỉ gồm đánh dấu/ghi chú; không gồm sách, vị trí đang đọc hay bản dịch. Nhập là bổ sung/cập nhật, không tự xóa đánh dấu đang có.

## Giới hạn đã biết

- Dữ liệu chỉ nằm trên một máy và một trình duyệt. Xóa app/dữ liệu trang web có thể làm mất sách, vị trí, ghi chú. Luôn giữ EPUB gốc và xuất JSON định kỳ.
- Chưa hỗ trợ highlight xuyên trang; EPUB có DRM không đọc được; chưa chặn tài nguyên từ xa (ảnh, font, CSS trỏ ra ngoài) trong sách.
- Dịch phụ thuộc dịch vụ miễn phí bên ngoài, có thể chậm, giới hạn tần suất, hết hạn mức hoặc ngừng hoạt động; chất lượng dịch máy có giới hạn.

Chi tiết kế hoạch, kiểm thử và trạng thái từng bước ở `PLAN.md` và `AGENTS.md`.
