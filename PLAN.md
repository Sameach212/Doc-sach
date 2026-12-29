# PLAN — Web app đọc EPUB cá nhân trên iPhone

- **Phiên bản kế hoạch:** v3 (đã bổ sung dịch theo câu dưới 500 byte, xuất/nhập JSON, kiểm tra chọn chữ iframe và chặn script).
- **Cập nhật:** 29/12/2026. Đã hoàn thành Bước 11 (offline + cập nhật phiên bản) và Bước 12 (hoàn thiện, README, rà soát bảo mật) trên PC; còn chờ người dùng thử trên iPhone thật.
- **Trạng thái:** Ngày 28/12/2026 người dùng yêu cầu tự làm tiếp các Bước 8–12, không hỏi lại và không chờ người dùng kiểm tra trên iPhone sau từng bước; các bước vẫn được kiểm thử trên PC (Chrome, khung nhìn 390×844, thao tác như người dùng) và WebKit nếu có, còn mục “thử trên iPhone thật” do người dùng tự kiểm tra sau. Bản gốc trước khi bắt đầu được đánh dấu bằng thẻ git `truoc-tu-dong`. Đã hoàn thành Bước 1 (khung Vue 3 + Vite, giao diện Thư viện tạm, manifest + icon + thẻ iOS, GitHub Actions deploy GitHub Pages); người dùng đã xác nhận Action xanh và app cài trên iPhone chạy được. Đã hoàn thành Bước 2: người dùng xác nhận chọn chữ trên iPhone thật đã chạy và tệp thử script không chạy script. Safari iPhone không chạy event listener trong iframe sandbox thiếu `allow-scripts`, nên trang cha kiểm tra vùng chọn định kỳ (`iframe.contentWindow.getSelection()`, 300ms khi màn hình đọc đang mở); sandbox và phần chặn script giữ nguyên, dòng chẩn đoán tạm đã bỏ. Đã làm Bước 3 trên PC: ô “Dịch thử” với Google (không chính thức) và MyMemory, chia câu dưới 500 byte, hiện nguồn/thời gian/lỗi; đã đẩy lên `main` (commit d092718), **chờ người dùng báo kết quả trên iPhone thật** để chốt nguồn dịch. Đã hoàn thành Bước 4: người dùng xác nhận trên iPhone thật đạt hết (thêm nhiều sách từ Files, thêm lại báo trùng, tắt hẳn app mở lại vẫn còn, xóa đúng); Dexie (`tu-sach` với 4 bảng), kiểm tra bằng epub.js, SHA-256 chống trùng, lưu Blob, danh sách, xóa có xác nhận, xin giữ dữ liệu lâu dài. Đã hoàn thành Bước 5: người dùng xác nhận trên iPhone thật đạt hết (mở sách đã lưu, nhớ vị trí đọc, tắt mở app, hai sách nhớ riêng). Đã hoàn thành Bước 6: người dùng xác nhận trên iPhone thật đạt hết (nút nhỏ/lớn chữ 5 mức 90–150%, nút sáng/tối, lưu vào localStorage `fontScale`/`theme`, màu nền và cỡ chữ đi vào nội dung sách qua theme của epub.js kể cả chương mới, đổi cỡ chữ giữ đoạn đang đọc). Đã xong Bước 7 (người dùng xác nhận trên iPhone): đánh dấu câu/đoạn nhiều màu, lưu Dexie, vẽ/xóa overlay, chạm highlight mở bảng đổi màu/xóa; đã sửa lỗi chồng màu, lệch highlight khi đổi cỡ chữ/xoay máy, màu dịu theo sáng/tối; commit `9aad6f8` đã đẩy lên `main`. Đã xong Bước 8 trên PC (chờ người dùng thử trên iPhone): ghi chú văn bản thuần, gạch chân nét đứt/có màu, sửa/xóa, danh sách lọc và nhảy tới trang. Đã xong Bước 9 trên PC (chờ người dùng thử trên iPhone): xuất/nhập JSON đánh dấu & ghi chú có xem trước, ghép theo thời gian, không đụng vị trí/bản dịch. Đã xong Bước 10 trên PC (chờ người dùng thử trên iPhone): dịch Anh ↔ Việt trong lúc đọc, thông báo đồng ý lần đầu nêu tên Google Translate (công khai không chính thức) và MyMemory, bật/tắt trong cài đặt, xóa cache dịch, chia mảnh dưới 500 byte, cache từng mảnh trong Dexie `translations`, tiến độ/hủy/thử lại phần còn thiếu, dự phòng MyMemory.
- **Đồng ý gửi chữ ra ngoài:** Người dùng đã xác nhận **đồng ý** (26/12/2026) gửi phần chữ cần dịch tới dịch vụ bên ngoài: Google Translate công khai không chính thức và MyMemory. Cổng bắt buộc trước Bước 3 đã mở. Trong Bước 2 chưa có chức năng dịch và không gửi chữ ra ngoài.

---

## 1. Mục tiêu và phạm vi

Web app chỉ một người dùng, chạy trên iPhone, cài ra màn hình chính (PWA), đọc offline, đưa lên GitHub Pages, không dùng server trả phí.

Tính năng v1:

1. Thêm sách mới bất cứ lúc nào bằng file EPUB riêng trên iPhone (ứng dụng Files).
2. Lưu sách và vị trí đang đọc bằng IndexedDB.
3. Đọc EPUB bằng epub.js; lật trang bằng nút/chạm; cử chỉ vuốt chỉ thêm nếu ổn định trên iPhone.
4. Đổi cỡ chữ, chế độ tối.
5. Highlight câu, đoạn.
6. Ghi chú cho một chữ, một câu hoặc một đoạn.
7. Dịch Anh ↔ Việt khi bấm, chỉ hai ngôn ngữ đích: Tiếng Việt và English.
8. Xuất và nhập ghi chú, đánh dấu ra file JSON.
9. PWA cài ra màn hình chính, đọc được khi offline, có thông báo cập nhật phiên bản.

Không làm ở v1:

- Đồng bộ nhiều thiết bị, tài khoản, máy chủ.
- Dịch tự động cả cuốn hoặc trang song ngữ toàn chương.
- DRM, PDF, audiobook, tìm kiếm toàn văn, mục lục nâng cao.
- Highlight xuyên nhiều trang.
- Ứng dụng native App Store.

---

## 2. Stack đã chốt

| Phần | Dùng gì | Ghi chú |
|---|---|---|
| Giao diện | Vue 3 + Vite + JavaScript | Single-file component; không TypeScript ở v1; CSS thuần với biến màu, không UI kit nặng |
| Trạng thái ứng dụng | Pinia | Không đặt đối tượng `rendition`/`book` của epub.js vào Pinia |
| IndexedDB | Dexie | Bọc IndexedDB; dùng chung một cơ sở dữ liệu có phiên bản |
| Đọc EPUB | epub.js + JSZip | Bản phát hành chính thức, ghim phiên bản, đặt trong `public/vendor/epubjs/`, kèm giấy phép; không dùng CDN |
| PWA | vite-plugin-pwa (Workbox) | Sinh service worker, precache vỏ app; dùng chế độ hỏi trước khi cập nhật |
| Điều hướng | Chưa dùng Vue Router | Chỉ hai màn hình Thư viện và Đọc sách; có thể thêm router sau |
| Kiểm thử | Vitest cho hàm thuần; thử thật trên iPhone | Không dùng công cụ test trình duyệt nặng |
| Đưa lên mạng | GitHub Actions build rồi deploy GitHub Pages | Repo công khai; máy yếu không phải tự build khi phát hành |

Nguyên tắc phụ thuộc: càng ít thư viện càng tốt. Không thêm thư viện mới nếu chưa thật cần.

---

## 3. Kiến trúc

```text
src/
  views/         LibraryView.vue, ReaderView.vue
  components/    ReaderToolbar, SelectionBar, NoteSheet,
                 TranslationSheet, AnnotationsPanel, UpdateBanner
  stores/        library, reader, annotations, settings, translation
  db/            db.js (Dexie)
  services/      readerEngine.js, translation/
  utils/         cfi.js, text.js, sentence.js
public/
  vendor/epubjs/ epub-0.3.93.min.js, jszip-3.10.2.min.js, giấy phép, NGUON-VA-GIAY-PHEP.md
  test-books/    thu-nghiem-script.epub, sach-mau.epub (EPUB nhân tạo để thử)
  icons/
  manifest.webmanifest (ở Bước 1; có thể chuyển cho plugin quản lý ở Bước 11)
scripts/
  build-test-books.mjs  tạo lại hai EPUB thử bằng JSZip trong public/vendor/epubjs/
```

Ranh giới quan trọng:

- **Vue** vẽ nút bấm, thanh công cụ, bảng ghi chú, bảng dịch, thông báo.
- **epub.js** vẽ nội dung sách trong iframe của từng chương. Vue không trực tiếp can thiệp vào DOM bên trong sách.
- Một lớp cầu nối trong `services/readerEngine.js` và các composable liên quan lắng nghe chọn chữ, vẽ/xóa đánh dấu, báo sự kiện về Vue.
- Đối tượng epub.js được giữ ngoài hệ thống phản ứng của Vue để tránh lỗi và nặng máy.

Mở app vào Thư viện; chạm sách để vào Đọc sách. Chưa cần định tuyến URL.

---

## 4. Dữ liệu

### 4.1 IndexedDB (Dexie)

| Bảng | Khóa | Trường chính |
|---|---|---|
| `books` | `id` | `id`, `fingerprint`, `title`, `author`, `language`, `fileName`, `blob`, `size`, `addedAt`, `lastOpenedAt` |
| `progress` | `bookId` | `bookId`, `cfi`, `updatedAt` |
| `annotations` | `id` | `id`, `bookId`, `cfiRange`, `spineHref`, `quote`, `color` (có thể trống), `note` (có thể có), `createdAt`, `updatedAt` |
| `translations` | `key` | `key`, `sourceText`, `translatedText`, `sourceLang`, `targetLang`, `provider`, `createdAt` |

- `blob`: lưu nguyên file EPUB gốc, không chuyển base64.
- `fingerprint`: SHA-256 của toàn bộ byte file EPUB, tính khi nhập sách; dùng để chống trùng và gắn lại ghi chú sau khi cài lại. Nếu đã có sách cùng dấu vân tay: báo đã tồn tại, không thêm bản trùng.
- `annotations`: mỗi vùng CFI chỉ có tối đa một bản ghi. Một bản ghi biểu diễn được: chỉ highlight (có màu, không ghi chú), chỉ ghi chú (có `note`, màu có thể trống), hoặc cả hai.
- Xóa sách: xóa luôn `progress` và `annotations` của sách đó. Cache dịch là dùng chung, có thể xóa trong phần cài đặt.
- Lưu vị trí/đánh dấu ngay khi thay đổi; không chờ đóng app.

### 4.2 localStorage

Chỉ lưu cài đặt nhỏ để đọc ngay khi mở app:

- `fontScale`: khoảng 5 mức.
- `theme`: `light` hoặc `dark`; lần đầu theo cài đặt hệ thống, sau đó nhớ lựa chọn.
- `translationConsent`: mặc định **false**.
- `translationTarget`: tuỳ chọn gần nhất.

### 4.3 Cache của service worker

Chỉ chứa vỏ app và thư viện tĩnh (HTML, CSS, JS, epub.js, JSZip, icon, manifest). Không chứa sách, đánh dấu, ghi chú, bản dịch. Không chặn/cache các request gọi API dịch.

---

## 5. Thiết kế tính năng

### 5.1 Thư viện và thêm sách

- Nút “Thêm sách” mở bộ chọn file của iPhone; chấp nhận `.epub,application/epub+zip`. Kiểm tra thực tế trên iOS vì đôi khi file EPUB bị làm mờ nếu MIME không khớp; có thể cần thêm `application/octet-stream` hoặc kiểm tra phần mở rộng.
- Luồng nhập: chọn file → kiểm tra bằng epub.js → lấy metadata (tên, tác giả, ngôn ngữ) nếu có, thiếu thì lấy tên file → tính dấu vân tay → nếu trùng báo đã có → lưu `blob` + metadata vào Dexie → hiện trong thư viện.
- Hủy chọn file không làm thay đổi gì. File hỏng/DRM báo lỗi tiếng Việt, không lưu.
- Danh sách sắp xếp theo lần đọc gần nhất; có nút xóa kèm xác nhận.
- Xin trình duyệt giữ dữ liệu lâu dài nếu hỗ trợ; hiển thị ghi chú dữ liệu chỉ nằm trên máy.

### 5.2 Đọc sách và vị trí

- Mở sách từ Dexie bằng URL tạm của Blob; đóng sách thì hủy rendition/book và thu hồi URL. Chỉ mở một sách một lúc.
- Có trạng thái đang tải, lỗi mở sách; quay lại thư viện không làm mất vị trí.
- Lưu CFI khi `relocate` (gộp bằng debounce) và lưu ngay khi app chuyển nền/đóng (`visibilitychange`, `pagehide`).
- Khi mở sách: khôi phục CFI trước, sau khi khôi phục xong mới cho phép ghi vị trí mới (tránh ghi đè về trang đầu). CFI lỗi/không hợp lệ: mở từ đầu, không làm sập app.
- Không tạo bảng `locations` toàn sách hay tính phần trăm trong v1.

### 5.3 Cỡ chữ, chế độ tối, lật trang

- Thanh công cụ: quay lại, nhỏ chữ, lớn chữ, sáng/tối, danh sách đánh dấu & ghi chú. Ẩn/hiện khi chạm giữa trang; chừa vùng an toàn tai thỏ.
- Áp dụng cỡ chữ và màu bằng cơ chế theme của epub.js để màu đi vào cả nội dung iframe, kể cả chương mới lật tới.
- Màu highlight phải đọc rõ ở cả nền sáng và tối.
- Lật trang: nút hoặc vùng chạm trái/phải là chính; vuốt chỉ thêm sau khi đã thử ổn định trên Safari iPhone.

