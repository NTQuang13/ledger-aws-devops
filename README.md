# Triển khai hạ tầng Ledger trên AWS

Terraform tạo một VPC với một public subnet cho ba EC2 Ubuntu 24.04 gồm App, Jenkins và Monitoring. Cả ba máy có IPv4 công khai và truy cập Internet qua Internet Gateway. Security Group chỉ cho phép SSH từ IPv4 khai báo trong `app_allowed_cidr`.

Cấu hình hạ tầng nằm trong `terraform/`. Bước cài dịch vụ và triển khai ứng dụng thực hiện sau khi kiểm tra EC2.

## 1. Chuẩn bị

Cài Terraform, AWS CLI, OpenSSH và `jq`. Cấu hình thông tin đăng nhập AWS rồi kiểm tra tài khoản đang dùng.

```sh
aws sts get-caller-identity
```

Tạo cặp khóa SSH RSA 4096 bit nếu chưa có khóa riêng cho dự án.

```sh
mkdir -p ~/.ssh
ssh-keygen -t rsa -b 4096 -f ~/.ssh/ledger-devops
```

Terraform đọc khóa công khai `~/.ssh/ledger-devops.pub`. Giữ khóa riêng `~/.ssh/ledger-devops` trên máy của bạn.

Nếu tên `ledger-devops` đã được dùng cho một khóa khác, chọn tên mới trong lệnh `ssh-keygen` rồi cập nhật `ssh_public_key_path` và đường dẫn trong lệnh `ssh-add` bên dưới.

## 2. Cấu hình Terraform

Từ thư mục gốc, vào `terraform/`.

```sh
cd terraform
```

Nếu chưa có `terraform.tfvars`, tạo file từ mẫu.

```sh
cp terraform.tfvars.example terraform.tfvars
```

Lấy IPv4 công khai của máy sẽ kết nối tới EC2.

```sh
curl -4fsS https://checkip.amazonaws.com
```

Sửa các giá trị trong `terraform.tfvars`.

| Biến | Giá trị |
| --- | --- |
| `aws_region` | Region triển khai, ví dụ `ap-southeast-1` |
| `app_allowed_cidr` | IPv4 vừa lấy kèm `/32`. Địa chỉ này được phép SSH vào cả ba EC2 qua cổng 22 và truy cập web App qua cổng 8080 |
| `ssh_public_key_path` | Đường dẫn khóa công khai, mặc định là `~/.ssh/ledger-devops.pub` |

## 3. Tạo hạ tầng

Chạy từ thư mục `terraform/`.

```sh
terraform init
terraform validate
terraform plan -out=tfplan
```

Đọc plan trước khi áp dụng. Nếu Jenkins và Monitoring đã được tạo trong private subnet, Terraform sẽ tạo lại hai máy để chuyển subnet. Sao lưu dữ liệu trên các máy mà plan đánh dấu `must be replaced`.

```sh
terraform apply tfplan
```

## 4. Kiểm tra EC2

Lấy ID và IP của các máy.

```sh
terraform output -json instance_ids
terraform output -json public_ips
terraform output -json private_ips
```

Trong AWS Console, chọn đúng region rồi vào **EC2 → Instances**. Đối chiếu ID của App, Jenkins và Monitoring. Cả ba máy phải ở trạng thái **Running**, vượt qua các **Status checks**, có IPv4 công khai và cùng **Subnet ID**.

Từ máy của bạn, nạp khóa riêng vào SSH agent rồi kiểm tra cả ba kết nối. Nếu dùng tên khóa khác, thay đường dẫn trong lệnh `ssh-add`.

```sh
PUBLIC_IPS=$(terraform output -json public_ips)
APP_IP=$(printf '%s\n' "$PUBLIC_IPS" | jq -r '.app')
JENKINS_IP=$(printf '%s\n' "$PUBLIC_IPS" | jq -r '.jenkins')
MONITORING_IP=$(printf '%s\n' "$PUBLIC_IPS" | jq -r '.monitoring')

eval "$(ssh-agent -s)"
ssh-add ~/.ssh/ledger-devops

ssh "ubuntu@$APP_IP" hostname
ssh "ubuntu@$JENKINS_IP" hostname
ssh "ubuntu@$MONITORING_IP" hostname
```

Mỗi lệnh phải trả về hostname của máy tương ứng. Nếu SSH bị timeout, kiểm tra lại IP công khai hiện tại và cập nhật `app_allowed_cidr` nếu IP đã đổi.

## 5. Xóa hạ tầng

Giữ file `terraform.tfstate` để Terraform theo dõi tài nguyên đã tạo. Khi dùng xong, chạy từ thư mục `terraform/` và xem danh sách tài nguyên trước khi xác nhận xóa.

```sh
terraform destroy
```
