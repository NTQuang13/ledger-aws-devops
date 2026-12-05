# Chạy Ledger bằng Docker Compose

Ledger là ứng dụng quản lý giao dịch chạy với React, Express và MySQL. Docker Compose khởi động cả ba thành phần.

## 1. Chuẩn bị

Bật Docker Desktop hoặc Docker Engine có Docker Compose. Mở terminal tại thư mục gốc của repo, nơi có [`compose.yaml`](compose.yaml). Kiểm tra Docker đã sẵn sàng:

```sh
docker info
docker compose version
```

## 2. Cấu hình `.env`

Nếu thư mục gốc chưa có `.env`, tạo file từ mẫu:

```sh
cp .env.example .env
```

Mở `.env` và đặt hai mật khẩu khác nhau cho `DB_PWD` và `MYSQL_ROOT_PASSWORD`. Giữ các giá trị còn lại trong [file mẫu](.env.example) nếu muốn chạy tại `127.0.0.1:8080`. Git bỏ qua file `.env`.

## 3. Khởi động và kiểm tra

```sh
docker compose up --build -d --wait
docker compose ps
```

Mở [http://127.0.0.1:8080](http://127.0.0.1:8080), vào **Transactions** và thử thêm một giao dịch. Compose tự tạo bảng `transactions` khi khởi tạo volume MySQL lần đầu.

Để kiểm tra API kết nối được với MySQL, chạy lệnh sau. Kết quả mong đợi là `{"status":"ready"}`.

```sh
curl -fsS http://127.0.0.1:8080/api/readyz
```

## 4. Dừng ứng dụng

```sh
docker compose down
```

Lệnh này giữ dữ liệu MySQL trong volume. Để chạy lại, dùng `docker compose up -d --wait`. Nếu vừa sửa mã nguồn hoặc cấu hình Nginx, thêm `--build`.

## Xử lý lỗi thường gặp

- **Docker báo không kết nối được daemon.** Bật Docker, kiểm tra lại bằng `docker info`, rồi chạy lại lệnh khởi động.
- **Cổng `8080` đang được dùng.** Đổi `WEB_PORT` trong `.env`, chạy lại Compose và mở ứng dụng qua cổng mới.
- **API hoặc MySQL chưa sẵn sàng.** Xem trạng thái bằng `docker compose ps -a` và xem log bằng `docker compose logs --tail=100 api db`. Nếu đã có volume MySQL, việc sửa mật khẩu trong `.env` không tự cập nhật mật khẩu của tài khoản trong database.
- **Nginx trả `502` sau khi tạo lại riêng container API.** Khi `api` đã `healthy`, chạy `docker compose restart web` để Nginx phân giải lại địa chỉ API.