### 5.4 Chọn chữ trong iframe (Bước 2 — trọng tâm kiểm tra)

- Mỗi chương là một iframe. Phải gắn sự kiện chọn chữ **bên trong tài liệu của từng iframe**; gắn lại mỗi khi chương được render, gỡ khi chương bị hủy.
- Safari iOS có thể không chạy event listener bên trong iframe sandbox thiếu `allow-scripts` (gặp ở Bước 2). Vì vậy trang cha kiểm tra vùng chọn định kỳ khoảng 300ms qua `iframe.contentWindow.getSelection()` khi màn hình đọc đang mở, rồi dùng lại logic chụp đoạn chữ + CFI; dừng khi rời màn hình đọc. Không thêm `allow-scripts`.
- Ưu tiên thử sự kiện `selected` của epub.js; nếu thiếu/không ổn định, lắng nghe trực tiếp `selectionchange`/`pointerup`/`contextmenu` trong iframe. Tránh ghi nhận trùng.
- Ngay khi vùng chọn ổn định, **chụp lại ngay** đoạn chữ đã chọn và CFI. Khi người dùng chạm nút ngoài iframe, Safari có thể xóa vùng chọn trước khi sự kiện bấm chạy; nút phải dùng bản chụp đã lưu.
- Thanh thao tác chọn chữ nằm cố định ở đáy màn hình, không dùng bong bóng nổi sát vùng chọn. Các nút: **Đánh dấu**, **Ghi chú**, **Dịch**.
- v1 chỉ nhận vùng chọn nằm gọn trong một trang đang hiện. Chọn xuyên trang: báo nhẹ, yêu cầu chọn lại. Không tự cắt rồi ghép.
- Thử trên app đã cài ở iPhone thật:
  - Nhấn giữ chọn một từ; kéo tay nắm chọn một câu, một đoạn.
  - Chọn sát lề, dòng cuối, sau khi lật trang, sau khi đổi cỡ chữ.
  - Menu gốc của iOS (Copy/Look Up) có che thanh dưới không.
  - Chạm nút “Đánh dấu” có dùng đúng bản chụp vùng chọn không.
  - Chọn xuyên trang có bị từ chối an toàn không.
- **Điều kiện đi tiếp:** chọn từ/câu/đoạn ổn định, lấy đúng đoạn chữ + CFI. Nếu không đạt, dừng lại sửa hướng chọn chữ trước khi làm highlight/ghi chú.

### 5.5 Chặn script trong sách

Sách EPUB là nội dung không đáng tin (kể cả sách tải từ nguồn quen thuộc).

Rủi ro khi bật `allowScriptedContent`:

- Script trong EPUB được chạy. Vì epub.js cần iframe cùng nguồn gốc (`allow-same-origin`), script trong sách có thể đọc/sửa/xóa sách, ghi chú trong IndexedDB, đọc dữ liệu app, gửi dữ liệu ra mạng hoặc sửa giao diện giả mạo.
- Dù không cùng nguồn gốc, script vẫn có thể làm treo máy, tự chuyển trang, mở nội dung lừa đảo.
- **Không bật `allowScriptedContent` cho sách cá nhân.**

Cách chặn (nhiều lớp):

1. Đặt rõ `allowScriptedContent: false` (không chỉ dựa vào mặc định). Kiểm tra iframe thực tế chỉ có quyền `allow-same-origin`; không có `allow-scripts`, `allow-popups`, `allow-top-navigation`, `allow-forms`, `allow-modals`, `allow-downloads`.
2. Khi mỗi chương được nạp vào DOM hiển thị: gỡ thẻ `script`, mọi thuộc tính sự kiện `on*`, liên kết `javascript:`, và các thẻ nhúng `iframe`, `object`, `embed`. Chỉ sửa bản trong bộ nhớ đang hiển thị; không sửa file EPUB đã lưu. Làm lại cho từng chương.
3. Dùng một EPUB thử lành tính có script cố tình hiện dòng “SCRIPT ĐÃ CHẠY” / đổi màu trang, kèm thuộc tính sự kiện và liên kết `javascript:`. Xác nhận không có dấu hiệu nào chạy. Kiểm tra riêng từng lớp để chắc chắn sandbox tự nó đã chặn, không bị bước dọn DOM che lỗi cấu hình.
4. Kiểm tra sandbox trên PC bằng DevTools; trên iPhone dùng EPUB thử làm bằng chứng quan sát được.

Lưu ý còn lại: chặn script chưa chặn ảnh/font/CSS trong sách trỏ ra địa chỉ ngoài. Nếu muốn chặn cả tài nguyên ngoài, làm bước tăng cường riêng và thử kỹ để không làm hỏng sách hợp lệ. CSP chỉ là lớp phụ trợ, không thay sandbox.

### 5.6 Highlight

- Từ thanh chọn chữ: bấm **Đánh dấu** → chọn một trong các màu (ví dụ vàng, xanh lá, xanh dương, hồng).
- Lưu bản ghi vào `annotations`; vẽ highlight bằng cơ chế annotation của epub.js.
- Mỗi lần lật sang section mới phải vẽ lại highlight thuộc section đó; tránh vẽ trùng khi render lại. Gỡ đúng overlay khi xóa.
- Chạm vào highlight: mở bảng thao tác gồm đổi màu, thêm/sửa ghi chú, dịch, xóa.
- **Lưu ý lỗi Safari iOS (liên quan Bước 2):** Trên iPhone thật, Safari không chạy event listener bên trong iframe sandbox thiếu `allow-scripts` (gặp ở Bước 2 khi chọn chữ). Chạm vào đánh dấu (sự kiện annotation của epub.js) cũng có thể không báo về trang cha. Khi làm Bước 7 phải thử trên iPhone thật; nếu sự kiện không chạy, dùng cách khác (ví dụ nghe chạm từ trang cha hoặc kiểm tra định kỳ) mà **không** thêm `allow-scripts` và không bật `allowScriptedContent`.
- Highlight phải còn đúng chỗ sau khi: lật đi lật lại, đổi cỡ chữ, đổi sáng/tối, tắt hẳn app rồi mở lại.
- CFI không còn vẽ được: không tự xóa; giữ bản ghi trong danh sách và báo không hiển thị được.

### 5.7 Ghi chú

- Từ thanh chọn chữ: bấm **Ghi chú** → bảng nhập hiện đoạn chữ đã chọn (nguyên văn) và ô nhập ghi chú → lưu.
- Ghi chú lưu chung bản ghi với highlight. Ghi chú không có màu: gạch chân kèm dấu nhỏ; có màu thì vừa highlight vừa gạch chân.
- Chạm vào chữ có ghi chú: mở bản xem/sửa/xóa ghi chú.
- Nút “Đánh dấu & ghi chú” mở danh sách của sách đang đọc: đoạn trích, nội dung ghi chú, màu, thời gian; chạm vào một mục thì nhảy tới đúng vị trí trong sách.
- Hỗ trợ ghi chú cho một chữ, một câu, một đoạn. Ghi chú là văn bản thuần, hiển thị bằng nội suy văn bản của Vue, không dùng HTML.

### 5.8 Xuất và nhập JSON

Mục đích: sao lưu/khôi phục ghi chú và đánh dấu, kể cả sau khi cài lại app. Không chứa nội dung EPUB, vị trí đang đọc hay cache dịch.

Định dạng (phiên bản 1):

- Phần đầu: tên định dạng, `version: 1`, `exportedAt`.
- `books[]`: `bookFingerprint`, `title`, `author`, `fileName`, `annotations[]`.
- Mỗi annotation: `uid`, `cfiRange`, `spineHref`, `quote`, `color`, `note`, `createdAt`, `updatedAt`.
- Xuất UTF-8, có thể đọc bằng mắt; tên file có ngày, đuôi `.json`.

Xuất:

- Xuất toàn bộ thư viện hoặc chỉ sách đang đọc. Cùng một định dạng.
- Trên iPhone ưu tiên Web Share API với file JSON để lưu vào Files/iCloud Drive; nếu không dùng được thì tải file theo cách thông thường. Thử cả hai trong app đã cài.

Nhập:

- Chọn file JSON từ Files; thử thực tế xem bộ chọn file iOS có làm mờ file `.json` không; điều chỉnh `accept` nếu cần.
- Kiểm tra file: JSON hợp lệ, đúng tên định dạng, `version` được hỗ trợ, giới hạn dung lượng file, giới hạn độ dài ghi chú/đoạn trích, màu hợp lệ, CFI là chuỗi hợp lệ. File sai cấu trúc/phiên bản: từ chối toàn bộ, báo rõ. Bản ghi lỗi riêng lẻ: báo số lượng và bỏ qua sau khi người dùng xem trước.
- Ghép sách theo `bookFingerprint`. Sách không có trong thư viện: liệt kê tên, không nhập cho sách đó, không tự gắn sang sách khác. Người dùng thêm EPUB còn thiếu rồi nhập lại.
- Ghép annotation theo (`bookFingerprint`, `cfiRange`):
  - Chưa có: thêm mới.
  - Đã có: bản có `updatedAt` mới hơn thắng; cũ hơn hoặc bằng thì bỏ qua. Vì vậy nhập lại cùng file không tạo bản trùng.
- Hiện bản xem trước trước khi ghi: số sách khớp, sách thiếu, thêm mới, cập nhật, bỏ qua, bản ghi lỗi. Chỉ ghi khi xác nhận; ghi trong một giao dịch, được hết hay không được gì.
- Không xóa đánh dấu đang có nếu file không nhắc tới. Đây là nhập bổ sung/cập nhật, không phải khôi phục nguyên trạng. Muốn khôi phục đúng bản sao lưu: nhập sau khi cài lại, hoặc sau khi đã xóa đánh dấu hiện có.
- Không ghi đè vị trí đang đọc hoặc cache dịch.
- Ghi chú hiển thị văn bản thuần; chấp nhận tiếng Việt, emoji, xuống dòng, dấu ngoặc kép.

Quy trình khôi phục sau khi cài lại: thêm lại EPUB vào thư viện → app tính đúng dấu vân tay → nhập JSON → ghi chú/đánh dấu gắn lại đúng sách, đúng vị trí.

### 5.9 Dịch Anh ↔ Việt

Phạm vi: **dịch khi bấm** cho từ/câu/đoạn đang chọn; có nút mở rộng “Dịch cả đoạn” lấy đoạn văn chứa vùng chọn. Không tự dịch cả cuốn, không sửa chữ trong trang EPUB (tránh hỏng bố cục, vị trí đọc, đánh dấu). Bản dịch hiện trong bảng riêng ở đáy màn hình, cạnh đoạn gốc.

Ngôn ngữ: nguồn tự nhận biết; đích chỉ có Tiếng Việt và English. Mặc định đích là ngôn ngữ khác với ngôn ngữ sách (nếu xác định được), nếu không thì Tiếng Việt. Nhớ lựa chọn gần nhất.

#### Cổng đồng ý

- `translationConsent` mặc định `false`. Trước lần gửi chữ đầu tiên, hiện thông báo nêu rõ tên (các) dịch vụ nhận chữ và hỏi đồng ý; chỉ gửi sau khi người dùng đồng ý. Có thể tắt lại trong cài đặt; có nút xóa cache dịch.
- Nếu người dùng không đồng ý gửi ra ngoài: không gọi API dịch; thay bằng nút Sao chép / Chia sẻ đoạn chữ để tự mở app Dịch bên ngoài.
- Người dùng đã xác nhận **đồng ý** (26/12/2026) gửi chữ tới dịch vụ bên ngoài: Google Translate công khai không chính thức và MyMemory. Bước 3 chỉ gửi chữ khi người dùng bấm nút trong ô “Dịch thử”; ở Bước 10 vẫn phải có thông báo đồng ý lần đầu nêu tên dịch vụ trước khi gửi.

#### Nguồn dịch

- Bọc sau một lớp `TranslationProvider` để đổi nhà cung cấp không phải làm lại giao diện.
- Bước 3 thử thực tế trên app đã cài ở iPhone với hai ứng viên miễn phí, không cần khóa: endpoint Google Translate công khai không chính thức và MyMemory. Chọn nguồn chính/nguồn dự phòng theo kết quả thật, ghi lại cách họ báo hết hạn mức và giới hạn byte.
- API miễn phí có thể đổi, chậm hoặc giới hạn bất cứ lúc nào; phải có thông báo lỗi rõ. Chỉ gửi đúng phần chữ người dùng yêu cầu dịch. Nếu có nguồn dự phòng, chỉ dùng khi thông báo đồng ý đã nêu tên cả hai.

#### Chia đoạn dài

- Đơn vị chia là câu; giữ ranh giới đoạn văn. Tách câu bằng `Intl.Segmenter` nếu có, kèm luật dự phòng; không cắt nhầm ở từ viết tắt, số thập phân, dấu ba chấm.
- Gom các câu liền nhau trong cùng đoạn thành từng phần. **Mỗi lần gửi dưới 500 byte UTF-8 thực tế**, tính cả khoảng trắng và dấu câu. Dùng trần an toàn khoảng 480 byte. Không đo bằng số ký tự (tiếng Việt có dấu tốn 2–3 byte/ký tự).
- Nếu nhà cung cấp tính giới hạn theo cả phần mã hóa URL, hạ ngưỡng tiếp để yêu cầu thực tế vẫn dưới 500 byte theo cách họ đo.
- Câu đơn dài quá giới hạn: tách lần lượt theo dấu ngăn mệnh đề (phẩy, chấm phẩy, hai chấm, gạch ngang) → khoảng trắng → cuối cùng theo cụm ký tự (grapheme) để không làm vỡ chữ tiếng Việt/emoji. Ghi chú nhẹ trong bảng dịch rằng câu đã được chia nhỏ.
- Chỉ gửi phần chữ của mảnh, không gửi kèm ngữ cảnh làm vượt giới hạn.

#### Gửi, cache, hiển thị

