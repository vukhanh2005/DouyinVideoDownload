# Douyin Downloader (Giao Diện GUI Đồ Họa & Dòng Lệnh CLI)

Ứng dụng giúp tải video từ **Douyin (TikTok Trung Quốc)** về máy tính với chất lượng cao nhất, tự động loại bỏ watermark (logo) mà **không yêu cầu người dùng đăng nhập** hay phụ thuộc vào cookie trình duyệt.

Công cụ được đóng gói thành một file thực thi duy nhất (`.exe`) chạy trực tiếp trên Windows, đi kèm giao diện đồ họa (GUI) bóng bẩy và cả giao diện dòng lệnh (CLI).

---

## Tính năng chính

- [x] **Giao diện GUI Glassmorphism**: Thiết kế kính mờ tối giản, hiệu ứng neon mượt mà, dễ sử dụng.
- [x] **Không cần cài đặt Node.js**: Chạy trực tiếp qua file `douyin-downloader.exe`.
- [x] **Tải video không logo**: Tự động chuyển đổi và tải file mp4 chất lượng gốc từ CDN Douyin.
- [x] **Thanh tiến trình thời gian thực (Real-time Progress)**: Theo dõi tiến độ tải video ngay trên giao diện GUI thông qua Server-Sent Events (SSE).
- [x] **Giao diện dòng lệnh CLI**: Giữ nguyên tính năng CLI mạnh mẽ cho những ai ưa thích terminal.
- [x] **Không phụ thuộc thư viện ngoài (Zero-Dependency)**: Sử dụng các mô-đun lõi tích hợp của Node.js giúp ứng dụng siêu nhẹ.

---

## Hướng dẫn sử dụng Giao diện đồ họa (GUI)

### Cách chạy nhanh nhất (Không cần Node.js)
1. Truy cập thư mục `dist/` trong dự án.
2. Nhấp đúp chuột vào file **`douyin-downloader.exe`**.
3. Cửa sổ ứng dụng độc lập tuyệt đẹp sẽ tự động mở ra (sử dụng chế độ App Mode của Microsoft Edge).
4. Dán chuỗi chia sẻ Douyin vào ô nhập liệu và nhấn **Phân Tích**.
5. Xem thông tin video, tác giả và nhấn **Bắt đầu tải video không logo**.
6. Video tải xong sẽ được lưu trong thư mục `downloads` cùng cấp với file `.exe`.

### Chạy từ mã nguồn bằng Node.js
Nếu máy tính của bạn đã cài đặt Node.js (phiên bản `>= 18.0.0`), bạn có thể chạy trực tiếp:
```bash
node server.js
```
Trình duyệt Edge sẽ tự động mở lên giao diện GUI.

---

## Hướng dẫn sử dụng Giao diện dòng lệnh (CLI)

Chạy trực tiếp dòng lệnh Node.js:
* Tải video bằng cách truyền đối số:
  ```bash
  node index.js "https://v.douyin.com/8xZYqY8BR38/"
  ```
* Chạy chế độ tương tác (nhập trực tiếp):
  ```bash
  node index.js
  ```

---

## Hướng dẫn Build (Tự đóng gói thành file `.exe`)

Để tự đóng gói mã nguồn thành file thực thi `.exe` của riêng bạn:
1. Mở terminal tại thư mục dự án `DouyinDownload`.
2. Chạy lệnh build:
   ```bash
   npm run build:exe
   ```
3. Sau khi hoàn thành, file `.exe` sẽ được tạo ra tại thư mục `dist/douyin-downloader.exe`.

---

## Cấu trúc thư mục dự án sau nâng cấp

```text
DouyinDownload/
├── package.json          # Cấu hình dự án & Cấu hình đóng gói pkg
├── server.js             # HTTP Web Server cục bộ phục vụ GUI & API
├── index.js              # Giao diện CLI chính
├── entry.cjs             # Cầu nối khởi chạy (Đã được tích hợp vào server.js)
├── src/                  # Thư mục chứa các mô-đun lõi CommonJS
│   ├── parser.js         # Trích xuất và chuẩn hóa URL Douyin
│   ├── resolver.js       # Phân giải chuyển hướng (redirect) và lấy Video ID
│   ├── extractor.js      # Fetch HTML, trích xuất dữ liệu video gốc
│   ├── downloader.js     # Tải stream video từ CDN
│   └── errors.js         # Các định nghĩa lỗi tùy chỉnh
├── public/               # Thư mục chứa giao diện Web GUI
│   ├── index.html        # Trang giao diện chính (HTML5)
│   ├── style.css         # Thiết kế CSS Glassmorphism hiện đại
│   └── app.js            # Logic gửi yêu cầu đến API & SSE Progress
├── downloads/            # Thư mục chứa các video tải về
└── dist/                 # Thư mục chứa file DouyinDownloader.exe sau khi build
```

---

## Giấy phép

Mã nguồn mở dưới giấy phép MIT. Tự do sử dụng và phân phối.
