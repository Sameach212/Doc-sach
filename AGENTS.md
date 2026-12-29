# AGENTS.md — Hướng dẫn làm việc trong dự án

## Đọc trước khi làm

- Đọc `PLAN.md` trước khi thay đổi bất cứ thứ gì. `PLAN.md` là nguồn chuẩn của kiến trúc, dữ liệu, bảo mật và tiêu chí nghiệm thu.
- Chỉ làm đúng bước người dùng yêu cầu; không tự làm sang bước sau. Mỗi bước phải để lại bản chạy được và có tiêu chí kiểm tra rõ ràng.
- Khi hoàn thành một bước, cập nhật trạng thái trong `PLAN.md` nếu việc đó đúng với yêu cầu của người dùng.

## Trạng thái hiện tại

- **Đã xong Bước 1:** khung Vue 3 + Vite + JavaScript, giao diện Thư viện tạm, manifest + icon + thẻ iOS, GitHub Actions deploy GitHub Pages. Người dùng đã xác nhận Action xanh và app cài trên iPhone mở được. Chưa có service worker/offline.
- **Đã xong Bước 2:** người dùng xác nhận chọn chữ trên iPhone thật đã chạy và tệp thử script không chạy. epub.js 0.3.93 + JSZip 3.10.2 trong `public/vendor/epubjs/` (không CDN); màn hình đọc tạm toàn màn hình trong `src/views/ReaderView.vue` + `src/services/readerEngine.js`; đặt rõ `allowScriptedContent: false`, iframe chỉ `allow-same-origin`; dọn DOM chương bằng `src/utils/sanitizeChapter.js`; chọn chữ trong iframe chụp đoạn chữ + CFI, thanh thao tác cố định ở đáy, từ chối vùng chọn xuyên trang. Safari iOS không chạy event listener trong iframe sandbox thiếu `allow-scripts`, nên trang cha dò vùng chọn định kỳ 300ms khi màn hình đọc đang mở. Chưa lưu sách, chưa có Dexie/highlight/ghi chú/dịch/offline. Hai EPUB thử nhân tạo ở `public/test-books/` (tạo lại bằng `node scripts/build-test-books.mjs`). Chi tiết kiểm tra PC và iPhone ghi ở `PLAN.md` mục Bước 2.
- **Bước 3 đã làm trên PC, chờ người dùng thử trên iPhone:** ô “Dịch thử” ở Thư viện (`src/components/TranslateTrial.vue`) gọi Google (không chính thức, `clients5.google.com/translate_a/t?client=dict-chrome-ex`) và MyMemory (`api.mymemory.translated.net/get`), cả hai chiều Anh–Việt; chia câu dưới 500 byte UTF-8 (`src/utils/sentence.js`, trần 480 byte); gửi tuần tự từng phần, hiện nguồn, thời gian, số phần và lỗi (`src/services/translation/`). Chưa lưu cache, chưa nối vào màn hình đọc. Chi tiết ở `PLAN.md` mục Bước 3.
- **Đã xong Bước 4 (người dùng xác nhận trên iPhone đạt hết):** Dexie 4.4.7 (`src/db/db.js`, DB `tu-sach` với 4 bảng `books`, `progress`, `annotations`, `translations`); nhập sách EPUB từ Files (`src/services/library.js`): kiểm tra bằng epub.js, SHA-256 (`src/utils/sha256.js`), chống trùng, lưu Blob gốc, danh sách theo lần đọc gần nhất, xóa kèm `progress`/`annotations` trong một giao dịch, xin giữ dữ liệu lâu dài (`navigator.storage.persist`). `src/views/LibraryView.vue` có danh sách sách, nút “Thêm sách”, nút “Xóa” kèm hộp xác nhận, thông báo lỗi tiếng Việt. Chưa mở sách đã lưu để đọc (Bước 5). Chi tiết ở `PLAN.md` mục Bước 4.
- **Đã xong Bước 5 (người dùng xác nhận trên iPhone đạt hết):** mở sách đã lưu từ Thư viện bằng Blob trong Dexie (`src/App.vue`, `LibraryView.vue`, `ReaderView.vue`, `getBookForReading`/`loadProgress`/`saveProgress`/`markBookOpened` trong `src/services/library.js`); khôi phục CFI đã lưu trước rồi mới bật ghi vị trí mới; lưu khi lật trang (gộp 300ms), khi `visibilitychange` ẩn, `pagehide` và khi rời màn hình đọc; CFI hỏng thì mở từ đầu. `readerEngine.open(arrayBuffer, { startCfi })`; epub.js 0.3.93 cần gọi `display(cfi)` lần hai sau khi view có bố cục mới đúng trang trong chương. “Đọc thử không lưu” không ghi vị trí. Chi tiết ở `PLAN.md` mục Bước 5.
- **Đã xong Bước 6 (người dùng xác nhận trên iPhone đạt hết):** `src/services/settings.js` (localStorage `fontScale` 5 mức 90–150%, `theme` light/dark, lần đầu theo hệ thống); `readerEngine` đăng ký/ chọn theme của epub.js và `themes.fontSize(...)` trước khi hiển thị nên cả chương mới đúng màu, cỡ chữ; thêm `setTheme` và `setFontSize` (đổi cỡ chữ xong `display(CFI)` để giữ đoạn đang đọc); `ReaderView.vue` có hàng công cụ A−/A+/Tối-Sáng, khung đọc nhận class `is-dark`; CSS cho công cụ và chế độ tối trong `src/styles/main.css`. Chưa làm: nút “Đánh dấu & ghi chú” (Bước 8) và ẩn/hiện thanh công cụ khi chạm giữa trang (Safari iOS không báo chạm trong iframe nếu thiếu `allow-scripts`). Chi tiết ở `PLAN.md` mục Bước 6.
- **Đã xong Bước 7 (người dùng xác nhận trên iPhone):** đánh dấu câu/đoản nhiều màu. `src/services/library.js` thêm `addAnnotation`/`listAnnotations`/`updateAnnotation`/`deleteAnnotation` (bảng `annotations`); `readerEngine.js` thêm `loadAnnotations`, `addHighlight`, `updateHighlightColor`, `removeHighlight`, `clearHighlights` và vẽ highlight bằng `rendition.annotations.highlight(...)` với màu vàng/xanh lá/xanh dương/hồng; `ReaderView.vue` thanh chọn chữ có chọn màu, bảng thao tác khi chạm highlight (đổi màu, xóa, 자리표시 cho ghi chú/dịch), danh sách annotation trong bộ nhớ; lưu ngay khi tạo/sửa/xóa. Đã sửa lỗi chồng màu, lệch highlight khi đổi cỡ chữ/xoay máy và màu dịu theo sáng/tối; commit `9aad6f8` đã đẩy lên `main`. Chi tiết ở `PLAN.md` mục Bước 7.
- **Đã xong Bước 8 trên PC (chờ người dùng thử trên iPhone):** ghi chú cho từ/câu/đoạn (văn bản thuần, tối đa 4000 ký tự), ghi chú không màu có gạch chân nét đứt + chấm, có màu vừa highlight vừa gạch chân liền; chạm chữ đã đánh dấu mở bảng sửa/xóa ghi chú, bỏ màu, xóa hết; nút “Ghi chú” mở danh sách có lọc và nhảy tới trang; `src/utils/annotation.js`, `library.js`, `readerEngine.js`, `ReaderView.vue`, `main.css`. Chi tiết kiểm tra ở `PLAN.md` mục Bước 8.
- **Đã xong Bước 9 trên PC (chờ người dùng thử trên iPhone):** xuất/nhập JSON đánh dấu & ghi chú (`src/services/backup.js`, định dạng `tu-sach-backup` v1, tối đa 5 MB, chỉ chứa đánh dấu/ghi chú, không Blob/vị trí/bản dịch). Thư viện có thẻ “Sao lưu & khôi phục” (xuất tất cả, nhập từ JSON có xem trước và xác nhận), nút “Xuất” từng sách; màn hình đọc có nút “Xuất .json” cho sách đang đọc (ẩn ở “Đọc thử không lưu”). Ghép theo dấu vân tay sách + `cfiRange`, bản `updatedAt` mới hơn thắng, nhập bổ sung/cập nhật trong một giao dịch Dexie, không xóa đánh dấu hiện có, không đụng `progress`/`translations`; ưu tiên Web Share rồi tải tệp. Đã kiểm tra trên PC: xuất/tải/chia sẻ giả lập, từ chối tệp hỏng/sai/quá lớn, xem trước/hủy, sách thiếu rồi thêm EPUB nhập lại, gộp theo thời gian, không nhân đôi, hoàn tác khi lỗi giữa giao dịch, Unicode/HTML văn bản thuần, kịch bản cài lại, chạy lại Bước 2–8. Chi tiết ở `PLAN.md` mục Bước 9.
- **Đã xong Bước 10 trên PC (chờ người dùng thử trên iPhone):** dịch Anh ↔ Việt trong lúc đọc. `src/services/settings.js` lưu `translationConsent` (mặc định `false`) và `translationTarget`; `src/services/translation/cache.js` (cache từng mảnh dưới 500 byte trong Dexie `translations`, khóa theo nhà cung cấp + ngôn ngữ đích + băm SHA-256 phần chữ đã chuẩn hóa khoảng trắng; “Đọc thử không lưu” chỉ cache trong bộ nhớ); `src/services/translation/reader.js` (gọi tuần tự, dừng khi lỗi, giữ phần đã xong, tạm ngưng theo nhà cung cấp, thử lại phần còn thiếu, dự phòng MyMemory); `src/services/translation/providers.js` (nhãn, lỗi, `Retry-After`, hạn mức MyMemory); `src/utils/sentence.js` (`splitSentence`); `src/views/ReaderView.vue` (bảng dịch, thông báo đồng ý lần đầu nêu tên Google Translate công khai không chính thức và MyMemory, tiến độ, hủy, lỗi, kết quả văn bản thuần, “Dịch cả đoạn”); `src/views/LibraryView.vue` (thẻ “Cài đặt dịch”: công tắc đồng ý, đếm cache, xóa cache); `src/styles/main.css`. Đã kiểm tra trên PC: cổng đồng ý 0 request khi chưa đồng ý/từ chối, chia mảnh < 500 byte không vỡ emoji/tiếng Việt, cache/offline/tải lại trang, giả lập 429/hết hạn mức/mất mạng/JSON hỏng, hủy giữa chừng, dự phòng, chống XSS bằng văn bản thuần, “Đọc thử không lưu” không ghi Dexie, chạy lại Bước 2–9. Chi tiết ở `PLAN.md` mục Bước 10.
- **Đã xong Bước 11 trên PC (chờ người dùng thử trên iPhone):** `vite-plugin-pwa` 2.0.0 (`registerType: 'prompt'`, `manifest: false`, tự đăng ký bằng `virtual:pwa-register`); precache 12 mục vỏ app + thư viện tĩnh (bỏ qua `test-books/**`, không có `runtimeCaching` nên không cache API dịch, không cache Blob/Dexie); `src/components/UpdateBanner.vue` + `src/services/update.js` + `ReaderView.vue` (đăng ký `flushProgress` vào `flushBeforeUpdate`) + `src/App.vue` + `src/styles/main.css`: thông báo “Có phiên bản mới” (Cập nhật ngay/Để sau, lưu vị trí trước khi tải lại), “Đã sẵn sàng đọc offline”, thanh “Đang offline”. Đã kiểm tra trên PC: SW active, cache đúng, offline tải lại + mở sách + tạo highlight lưu Dexie + mở lại còn nguyên, giả lập worker chờ → thông báo → Để sau/Cập nhật đúng, dữ liệu còn; build giả lập `GITHUB_ACTIONS=true` đúng `/Doc-sach/`. Chi tiết ở `PLAN.md` mục Bước 11.
- **Đã xong Bước 12 trên PC (chờ người dùng thử trên iPhone):** xác nhận trước khi xóa đánh dấu/ghi chú (`pendingAnnotationConfirm` trong `ReaderView.vue`) và xóa cache dịch (`pendingClearCache` trong `LibraryView.vue`); nút chạm ≥ 44×44 (`main.css`); nhãn “v1”; `README.md`; rà soát bảo mật (không khóa API, không CDN, không `v-html`, iframe chỉ `allow-same-origin`, `allowScriptedContent: false`). Chi tiết ở `PLAN.md` mục Bước 12.
- **Bước tiếp theo:** chờ người dùng thử lại trên iPhone thật (Bước 8–12) và báo kết quả. Chỉ làm thêm khi người dùng yêu cầu.
- **Đồng ý gửi chữ ra ngoài:** Người dùng đã xác nhận đồng ý (26/12/2026) gửi phần chữ cần dịch tới Google Translate công khai không chính thức và MyMemory. Chỉ gửi khi người dùng bấm nút dịch; không gửi tự động. Nút “Dịch” trong màn hình đọc đã hoạt động theo cổng đồng ý này (Bước 10).

