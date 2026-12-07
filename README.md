# Triển khai Ledger trên AWS EC2

Terraform tạo ba EC2 Ubuntu 24.04 trong cùng một public subnet. Playbook Ansible cấu hình cả ba máy và triển khai Ledger trên EC2 App.

Bắt đầu ở thư mục gốc của repo. Chạy các lệnh Terraform trong `terraform/`.

## 1. Chuẩn bị

Cài Git, Terraform, AWS CLI, Ansible, OpenSSH, `openssl`, `curl` và `jq` trên máy của bạn. Cấu hình AWS CLI và kiểm tra tài khoản đang dùng.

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

| Biến                  | Giá trị                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `aws_region`          | AWS Region muốn triển khai, mặc định `ap-southeast-1`                                                                     |
| `app_allowed_cidr`    | IPv4 công khai của máy bạn kèm `/32`. Security Group dùng địa chỉ này cho SSH vào cả ba EC2 và truy cập App qua cổng 8080 |
| `ssh_public_key_path` | Đường dẫn đến khóa công khai                                                                                              |

Để bật webhook, lấy danh sách IPv4 hiện tại của dịch vụ gửi webhook GitHub. Chạy lại lệnh này trước khi lập plan nếu GitHub thay đổi dải IP. [GitHub Meta API](https://docs.github.com/en/rest/meta/meta#get-github-meta-information)

```sh
webhook_config=$(curl -fsS https://api.github.com/meta | jq -ce \
  '{github_webhook_ipv4_cidrs: [.hooks[] | select(contains(":") | not)]} | select(.github_webhook_ipv4_cidrs | length > 0)') &&
  printf '%s\n' "$webhook_config" > github-webhook.auto.tfvars.json
```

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
terraform output -json private_ips
terraform output -raw app_url
```

Trong AWS Console, vào **EC2 → Instances** ở đúng Region. Đối chiếu ID từ Terraform và kiểm tra cả ba máy ở trạng thái **Running**, vượt qua **Status checks**, có IPv4 công khai và cùng **Subnet ID**.

## 3. Chạy Ansible trên ba EC2

Quay về thư mục gốc của repo.

```sh
cd ..
```

Nếu chưa có inventory, tạo `hosts.ini` từ [file mẫu](ansible/inventory/hosts.ini.example).

```sh
cp ansible/inventory/hosts.ini.example ansible/inventory/hosts.ini
```

Cập nhật `hosts.ini` cho cả ba EC2 từ kết quả Terraform ở bước 2.

| Trường         | Giá trị                                                                                                                                       |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `ansible_host` | IPv4 công khai tương ứng với từng máy trong `public_ips`, dùng để SSH từ máy bạn                                                              |
| `private_ip`   | IPv4 riêng tương ứng trong `private_ips`. Máy Monitoring dùng các IP này để thu thập metrics và Nginx lắng nghe trên IP riêng của máy Jenkins |
| `ansible_user` | `ubuntu`                                                                                                                                      |

Kiểm tra SSH cả ba EC2 bằng lệnh `ping` của Ansible. Tùy chọn `accept-new` tự lưu host key vào `known_hosts` ở lần kết nối đầu tiên. Hãy đối chiếu IP trong inventory với Terraform trước khi chạy.

```sh
ansible all -i ansible/inventory/hosts.ini -m ping \
  --ssh-common-args='-o StrictHostKeyChecking=accept-new'
```

Nếu host key đã lưu thay đổi, SSH sẽ từ chối kết nối. Kiểm tra EC2 và đối chiếu fingerprint mới trước khi cập nhật `known_hosts`. Nếu kết nối báo timeout, kiểm tra IP trong inventory và IPv4 đã điền vào `app_allowed_cidr`.

Playbook cài Docker và Node Exporter trên cả ba EC2, triển khai Ledger trên App, cài Jenkins LTS trên máy Jenkins và khởi động stack trên máy Monitoring.

Ledger được triển khai từ commit `HEAD` của repo trên máy bạn. Commit phần mã nguồn muốn triển khai trước khi chạy. Nếu App EC2 đang có một bộ Docker Compose cũ chiếm cổng 8080, dừng bộ đó trước và giữ lại volume MySQL nếu cần dữ liệu.

```sh
ansible-playbook -i ansible/inventory/hosts.ini ansible/site.yml
```

Trong `PLAY RECAP`, cả ba máy phải báo `failed=0` và `unreachable=0`.

## 4. Kiểm tra App

Thay URL mẫu bằng giá trị `app_url` lấy ở bước 2.

```sh
APP_URL=http://APP_PUBLIC_IP:8080
curl -fsS --max-time 10 "$APP_URL/api/readyz"
printf '\nMở Ledger tại %s\n' "$APP_URL"
```

Endpoint phải trả HTTP 200. Mở URL được in ra, thử tạo một giao dịch và tải lại trang để kiểm tra dữ liệu đã được lưu.

## 5. Thiết lập Jenkins và GitHub webhook

### Mở Jenkins và cài plugin

Điền IP từ kết quả Terraform. Lấy mật khẩu khởi tạo và mở SSH tunnel. Giữ terminal chạy lệnh `ssh -N` rồi vào `http://localhost:8081` trên trình duyệt.

```sh
JENKINS_PUBLIC_IP=JENKINS_PUBLIC_IP_HERE
APP_PUBLIC_IP=APP_PUBLIC_IP_HERE
APP_PRIVATE_IP=APP_PRIVATE_IP_HERE

ssh -i ~/.ssh/ledger-devops "ubuntu@$JENKINS_PUBLIC_IP" \
  'sudo cat /var/lib/jenkins/secrets/initialAdminPassword'

ssh -i ~/.ssh/ledger-devops -N -L 8081:127.0.0.1:8080 "ubuntu@$JENKINS_PUBLIC_IP"
```

Hoàn tất thiết lập Jenkins và tạo tài khoản admin. Trong **Manage Jenkins → Plugins**, kiểm tra đã cài **Git**, **Pipeline**, **Docker Pipeline**, **GitHub** (ID `github`) và **SSH Agent**. Giữ ít nhất một executor trên nút **Built-In Node** để chạy job Ledger. [Jenkins GitHub plugin](https://plugins.jenkins.io/github/)

### Chuẩn bị Docker Hub và SSH

Trong Docker Hub, tạo hai repository public `ledger-api` và `ledger-web` trong cùng một namespace. Tạo access token có quyền ghi vào hai repository. EC2 App sẽ pull hai image này theo tag của commit.

Mở terminal khác, đặt lại ba biến IP ở trên, rồi tạo khóa riêng cho Jenkins. Thêm khóa công khai vào EC2 App bằng khóa quản trị hiện có.

```sh
ssh-keygen -t rsa -b 4096 -f ~/.ssh/ledger-jenkins-deploy
ssh-copy-id -f -i ~/.ssh/ledger-jenkins-deploy.pub \
  -o IdentityFile="$HOME/.ssh/ledger-devops" "ubuntu@$APP_PUBLIC_IP"
```

Tùy chọn `-f` bỏ qua bước lọc khóa đã cài, vì kết nối bằng khóa quản trị có thể khiến `ssh-copy-id` bỏ qua khóa deploy. Chạy lệnh thêm khóa một lần, rồi kiểm tra khóa deploy đăng nhập được và trả về `ubuntu`.

```sh
ssh -o IdentitiesOnly=yes -i ~/.ssh/ledger-jenkins-deploy \
  "ubuntu@$APP_PUBLIC_IP" 'whoami'
```

Đọc host key qua kết nối SSH quản trị vào App và lưu khóa đó cho Jenkins theo IP riêng của App. Lặp lại bước này nếu bạn dựng lại EC2 App.

```sh
APP_HOST_KEY=$(ssh -i ~/.ssh/ledger-devops "ubuntu@$APP_PUBLIC_IP" \
  'cut -d " " -f 1,2 /etc/ssh/ssh_host_ed25519_key.pub') &&
  printf '%s %s\n' "$APP_PRIVATE_IP" "$APP_HOST_KEY" |
  ssh -i ~/.ssh/ledger-devops "ubuntu@$JENKINS_PUBLIC_IP" \
    'sudo install -d -m 0700 -o jenkins -g jenkins /var/lib/jenkins/.ssh &&
     sudo -u jenkins tee /var/lib/jenkins/.ssh/ledger-app-known-hosts >/dev/null &&
     sudo chmod 0600 /var/lib/jenkins/.ssh/ledger-app-known-hosts'
```

Trong **Manage Jenkins → Credentials**, tạo các credential sau. Dùng `openssl rand -hex 32` để tạo webhook secret.

| ID                      | Kind                          | Giá trị                                                                              |
| ----------------------- | ----------------------------- | ------------------------------------------------------------------------------------ |
| `dockerhub-creds`       | Username with password        | Tên đăng nhập Docker Hub và access token                                             |
| `app-server-ssh`        | SSH Username with private key | Username `ubuntu`, nội dung `~/.ssh/ledger-jenkins-deploy` và passphrase nếu có      |
| `github-checkout`       | Username with password        | Chỉ cần cho repo private dùng HTTPS. Nhập GitHub username và token có quyền đọc repo |
| `github-webhook-secret` | Secret text                   | Chuỗi vừa tạo bằng `openssl`                                                         |

Trong **Manage Jenkins → System**, thêm hai biến ở **Global properties → Environment variables**.

| Biến                  | Giá trị                                  |
| --------------------- | ---------------------------------------- |
| `DOCKERHUB_NAMESPACE` | Namespace chứa hai repository Docker Hub |
| `APP_PRIVATE_IP`      | IPv4 riêng của EC2 App                   |

### Tạo job và webhook

1. Push commit có `Jenkinsfile` lên nhánh `main`. Trong Jenkins, chọn **New Item → Pipeline** và đặt tên `ledger`.
2. Bật **GitHub hook trigger for GITScm polling**. Chọn **Pipeline script from SCM → Git**. Điền URL HTTPS của repo, chọn `github-checkout` nếu repo private, đặt **Branch Specifier** là `*/main` và **Script Path** là `Jenkinsfile`. Lưu job.
3. Trong **Manage Jenkins → System → GitHub**, mở **Advanced**, chọn **Add shared secret** và chọn credential `github-webhook-secret`. Chọn thuật toán SHA-256 nếu Jenkins hiển thị lựa chọn. [Cấu hình shared secret của Jenkins GitHub plugin](https://github.com/jenkinsci/github-plugin/blob/master/src/main/resources/org/jenkinsci/plugins/github/config/GitHubPluginConfig/config.groovy)
4. Trong GitHub, vào **Settings → Webhooks → Add webhook**. Điền **Payload URL** là `http://JENKINS_PUBLIC_IP:8080/github-webhook/`, **Content type** là `application/json` và **Secret** là cùng chuỗi đã lưu trong Jenkins. Chọn **Just the push event** và bật **Active**. Nginx chỉ chuyển tiếp yêu cầu `POST` tới đường dẫn webhook. Security Group chỉ cho phép IPv4 webhook của GitHub vào cổng này. URL lab dùng HTTP. Khi có tên miền và chứng chỉ, GitHub khuyến nghị HTTPS. [Tạo webhook trên GitHub](https://docs.github.com/en/webhooks/using-webhooks/creating-webhooks) · [Khuyến nghị bảo mật webhook](https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks)
5. Chọn **Build Now** một lần. Trong **Console Output**, kiểm tra Jenkins checkout, build web, chạy test API/web, push hai image theo tag commit, deploy và nhận HTTP 200 từ `/api/readyz`. Pipeline dùng lại `/opt/ledger-app/.env` và volume MySQL của Compose project `ledger-app` do Ansible tạo.
6. Sau khi build thủ công thành công, kiểm tra webhook theo hướng dẫn dưới đây.

App dùng chung một file `compose.yaml`. Khi chạy Ansible, Docker Compose build mã nguồn với tag mặc định `ledger-web:local` và `ledger-api:local`. Khi Jenkins deploy, stage **Deploy and verify** trong `Jenkinsfile` chạy các lệnh qua SSH: gửi cấu hình sang EC2 App, đặt `LEDGER_WEB_IMAGE` và `LEDGER_API_IMAGE` theo SHA commit, pull hai image từ Docker Hub rồi chạy với `--no-build` và kiểm tra readiness. EC2 dùng image đã được Jenkins kiểm thử; volume MySQL vẫn được giữ lại.

### Kiểm tra push tự động kích hoạt Jenkins

Chạy trong thư mục gốc của repo trên máy bạn. Kiểm tra đang ở nhánh `main` bằng `git branch --show-current`. Nếu có thay đổi muốn phát hành, commit các file đó trước. Có thể dùng chính thay đổi README để thử webhook.

```sh
git branch --show-current
git status
git add README.md
git commit -m "document GitHub webhook verification"
git push origin main
git rev-parse HEAD
```

Nếu repo đã sạch và chỉ muốn thử webhook, chạy một lần để tạo commit rỗng và push lên `main`.

```sh
git commit --allow-empty -m "ci: verify GitHub webhook trigger"
git push origin main
git rev-parse HEAD
```

Lưu SHA từ `git rev-parse HEAD` để đối chiếu với Jenkins. Sau khi push, kiểm tra lần lượt.

1. Trên GitHub, mở repo → **Settings → Webhooks**, chọn webhook Jenkins rồi mở **Recent deliveries**. Chọn delivery mới nhất có header `X-GitHub-Event: push`. Trong payload, kiểm tra `ref` là `refs/heads/main` và `after` trùng SHA vừa push. Trong **Response**, mã HTTP phải thuộc nhóm `2xx`, ví dụ `200`. [Xem webhook deliveries trên GitHub](https://docs.github.com/en/webhooks/testing-and-troubleshooting-webhooks/viewing-webhook-deliveries)
2. Mở job `ledger` trong Jenkins và chờ build mới xuất hiện tự động. Xem **Console Output**, kiểm tra nguyên nhân kích hoạt liên quan đến GitHub push và dòng `Checking out Revision` trùng SHA vừa push.
3. Chờ pipeline kết thúc với `Finished: SUCCESS`. Kiểm tra stage **Deploy and verify** trả `{"status":"ready"}`. Trên Docker Hub, cả `ledger-api` và `ledger-web` phải có tag trùng SHA commit.
4. Mở Ledger và kiểm tra readiness từ máy bạn. Thay IP mẫu bằng IP public của App.

```sh
APP_URL=http://APP_PUBLIC_IP:8080
curl -fsS --max-time 10 "$APP_URL/api/readyz"
```

Nếu delivery timeout, kiểm tra **Payload URL** dùng IP public hiện tại của Jenkins, Nginx đang chạy và Terraform đã áp dụng dải IP webhook GitHub cho cổng `8080`. Nếu trả lỗi chữ ký, kiểm tra webhook secret trong GitHub trùng với credential đã chọn ở Jenkins.

Nếu delivery trả `2xx` nhưng chưa có build, kiểm tra job đã bật **GitHub hook trigger for GITScm polling**, URL repository đúng và **Branch Specifier** là `*/main`. Nếu build nằm trong hàng đợi, kiểm tra nút **Built-In Node** đang online và có executor rảnh.

Sau khi kiểm tra đạt, mỗi lần phát hành hãy commit mã nguồn và push lên `main`. Jenkins sẽ build, test, push image và deploy. Playbook Ansible dùng để cài đặt và cấu hình server. Chạy lại toàn bộ playbook sẽ đồng thời triển khai Ledger từ commit `HEAD` trên máy bạn theo bước 3, vì vậy cần chọn đúng commit khi chạy lại.

## 6. Xóa hạ tầng

Sao lưu dữ liệu cần giữ trước khi xóa hạ tầng. Giữ Terraform state để Terraform theo dõi tài nguyên đã tạo, rồi xem danh sách tài nguyên trước khi xác nhận.

```sh
cd terraform
terraform destroy
```
