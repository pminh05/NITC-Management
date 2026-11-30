# Triển khai NITC Command Center

Hệ thống là **một tiến trình Node.js** phục vụ cả giao diện, API, luồng thông báo SSE và bộ lập lịch (cron), dữ liệu nằm trong **một tệp SQLite**. Vì vậy cần một máy chủ chạy liên tục và có ổ đĩa lưu bền. Các nền tảng serverless (Vercel, Netlify, Cloudflare Pages) **không phù hợp**: không giữ được tệp SQLite, không chạy cron và cắt kết nối SSE.

## Cách khuyến nghị: VPS + Caddy + systemd

| Thành phần | Lựa chọn |
|---|---|
| Máy chủ | VPS Ubuntu 22.04/24.04, 1 vCPU, 1 GB RAM, đặt ở Singapore hoặc Việt Nam |
| Tên miền | Một tên miền hoặc tên miền con, bản ghi A trỏ về IP VPS |
| HTTPS | Caddy (tự xin và gia hạn chứng chỉ Let's Encrypt) |
| Giữ tiến trình | systemd (`deploy/nitc.service`), tự khởi động lại khi lỗi hoặc khi máy khởi động |
| Sao lưu | cron hằng ngày (`deploy/backup.sh`), giữ 30 bản |

Cấu trúc trên máy chủ:

```
/opt/nitc/app        mã nguồn (git clone), .env
/var/lib/nitc/       nitc.db và backups/  — tách khỏi mã nguồn để git pull không đụng tới dữ liệu
```

### 1. Chuẩn bị máy chủ (một lần)

```bash
# Node.js 22 LTS, git, sqlite3, Caddy
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs git sqlite3 debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy

# Người dùng riêng cho ứng dụng và thư mục dữ liệu
sudo useradd --system --create-home --home-dir /opt/nitc --shell /usr/sbin/nologin nitc
sudo mkdir -p /var/lib/nitc/backups && sudo chown -R nitc:nitc /var/lib/nitc

# Tường lửa: chỉ mở SSH và web
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
```

### 2. Lấy mã nguồn và build

```bash
sudo -u nitc git clone -b v3-backend https://github.com/pminh05/NITC-Management /opt/nitc/app
cd /opt/nitc/app
sudo -u nitc npm ci
sudo -u nitc npx prisma generate
sudo -u nitc npm run build
```

### 3. Tệp `.env` cho môi trường thật

```bash
sudo -u nitc cp .env.example .env && sudo -u nitc nano .env && sudo chmod 600 .env
```

| Biến | Giá trị |
|---|---|
| `DATABASE_URL` | `"file:/var/lib/nitc/nitc.db"` (đường dẫn tuyệt đối) |
| `JWT_SECRET` | sinh mới: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`, **không dùng lại khóa ở máy cá nhân** |
| `OPENAI_API_KEY` | khóa OpenAI (bỏ trống thì AI tự chuyển sang bộ đọc quy tắc nội bộ) |
| `DEMO_MODE` | `false`: tắt đăng nhập nhanh, ai dùng mật khẩu mặc định phải đổi ngay |
| `ALLOW_DESTRUCTIVE_ADMIN` | `false` |
| `TRUST_PROXY` | `loopback` (Caddy chạy cùng máy) để bộ chặn dò mật khẩu đếm đúng IP |
| `EMAIL_ENABLED`, `SMTP_*` | tùy chọn; với Gmail dùng mật khẩu ứng dụng (App Password) |

### 4. Đưa dữ liệu lên

Chọn một trong hai:

- **Dùng danh bạ thật hiện có.** Trên máy cá nhân chạy `npm run db:backup`, rồi chép bản sao lưu lên máy chủ:
  ```bash
  scp prisma/backups/dev-<thời_điểm>.db <user>@<ip>:/tmp/nitc.db
  # trên máy chủ
  sudo install -o nitc -g nitc -m 600 /tmp/nitc.db /var/lib/nitc/nitc.db && rm /tmp/nitc.db
  ```
  Lưu ý: CSDL hiện có chứa kỳ họp và nhiệm vụ **chạy thử, dữ liệu mẫu**. Trước khi cho thành viên dùng, Chủ nhiệm nên xóa các kỳ họp/nhiệm vụ mẫu trên giao diện (hoặc bắt đầu với CSDL trống rồi nhập danh bạ từ Excel).
- **Bắt đầu CSDL trống.** Bỏ qua bước chép; lần chạy đầu hệ thống tự tạo **dữ liệu demo** (thành viên giả). Muốn thay bằng danh bạ thật phải dùng "Import toàn bộ" từ tệp Excel, chức năng này cần tạm đặt `ALLOW_DESTRUCTIVE_ADMIN=true` rồi tắt lại ngay sau khi nhập. Vì vậy cách trên (chép CSDL có sẵn) gọn hơn.

Áp dụng migration (an toàn với CSDL đã có, chỉ chạy phần còn thiếu):

```bash
cd /opt/nitc/app && sudo -u nitc env $(grep ^DATABASE_URL .env | xargs) npx prisma migrate deploy
```

### 5. Chạy dịch vụ, HTTPS và sao lưu

```bash
sudo cp deploy/nitc.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now nitc
curl -s http://127.0.0.1:3000/api/health          # {"status":"ok",...}

sudo nano deploy/Caddyfile                         # thay nitc.example.com bằng tên miền
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile && sudo systemctl reload caddy

sudo chmod +x deploy/backup.sh
echo "0 2 * * * nitc /opt/nitc/app/deploy/backup.sh" | sudo tee /etc/cron.d/nitc-backup
```

Mở `https://<tên miền>` và đăng nhập bằng tài khoản Chủ nhiệm.

### Cập nhật phiên bản mới

```bash
cd /opt/nitc/app
sudo -u nitc /opt/nitc/app/deploy/backup.sh        # sao lưu trước khi cập nhật
sudo -u nitc git pull
sudo -u nitc npm ci && sudo -u nitc npx prisma generate && sudo -u nitc npm run build
sudo -u nitc env $(grep ^DATABASE_URL .env | xargs) npx prisma migrate deploy
sudo systemctl restart nitc
```

### Theo dõi và khôi phục

- Log: `journalctl -u nitc -f`
- Khôi phục: `sudo systemctl stop nitc`, chép bản trong `/var/lib/nitc/backups/` đè lên `nitc.db` (giữ chủ sở hữu `nitc`), rồi `sudo systemctl start nitc`.
- Nên tải định kỳ một bản sao lưu về máy khác (ví dụ `scp` hằng tuần) phòng khi mất VPS.

## Phương án thay thế: PaaS có ổ đĩa lưu bền

Nếu không muốn tự quản trị máy chủ, có thể dùng Railway hoặc Fly.io với **volume gắn cố định**:

- Lệnh build: `npm ci && npx prisma generate && npm run build`; lệnh chạy: `npx prisma migrate deploy && npm start`
- Gắn volume vào `/data`, đặt `DATABASE_URL="file:/data/nitc.db"`, `TRUST_PROXY=1`
- Chỉ chạy **một** bản (instance): SQLite và bộ lập lịch không chạy song song nhiều bản
- Tự lo sao lưu volume theo tính năng snapshot của nền tảng

Render gói miễn phí không phù hợp vì không có ổ đĩa lưu bền và tự ngủ khi không có truy cập.

## Kiểm tra trước khi mở cho thành viên

- [ ] `DEMO_MODE=false`, `JWT_SECRET` mới, `.env` quyền 600
- [ ] Truy cập qua HTTPS, `http://` tự chuyển sang `https://`
- [ ] Đăng nhập bằng mật khẩu mặc định bị buộc đổi mật khẩu
- [ ] Thông báo thời gian thực hiện ngay (luồng SSE qua proxy)
- [ ] `ls /var/lib/nitc/backups` có bản sao lưu sau 2h sáng hôm sau
- [ ] Xóa kỳ họp và nhiệm vụ mẫu trước khi dùng thật
