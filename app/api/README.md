# App Tier

Express API dùng MySQL. Xem [hướng dẫn cài đặt](../README.md) để khởi tạo database.

Mở terminal trong thư mục `app-tier`:

```bash
npm install
cp .env.example .env
```

Chỉ sao chép `.env.example` ở lần cài đặt đầu tiên. Điền thông tin MySQL vào `.env`,
sau đó chạy:

```bash
npm start
```

Dùng `npm run dev` để tự khởi động lại khi sửa mã. Chạy test bằng `npm test`.
Backend tự đọc `.env` trong `app-tier` bằng Node.js, không cần cài thêm thư viện.

API mặc định ở `http://127.0.0.1:4000/api`. Backend cũng phục vụ frontend
ở cùng cổng khi đã chạy `npm run build` trong thư mục `web-tier`.