- Gửi tuần tự từng mảnh, không bắn hàng loạt. Có thể chèn khoảng nghỉ ngắn giữa các yêu cầu.
- Trước khi gửi, tra cache theo khóa (nhà cung cấp + ngôn ngữ đích + băm phần chữ đã chuẩn hóa khoảng trắng). Có cache thì không gọi mạng.
- Mảnh dịch xong lưu cache ngay vào IndexedDB; hiển thị tiến độ “Đang dịch 3/8 phần”; có nút Hủy (dừng giữa các yêu cầu).
- Ghép bản dịch đúng thứ tự, giữ xuống đoạn. Lỗi giữa chừng: vẫn hiện phần đã xong, đánh dấu rõ phần còn thiếu, cho thử lại chỉ phần còn thiếu.
- Offline: xem được các mảnh đã cache; mảnh chưa cache báo cần mạng.

#### Phân loại lỗi và hạn mức

- Phân biệt tối thiểu: hết hạn mức, tạm thời quá tải/giới hạn tần suất, mất mạng, phản hồi không hợp lệ, lỗi nhà cung cấp.
- Hết hạn mức: dừng ngay các yêu cầu tiếp theo, không thử lại liên tục; ghi nhớ thời điểm tạm ngưng theo nhà cung cấp; báo rõ bằng tiếng Việt tên dịch vụ, hạn mức/thời gian đặt lại nếu dịch vụ cung cấp; giữ nguyên phần đã dịch; cho thử lại phần còn thiếu sau. Không tự bịa con số hạn mức.
- Giới hạn tần suất tạm thời: báo thử lại sau ít phút, có thể thử lại thủ công; không thử lại vô hạn.

### 5.10 PWA, offline, cập nhật

- Bước 1 đã có manifest, icon, thẻ iOS để cài ra màn hình chính. Bước 11 mới bật service worker.
- Dùng vite-plugin-pwa (Workbox) precache toàn bộ vỏ app, JS/CSS có hash, epub.js, JSZip, icon, manifest. Cấu hình base đúng đường dẫn repo GitHub Pages; `start_url`/`scope` tương ứng.
- Cập nhật kiểu hỏi trước: khi có bản mới hiện thông báo; chỉ tải lại khi người dùng đồng ý, không tự tải lại giữa lúc đang đọc. Trước khi tải lại phải lưu vị trí/đánh dấu đang có.
- Không cache sách, API dịch hay blob sách trong Cache Storage.
- Lần mở đầu tiên sau khi cài vẫn cần mạng để tải vỏ app.
- Kiểm tra offline: mở online một lần → bật máy bay → vuốt tắt app → mở lại từ icon → vào thư viện, mở sách, lật trang, highlight, ghi chú, giữ vị trí, xem bản dịch đã cache. Dịch mảnh mới báo cần mạng.

### 5.11 Triển khai GitHub Pages

- Repo công khai. Không đưa sách cá nhân, ghi chú, bản dịch, khóa API lên repo.
- GitHub Actions: cài dependency từ khóa, build bằng Node LTS, upload artifact, deploy Pages. Cấu hình Pages dùng nguồn GitHub Actions.
- Cấu hình `base` của Vite theo tên repo (dạng `/<tên-repo>/`; nếu là repo `<tài-khoản>.github.io` thì là `/`). Có thể lấy tên repo từ biến môi trường của Actions. Mọi liên kết trong manifest/icon dùng đường dẫn tương đối hoặc đúng base.
- Mỗi lần đẩy lên `main`: Action build và phát hành. Trên máy yếu, không bắt buộc build local để phát hành.

---

## 6. Lộ trình 12 bước

Mỗi bước phải để lại bản chạy được; không làm gộp nhiều bước lớn. Sau mỗi bước: commit rõ ràng.

### Bước 1 — Khung Vue + Vite, GitHub Pages, cài ra màn hình chính (ĐÃ XONG — người dùng đã xác nhận)

Kết quả: dự án dùng Vue 3.5 + Vite 8, JavaScript, tên tạm “Tủ Sách”; giao diện Thư viện tạm trong `src/views/LibraryView.vue`; icon trong `public/icons/`; manifest tại `public/manifest.webmanifest`; workflow tại `.github/workflows/deploy.yml`. Đã build thành công trên PC; chưa có service worker/offline. Người dùng đã xác nhận Action trên GitHub xanh và app cài ra màn hình chính trên iPhone mở được.

Làm:

- Khởi tạo dự án Vue 3 + Vite + JavaScript (không TypeScript), cấu trúc thư mục cơ bản. Chưa cần Pinia/Dexie/epub.js/service worker.
- Màn hình Thư viện tạm với tiêu đề, trạng thái trống, nút “Thêm sách” chưa hoạt động (hoặc báo sẽ làm ở bước sau).
- Manifest, icon (180, 192, 512, 512 maskable), thẻ meta iOS, `theme-color`, `viewport-fit=cover`, CSS chừa vùng an toàn. Tên hiển thị tạm thống nhất (ví dụ “Tủ Sách”); đổi tên/icon sau có thể phải xóa icon và cài lại trên iPhone.
- Cấu hình base theo tên repo. Thiết lập GitHub Actions build + deploy GitHub Pages.
- `.gitignore` cho `node_modules`, `dist`; commit `package-lock.json`.
- Chưa có offline; app cài ra màn hình chính nhưng cần mạng để tải.

Đạt khi:

- Action trên GitHub xanh; URL GitHub Pages mở được trên PC.
- Trên iPhone, mở URL bằng Safari → Chia sẻ → Thêm vào màn hình chính → mở từ icon thấy giao diện toàn màn hình, tên và icon đúng.

### Bước 2 — epub.js, chọn chữ trong iframe, chặn script (ĐÃ XONG — người dùng đã xác nhận trên iPhone)

Kết quả đã làm:

- `public/vendor/epubjs/`: epub.js 0.3.93 + JSZip 3.10.2 (bản npm chính thức, ghim phiên bản, có giấy phép, không CDN), nạp bằng thẻ script cục bộ trong `index.html` (JSZip trước epub.js).
- `src/services/readerEngine.js`: cầu nối epub.js; đặt rõ `allowScriptedContent: false`, iframe chỉ có `sandbox="allow-same-origin"`; dọn DOM từng chương trong bộ nhớ (`src/utils/sanitizeChapter.js`); gắn sự kiện chọn chữ trực tiếp trong tài liệu iframe, chụp ngay đoạn chữ + CFI; từ chối an toàn vùng chọn vắt qua hai trang (`src/utils/selection.js`); tự theo dõi kích thước khung đọc bằng `ResizeObserver` và báo lại vị trí sau khi đổi trang/đổi chương.
- `src/views/ReaderView.vue`: màn hình đọc tạm toàn màn hình (tiêu đề, tác giả, nút quay lại, trạng thái đang mở/lỗi), nút Trang trước/Trang sau, chỉ báo `Ch. x/y • p/t`; thanh thao tác cố định ở đáy màn hình hiện đoạn chữ + CFI đã chụp, ba nút Đánh dấu/Ghi chú/Dịch chỉ báo bước sẽ làm (chưa lưu, chưa gửi chữ ra ngoài).
- Trang cha dò vùng chọn định kỳ: `src/services/readerEngine.js` chạy `setInterval` 300ms khi màn hình đọc đang mở, đọc `iframe.contentWindow.getSelection()`, dùng lại logic chụp đoạn chữ + CFI; dừng khi rời màn hình đọc hoặc đóng sách. Event listener trong iframe vẫn giữ cho PC. Không thêm `allow-scripts`, không bật `allowScriptedContent`.
- `public/test-books/`: `thu-nghiem-script.epub` (EPUB lành tính có script, thuộc tính `on*`, liên kết `javascript:`, iframe/object/embed) và `sach-mau.epub` (truyện ngắn 5 chương), tạo bằng `scripts/build-test-books.mjs`.
- Chưa có: lưu sách, Dexie, highlight, ghi chú, dịch, offline (thuộc các bước sau).

Đã kiểm tra trên PC (Chromium, dev + `npm run preview`): mở cả hai EPUB thử; iframe thật có `sandbox="allow-same-origin"` trong khi `srcdoc` vẫn còn nguyên script (chứng tỏ sandbox tự chặn); DOM sau dọn không còn `script/iframe/object/embed`, thuộc tính `on*`, liên kết `javascript:`; thử riêng một iframe `allow-same-origin` thì script không chạy, còn `allow-same-origin allow-scripts` thì script chạy (cách thử có hiệu lực); lật trang trong chương, sang chương, lùi về chương trước đúng số trang; chọn từ/câu/đoạn hiện đúng đoạn chữ + CFI, bản chụp còn sau khi vùng chọn gốc bị xóa, chọn xuyên trang bị từ chối kèm thông báo; đổi kích thước khung đọc và giả lập màn hình 390×844 chạy đúng; tệp hỏng hiện lỗi tiếng Việt với nút Thử lại/Quay lại; đóng sách quay lại Thư viện dọn sạch iframe; không có yêu cầu mạng ra ngoài. Chưa thử trên iPhone thật.

Đã kiểm tra trên iPhone thật: người dùng xác nhận chọn chữ trên iPhone đã chạy và tệp `thu-nghiem-script.epub` không chạy script. Dòng chẩn đoán tạm “Dòng thử: …” và callback `onSelectionProbe` đã được bỏ sau khi xác nhận; phần dò định kỳ từ trang cha vẫn giữ để chọn chữ tiếp tục chạy trên Safari iOS.

Làm:

- Đưa epub.js + JSZip + giấy phép vào `public/vendor/epubjs/`.
- Màn hình đọc tạm: chọn EPUB mẫu từ Files, hiển thị toàn màn hình, nút lật trang, ô tạm hiện đoạn chữ + CFI đang chọn. Chưa lưu sách.
- Kiểm tra chọn chữ trong iframe trên Safari iPhone theo mục 5.4.
- Áp dụng chặn script theo mục 5.5; làm EPUB thử có script lành tính.

Đạt khi:

- Sách hiển thị, lật trang ổn định trên app đã cài ở iPhone.
- Chọn được một từ, một câu, một đoạn; ô tạm hiện đúng đoạn chữ + CFI; chọn xuyên trang bị xử lý an toàn.
- EPUB thử có script không chạy dấu hiệu nào; iframe không có quyền chạy script.
- Nếu chọn chữ không ổn định: dừng, sửa hướng trước khi làm tiếp.

### Bước 3 — Cổng đồng ý và thử nguồn dịch (ĐÃ LÀM TRÊN PC — CHỜ NGƯỜI DÙNG THỬ TRÊN IPHONE)

Điều kiện: chỉ làm khi người dùng đã trả lời rõ **đồng ý** gửi chữ tới dịch vụ bên ngoài. Nếu **không đồng ý**, thay Bước 3 và Bước 10 bằng nút Sao chép/Chia sẻ đoạn chữ, không gọi API.

Kết quả đã làm (26/12/2026):

- Cổng đồng ý đã mở: người dùng xác nhận đồng ý gửi chữ tới Google Translate công khai không chính thức và MyMemory.
- Ô “Dịch thử” tạm đặt ở màn hình Thư viện (`src/components/TranslateTrial.vue`): nhập/dán đoạn, chọn chiều Anh → Việt hoặc Việt → Anh, nút “Thử Google” và “Thử MyMemory”, nút “Hủy yêu cầu”. Mỗi lần thử hiện rõ nguồn, thời gian (ms/giây), số phần đã gửi, số byte lớn nhất của một phần, bản dịch hoặc lỗi (loại lỗi + thông báo tiếng Việt + chi tiết dịch vụ trả về). Chưa lưu cache, chưa nối vào màn hình đọc.
- Chia đoạn dài: `src/utils/sentence.js` tách đoạn → câu bằng `Intl.Segmenter` (có luật dự phòng không cắt ở số thập phân, từ viết tắt, dấu ba chấm) → gom câu cùng đoạn thành phần ≤ 480 byte UTF-8 (trần an toàn dưới 500 byte). Câu quá dài tách tiếp theo dấu ngăn mệnh đề (phẩy, chấm phẩy, hai chấm, gạch ngang) → khoảng trắng → cụm ký tự (grapheme) để không vỡ chữ Việt/emoji. Đo byte bằng `TextEncoder`, không đo số ký tự.
- Gọi dịch: `src/services/translation/providers.js` + `src/services/translation/index.js`. Gửi tuần tự từng phần, nghỉ 150ms giữa các phần, dừng ngay khi gặp lỗi, ghép bản dịch đã xong và báo rõ phần còn thiếu. Có hủy giữa chừng bằng `AbortController`; mỗi yêu cầu hết giờ sau 15 giây.
- Google (không chính thức): dùng `https://clients5.google.com/translate_a/t?client=dict-chrome-ex` (trả JSON, có `Access-Control-Allow-Origin: *`). Điểm truy cập `translate.googleapis.com/translate_a/single?client=gtx` trả HTTP 429 từ mạng PC đang thử nên không dùng. Google báo giới hạn bằng HTTP 429 → thông báo “Quá nhiều yêu cầu”.
- MyMemory: `https://api.mymemory.translated.net/get?q=...&langpair=en|vi` (có `Access-Control-Allow-Origin: *`). Ngôn ngữ sai vẫn trả HTTP 200 kèm `responseStatus`/`responseDetails`; hết hạn mức nhận biết qua `quotaFinished: true`, `responseStatus: 429` hoặc `responseDetails` có “MYMEMORY WARNING” → thông báo “Hết hạn mức”.
- Phân loại lỗi hiển thị: Hết hạn mức, Quá nhiều yêu cầu, Không kết nối được (mạng/CORS), Quá thời gian chờ, Phản hồi không hợp lệ, Dịch vụ báo lỗi, Đã hủy.
- Đã kiểm tra trên PC (Node 22 gọi thẳng mạng và `npm run build` đạt): chia phần cho tiếng Anh nhiều câu (2 phần, lớn nhất 458 byte), tiếng Việt có dấu (2 phần, lớn nhất 431 byte), một câu quá dài 2670 byte (6 phần, lớn nhất 468 byte), một “từ” rất dài có emoji (2 phần, lớn nhất 477 byte), hai đoạn văn (4 phần, giữ xuống đoạn); nối các phần lại đúng văn bản gốc; mọi phần đều dưới 500 byte. Gọi thật: Google en→vi và vi→en đều đúng; MyMemory en→vi và vi→en đều đúng; một đoạn 619 byte qua Google chia 2 phần, dịch xong và ghép đúng thứ tự. Chưa kiểm tra trong trình duyệt/iPhone thật.
- Tạm chọn Google làm nguồn chính, MyMemory làm nguồn dự phòng theo tốc độ và kết quả trên PC; chỉ chốt sau khi người dùng thử trên iPhone thật.

