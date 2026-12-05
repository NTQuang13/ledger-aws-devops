# Web Tier

React frontend. Mở terminal trong thư mục `web-tier`:

```bash
npm install
npm start
```

Frontend mở ở `http://localhost:3000` và proxy `/api` tới `http://127.0.0.1:4000`.
Giữ backend chạy bằng `npm start` trong thư mục `app-tier` ở terminal khác.

Build bằng `npm run build`; kiểm thử bằng `npm test -- --watchAll=false --runInBand`.
Xem [hướng dẫn dự án](../README.md) để cấu hình MySQL và chạy bản build bằng Node.js.

