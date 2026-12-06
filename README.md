# Triển khai hạ tầng Ledger bằng Terraform

Terraform tạo ba EC2 trên AWS cho App, Jenkins và Monitoring.

## Cấu hình

Cài Terraform và đăng nhập AWS CLI. Từ thư mục gốc của repo, vào thư mục cấu hình.

```sh
cd terraform
```

Chỉ chạy lệnh sau nếu chưa có `terraform.tfvars`.

```sh
cp terraform.tfvars.example terraform.tfvars
```

Lấy IPv4 công khai của máy bạn.

```sh
curl -4fsS https://checkip.amazonaws.com
```

Trong `terraform.tfvars`, chọn `aws_region` và đặt `app_allowed_cidr` bằng IPv4 vừa lấy kèm `/32`.

## Triển khai

Chạy trong thư mục `terraform/`.

```sh
terraform init
terraform validate
terraform plan -out=tfplan
```

Xem các thay đổi trong plan, sau đó triển khai và xem ID của ba EC2.

```sh
terraform apply tfplan
terraform output -json instance_ids
```

## Kiểm tra EC2

Trong AWS Console, chọn region khớp với `aws_region` trong `terraform.tfvars`.

1. Vào **EC2 → Instances**, đối chiếu ba máy App, Jenkins và Monitoring với ID từ `terraform output -json instance_ids`. Cả ba phải ở trạng thái **Running** và vượt qua các **Status checks**. Nếu thấy **Initializing**, đợi vài phút rồi kiểm tra lại. [Kiểm tra trạng thái EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/viewing_status.html)
2. Trong danh sách EC2, chỉ App có **Public IPv4 address**. Cả ba máy đều có IP riêng. Chạy `terraform output -json private_ips` trong thư mục `terraform/` để đối chiếu.
3. Chọn từng EC2, mở **Connect → Session Manager → Connect** và chạy `hostname`. Nếu cả ba phiên đều mở được và trả về tên máy, kết nối quản trị đã hoạt động. [Kết nối EC2 qua Session Manager](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/connect-with-systems-manager-session-manager.html)

Trong phiên Session Manager trên Jenkins và Monitoring, chạy lệnh sau để kiểm tra đường ra Internet từ private subnet. Kết quả mong đợi là `Internet OK` trên cả hai máy.

```sh
curl -fsS --max-time 10 -o /dev/null https://github.com/ && echo "Internet OK"
```

## Xóa hạ tầng

Giữ file `terraform.tfstate` để Terraform quản lý tài nguyên đã tạo. Khi cần xóa hạ tầng, chạy trong thư mục `terraform/`, xem danh sách tài nguyên sẽ bị xóa rồi xác nhận.

```sh
terraform destroy
```