Làm:

- Ô “Dịch thử” tạm: nhập/dán đoạn, chọn đích Việt/Anh, gọi từng ứng viên (Google Translate công khai không chính thức, MyMemory).
- Thử một câu ngắn, một đoạn dài; xem giới hạn byte, phản hồi khi hết hạn mức, thời gian phản hồi, CORS trên app đã cài ở iPhone.
- Chọn nguồn chính, nguồn dự phòng; ghi lại kết quả vào tài liệu dự án.

Đạt khi: gọi được từ app đã cài trên iPhone theo cả hai chiều; biết rõ cách nhận biết hết hạn mức; chốt nguồn. Nếu cả hai không chạy, dừng lại chọn hướng khác trước khi làm giao diện dịch.

Đã đạt trên PC: chia phần dưới 500 byte, gọi cả hai nguồn theo cả hai chiều, phân loại lỗi và hiện nguồn/thời gian/lỗi. Còn chờ trên iPhone thật: bấm “Thử Google” và “Thử MyMemory” trong app đã cài (một câu ngắn và một đoạn dài) để xem CORS, thời gian phản hồi và thông báo khi hết hạn mức; sau đó chốt nguồn chính/dự phòng.

### Bước 4 — Thư viện Dexie, thêm sách từ Files, dấu vân tay (ĐÃ XONG — người dùng đã xác nhận trên iPhone)

Kết quả đã làm (26/12/2026):

- Cài Dexie 4.4.7. `src/db/db.js`: cơ sở dữ liệu `tu-sach` phiên bản 1 với 4 bảng theo mục 4.1 — `books` (khóa `id`, chỉ mục duy nhất `fingerprint`, `addedAt`, `lastOpenedAt`), `progress` (khóa `bookId`), `annotations` (khóa `id`, chỉ mục `bookId`), `translations` (khóa `key`, chỉ mục `createdAt`). Blob gốc lưu thẳng trong `books.blob`, không chuyển base64.
- `src/utils/sha256.js`: tính SHA-256 toàn bộ byte bằng Web Crypto (`crypto.subtle.digest`), trả hex 64 ký tự.
- `src/services/library.js`: `importBookFile(file)` kiểm tra đuôi `.epub`/kiểu `application/epub+zip`, tệp rỗng, đọc ArrayBuffer, tính SHA-256, tra trùng theo `fingerprint`, mở bằng epub.js để kiểm tra EPUB hợp lệ và lấy metadata (tên, tác giả, ngôn ngữ; thiếu tên thì lấy tên tệp), lưu bản ghi `{ id, fingerprint, title, author, language, fileName, blob, size, addedAt, lastOpenedAt }`; `listBooks()` trả danh sách không kèm Blob, sắp xếp theo lần đọc gần nhất; `deleteBook(id)` xóa sách cùng `progress` và `annotations` trong một giao dịch; `requestPersistentStorage()` gọi `navigator.storage.persist()` nếu có.
- `src/views/LibraryView.vue`: danh sách sách đã lưu (tên, tác giả, dung lượng, ngày thêm), nút “Thêm sách” (bộ chọn chấp nhận `.epub,application/epub+zip,application/octet-stream`), nút “Xóa” mở hộp xác nhận trong app (Hủy/Xóa sách), thông báo tiếng Việt khi thêm xong, trùng sách, tệp không phải EPUB, tệp rỗng, EPUB hỏng, hết chỗ, lỗi lưu. Giữ “Đọc thử không lưu” (màn hình đọc tạm Bước 2), hai tệp thử và ô “Dịch thử” (Bước 3). Chưa mở sách đã lưu để đọc (Bước 5).
- Đã kiểm tra trên PC (bản build `npm run preview` trong Chromium, thao tác qua nút/file như người dùng): thêm “sach-mau.epub” → báo đã thêm, hiện đúng tên/tác giả/12 KB/ngày; thêm lại cùng tệp → báo sách đã có, không thêm bản trùng; thêm “thu-nghiem-script.epub” → có trong danh sách; tệp `.epub` hỏng → báo “Tệp EPUB bị hỏng hoặc không đọc được…” và không lưu; tệp `.txt` → báo không phải EPUB; tệp rỗng → báo tệp rỗng; hủy chọn tệp → không lỗi, không đổi gì; tải lại trang → sách vẫn còn; đọc IndexedDB: đủ 4 bảng, `blob` là Blob thật (12050 byte = dung lượng tệp), `fingerprint` 64 ký tự hex, metadata đúng; bấm Xóa → hộp xác nhận hiện đúng tên sách, Hủy giữ nguyên sách, Xóa sách xóa đúng và thư viện trống hiện lại; xóa xong thêm lại được. Chưa thử trường hợp hết chỗ (`NO_SPACE`) và chưa thử trên iPhone thật.

Làm:
- Cài Dexie; tạo DB và các bảng theo mục 4.1.
- Nhập sách từ Files, kiểm tra, metadata, tính SHA-256, chống trùng, lưu Blob, danh sách, xóa có xác nhận, xử lý lỗi file hỏng/hết chỗ.
- Xin giữ dữ liệu lâu dài nếu hỗ trợ.

Đạt khi:
- Thêm nhiều sách mới bất cứ lúc nào; vuốt tắt app rồi mở lại vẫn còn đủ.
- Thêm lại cùng file báo sách đã tồn tại; xóa đúng; hủy chọn file không gây lỗi.
- File hỏng/không phải EPUB báo lỗi tiếng Việt và không lưu.

Đã đạt trên PC: cài Dexie, tạo đủ 4 bảng, thêm sách, chống trùng, lỗi tệp hỏng/rỗng/không phải EPUB, hủy chọn, danh sách, xóa có xác nhận; giữ dữ liệu sau khi tải lại trang. Còn chờ trên iPhone thật: chọn tệp từ Files (bộ chọn có làm mờ `.epub` không), thêm nhiều sách, vuốt tắt app rồi mở lại, xóa sách, thêm lại cùng tệp.

Đã đạt trên iPhone thật (người dùng xác nhận 26/12/2026): thêm nhiều sách từ Files, thêm lại cùng tệp báo đã có trong thư viện, vuốt tắt app rồi mở lại sách vẫn còn đủ, xóa sách đúng.

### Bước 5 — Mở sách đã lưu và nhớ trang (ĐÃ XONG — người dùng đã xác nhận trên iPhone)

Kết quả đã làm (26/12/2026):

- `src/App.vue`: chỉ giữ một sách đang mở (`{ kind: 'saved', id, title, author, fileName }` hoặc `{ kind: 'trial', file, fileName }`); Thư viện phát `open-saved-book` khi bấm tên sách đã lưu, `open-trial-book` cho “Đọc thử không lưu”.
- `src/services/library.js`: thêm `getBookForReading(bookId)` (lấy bản ghi kèm Blob từ Dexie), `markBookOpened(bookId)` (`lastOpenedAt`), `loadProgress(bookId)` và `saveProgress(bookId, cfi)` (bảng `progress`, khóa `bookId`, bản ghi `{ bookId, cfi, updatedAt }`).
- `src/views/LibraryView.vue`: mỗi sách có nút mở (bấm tên/icon để đọc; nút “Xóa” giữ nguyên), dòng phụ hiện “Đọc gần nhất …” nếu đã đọc, pill “Bước 5”.
- `src/views/ReaderView.vue`: nhận `book`; sách đã lưu thì tải Blob từ Dexie rồi `.arrayBuffer()` để mở; hiện “Đang mở sách…”, lỗi mở sách (có Thử lại/Quay lại), báo “Không tìm thấy sách này trong thư viện…” nếu sách đã bị xóa; badge “Đã lưu”/“Đọc thử”. Khôi phục vị trí: đọc `progress` trước, truyền `startCfi` vào `open()`; mở xong mới bật ghi vị trí (`progressReady`) nên không ghi đè về trang đầu. Lưu khi `relocate` (gộp 300ms), ghi ngay khi `visibilitychange` (ẩn) hoặc `pagehide`, và khi bấm “Thư viện”/rời màn hình đọc. “Đọc thử không lưu” không ghi `progress`.
- `src/services/readerEngine.js`: `open(arrayBuffer, { startCfi })`; chuỗi không đúng dạng `epubcfi(...)` thì bỏ qua; CFI hợp lệ nhưng không dùng được thì mở từ đầu. Giữ nguyên `allowScriptedContent: false` và iframe chỉ `allow-same-origin`.
- Lỗi epub.js 0.3.93 gặp khi thử: `rendition.display(cfi)` lần đầu (view chưa có bố cục) chỉ mở đúng chương, không chuyển tới đúng trang trong chương. Đã sửa: sau lần đầu, chờ 2 khung hình (có dự phòng 150ms) rồi gọi `display(startCfi)` lần hai khi view đã có bố cục, sau đó để `scheduleLocationRefresh()` cập nhật vị trí.
- `src/styles/main.css`: thêm `.book-open` cho nút mở sách trong danh sách.
- Đóng sách: `destroy()` hủy rendition/book và dọn khung đọc; engine đọc bằng `ArrayBuffer` nên không có URL tạm phải thu hồi.

Làm:

- Nối Thư viện → màn hình đọc sách thật; tải Blob từ Dexie, dọn bộ nhớ khi đóng.
- Lưu/khôi phục CFI theo mục 5.2; trạng thái tải/lỗi.

Đạt khi:

- Khởi động lại app, mở sách từ thư viện vẫn đọc được.
- Đọc đến giữa sách, vuốt tắt app, mở lại quay đúng đoạn.
- Hai sách nhớ vị trí riêng; lật vài trang rồi tắt ngay không mất vị trí.

Đã kiểm tra trên PC (Chrome headless, màn hình 390×844, bản build `npm run preview`, thao tác qua nút và tệp như người dùng): thêm 2 sách (`sach-mau.epub`, `thu-nghiem-script.epub`) rồi bấm vào tên sách → mở đúng sách, badge “Đã lưu”, 1 iframe `sandbox="allow-same-origin"`, tiêu đề/tác giả đúng; lật 3 trang (`Ch. 1/5 • 1/2` → `2/2` → `Ch. 2/5 • 1/3` → `2/3`), CFI trong `progress` đổi theo; ngay sau khi lật trang, `progress` còn CFI cũ (đang gộp 300ms), bắn `pagehide` → ghi ngay CFI mới; giả lập `visibilitychange` lúc ẩn → ghi ngay CFI mới; quay lại Thư viện → sách vừa đọc lên đầu, hiện “Đọc gần nhất 26/12/2026”; mở sách thứ hai, lật trang → có bản ghi `progress` riêng; mở lại sách thứ nhất → đúng `Ch. 3/5 • 1/3`, mở lại sách thứ hai → đúng `Ch. 1/2 • 2/2` (mỗi sách nhớ riêng); đóng hẳn Chrome rồi mở lại cùng hồ sơ → sách còn đủ, sách thứ nhất quay đúng `Ch. 2/5 • 3/3` đã đọc trước khi tắt, sách thứ hai đúng `Ch. 1/2 • 2/2`; CFI đúng dạng nhưng không tồn tại (`epubcfi(/6/9999!/4/9999)`) và chuỗi rác `abc` → mở từ đầu trong ~0,1 giây, không báo lỗi, `progress` được thay bằng CFI trang đầu; “Đọc thử không lưu” vẫn mở được, badge “Đọc thử”, không thêm bản ghi `progress`; không tràn ngang ở 390px; không có lỗi JavaScript (chỉ có cảnh báo chủ đích khi CFI không tồn tại). Chưa thử trên iPhone thật.

Đã đạt trên PC: mở sách đã lưu từ Thư viện, lật trang, lưu/khôi phục đúng trang (cả khi đóng hẳn trình duyệt rồi mở lại), hai sách nhớ riêng, lưu ngay khi `pagehide`/ẩn, CFI hỏng mở từ đầu, “Đọc thử không lưu” không ghi vị trí. Còn chờ trên iPhone thật: mở sách đã lưu, đọc đến giữa sách rồi vuốt tắt app mở lại xem có quay đúng đoạn, lật vài trang rồi tắt ngay, hai sách nhớ vị trí riêng.

Đã đạt trên iPhone thật (người dùng xác nhận 26/12/2026): mở sách đã lưu từ Thư viện, đọc rồi vuốt tắt app mở lại quay đúng đoạn, lật vài trang rồi tắt ngay không mất vị trí, hai sách nhớ vị trí riêng.

### Bước 6 — Cỡ chữ và chế độ tối (ĐÃ LÀM TRÊN PC — CHỜ NGƯỜI DÙNG THỬ TRÊN IPHONE)

Kết quả đã làm (26/12/2026):