## Stack và ràng buộc

- Giao diện: Vue 3 + Vite + JavaScript (không TypeScript), single-file component, CSS thuần với biến màu. Không dùng UI kit nặng, không dùng Vue Router ở v1 nếu chưa hỏi.
- Pinia, Dexie, vite-plugin-pwa, Vitest được thêm đúng ở bước cần dùng; không cài trước hàng loạt. Dexie đã cài ở Bước 4.
- epub.js + JSZip: bản phát hành chính thức, ghim phiên bản, đặt trong `public/vendor/epubjs/` kèm giấy phép. **Không dùng CDN.**
- Không thêm framework/thư viện lớn ngoài stack đã chốt nếu chưa hỏi. Ưu tiên giải pháp nhẹ cho máy yếu.
- Không đưa sách cá nhân, ghi chú, bản dịch, khóa API vào repo. Repo GitHub Pages là công khai.

## Lệnh và môi trường

- Trên máy Windows hiện tại, Node/npm/Git có thể chưa có trong `PATH`. Dùng đường dẫn đầy đủ hoặc thêm vào `PATH` trong lệnh:
  - Node: `C:\Program Files\node.exe`
  - npm: `C:\Program Files\npm.cmd`
  - Git: `C:\Program Files\Git\cmd\git.exe`
