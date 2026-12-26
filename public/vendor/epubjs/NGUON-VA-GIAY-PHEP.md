# epub.js và JSZip — nguồn, phiên bản, giấy phép

Hai thư viện được chép nguyên văn từ gói phát hành chính thức trên npm, không sửa nội dung, không dùng CDN.

| Thư viện | Phiên bản (ghim) | Tệp trong thư mục này | Gói chính thức | Giấy phép |
| --- | --- | --- | --- | --- |
| JSZip | 3.10.2 | `jszip-3.10.2.min.js` | https://registry.npmjs.org/jszip/-/jszip-3.10.2.tgz | MIT hoặc GPL-3.0-or-later — xem `LICENSE-jszip.txt` |
| epub.js | 0.3.93 | `epub-0.3.93.min.js` | https://registry.npmjs.org/epubjs/-/epubjs-0.3.93.tgz | BSD-2-Clause — xem `LICENSE-epubjs.txt` |

## Thứ tự nạp bắt buộc

`epub-0.3.93.min.js` là bản UMD dùng biến toàn cục `JSZip`. Vì vậy trong `index.html` phải nạp:

1. `jszip-3.10.2.min.js`
2. `epub-0.3.93.min.js`

## Mã băm SHA-256

- `jszip-3.10.2.min.js`: `7F839B2D4688B845C105EBF5D2F9803075F91EA0FE72BDAAC176C3A04DD3D2C1`
- `epub-0.3.93.min.js`: `06EAE15745107B4AA508C95538275251F69BFB9F1175621FC458D9F42ED082D4`

Khi nâng phiên bản, cập nhật lại bảng trên, mã băm, giấy phép và kiểm tra lại phần chặn script trong `src/services/readerEngine.js`.