- `src/services/settings.js` (mới): đọc/ghi localStorage hai khóa `fontScale` (phần trăm cỡ chữ, 5 mức 90/100/115/130/150%, mặc định 100%) và `theme` (`light`/`dark`). Chưa chọn màu lần nào thì theo cài đặt hệ thống (`prefers-color-scheme`); sau đó nhớ lựa chọn. Dữ liệu sai/thiếu thì về mặc định, không làm lỗi.
- `src/services/readerEngine.js`: `open(arrayBuffer, { startCfi, appearance })` đăng ký theme `light`/`dark` bằng `rendition.themes.register(...)`, chọn bằng `themes.select(...)` và đặt cỡ chữ bằng `themes.fontSize('130%')` trước khi hiển thị, nên chương đầu và chương mới đều đúng màu, cỡ chữ. Thêm `setTheme(name)` và `setFontSize(percent)`: đổi cỡ chữ xong chờ epub.js xếp lại chữ (2 khung hình + 80ms, có dự phòng 150ms) rồi `display(CFI)` để đoạn đang đọc vẫn nằm trên trang. Màu trong sách: nền sáng `#fffdf8` / chữ `#1f2a24` / liên kết `#1f4d3a`; nền tối `#1b1e1c` / chữ `#ded8cb` / liên kết `#9fd0b8`.
- `src/views/ReaderView.vue`: hàng công cụ trong chân trang gồm “A−” (nhỏ chữ), chỉ số cỡ chữ (ví dụ “115%”), “A+” (lớn chữ), nút “Tối”/“Sáng” (biểu tượng mặt trăng/mặt trời); nút cỡ chữ tắt khi chưa mở xong sách hoặc đã ở mức nhỏ nhất/lớn nhất. Khung đọc nhận class `is-dark` khi ở chế độ tối. Đổi cỡ chữ/màu nền được lưu ngay và áp cho cả “Đọc thử không lưu”; nếu đổi trong lúc sách đang mở thì áp dụng nốt sau khi mở xong.
- `src/styles/main.css`: kiểu cho `.reader-tools`, `.tool-button`, `.reader-scale`, `.tool-theme` và bộ quy tắc `.reader-shell.is-dark ...` cho đầu trang, khung đọc, chân trang, lớp chờ/lỗi và thanh thao tác chọn chữ. Bỏ dòng gợi ý “Nhấn giữ vào chữ…” ở chân trang để lấy chỗ cho hàng công cụ.
- Chưa làm trong Bước 6: nút “Đánh dấu & ghi chú” trong thanh công cụ (thuộc Bước 8, chưa có danh sách); ẩn/hiện thanh công cụ khi chạm giữa trang (Safari iOS không báo sự kiện chạm bên trong iframe về trang cha khi không có `allow-scripts`; sẽ xử lý riêng khi cần, không thêm `allow-scripts`).

Làm: thanh công cụ theo mục 5.3; lưu cài đặt; theme vào tận nội dung sách.

Đạt khi: tắt/mở app vẫn giữ cỡ chữ, sáng/tối; chương mới cũng đúng màu; đổi cỡ chữ không nhảy quá xa khỏi đoạn đang đọc.

Đã kiểm tra trên PC (Chrome headless, màn hình 390×844, bản build `npm run preview`, thao tác qua nút): mở sách đã lưu → nền sáng, cỡ 100% (chữ trong sách 16px, nền `rgb(255,253,248)`); lật sang trang 2 rồi bấm “A+” → 115% (chữ 18,4px, `font-size` 115% trong iframe), bấm “A+” → 130% (20,8px); trang vẫn ở chương 1 (`2/3` → `2/4`) tức đoạn đang đọc vẫn trên trang; bấm “A−” hai lần về 100%; bấm “Tối” → nền trong sách `rgb(27,30,28)`, chữ `rgb(222,216,203)`, nền khung đọc và chân trang tối, nút đổi thành “Sáng”; ở chế độ tối, cỡ 130%, lật sang chương 2 → iframe chương mới cũng nền tối, chữ tối, `font-size` 20,8px (130%); quay lại Thư viện rồi mở lại sách → vẫn tối, cỡ đã chọn; “Đọc thử không lưu” cũng theo cài đặt; đóng hẳn Chrome, mở lại cùng hồ sơ → vẫn nền tối, 100%, quay đúng trang đã đọc; xóa localStorage rồi giả lập hệ thống ở chế độ tối → lần đầu mở sách tự nền tối (chưa ghi `theme`); chọn “Sáng” rồi tải lại trang (hệ thống vẫn tối) → vẫn nền sáng (đã nhớ lựa chọn). Không tràn ngang ở 390px; không có lỗi JavaScript.

Đã đạt trên PC: lưu/khôi phục cỡ chữ và sáng/tối (cả khi đóng hẳn trình duyệt), màu và cỡ chữ vào cả chương mới, lần đầu theo hệ thống rồi nhớ lựa chọn, đổi cỡ chữ vẫn giữ đoạn đang đọc trên trang (số trang có thể đổi vì chữ xếp lại). Còn chờ trên iPhone thật: bấm A−/A+ và Tối/Sáng trong app đã cài, xem chữ và nền sách đổi đúng, chương mới đúng màu, tắt hẳn app mở lại vẫn giữ, đổi cỡ chữ không nhảy xa khỏi đoạn đang đọc.

### Bước 7 — Highlight câu, đoạn

Kết quả đã làm (26/12/2026):