- Chạy local: `npm run dev` (Vite), build: `npm run build`, xem bản build: `npm run preview`.
- Tạo lại hai EPUB thử trong `public/test-books/`: `node scripts/build-test-books.mjs` (dùng JSZip trong `public/vendor/epubjs/`).
- `vite.config.js` tự chọn `base`: local là `/`; trên GitHub Actions là `/<tên-repo>/`, riêng repo dạng `<tài-khoản>.github.io` là `/`.
- Deploy: đẩy lên nhánh `main` → GitHub Actions build và deploy `dist/` lên GitHub Pages. Nguồn Pages phải là **GitHub Actions**. Không sửa tay thư mục `dist/` (đã nằm trong `.gitignore`).
- Không cần build local để phát hành; Action trên GitHub làm việc đó.

## Bảo mật và dữ liệu

- **Không bật `allowScriptedContent`.** Iframe nội dung sách chỉ được có quyền `allow-same-origin`; không có `allow-scripts`, `allow-popups`, `allow-top-navigation`, `allow-forms`, `allow-modals`, `allow-downloads`.
- Khi mỗi chương được nạp vào DOM hiển thị: gỡ `script`, thuộc tính `on*`, liên kết `javascript:`, thẻ `iframe`, `object`, `embed`. Chỉ sửa bản trong bộ nhớ, không sửa file EPUB đã lưu.
- `translationConsent` mặc định `false`. Chỉ gửi chữ ra dịch vụ ngoài sau khi người dùng đồng ý rõ ràng; thông báo phải nêu tên dịch vụ nhận chữ. Không tự ý chuyển sang nhà cung cấp khác chưa được nêu tên.
- IndexedDB (Dexie): `books` (Blob gốc + metadata + dấu vân tay SHA-256), `progress`, `annotations`, `translations`. Cài đặt nhỏ trong localStorage. Không lưu sách dạng base64; không cache sách vào Cache Storage.
- Vị trí đọc: khôi phục CFI xong mới bật ghi vị trí mới; lưu khi lật trang, khi app vào nền hoặc đóng.
- Xuất/nhập JSON: kiểm tra dữ liệu, xem trước, ghép theo dấu vân tay sách + CFI, ghi theo giao dịch; không tự xóa dữ liệu đang có.
- Ghi chú và bản dịch hiển thị dưới dạng văn bản thuần; không dùng `v-html` cho nội dung người dùng/sách.

