# Sách thử nghiệm (nhân tạo)

Thư mục này chỉ chứa hai tệp EPUB do dự án tự tạo bằng `scripts/build-test-books.mjs`. Không có sách cá nhân hay nội dung có bản quyền của người khác.

- `thu-nghiem-script.epub`: tệp lành tính dùng để kiểm tra việc chặn script, thuộc tính sự kiện, liên kết `javascript:` và thẻ nhúng. Nếu thấy nền hồng hoặc dòng “SCRIPT ĐÃ CHẠY” thì việc chặn đã thất bại.
- `sach-mau.epub`: truyện ngắn 5 chương viết riêng cho dự án, dùng để thử lật trang và chọn chữ.

Tạo lại hai tệp:

```text
node scripts/build-test-books.mjs
```