- Sửa 3 lỗi: highlight không chồng màu khi chọn lại đoạn giao; highlight không lệch khi đổi cỡ chữ/xoay máy (gỡ overlay cũ và vẽ lại từ CFI sau khi bố cục ổn định); màu dịu theo sáng/tối (#FFE066, #A8E6A1, #A5D8FF, #FFC2D9; sáng opacity 0,45 + multiply, tối opacity 0,3 + screen).
- `src/utils/cfi.js`: `parseCfiRange` và `cfiRangesOverlap` để phát hiện hai CFI range giao nhau.
- `src/services/library.js`: `addAnnotation` cập nhật bản cũ cùng CFI; `listAnnotations` dọn bản trùng, giữ bản mới nhất.
- `src/services/readerEngine.js`: lưu `currentTheme`; `setTheme`, `setFontSize` và resize đều vẽ lại highlight; thêm `refreshHighlights`.
- `src/views/ReaderView.vue`: nút chọn màu dùng đúng 4 màu mới; khi tạo highlight mới xóa các annotation giao nhau trước khi thêm bản mới.
- Kiểm tra trên PC (Chrome headless qua CDP): tạo highlight, đổi màu đoạn giao, đổi cỡ chữ 90% → 150% → 100%, xoay máy, chế độ sáng/tối; highlight còn 1 bản và đổi style theo theme. Build đạt (`npm run build`), commit `9aad6f8` đã đẩy lên `main`.
- Còn chờ: thử trên iPhone thật (chạm highlight, đổi cỡ chữ, xoay máy, sáng/tối).

Làm: thanh chọn chữ thật; chọn màu; lưu Dexie; vẽ/xóa overlay; chạm highlight mở bảng đổi màu/xóa (các nút ghi chú/dịch thêm ở bước sau); vẽ lại khi lật trang/đổi cỡ chữ/mở lại; xử lý CFI lỗi.

Đạt khi: highlight nhiều màu ở nhiều trang; lật đi lật lại không mất, không trùng; đổi cỡ chữ, tắt/mở app vẫn đúng chỗ; chạm đúng highlight mở đúng thao tác; đọc rõ ở cả nền tối; chọn xuyên trang bị từ chối an toàn.

### Bước 8 — Ghi chú cho từ, câu, đoạn (ĐÃ XONG TRÊN PC — CHỜ THỬ TRÊN IPHONE)

Làm: bảng nhập ghi chú; gạch chân/dấu; bảng “Đánh dấu & ghi chú”; sửa/xóa; nhảy tới vị trí; sửa/xóa không để lại overlay mồ côi.

Đạt khi: ghi chú cho một từ, một câu, một đoạn; sửa/xóa được; nhảy từ danh sách tới đúng đoạn; tắt/mở app vẫn còn; không vẽ trùng sau khi lật trang; hiển thị đúng ở chế độ tối.

Tiêu chí tự kiểm tra (bổ sung 28/12/2026):

- Trên PC (Chrome) ở 390×844, bấm nút như người dùng: chọn từ/câu/đoạn rồi bấm “Ghi chú” → bảng nhập hiện nguyên văn đoạn đã chọn; lưu ghi chú văn bản thuần (tiếng Việt, emoji, xuống dòng, ngoặc kép) → bản ghi `annotations` có `note`, `quote`, `cfiRange`; ghi chú không màu vẫn có gạch chân/dấu nhận biết trong sách; ghi chú có màu vừa highlight vừa gạch chân.
- Chạm vào chữ có ghi chú mở bảng xem/sửa/xóa; sửa ghi chú lưu ngay và đổi đúng nội dung; xóa ghi chú chỉ xóa phần ghi chú (nếu còn màu thì giữ highlight), xóa highlight chỉ xóa màu (nếu còn ghi chú thì giữ ghi chú); xóa cả hai thì không còn bản ghi và không còn overlay mồ côi.
- Nút “Đánh dấu & ghi chú” mở danh sách của sách đang đọc: có đoạn trích, nội dung ghi chú, màu (nếu có), thời gian; lọc được theo mục (tất cả / có ghi chú / có màu); chạm một mục nhảy tới đúng trang chứa đoạn đó.
- Lật trang, đổi cỡ chữ, đổi sáng/tối, đóng rồi mở lại sách: ghi chú/highlight còn đúng chỗ, không vẽ trùng; ghi chú của sách đã lưu còn sau khi tải lại trang; “Đọc thử không lưu” không ghi vào Dexie.
- Thử lỗi: bấm lưu/xóa liên tiếp nhanh không tạo bản trùng; lưu ghi chú rỗng coi như xóa ghi chú; ghi chú siêu dài bị giới hạn an toàn; annotation hỏng CFI không làm sập và vẫn hiện trong danh sách kèm báo không nhảy được.
- Chụp màn hình sáng/tối ở 390×844, kiểm tra không tràn ngang, không che nút, chữ đọc rõ.
- Chạy lại các bài kiểm tra Bước 2–7 (chặn script, chọn chữ, lưu vị trí, cỡ chữ/màu, highlight).

Kết quả đã làm (28/12/2026):

- `src/utils/annotation.js`: hằng số 4 màu highlight, nhãn màu, giới hạn ghi chú 4000 ký tự / trích đoạn 10000 ký tự / CFI 1000 ký tự; hàm chuẩn hóa màu, ghi chú, kiểm tra rỗng, định dạng thời gian.
- `src/services/library.js`: `addAnnotation` nhận `color` (hoặc `null`) và `note`; cùng `bookId + cfiRange` thì cập nhật bản cũ; màu và ghi chú đều rỗng thì xóa bản ghi; `updateAnnotation` sửa riêng màu/ghi chú (không xóa nhầm phần còn lại); `listAnnotations` trả bản mới nhất trước.
- `src/services/readerEngine.js`: ghi chú không màu vẽ gạch chân nét đứt + dấu chấm cuối đoạn, có màu vừa highlight vừa gạch chân liền; `loadAnnotations`, `upsertAnnotation`, `removeAnnotation`, `goToAnnotation`; `syncAnnotationPanes` giữ lớp SVG phủ đúng kích thước iframe sau khi đổi cỡ chữ/theme; `isCfiInBook` kiểm tra CFI trước khi vẽ/nhảy nên CFI hỏng không làm treo; màu gạch chân dịu theo sáng/tối; theme gắn `body.light`/`body.dark` nên đổi qua lại không bị theme cũ đè.
- `src/utils/cfi.js`: dùng lại `parseCfiRange`/`cfiRangesOverlap` khi tạo highlight mới.
- `src/views/ReaderView.vue`: thanh chọn chữ thêm “Ghi chú” (bảng nhập nguyên văn đoạn chọn, đếm ký tự, chọn màu, lưu/hủy); bảng “Thao tác đánh dấu và ghi chú” khi chạm chữ đã đánh dấu (sửa ghi chú, xóa ghi chú giữ màu, bỏ màu giữ ghi chú, xóa hết, nút Dịch chờ Bước 10); nút “Ghi chú” trên thanh công cụ mở danh sách (lọc tất cả / có ghi chú / có màu, hiện thời gian, màu, trích đoạn, nội dung ghi chú, chạm để nhảy tới trang, Sửa/Xóa); “Đọc thử không lưu” chỉ giữ trong bộ nhớ.
- `src/styles/main.css`: CSS cho bảng ghi chú, danh sách, nút lọc, nút màu, giao diện tối; thanh công cụ 5 mục vừa một hàng ở 390px.
- Kiểm tra trên PC (Chromium, dev 390×844, thao tác qua nút như người dùng): chọn từ, câu, cả đoạn (277 ký tự, 7 dòng) → bảng nhập hiện đúng nguyên văn; lưu ghi chú tiếng Việt/emoji/xuống dòng/ngoặc kép/HTML → Dexie đúng, hiển thị văn bản thuần (không tạo thẻ, không chạy `onerror`); ghi chú không màu có gạch chân nét đứt + chấm, thêm màu → highlight + gạch chân liền; sửa ghi chú giữ nguyên `id`, một bản ghi; lưu rỗng với ghi chú không màu thì xóa cả bản ghi, với highlight thì giữ màu; “Bỏ màu” giữ ghi chú; “Xóa ghi chú” giữ màu; “Xóa hết” xóa cả hai không còn overlay; ghi chú quá 4000 ký tự báo lỗi và không lưu; bấm màu/xóa liên tiếp nhanh không nhân đôi; danh sách lọc đúng, chạm nhảy đúng trang, CFI hỏng báo “Không nhảy được…” trong ~50ms và vẫn giữ trong danh sách; lật trang, đổi cỡ chữ 115%/130%, đổi sáng/tối nhiều lần, đổi chương, tải lại trang rồi mở lại: 3 đánh dấu còn đúng chỗ, không trùng, màu đúng theo theme; “Đọc thử không lưu” tạo/sửa/xóa chỉ trong bộ nhớ, Dexie không đổi; ảnh chụp sáng/tối 390×844 không tràn ngang, không che nút. Chạy lại kiểm tra Bước 2–7 đạt: iframe chỉ `sandbox="allow-same-origin"`, EPUB thử script không có dấu hiệu chạy, chọn chữ trong sách chạy, chọn xuyên trang bị từ chối, vị trí đọc/cỡ chữ/theme còn sau tải lại.
- Hạn chế: WebKit chưa có trên máy nên chưa chạy; chưa thử trên iPhone thật (chạm ghi chú/highlight trong iframe sandbox, bảng nhập khi bàn phím ảo mở); xác nhận trước khi xóa đánh dấu và nút ≥ 44px sẽ làm ở Bước 12.
- Chưa thử trên iPhone thật: tạo/sửa/xóa ghi chú, chạm chữ có ghi chú, danh sách và nhảy tới vị trí, chế độ tối.

### Bước 9 — Xuất và nhập JSON

Làm: định dạng JSON v1; xuất tất cả hoặc một sách; Web Share/tải file; nhập có kiểm tra, xem trước, ghép theo dấu vân tay + CFI, giao dịch; thông báo sách thiếu/lỗi.

Đạt khi:

- Xuất được file JSON vào Files từ app đã cài.
- Sửa/xóa vài đánh dấu rồi nhập lại đúng như xem trước; nhập lại cùng file không nhân đôi.
- Sách thiếu được liệt kê, không gắn sai sách; thêm sách rồi nhập lại thì khớp.
- Kịch bản cài lại: cài mới → thêm EPUB → nhập JSON → ghi chú/đánh dấu trở lại đúng vị trí.
- Ghi chú có tiếng Việt, emoji, xuống dòng, dấu ngoặc kép không bị lỗi; JSON hỏng bị từ chối an toàn.

Tiêu chí tự kiểm tra (bổ sung 28/12/2026):

- Xuất toàn bộ thư viện và xuất riêng sách đang đọc tạo JSON UTF-8 đọc được bằng mắt, đúng định dạng v1 (`format`, `version: 1`, `exportedAt`, `books[]`, `annotations[]`), tên tệp có ngày và đuôi `.json`; không chứa Blob EPUB, vị trí đọc hay cache dịch. Trên PC kiểm tra cả nhánh tải tệp thường và nhánh Web Share API (giả lập `navigator.share`/`navigator.canShare`).
- Nhập file JSON: xem trước hiện đúng số sách khớp, sách thiếu (liệt kê tên), thêm mới, cập nhật, bỏ qua, bản ghi lỗi; chỉ ghi khi bấm xác nhận, Hủy không đổi dữ liệu; ghi trong một giao dịch (giả lập lỗi giữa giao dịch → không thay đổi gì).
- Ghép theo dấu vân tay sách + `cfiRange`: bản `updatedAt` mới hơn thắng, cũ hơn/bằng bị bỏ qua; nhập lại cùng tệp không nhân đôi; không xóa đánh dấu hiện có không có trong tệp; không đụng `progress`/`translations`.
- Sách thiếu không bị gắn sang sách khác; thêm đúng EPUB còn thiếu rồi nhập lại thì khớp và ghi chú/highlight trở lại đúng vị trí; kịch bản cài lại (xóa hết dữ liệu trang → thêm EPUB → nhập JSON) khôi phục đúng.
- Từ chối toàn bộ và báo rõ với JSON hỏng, sai tên định dạng, `version` không hỗ trợ, quá giới hạn dung lượng, sai kiểu dữ liệu gốc; bản ghi lỗi riêng lẻ (CFI sai, màu sai, ghi chú quá dài/không phải chuỗi) bị bỏ qua và đếm đúng sau xem trước.
- Ghi chú tiếng Việt, emoji, xuống dòng, ngoặc kép đi vòng xuất → nhập không lỗi và hiển thị văn bản thuần (không chạy HTML); bấm nút liên tiếp nhanh không tạo giao dịch trùng.
- Chụp màn hình sáng/tối 390×844, không tràn ngang; chạy lại các bài kiểm tra Bước 2–8.

Kết quả đã làm (29/12/2026):

- `src/services/backup.js`: định dạng `tu-sach-backup` v1 (`format`, `version: 1`, `exportedAt`, `books[]` có `bookFingerprint`, `title`, `author`, `fileName`, `annotations[]` gồm `uid`, `cfiRange`, `spineHref`, `quote`, `color`, `note`, `createdAt`, `updatedAt`); giới hạn 5 MB, tối đa 2000 sách/100000 bản ghi; kiểm tra toàn tệp (JSON hỏng, rỗng, sai định dạng, phiên bản, cấu trúc, quá lớn) → từ chối cả tệp kèm mã lỗi tiếng Việt; bản ghi lỗi riêng lẻ (CFI sai, màu sai, ghi chú quá dài/không phải chuỗi, thiếu màu lẫn ghi chú) → bỏ qua và đếm; `buildImportPlan` ghép theo dấu vân tay sách + `cfiRange`, bản `updatedAt` mới hơn thắng, cũ hơn/bằng bị bỏ qua, gộp mục trùng trong cùng tệp; `applyBackupImport` ghi trong một giao dịch Dexie trên `books` + `annotations` (kiểm tra lại sách còn đúng dấu vân tay), không đụng `progress`/`translations`, không xóa đánh dấu hiện có; xuất JSON UTF-8 thụt lề đọc được bằng mắt, tên tệp `tu-sach-<tên-sách>-<ngày>.json`, chỉ chứa đánh dấu/ghi chú (không Blob, vị trí đọc, bản dịch); `deliverBackupFile` ưu tiên Web Share (`navigator.canShare`/`navigator.share`), hủy chia sẻ thì không tải, lỗi khác thì tải tệp thay thế.
- `src/views/LibraryView.vue`: thẻ “Sao lưu & khôi phục” với “Xuất tất cả (.json)” và “Nhập từ JSON”; nút “Xuất” riêng từng sách trong danh sách; bảng xem trước trước khi nhập (số sách khớp, thêm mới, cập nhật, bỏ qua, bản ghi lỗi, danh sách sách chưa có trên máy — tối đa 20 dòng kèm số đánh dấu/ghi chú); “Hủy” không ghi gì, “Nhập vào thư viện” bị vô hiệu khi không có thay đổi; thông báo sau khi nhập nêu số thêm mới/cập nhật/bỏ qua, sách còn thiếu và bản ghi lỗi.
- `src/views/ReaderView.vue`: nút “Xuất .json” trong đầu bảng “Đánh dấu & ghi chú” để xuất riêng sách đang đọc (chỉ hiện với sách đã lưu, ẩn ở “Đọc thử không lưu”).
- `src/styles/main.css`: CSS thẻ sao lưu, bảng xem trước, nút xuất trong danh sách, nút “Xuất .json” (có màu cho chế độ tối), trạng thái vô hiệu; đã kiểm tra vừa 390px và 360px.
- Kiểm tra trên PC (Chromium, dev 390×844, bấm nút như người dùng):
  - Xuất: toàn bộ thư viện và xuất riêng sách từ Thư viện lẫn từ màn hình đọc tạo JSON đọc được bằng mắt, đúng khóa/phiên bản, tên tệp có ngày, không chứa Blob/vị trí đọc/cache dịch; nhánh tải tệp thường ghi đúng tên tệp; giả lập Web Share thành công → báo “Đã mở chia sẻ…”, hủy (`AbortError`) → “Đã hủy chia sẻ bản sao lưu.” và không tải, lỗi khác → tự tải tệp.
  - Từ chối an toàn (không mở xem trước, DB không đổi): tệp rỗng, JSON hỏng, sai định dạng, `version: 2`, sai kiểu dữ liệu gốc, tệp > 5 MB.
  - Xem trước/ghép: tệp trộn bản ghi tốt + lỗi hiện đúng số liệu (1 thêm mới, 9 bản ghi lỗi, 1 sách lỗi, 1 sách thiếu), “Hủy” giữ nguyên DB; bản ghi lỗi không được ghi; sách thiếu không bị gắn sang sách khác; thêm đúng EPUB còn thiếu rồi nhập lại → khớp và đánh dấu vào đúng sách, không lẫn sang sách khác.
  - Ghép theo thời gian: bản mới hơn cập nhật đúng bản ghi (giữ `id`), bản cũ hơn/bằng bị bỏ qua; nhập lại cùng tệp → 0 thêm/0 cập nhật, nút nhập bị vô hiệu, không nhân đôi; đánh dấu hiện có không có trong tệp vẫn giữ; `progress` và `translations` không đổi suốt các lần nhập.
  - Lỗi giữa giao dịch (giả lập `annotations.add` ném lỗi ở bản ghi thứ hai): báo lỗi, dữ liệu cũ giữ nguyên, không có bản ghi nào của lần nhập đó được ghi; thử lại sau đó thành công. Bấm “Nhập vào thư viện” hai lần liên tiếp thật nhanh chỉ thêm đúng một lần.
  - Vòng lặp tiếng Việt/emoji/xuống dòng/ngoặc kép/HTML: xuất rồi nhập lại giữ nguyên từng ký tự; hiển thị trong danh sách dưới dạng văn bản thuần (không tạo thẻ `b`, `img`, `script`), không chạy mã trong ghi chú.
  - Kịch bản cài lại: xóa hết dữ liệu trang (Dexie + localStorage) → Thư viện trống → thêm `sach-mau.epub` → nhập JSON → xem trước khớp 1 sách, thêm mới 3 → xác nhận → mở sách thấy đúng 3 đánh dấu/ghi chú (highlight hồng + 2 ghi chú có gạch chân) → nhảy tới đúng trang, ghi chú văn bản thuần. Xóa một đánh dấu rồi nhập lại JSON → xem trước “thêm mới 1, bỏ qua 2” → khôi phục đúng 3 đánh dấu.
  - Giao diện: ảnh chụp Thư viện (thẻ sao lưu, bảng xem trước, rộng 390px không tràn ngang), bảng “Đánh dấu & ghi chú” ở chế độ sáng và tối trong màn hình đọc (nút “Xuất .json” đọc rõ ở cả hai chế độ, không tràn/che nút); nút “Xuất .json” ẩn ở chế độ “Đọc thử không lưu”.
  - Chạy lại kiểm tra Bước 2–8 đạt: EPUB thử script vẫn chỉ `sandbox="allow-same-origin"`, không còn `script`/`iframe`/`object`/`embed`, không có thuộc tính `on*`/`javascript:`, không có dấu hiệu chạy; chọn chữ trong sách đã lưu và sách thử chạy, chọn xuyên trang bị từ chối; tạo/sửa/xóa highlight và ghi chú, lọc danh sách, nhảy tới trang, CFI hỏng báo “Không nhảy được…” trong ~90ms và vẫn giữ trong danh sách; lưu và khôi phục vị trí đọc sau khi tải lại trang; cỡ chữ 130% và nền tối được lưu trong localStorage, đánh dấu còn đúng chỗ sau khi đổi cỡ chữ/tải lại; “Đọc thử không lưu” không ghi Dexie (tạo rồi xóa chỉ trong bộ nhớ).
- Hạn chế: WebKit chưa có trên máy nên chưa chạy; chưa thử trên iPhone thật (bộ chọn tệp `.json` trong ứng dụng Files, Web Share lưu vào Files/iCloud, tải tệp dự phòng trên Safari iOS); chưa thử tệp JSON thật do người dùng xuất từ iPhone.
- Ghi chú cho Bước 12: nút “Xuất .json” mới cao 40px, nút xóa đánh dấu hiện chưa hỏi xác nhận — sẽ chỉnh cùng các nút khác ở Bước 12.

### Bước 10 — Dịch Anh ↔ Việt trong lúc đọc

Điều kiện: đã có kết quả Bước 3 và sự đồng ý của người dùng; nếu không, làm phương án sao chép/chia sẻ thủ công.

Làm:

- Giao diện dịch theo mục 5.9; thông báo đồng ý lần đầu; bật/tắt trong cài đặt; xóa cache dịch.
- Chia câu dưới 500 byte; gom mảnh; gọi tuần tự; cache từng mảnh; tiến độ; hủy; ghép kết quả; xử lý lỗi và hạn mức.
- Dịch đoạn đang chọn và nút “Dịch cả đoạn”.

Đạt khi:

- Dịch được từ, câu, đoạn, đoạn dài và câu quá khổ theo cả hai chiều trên iPhone.
- Mọi yêu cầu gửi đi đều dưới 500 byte; không vỡ chữ tiếng Việt/emoji; ghép đúng thứ tự, giữ xuống đoạn.
- Dịch lại cùng đoạn không gọi mạng; offline vẫn xem được mảnh đã cache; mảnh mới báo cần mạng.
- Giả lập hết hạn mức: báo rõ dịch vụ hết hạn mức, dừng gọi tiếp, giữ phần đã dịch, cho thử lại phần còn thiếu; không thử lại vô hạn.
- Chưa đồng ý thì không có request nào gửi chữ ra ngoài.

Tiêu chí tự kiểm tra (bổ sung 28/12/2026):

- Trên PC 390×844: chọn từ/câu/đoạn trong sách đã lưu → bấm “Dịch” mở bảng dịch; lần đầu hiện thông báo đồng ý nêu tên Google Translate (công khai không chính thức) và MyMemory, chỉ gửi sau khi bấm đồng ý; bấm từ chối/đóng thì không có request mạng nào; tắt/bật lại trong cài đặt và xóa cache dịch hoạt động.
- Dịch được từ, câu, đoạn, đoạn dài nhiều câu, đoạn văn nhiều đoạn và câu quá khổ theo cả hai chiều Anh→Việt, Việt→Anh (giả lập nhà cung cấp trong test để chạy ổn định, kèm ít nhất một lần gọi thật nếu mạng cho phép); mọi request đều dưới 500 byte UTF-8; không vỡ cụm ký tự tiếng Việt/emoji; kết quả ghép đúng thứ tự, giữ xuống đoạn.
- Nút “Dịch cả đoạn” lấy đúng đoạn văn chứa vùng chọn và dịch đoạn đó.
- Cache theo khóa nhà cung cấp + ngôn ngữ đích + băm phần chữ đã chuẩn hóa khoảng trắng; dịch lại cùng đoạn (kể cả sau khi tải lại trang/mở lại sách) không gọi mạng; mảnh đã cache xem được khi offline, mảnh chưa cache báo cần mạng và không làm mất dữ liệu.
- Tiến độ “Đang dịch x/y phần”, nút Hủy dừng giữa các yêu cầu và giữ phần đã dịch; lỗi giữa chừng giữ phần đã xong, đánh dấu phần còn thiếu, cho “Thử lại phần còn thiếu”.
- Giả lập hết hạn mức/quá nhiều yêu cầu/mất mạng/phản hồi lỗi: báo rõ loại lỗi + tên dịch vụ, dừng ngay các phần tiếp theo, không tự thử lại vô hạn; nguồn dự phòng chỉ dùng khi đã nêu tên trong thông báo đồng ý.
- Chụp màn hình sáng/tối 390×844 (bảng đồng ý, bảng dịch, kết quả, lỗi), không tràn ngang/che nút; chạy lại các bài kiểm tra Bước 2–9.

Kết quả đã làm (29/12/2026):

- `src/services/settings.js`: thêm `TRANSLATION_CONSENT_KEY = 'translationConsent'` (mặc định `false`), `TRANSLATION_TARGET_KEY = 'translationTarget'` (`vi`/`en`, nhớ lựa chọn gần nhất), `loadTranslationSettings()`, `saveTranslationConsent()`, `saveTranslationTarget()`.
- `src/utils/sentence.js`: các phần chia nhỏ mang cờ `splitSentence` (câu bị cắt do quá dài), `chunkTextForTranslation` trả kèm cờ này để giao diện nhắc câu đã bị chia; vẫn giữ nguyên giới hạn trần 480 byte UTF-8 (dưới 500), ưu tiên cắt theo câu → dấu ngăn mệnh đề → khoảng trắng → cụm ký tự (grapheme), không cắt giữa emoji/ZWJ/cờ.
- `src/services/translation/providers.js`: nhãn Google “Google Translate (không chính thức)”, MyMemory “MyMemory”; Google gửi `sl=auto`, MyMemory đổi `auto` thành `Autodetect`; phân loại rõ lỗi `OFFLINE` (“Cần kết nối mạng”), `QUOTA` (hết hạn mức), `RATE_LIMIT` (HTTP 429), `BAD_RESPONSE`, `PROVIDER` (HTTP ≥ 500), `TIMEOUT`/`NETWORK`, `CANCELLED`; đọc `Retry-After` (giây hoặc ngày) và câu “NEXT AVAILABLE IN X HOURS Y MINUTES” của MyMemory thành thời gian chờ tiếng Việt; timeout 15 giây/yêu cầu, hỗ trợ `AbortSignal`.
- `src/services/translation/cache.js`: khóa cache `v1:<nhà cung cấp>:<ngôn ngữ đích>:<băm SHA-256 phần chữ đã chuẩn hóa khoảng trắng>` (dự phòng băm FNV khi không có Web Crypto); lưu bảng Dexie `translations` (hoặc Map trong bộ nhớ khi “Đọc thử không lưu”); `getCachedTranslation`, `putCachedTranslation`, `countTranslationCache`, `clearTranslationCache`.
- `src/services/translation/reader.js`: điều phối dịch trong lúc đọc — tra cache từng mảnh trước, chỉ gửi mạng các mảnh chưa có, gửi tuần tự cách nhau 150 ms, lưu cache ngay từng mảnh, dừng ở lỗi đầu tiên và giữ phần đã xong (hiện `[Thiếu phần x/y]`), ghi nhớ thời gian tạm ngưng theo từng nhà cung cấp (QUOTA mặc định 10 phút, RATE_LIMIT 60 giây hoặc theo `Retry-After`/MyMemory), kiểm tra mạng trước khi gửi (`OFFLINE`), hỗ trợ hủy giữa các mảnh/đang chờ, “Thử lại phần còn thiếu” chỉ gửi mảnh thiếu, nguồn chính Google và dự phòng MyMemory (chỉ khi người dùng bấm, cả hai đã nêu tên trong thông báo đồng ý).
- `src/views/ReaderView.vue`: nối nút “Dịch” ở thanh chọn chữ và bảng thao tác đánh dấu; bảng dịch `.translation-sheet` gồm: lần đầu hiện thông báo đồng ý nêu tên cả hai dịch vụ, chỉ gửi sau khi bấm “Đồng ý và dịch”, từ chối/đóng không gửi gì và hiện ô sao chép/chia sẻ thủ công; chọn chiều Tiếng Việt / English; tiến độ “Đang dịch x/y phần” + thanh tiến độ + “Hủy”; kết quả văn bản thuần (`{{ }}`, không `v-html`) giữ xuống đoạn; lỗi tiếng Việt nêu loại lỗi + tên dịch vụ + thời gian thử lại; “Thử lại ngay”, “Thử phần còn thiếu bằng MyMemory/Google”, “Dịch cả đoạn” (lấy đúng đoạn văn chứa vùng chọn) và “Chỉ dịch đoạn đã chọn”; đóng bảng sẽ hủy yêu cầu đang chạy; chặn bấm trùng khi đang dịch; bản dịch lưu cache khi đọc sách đã lưu, chỉ giữ trong bộ nhớ khi “Đọc thử không lưu” (không ghi Dexie).
- `src/views/LibraryView.vue`: thẻ “Cài đặt dịch” — công tắc đồng ý gửi chữ ra ngoài (mặc định tắt), hiển thị số phần cache dịch trên máy, nút “Xóa cache dịch”.
- `src/styles/main.css`: CSS bảng dịch, nút đồng ý/từ chối, tiến độ, lỗi, kết quả, thẻ cài đặt dịch, màu cho chế độ tối; kiểm tra vừa 390px, không tràn ngang.
- Kiểm tra trên PC (Chromium, dev 390×844; gọi mạng thật được 1 lần Google cho “cuốn sách” → 200, các test còn lại dùng `fetch` giả lập cố định):
  - Cài đặt dịch ở Thư viện: bật/tắt lưu `translationConsent` đúng, thông báo rõ; đếm cache “26 phần” → “Xóa cache dịch” → thông báo “Đã xóa cache dịch (26 phần).”, còn 0 phần, Dexie `translations` = 0; tắt đồng ý thì bảng dịch không gửi request nào.
  - Cổng đồng ý: `translationConsent` mặc định `false`; mở “Dịch” lần đầu hiện thông báo nêu tên Google Translate (công khai không chính thức) và MyMemory, 0 request, localStorage chưa đổi; “Không đồng ý” → 0 request, hiện ô sao chép/chia sẻ; sao chép thử bằng stub clipboard thành công báo “Đã sao chép đoạn chữ.”, khi clipboard lỗi báo hướng dẫn sao chép thủ công; bấm “Đồng ý và dịch” lưu `translationConsent=true` và mới gửi 1 request; bấm liên tiếp 3 lần chỉ gửi đúng 1 request.
  - Chia mảnh (kiểm tra trực tiếp hàm): câu tiếng Anh/tiếng Việt dài, emoji ZWJ, cờ, chuỗi ASCII 600 ký tự, nhiều đoạn văn — mọi mảnh ≤ 480 byte và < 500 byte, không vỡ cụm ký tự/surrogate, ghép lại đúng thứ tự, giữ xuống đoạn; cờ `splitSentence` đúng; câu ngắn 1 mảnh không đánh dấu chia.
  - Điều phối dịch: gửi tuần tự có khoảng nghỉ; Google `sl=auto`, MyMemory `Autodetect`; cache theo khóa chuẩn hóa khoảng trắng (dịch lại đoạn có thêm khoảng trắng → 0 request, báo “lấy từ cache”), đổi ngôn ngữ đích không trúng cache; 429 có `Retry-After: 30` giữa chừng → giữ 1/3 phần, hiện `[Thiếu phần 2–3/3]`, báo “Quá nhiều yêu cầu” + tên dịch vụ + “thử lại sau 30 giây”, tạm ngưng 30 giây chỉ ở Google, không gọi thêm; đang tạm ngưng vẫn trả mảnh đã cache, chỉ gửi lại mảnh thiếu sau khi hết/người dùng bấm thử lại; MyMemory hết hạn mức (mô phỏng “12 HOURS 34 MINUTES”) → báo “Hết hạn mức”, nêu “có thể dịch lại sau 12 giờ 34 phút”, tạm ngưng riêng MyMemory, Google vẫn dùng được; MyMemory 429 không có `Retry-After` → tạm ngưng 60 giây; lỗi mạng giữa chừng dừng ngay; JSON hỏng/rỗng/sai dạng/HTTP 500 phân loại đúng; offline: mảnh đã cache vẫn hiện, mảnh mới báo “Cần kết nối mạng” và 0 request; hủy giữa các mảnh và hủy khi đang chờ đều dừng, giữ phần đã xong; timeout báo đúng.
  - Giao diện dịch: tiến độ “Đang dịch 1/3 phần…” + thanh 33%, khóa đổi chiều khi đang dịch, “Hủy” giữ 1/3 + báo “Đã hủy”; đóng bảng giữa chừng hủy yêu cầu; “Thử lại phần còn thiếu” chỉ gửi 2 mảnh còn thiếu → đủ 3/3 không còn đánh dấu thiếu; 429 giữa chừng hiện “Thử lại ngay” (xóa tạm ngưng, gửi bù 2 mảnh thiếu) và “Thử phần còn thiếu bằng MyMemory”; hết hạn mức MyMemory khi chuyển dự phòng hiện đúng thời gian chờ và nút quay lại Google; hoàn tất ghép hai nguồn hiện “Nguồn: Google Translate (không chính thức) • MyMemory.”; “Dịch cả đoạn” lấy đúng đoạn văn chứa vùng chọn (295 ký tự/387 byte), “Chỉ dịch đoạn đã chọn” quay lại vùng chọn; đổi chiều dịch xóa kết quả cũ và cần bấm dịch lần nữa, lưu `translationTarget`; mô phỏng offline thật trên giao diện: mảnh cache hiện, mảnh mới báo cần mạng, có mạng lại thì chỉ gửi mảnh thiếu; ăn cả hai chiều Việt→Anh, Anh→Việt.
  - An toàn hiển thị: phản hồi giả chứa `<img onerror=…><script>…` hiện nguyên văn dưới dạng chữ, không tạo phần tử HTML nào, không chạy mã.
  - Nút “Dịch” trong bảng thao tác highlight (ghi chú/chữ đã đánh dấu) cũng mở bảng dịch với đúng đoạn chữ được chọn.
  - Cache & dữ liệu: sau khi tải lại trang, Thư viện hiện “Cache dịch trên máy: 1 phần.”; mở lại sách đã lưu, dịch lại đoạn cũ → kết quả lấy từ cache, 0 request; “Đọc thử không lưu” không ghi bảng `translations` (cache chỉ trong bộ nhớ), không có nút “Xuất .json”; sách, vị trí, đánh dấu, ghi chú hiện có trong Dexie vẫn nguyên vẹn; iframe vẫn chỉ `sandbox="allow-same-origin"`.
  - Giao diện 390×844: ảnh chụp sáng/tối bảng đồng ý, bảng dịch đang chạy, kết quả, lỗi 429, lỗi offline, thẻ “Cài đặt dịch” — không tràn ngang, nút rõ; nút xóa cache 123×44.
  - Chạy lại kiểm tra Bước 2–9 đạt trên PC: EPUB thử script vẫn chỉ `allow-same-origin`, không còn `script`/`iframe`/`object`/`embed`, không có `on*`/`javascript:`, không chạy; chọn chữ, chọn xuyên trang bị từ chối; tạo/sửa/xóa highlight và ghi chú, lọc danh sách, nhảy tới trang; lưu và khôi phục vị trí, cỡ chữ 130%, nền tối sau khi tải lại; “Đọc thử không lưu” không ghi Dexie; xuất/nhập JSON xem trước, hủy không đổi dữ liệu, xuất cả thư viện dẫn đúng định dạng; ô “Dịch thử” Bước 3 vẫn gọi Google/MyMemory đúng cả hai chiều (đã thấy nhãn mới “Google Translate (không chính thức)”); tệp EPUB hỏng và tệp trùng vẫn bị từ chối đúng thông báo.
- Hạn chế: WebKit chưa có trên máy nên chưa chạy; chưa thử trên iPhone thật (bàn phím ảo khi dán/sao chép, Web Share thật trên Safari iOS, thông báo đồng ý và bảng dịch khi màn hình nhỏ, dịch với mạng 4G thật và giới hạn thật của Google/MyMemory); Google Translate là điểm truy cập công khai không chính thức nên có thể đổi/ngừng bất cứ lúc nào; chất lượng dịch khi câu bị chia nhỏ có thể kém hơn; chưa thử với sách tiếng Anh thật dài (mới thử đoạn dài nhân tạo/quá khổ).
- Ghi chú cho Bước 12: một số nút mới trong bảng dịch/Thư viện cần rà lại kích thước ≥ 44px và xác nhận trước khi xóa cache dịch.

### Bước 11 — Offline và cập nhật phiên bản

Làm: tích hợp vite-plugin-pwa theo mục 5.10; thông báo bản mới; kiểm tra không cache sách/API dịch.

Đạt khi:

- Sau lần mở online đầu tiên: bật máy bay, vuốt tắt app, mở lại từ icon vẫn vào Thư viện, mở sách, lật trang, highlight, ghi chú, giữ vị trí, xem bản dịch đã cache.
- Dịch mảnh mới khi offline báo cần mạng, không làm mất dữ liệu.
- Đưa lên thay đổi nhỏ: app báo có bản mới; chỉ tải lại khi đồng ý; cập nhật xong dữ liệu còn nguyên.

Tiêu chí tự kiểm tra (bổ sung 28/12/2026):

- `npm run build` sinh service worker + manifest đúng base GitHub Pages (kiểm tra cả giả lập `GITHUB_ACTIONS=true`, repo dạng `/<tên-repo>/`); precache chỉ gồm vỏ app và thư viện tĩnh (HTML, CSS, JS có hash, epub.js, JSZip, icon, manifest), không có EPUB người dùng, `/test-books/` không bị coi là dữ liệu sách, không cache API dịch; cấu hình không chặn/cache request dịch và không đưa Blob/IndexedDB vào Cache Storage.
- Sau lần mở online đầu tiên, chạy ở bản `npm run preview` (390×844): service worker active; chuyển trình duyệt/ngắt mạng → tải lại trang vẫn vào Thư viện, mở sách đã lưu, lật trang, tạo highlight/ghi chú, giữ vị trí, xem bản dịch đã cache; dịch mảnh mới báo cần mạng, không mất dữ liệu.
- Cơ chế cập nhật “hỏi trước”: khi có service worker chờ bản mới, app hiện thông báo có phiên bản mới và không tự tải lại; bấm “Để sau” giữ nguyên phiên đọc; bấm cập nhật thì lưu vị trí/ghi chú/pending trước rồi mới reload; sau reload dữ liệu còn nguyên. Kiểm tra bằng cách thay đổi nhỏ bản build và kích hoạt bản mới (hoặc mô phỏng waiting worker) trên preview.
- Không có `allow-scripts`/`allowScriptedContent`; iframe vẫn chỉ `allow-same-origin`; EPUB thử script vẫn không chạy.
- Chụp màn hình sáng/tối 390×844 thông báo cập nhật, trạng thái offline; chạy lại toàn bộ bài kiểm tra Bước 2–10.

Kết quả đã làm (29/12/2026):

- `vite.config.js`: thêm `vite-plugin-pwa` 2.0.0 (`registerType: 'prompt'`, `manifest: false` dùng manifest có sẵn, `injectRegister: null` tự đăng ký trong app). Workbox `generateSW` precache `**/*.{js,css,html,svg,png,ico,webmanifest}`, bỏ qua `test-books/**`, `navigateFallback: base + 'index.html'`, `cleanupOutdatedCaches: true`, `skipWaiting: false`, `clientsClaim: false`, không có `runtimeCaching` nên không cache API dịch; không cache Blob/Dexie.
- `src/components/UpdateBanner.vue`: đăng ký service worker bằng `virtual:pwa-register`; có bản mới thì hiện “Có phiên bản mới của Tủ Sách” với nút “Cập nhật ngay”/“Để sau”; “Để sau” giữ phiên đang đọc; “Cập nhật ngay” lưu dữ liệu đang chờ rồi mới gọi `updateSW(true)` để tải lại; báo “Đã sẵn sàng đọc offline” sau lần cài đầu; hiện thanh “Đang offline — vẫn đọc được sách đã lưu” khi mất mạng.
- `src/services/update.js`: `registerFlushHandler`/`flushBeforeUpdate` để trước khi tải lại thì chờ mọi việc đang chờ ghi xong.
- `src/views/ReaderView.vue`: khi mở màn hình đọc thì đăng ký hàm ghi vị trí đọc vào `flushBeforeUpdate`; `flushProgress` trả Promise để chờ ghi xong trước khi tải lại.
- `src/App.vue`: luôn hiện `UpdateBanner` ở trên cùng; `src/styles/main.css`: CSS thông báo cập nhật/offline, chừa vùng an toàn, nút cao 44px.
- Kiểm tra trên PC (Chromium headless, `npm run preview` 390×844): service worker `activated`, cache `workbox-precache-v2` có đúng 12 mục (manifest, index.html, favicon, epub.js, JSZip, 4 icon, CSS/JS có hash, workbox-window), không có `test-books` và không có API dịch; giả lập offline rồi tải lại trang vẫn vào Thư viện, thấy sách đã thêm, thanh offline hiện đúng; mở sách đã lưu khi offline thấy nội dung chương, iframe vẫn chỉ `sandbox="allow-same-origin"`; chọn chữ và tạo highlight vàng khi offline lưu đúng vào Dexie (`annotations` 1 bản, `progress` 1 bản); tải lại khi offline rồi mở lại sách thấy lại highlight (SVG 2 phần tử) và đúng chương/trang; giả lập service worker chờ bản mới (`dist/sw.js` đổi 1 dòng): thông báo xuất hiện, nút “Để sau” ẩn thông báo và giữ nguyên, tải lại trang thông báo hiện lại, bấm “Cập nhật ngay” thì trang tải lại, `localStorage` và sách đã lưu còn nguyên, không còn worker chờ.
- Build với `GITHUB_ACTIONS=true GITHUB_REPOSITORY=user/Doc-sach`: `index.html` dùng đường dẫn `/Doc-sach/...`, `navigateFallback` là `/Doc-sach/index.html`, service worker vẫn 12 mục.
- Hạn chế: chưa thử trên iPhone thật (bật máy bay rồi vuốt tắt app mở lại từ icon; thông báo cập nhật trong app đã cài; Web Share/offline trên Safari iOS). Chưa chụp ảnh thông báo cập nhật ở chế độ tối.

### Bước 12 — Hoàn thiện và nghiệm thu

Làm: trạng thái trống/đang tải/lỗi tiếng Việt; vùng an toàn; nút đủ lớn; xác nhận xóa; ghi chú dữ liệu chỉ nằm trên máy; thông báo cài đặt; README ngắn; rà soát bảo mật.

Đạt khi: chạy trọn kịch bản từ cài mới → thêm sách → đọc → highlight → ghi chú → xuất/nhập JSON → dịch → tắt app → offline → mở lại vẫn đủ sách, đúng trang, đủ đánh dấu, ghi chú, bản dịch đã cache; EPUB thử có script vẫn không chạy.

Tiêu chí tự kiểm tra (bổ sung 28/12/2026):

- Rà soát toàn bộ màn hình: trạng thái trống/đang tải/lỗi bằng tiếng Việt dễ hiểu; thông báo dữ liệu chỉ nằm trên máy; xác nhận trước khi xóa sách/đánh dấu/ghi chú/xóa cache dịch; vùng an toàn tai thỏ/đáy; nút chính ≥ 44×44 px; không tràn ngang ở 390×844 (và 320 px nếu có thể).
- README ngắn bằng tiếng Việt: cách chạy local, build, kiểm thử, cài lên iPhone, sao lưu/khôi phục JSON, giới hạn đã biết; cập nhật `AGENTS.md`/`PLAN.md` trạng thái cuối.
- Rà soát bảo mật: không có khóa API/bí mật trong repo; không CDN; không `v-html` cho nội dung người dùng/sách; sandbox iframe chỉ `allow-same-origin`; `allowScriptedContent: false`; dịch chỉ gửi khi đồng ý và bấm nút; EPUB thử script không chạy dấu hiệu nào.
- Chạy trọn kịch bản nghiệm thu tự động trên PC 390×844 (Chrome; WebKit nếu có): cài mới → thêm sách → đọc → đổi cỡ/màu → highlight → ghi chú → sửa/xóa → xuất JSON → xóa đánh dấu → nhập JSON → dịch (đồng ý, cache) → tải lại/đóng mở → offline → mở lại vẫn đủ sách, đúng trang, đủ đánh dấu, ghi chú, bản dịch đã cache; EPUB thử script vẫn không chạy.
- Ghi rõ trong `PLAN.md` những gì đã kiểm tra trên PC/WebKit, điều gì còn chưa chắc và những gì chưa thử trên iPhone thật.

Kết quả đã làm (29/12/2026):

- Xác nhận trước khi xóa: Thư viện hỏi lại trước khi “Xóa cache dịch” (`pendingClearCache`, hộp “Xóa cache dịch?” nêu số phần sẽ xóa, nói rõ sách/vị trí/đánh dấu/ghi chú không bị ảnh hưởng); màn hình đọc hỏi lại trước khi xóa đánh dấu/ghi chú (`pendingAnnotationConfirm`: “Xóa đánh dấu này?” ở bảng thao tác và danh sách, “Xóa ghi chú này?” khi chỉ xóa ghi chú). Xóa sách đã có xác nhận từ Bước 4.
- Nút chạm lớn hơn: nút chọn màu 44×44, nút đóng bảng 44×44, nút nhỏ trong danh sách, nút màu “Không màu”, nút lọc, nút “Xuất .json”, nút Hủy dịch đều cao ≥ 44px; đo trên PC ở 390×844: `.selection-close` 44×44, `.filter-chip` 74×44, nút công cụ đọc 44×44, nút quay lại 90×44; không tràn ngang.
- Nhãn đầu Thư viện đổi “Bước 5” thành “v1”; giữ ghi chú “Sách của bạn chỉ nằm trên thiết bị này, không được tải lên mạng.” ở chân trang.
- `README.md`: hướng dẫn chạy local/build/preview, cài lên iPhone, bảo mật và dữ liệu, sao lưu/khôi phục JSON, giới hạn đã biết.
- Rà soát bảo mật: không có khóa API/bí mật trong repo; không dùng CDN (epub.js/JSZip ở `public/vendor/epubjs/`); không dùng `v-html`; chỉ gọi mạng tới `clients5.google.com` và `api.mymemory.translated.net` khi người dùng đồng ý và bấm Dịch; `allowScriptedContent: false`, iframe chỉ `sandbox="allow-same-origin"`; service worker không cache API dịch.
- Kiểm tra trên PC (Chromium headless 390×844, `npm run preview`): tải mới Thư viện có nhãn “v1”, không tràn ngang; thêm `sach-mau.epub`; bấm “Xóa cache dịch” hiện hộp xác nhận, “Hủy” đóng hộp và không đổi gì; mở sách, chọn chữ, đánh dấu vàng; mở danh sách, bấm “Xóa” hiện hộp “Xóa đánh dấu này?”, “Hủy” giữ nguyên 1 mục, xác nhận xóa thì danh sách về 0 và hiện trạng thái trống; `npm run build` đạt (service worker 12 mục). Đã chạy các bài kiểm tra Bước 2–11 ở các bước trước và kiểm tra lại offline/cập nhật/highlight ở Bước 11.
- Chưa làm/chưa chắc: không chụp ảnh lại toàn bộ màn hình sáng/tối sau chỉnh CSS; chưa có WebKit/Playwright trên máy nên không chạy kịch bản tự động trọn vẹn một mạch; chưa thử trên iPhone thật (xác nhận xóa, kích thước nút, bàn phím ảo, offline từ icon đã cài, thông báo cập nhật).

---

## 7. Giới hạn và rủi ro đã biết

- **Dữ liệu chỉ nằm trên một máy.** Xóa app, xóa dữ liệu trang web hoặc máy quá đầy có thể làm mất sách, vị trí, ghi chú, đánh dấu. `navigator.storage.persist()` chỉ là nỗ lực tốt nhất, không bảo đảm. Luôn giữ EPUB gốc trong Files/iCloud; xuất JSON định kỳ.
- **JSON chỉ sao lưu ghi chú/đánh dấu**, không sao lưu EPUB, vị trí đang đọc hay bản dịch. Muốn khôi phục phải thêm lại đúng EPUB (cùng dấu vân tay).
- **Nhập JSON là nhập bổ sung/cập nhật**, không xóa bớt đánh dấu đang có; xóa một đánh dấu rồi nhập lại bản sao lưu cũ có thể làm đánh dấu đó xuất hiện lại.
- **Highlight xuyên trang chưa hỗ trợ ở v1.**
- **Dịch phụ thuộc dịch vụ miễn phí bên ngoài.** Có thể chậm, giới hạn tần suất, hết hạn mức hoặc ngừng hoạt động; chất lượng dịch máy có giới hạn, nhất là câu bị chia nhỏ. Chỉ gửi chữ khi người dùng đồng ý và bấm dịch.
- **Chặn script chưa chặn tài nguyên từ xa** (ảnh, font, CSS trỏ ra ngoài) trong sách; có thể làm bước tăng cường riêng sau v1.
- **EPUB có DRM không đọc được.** Sách nhiều ảnh, truyện tranh, EPUB bố cục cố định có thể chậm hoặc tốn bộ nhớ trên iPhone yếu.
- **Repo GitHub Pages miễn phí thường phải công khai.** Code công khai nhưng sách/ghi chú/bản dịch chỉ ở máy người dùng.
- **Tên/icon đổi sau khi đã cài trên iPhone** có thể cần xóa icon cũ và “Thêm vào màn hình chính” lại.

---

## 8. Quy ước thực thi (cơ sở để tạo/cập nhật AGENTS.md)

- Chỉ làm đúng bước người dùng yêu cầu; không tự làm sang bước sau. Mỗi bước phải chạy thử được và có tiêu chí nghiệm thu rõ ràng.
- Không viết code khi người dùng còn yêu cầu lập kế hoạch; khi được phép thực thi thì làm theo PLAN.md.
- Không dùng CDN; thư viện epub.js + JSZip nằm trong dự án. Không đưa sách cá nhân, ghi chú, bản dịch, khóa API vào repo.
- Không thêm framework/thư viện lớn ngoài stack đã chốt nếu chưa hỏi; ưu tiên giải pháp nhẹ cho máy yếu.
- Không bật `allowScriptedContent`; luôn giữ sandbox không có `allow-scripts` và dọn nội dung chương theo mục 5.5.
- Không tự gửi chữ ra dịch vụ ngoài khi chưa có sự đồng ý rõ ràng của người dùng; `translationConsent` mặc định tắt.
- Mọi thao tác với sách/vị trí/ghi chú phải giữ dữ liệu an toàn: khôi phục vị trí trước khi bật ghi vị trí mới; nhập JSON theo giao dịch; không tự xóa dữ liệu người dùng.
- Khi báo cáo hoàn thành một bước: nêu file đã tạo/sửa, cách chạy thử trên PC, cách kiểm tra trên iPhone và những điểm còn hạn chế. Không tuyên bố đã kiểm tra iPhone thật nếu chưa có người dùng kiểm tra.
- Viết tài liệu, thông báo lỗi và hướng dẫn bằng tiếng Việt, ngắn gọn, dễ hiểu cho người mới học.
