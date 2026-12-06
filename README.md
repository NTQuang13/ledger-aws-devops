# Triển khai Ledger trên AWS EC2

Terraform tạo ba EC2 Ubuntu 24.04 trong cùng một public subnet. Hướng dẫn này dùng Ansible để triển khai ứng dụng Ledger trên EC2 App.

Bắt đầu ở thư mục gốc của repo. Chạy các lệnh Terraform trong `terraform/`.

## 1. Chuẩn bị

Cài Git, Terraform, AWS CLI, Ansible, OpenSSH và `curl` trên máy của bạn. Cấu hình AWS CLI và kiểm tra tài khoản đang dùng.

```sh
aws sts get-caller-identity
```

Nếu chưa có khóa riêng cho dự án, tạo cặp khóa RSA và nạp khóa riêng vào SSH agent.

```sh
mkdir -p ~/.ssh
ssh-keygen -t rsa -b 4096 -f ~/.ssh/ledger-devops
```

```sh
eval "$(ssh-agent -s)"
ssh-add ~/.ssh/ledger-devops
```

Terraform dùng khóa công khai `~/.ssh/ledger-devops.pub`. Nếu dùng tên khóa khác, sửa `ssh_public_key_path` và đường dẫn khóa trong lệnh `ssh-add`.

## 2. Tạo hạ tầng bằng Terraform

Vào thư mục Terraform.

```sh
cd terraform
```

Nếu chưa có `terraform.tfvars`, tạo file từ mẫu. Sau đó lấy IPv4 công khai của máy bạn.

```sh
cp terraform.tfvars.example terraform.tfvars
```

```sh
curl -4fsS https://checkip.amazonaws.com
```

Sửa `terraform.tfvars`.

| Biến | Giá trị |
| --- | --- |
| `aws_region` | AWS Region muốn triển khai, mặc định `ap-southeast-1` |
| `app_allowed_cidr` | IPv4 công khai của máy bạn kèm `/32`. Security Group dùng địa chỉ này cho SSH vào cả ba EC2 và truy cập App qua cổng 8080 |
| `ssh_public_key_path` | Đường dẫn đến khóa công khai |

Tạo và xem plan trước khi áp dụng. Nếu plan yêu cầu thay thế EC2 hiện có, sao lưu dữ liệu cần giữ trên các máy đó trước khi chạy `apply`.

```sh
terraform init
terraform validate
terraform plan -out=tfplan
```

```sh
terraform apply tfplan
```

Lấy ID, IP của ba EC2 và URL của App để dùng ở các bước sau.

```sh
terraform output -json instance_ids
terraform output -json public_ips
terraform output -raw app_url
```

Trong AWS Console, vào **EC2 → Instances** ở đúng Region. Đối chiếu ID từ Terraform và kiểm tra cả ba máy ở trạng thái **Running**, vượt qua **Status checks**, có IPv4 công khai và cùng **Subnet ID**.

## 3. Triển khai App bằng Ansible

Quay về thư mục gốc của repo.

```sh
cd ..
```

Nếu chưa có inventory, tạo `hosts.ini` từ [file mẫu](ansible/inventory/hosts.ini.example).

```sh
cp ansible/inventory/hosts.ini.example ansible/inventory/hosts.ini
```

Cập nhật `hosts.ini` cho máy `app-ec2` trong nhóm `[app]`.

| Trường | Giá trị |
| --- | --- |
| `ansible_host` | IPv4 công khai của `app` trong `public_ips`, dùng để SSH từ máy bạn |
| `ansible_user` | `ubuntu` |

Kiểm tra SSH bằng lệnh `ping` của Ansible. Lần đầu kết nối, SSH có thể yêu cầu xác nhận host key. Nếu kết nối báo timeout, kiểm tra IP trong inventory và IPv4 đã điền vào `app_allowed_cidr`.

```sh
ansible app -i ansible/inventory/hosts.ini -m ping
```

Playbook triển khai phiên bản ứng dụng tại commit `HEAD` của repo trên máy bạn. Commit phần mã nguồn muốn triển khai trước khi chạy. Nếu App EC2 đang có một bộ Docker Compose cũ chiếm cổng 8080, dừng bộ đó trước và giữ lại volume MySQL nếu cần dữ liệu.

```sh
ansible-playbook -i ansible/inventory/hosts.ini --limit app ansible/site.yml
```

Trong `PLAY RECAP`, máy `app-ec2` phải báo `failed=0` và `unreachable=0`. Chạy lại cùng lệnh khi có commit mới cần triển khai.

## 4. Kiểm tra App

Thay URL mẫu bằng giá trị `app_url` lấy ở bước 2.

```sh
APP_URL=http://APP_PUBLIC_IP:8080
curl -fsS --max-time 10 "$APP_URL/api/readyz"
printf '\nMở Ledger tại %s\n' "$APP_URL"
```

Endpoint phải trả HTTP 200. Mở URL được in ra, thử tạo một giao dịch và tải lại trang để kiểm tra dữ liệu đã được lưu.

## 5. Xóa hạ tầng

Sao lưu dữ liệu cần giữ trước khi xóa hạ tầng. Giữ Terraform state để Terraform theo dõi tài nguyên đã tạo, rồi xem danh sách tài nguyên trước khi xác nhận.

```sh
cd terraform
terraform destroy
```
