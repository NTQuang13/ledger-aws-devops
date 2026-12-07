# Ledger — CI/CD trên AWS EC2

Ứng dụng ba tầng **React/Nginx → Express → MySQL**, triển khai bằng Docker trên ba EC2 Ubuntu:

| EC2 | Chức năng |
| --- | --- |
| App | Chạy Ledger, cAdvisor và Node Exporter |
| Jenkins | Build, test, push image và deploy |
| Monitoring | Prometheus, Grafana và Alertmanager gửi Email |

Terraform tạo hạ tầng; Ansible cấu hình server. Cả ba EC2 dùng public subnet. Chạy Terraform trong `terraform/`, các lệnh còn lại từ thư mục gốc repo trên máy bạn, trừ khi có ghi khác.

## 1. Chuẩn bị

Cài Git, OpenSSH, Python 3, `curl`, `jq`, `openssl`, [Terraform](https://developer.hashicorp.com/terraform/install), [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) và [Ansible](https://docs.ansible.com/projects/ansible/latest/installation_guide/intro_installation.html). Các lệnh dưới đây dùng Bash trên Linux/Ubuntu WSL2.

Cần tài khoản AWS có quyền tạo hạ tầng EC2/VPC và đọc public SSM parameter Ubuntu AMI, GitHub có quyền tạo webhook, Docker Hub và tài khoản SMTP.

Fork [repo gốc](https://github.com/NTQuang13/ledger-aws-devops), rồi clone bản fork của bạn. Thay `YOUR_GITHUB_USERNAME` bằng tên thật:

```sh
git clone https://github.com/YOUR_GITHUB_USERNAME/ledger-aws-devops.git
cd ledger-aws-devops
aws configure
aws sts get-caller-identity
```

Tạo khóa RSA nếu chưa có và nạp khóa vào SSH agent:

```sh
mkdir -p ~/.ssh
ssh-keygen -t rsa -b 4096 -f ~/.ssh/ledger-devops
eval "$(ssh-agent -s)"
ssh-add ~/.ssh/ledger-devops
```

## 2. Tạo hạ tầng

```sh
cd terraform
cp terraform.tfvars.example terraform.tfvars
curl -4fsS https://checkip.amazonaws.com
```

Sửa `terraform.tfvars`: chọn Region, điền IP public máy bạn kèm `/32` vào `app_allowed_cidr`, giữ đường dẫn public key `~/.ssh/ledger-devops.pub`.

Lấy dải IPv4 webhook từ [GitHub Meta API](https://docs.github.com/en/rest/meta/meta#get-github-meta-information):

```sh
webhook_config=$(curl -fsS https://api.github.com/meta | jq -ce \
  '{github_webhook_ipv4_cidrs: [.hooks[] | select(contains(":") | not)]} | select(.github_webhook_ipv4_cidrs | length > 0)') &&
  printf '%s\n' "$webhook_config" > github-webhook.auto.tfvars.json

terraform init
terraform validate
terraform plan -out=tfplan
terraform apply tfplan
```

Xem IP và lưu các biến dùng ở bước tiếp theo:

```sh
terraform output -json public_ips
terraform output -json private_ips

APP_PUBLIC_IP=$(terraform output -json public_ips | jq -r '.app')
JENKINS_PUBLIC_IP=$(terraform output -json public_ips | jq -r '.jenkins')
MONITORING_PUBLIC_IP=$(terraform output -json public_ips | jq -r '.monitoring')
APP_PRIVATE_IP=$(terraform output -json private_ips | jq -r '.app')
APP_URL=$(terraform output -raw app_url)
cd ..
```

Trong AWS Console, chọn đúng Region và kiểm tra ba EC2 **Running**, vượt qua **Status checks**, có public IP. Khi mở terminal mới, đặt lại các biến IP ở trên bằng giá trị thật.

## 3. Cấu hình Ansible và Email

Tạo inventory lần đầu:

```sh
cp ansible/inventory/hosts.ini.example ansible/inventory/hosts.ini
```

Sửa từng host trong `hosts.ini`: `ansible_host` là public IP, `private_ip` là private IP tương ứng từ Terraform. Giữ `ansible_user=ubuntu`. Điền IP thật, không điền tên biến shell.

Để bật Email, tạo file SMTP:

```sh
cp monitoring/email.yml.example monitoring/email.yml
chmod 600 monitoring/email.yml
```

Sửa `monitoring/email.yml`, ví dụ dùng Gmail:

```yaml
monitoring_email_enabled: true
monitoring_smtp_smarthost: smtp.gmail.com:587
monitoring_smtp_from: your-account@gmail.com
monitoring_smtp_username: your-account@gmail.com
monitoring_smtp_password: "YOUR_APP_PASSWORD"
monitoring_email_to: recipient@example.com
```

Với Gmail, bật xác minh hai bước rồi tạo [App Password](https://myaccount.google.com/apppasswords); xem [hướng dẫn Google](https://support.google.com/accounts/answer/185833). Dùng mật khẩu vừa tạo cho `monitoring_smtp_password`. File thật được Git bỏ qua. Nếu chưa cần Email, có thể chưa tạo file này.

Kiểm tra kết nối cả ba EC2, sau đó chạy toàn bộ playbook:

```sh
ansible all -i ansible/inventory/hosts.ini --private-key ~/.ssh/ledger-devops \
  -m ping --ssh-common-args='-o StrictHostKeyChecking=accept-new'

ansible-playbook -i ansible/inventory/hosts.ini --private-key ~/.ssh/ledger-devops ansible/site.yml
```

Cả ba host cần có `failed=0`, `unreachable=0`. Playbook cài Docker, Node Exporter, Jenkins, triển khai App, cAdvisor và stack Monitoring. App được triển khai từ commit `HEAD` trên máy bạn; sửa App thì cần commit trước khi chạy playbook.

## 4. Kiểm tra App

Chạy trên máy cá nhân:

```sh
curl -fsS --max-time 10 "$APP_URL/api/readyz"
curl -I --max-time 10 "$APP_URL/metrics"
```

Readiness phải trả `{"status":"ready"}`; `/metrics` phải trả HTTP 200 và `Content-Type: text/plain...`. Mở `$APP_URL` trên trình duyệt, thử tạo giao dịch và tải lại trang.

SSH vào Monitoring khi cần kiểm tra kết nối nội bộ:

```sh
ssh -i ~/.ssh/ledger-devops "ubuntu@$MONITORING_PUBLIC_IP"
```

**Trong EC2 Monitoring**, thay IP mẫu rồi chạy:

```sh
APP_PRIVATE_IP=APP_PRIVATE_IP_HERE
curl -I --max-time 10 "http://$APP_PRIVATE_IP:8080/metrics"
curl -fsS --max-time 10 "http://$APP_PRIVATE_IP:8082/healthz"
exit
```

cAdvisor phải trả `ok`. Dùng `exit` để về máy cá nhân trước các bước tiếp theo.

## 5. Thiết lập Jenkins

### Mở Jenkins

Lấy mật khẩu ban đầu rồi mở tunnel trên máy cá nhân:

```sh
ssh -i ~/.ssh/ledger-devops "ubuntu@$JENKINS_PUBLIC_IP" \
  'sudo cat /var/lib/jenkins/secrets/initialAdminPassword'

ssh -i ~/.ssh/ledger-devops -N -L 8081:127.0.0.1:8080 "ubuntu@$JENKINS_PUBLIC_IP"
```

Giữ terminal tunnel chạy, mở `http://localhost:8081`, hoàn tất thiết lập và tạo admin. `ssh -N` đứng chờ là bình thường. Các lệnh tiếp theo chạy ở terminal khác; đặt lại các biến IP và nạp khóa SSH nếu cần.

Cài plugin **Git**, **Pipeline**, **Docker Pipeline** (`docker-workflow`), **GitHub** (`github`) và **SSH Agent**. Restart nếu được yêu cầu. Giữ ít nhất một executor trên **Built-In Node**.

### Chuẩn bị Docker Hub và khóa deploy

Tạo hai repository Docker Hub **public**: `ledger-api`, `ledger-web`, cùng một namespace. Ví dụ `mydockeruser/ledger-api` thì namespace là `mydockeruser`. Tạo access token có quyền ghi.

Trên máy cá nhân, tạo khóa riêng cho Jenkins và cài public key lên App:

```sh
ssh-keygen -t rsa -b 4096 -f ~/.ssh/ledger-jenkins-deploy
ssh-copy-id -f -i ~/.ssh/ledger-jenkins-deploy.pub \
  -o IdentitiesOnly=yes -o IdentityFile="$HOME/.ssh/ledger-devops" "ubuntu@$APP_PUBLIC_IP"

ssh -o IdentitiesOnly=yes -i ~/.ssh/ledger-jenkins-deploy "ubuntu@$APP_PUBLIC_IP" 'whoami'
```

Lệnh kiểm tra phải trả `ubuntu`. Lưu host key App cho Jenkins theo private IP:

```sh
APP_HOST_KEY=$(ssh -i ~/.ssh/ledger-devops "ubuntu@$APP_PUBLIC_IP" \
  'cut -d " " -f 1,2 /etc/ssh/ssh_host_ed25519_key.pub') &&
  printf '%s %s\n' "$APP_PRIVATE_IP" "$APP_HOST_KEY" |
  ssh -i ~/.ssh/ledger-devops "ubuntu@$JENKINS_PUBLIC_IP" \
    'sudo install -d -m 0700 -o jenkins -g jenkins /var/lib/jenkins/.ssh &&
     sudo -u jenkins tee /var/lib/jenkins/.ssh/ledger-app-known-hosts >/dev/null &&
     sudo chmod 0600 /var/lib/jenkins/.ssh/ledger-app-known-hosts'
```

### Credentials và Pipeline job

Trong **Manage Jenkins → Credentials → System → Global credentials**, tạo:

| ID | Kind | Giá trị |
| --- | --- | --- |
| `dockerhub-creds` | Username with password | Username Docker Hub và access token |
| `app-server-ssh` | SSH Username with private key | Username `ubuntu`, nội dung `~/.ssh/ledger-jenkins-deploy`, passphrase nếu có |
| `github-checkout` | Username with password | Chỉ cần cho repo private: GitHub username và token có quyền đọc repo |
| `github-webhook-secret` | Secret text | Chuỗi tạo bằng `openssl rand -hex 32` |

Credential SSH dùng file private, **không dùng file `.pub`**. Giữ lại đúng chuỗi webhook secret để nhập trên GitHub.

Trong **Manage Jenkins → System → Global properties → Environment variables**, thêm:

| Name | Value |
| --- | --- |
| `DOCKERHUB_NAMESPACE` | Namespace Docker Hub của bạn |
| `APP_PRIVATE_IP` | Private IP của EC2 App |

Tạo **New Item → Pipeline**, tên `ledger`:

1. Bật **GitHub hook trigger for GITScm polling**.
2. Chọn **Pipeline script from SCM → Git**.
3. Repository URL: `https://github.com/YOUR_GITHUB_USERNAME/ledger-aws-devops.git`; chọn `github-checkout` nếu repo private.
4. Branch: `*/main`; Script Path: `Jenkinsfile`.
5. Lưu, chọn **Build Now**, chờ `Finished: SUCCESS`.

Pipeline checkout → build → test → build image → push Docker Hub → deploy và kiểm tra readiness. Hai image dùng tag SHA của commit và giữ lại volume MySQL.

## 6. GitHub webhook và phát hành

Trong **Manage Jenkins → System → GitHub → Advanced → Add shared secret**, chọn `github-webhook-secret`, lưu cấu hình.

Trên repo GitHub của bạn, vào **Settings → Webhooks → Add webhook**:

| Trường | Giá trị |
| --- | --- |
| Payload URL | `http://JENKINS_PUBLIC_IP_HERE:8080/github-webhook/` — thay bằng IP thật |
| Content type | `application/json` |
| Secret | Cùng chuỗi đã lưu trong Jenkins |
| Events / Active | **Just the push event**, bật **Active** |

Sau khi build thủ công thành công, thử webhook từ thư mục gốc repo:

```sh
git commit --allow-empty -m "ci: verify GitHub webhook"
git push origin main
git rev-parse HEAD
```

GitHub **Recent deliveries** phải trả `2xx` cho sự kiện `push`; Jenkins tự tạo build mới với SHA vừa push và kết thúc SUCCESS.

Khi phát hành mã mới, nhớ stage đủ file trước khi commit:

```sh
git add .gitignore README.md app ansible monitoring terraform compose.yaml Jenkinsfile
git diff --cached --stat
git commit -m "describe your change"
git push origin main
```

Jenkins chỉ build mã đã push. Nếu Git chưa có tên/email hoặc chưa đăng nhập để push HTTPS, cấu hình danh tính Git và [xác thực GitHub](https://docs.github.com/en/get-started/git-basics/caching-your-github-credentials-in-git) trước.

## 7. Monitoring và Email

Lấy mật khẩu Grafana rồi mở tunnel trên máy cá nhân:

```sh
ssh -i ~/.ssh/ledger-devops "ubuntu@$MONITORING_PUBLIC_IP" \
  'sudo sed -n "s/^GRAFANA_ADMIN_PASSWORD=//p" /opt/ledger-monitoring/.env'

ssh -i ~/.ssh/ledger-devops -N \
  -L 3000:127.0.0.1:3000 \
  -L 9090:127.0.0.1:9090 \
  -L 9093:127.0.0.1:9093 "ubuntu@$MONITORING_PUBLIC_IP"
```

Giữ tunnel chạy, truy cập:

| Dịch vụ | URL | Kiểm tra |
| --- | --- | --- |
| Grafana | `http://localhost:3000` | Đăng nhập `admin` và mật khẩu vừa lấy |
| Prometheus | `http://localhost:9090/targets` | `node` (3 EC2), `ledger-api`, `cadvisor`, `ledger-http`, `prometheus` đều UP |
| Alertmanager | `http://localhost:9093` | Xem các alert đang firing |

Grafana tự có datasource Prometheus và ba dashboard: **Node Exporter Full (1860)**, **Ledger EC2**, **Ledger App**. Dashboard App hiển thị request rate, error rate, p95 latency và tài nguyên container. Thao tác trên web để tạo request rồi chờ khoảng 30 giây cho Prometheus scrape.

Các alert gồm CPU > 80%, readiness lỗi, target DOWN, HTTP 5xx > 5% và p95 > 1 giây. Hai alert error rate/latency yêu cầu ít nhất 20 request trong 5 phút.

Thử Email trong terminal khác khi tunnel còn mở:

```sh
jq -n --arg end "$(date -u -d '+2 minutes' +%Y-%m-%dT%H:%M:%SZ)" \
  '[{labels:{alertname:"EmailSmokeTest",instance:"manual-test",severity:"warning"},annotations:{summary:"Ledger email test"},endsAt:$end}]' |
  curl -fsS -H 'Content-Type: application/json' --data-binary @- \
    http://localhost:9093/api/v2/alerts
```

Alert thử tự hết hạn sau 2 phút. Kiểm tra Email sau khoảng 30 giây, kể cả Spam. Thử nghiệm này kiểm tra tuyến gửi Email, không kiểm tra điều kiện CPU/latency.

## 8. Cập nhật và lỗi thường gặp

Để chỉ cập nhật monitoring/SMTP, chạy từ gốc repo:

```sh
ansible-playbook -i ansible/inventory/hosts.ini --private-key ~/.ssh/ledger-devops \
  ansible/site.yml --tags monitoring
```

Chạy lại toàn bộ playbook sẽ đồng thời triển khai App từ `HEAD` máy bạn. Sau khi bật CI/CD, dùng Jenkins để phát hành App.

| Lỗi | Cách xử lý |
| --- | --- |
| SSH timeout | Kiểm tra public IP, EC2 Running, `app_allowed_cidr` và rule 22 đã apply |
| `Permission denied (publickey)` | Dùng đúng key/user `ubuntu`; Jenkins phải dùng khóa deploy đã cài lên App |
| Host key verification | Ping với `accept-new` ở lần đầu; nếu EC2 được tạo lại, xác minh rồi cập nhật host key |
| `/metrics` trả HTML | Commit/push đầy đủ API, Dockerfile, dependency và Nginx; chờ Jenkins deploy bản mới |
| cAdvisor timeout từ Monitoring | Kiểm tra container healthy, bind App private IP và rule 8082 từ Security Group Monitoring |
| Alert còn FIRING | Xem target/điều kiện nào còn lỗi; khi phục hồi, chờ lần đánh giá tiếp theo |
| GitHub trả 2xx nhưng không build | Kiểm tra trigger, URL repo, branch `*/main`, commit mới và executor |
| `No such property: docker` | Cài plugin Docker Pipeline |
| Truy cập Monitoring public IP bị timeout | Dùng SSH tunnel; các giao diện chỉ bind `127.0.0.1` |
| Không nhận Email | Kiểm tra SMTP/App Password, chạy lại monitoring và xem log Alertmanager |

Đọc log Email:

```sh
ssh -i ~/.ssh/ledger-devops "ubuntu@$MONITORING_PUBLIC_IP" \
  'cd /opt/ledger-monitoring && sudo docker compose logs --tail=100 alertmanager'
```

Nếu IP máy bạn đổi, sửa `app_allowed_cidr` và chạy lại Terraform plan/apply trong `terraform/`. Nếu tạo lại EC2, cập nhật inventory, biến Jenkins, khóa deploy/host key và webhook URL.

## 9. Xóa hạ tầng

Sao lưu dữ liệu trước khi xóa: Docker volumes nằm trên EC2 và sẽ mất khi đĩa EC2 bị xóa. Terraform hiện dùng state local; giữ state để quản lý đúng tài nguyên.

```sh
cd terraform
terraform destroy
```

Không commit SSH private key, `monitoring/email.yml`, inventory thật, `.env` hoặc Terraform state/tfvars. Các file cấu hình riêng đã được `.gitignore` ở gốc loại trừ. Đóng tunnel bằng `Ctrl+C` khi dùng xong.