## Quy ước code

- Vue: `<script setup>`, JavaScript, tên file/thành phần rõ nghĩa; giao diện và thông báo lỗi bằng tiếng Việt, ngắn gọn, dễ hiểu.
- Giữ đối tượng `book`/`rendition` của epub.js ngoài Pinia và ngoài hệ thống phản ứng của Vue; dọn bộ nhớ và thu hồi URL tạm khi đóng sách.
- Không dùng font hoặc tài nguyên từ CDN. Icon và tài nguyên tĩnh nằm trong `public/`.
- Hàm xử lý chữ, chia câu, mã cache, CFI nên tách khỏi giao diện để test bằng Vitest khi có.
- Luôn chạy `npm run build` sau khi sửa code. Không tuyên bố đã kiểm tra trên iPhone thật nếu chưa có người dùng xác nhận; chỉ ghi rõ phần đã kiểm tra trên PC và phần cần người dùng thử trên iPhone.

## Khi báo cáo hoàn thành

- Nêu file đã tạo/sửa, cách chạy thử trên PC, cách kiểm tra trên iPhone và các điểm còn hạn chế.
- Không làm sang bước sau khi người dùng yêu cầu dừng.
- Commit rõ ràng sau mỗi bước (ví dụ `Bước 1: khung Vue + GitHub Pages`).
