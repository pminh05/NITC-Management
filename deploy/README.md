# Triển khai NITC Command Center: Vercel + Railway

```
Trình duyệt ──► Vercel (giao diện React tĩnh, dist/client)
     │
     └────────► Railway: dịch vụ Node.js (Express API · luồng thông báo SSE · bộ lập lịch cron)
                    │
                    └──► Railway PostgreSQL
```

- **Vercel** chỉ phục vụ giao diện đã build. Giao diện gọi API thẳng sang tên miền Railway (biến `VITE_API_URL`).
- **Railway** chạy backend như một tiến trình liên tục, nên cron (quét hạn 6h, thư tổng hợp 20h, báo cáo tuần) và thông báo thời gian thực vẫn hoạt động như khi chạy trên máy.
- **PostgreSQL** do Railway quản lý, có sao lưu ở cấp dịch vụ.

Tệp cấu hình đã có trong repo: `vercel.json` (build, thư mục xuất, chuyển mọi đường dẫn về `index.html`), `railway.json` (build, lệnh chạy, kiểm tra sức khỏe `/api/health`).

## 1. Railway: backend và CSDL

1. Tạo project trên Railway → **Deploy from GitHub repo** → chọn `NITC-Management`, nhánh chứa bản PostgreSQL.
2. Trong project → **+ New → Database → PostgreSQL**.
3. Vào dịch vụ backend → **Variables**, thêm:

| Biến | Giá trị |
|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (biến tham chiếu, dùng mạng nội bộ của Railway) |
| `JWT_SECRET` | sinh mới: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `OPENAI_API_KEY` | khóa OpenAI (bỏ trống thì dùng bộ đọc quy tắc nội bộ) |
| `DEMO_MODE` | `false` |
| `ALLOW_DESTRUCTIVE_ADMIN` | `false` |
| `TRUST_PROXY` | `1` (Railway đặt proxy phía trước, cần để bộ chặn dò mật khẩu đếm đúng IP) |
| `CORS_ORIGINS` | tên miền Vercel, VD `https://nitc.vercel.app` (điền sau bước 3) |
| `BACKUP_DIR` | `/data/backups` nếu gắn volume ở bước 4 |

4. (Khuyến nghị) **+ New → Volume**, gắn vào dịch vụ backend ở `/data`. Bản sao lưu JSON tự tạo trước "Reset demo" hay "Import toàn bộ" sẽ nằm ở đây; không có volume thì các tệp này mất sau mỗi lần deploy.
5. **Settings → Networking → Generate Domain** để có địa chỉ dạng `https://<tên>.up.railway.app`. Mở `https://<tên>.up.railway.app/api/health` phải thấy `{"status":"ok",...}`.

Railway tự chạy theo `railway.json`: build bằng `npx prisma generate && npm run build`, rồi `npm start` (tự chạy `prisma migrate deploy` để tạo hoặc cập nhật bảng trước khi bật server). Không cần đặt `PORT`, Railway tự cấp.

## 2. Đưa dữ liệu lên

Lần đầu khởi động với CSDL trống, hệ thống tự nạp **dữ liệu demo**. Để dùng danh bạ thật, nạp từ bản SQLite cũ (`prisma/dev.db` của bản trước) hoặc từ một bản sao lưu JSON, chạy **trên máy cá nhân**:

```powershell
# Lấy chuỗi kết nối công khai: Railway → dịch vụ Postgres → Variables → DATABASE_PUBLIC_URL
$env:DATABASE_URL = "<DATABASE_PUBLIC_URL>"
npm run db:import -- ..\NITC-Management\prisma\dev.db --replace
Remove-Item Env:DATABASE_URL
```

- `--replace`: sao lưu dữ liệu hiện có (dữ liệu demo vừa tự tạo) rồi xóa và nạp lại; toàn bộ chạy trong một transaction, lỗi giữa chừng thì CSDL giữ nguyên.
- Sau khi nạp, khởi động lại dịch vụ backend trên Railway để các phiên đăng nhập cũ hết hiệu lực.
- CSDL cũ có kỳ họp và nhiệm vụ **chạy thử, dữ liệu mẫu**: xóa trước khi mời thành viên dùng thật.

## 3. Vercel: giao diện

1. Vercel → **Add New → Project** → import `NITC-Management`, cùng nhánh với Railway.
2. Vercel tự nhận `vercel.json` (framework Vite, build `vite build`, thư mục `dist/client`).
3. **Environment Variables**: `VITE_API_URL` = `https://<tên>.up.railway.app` (không có `/` ở cuối). Biến này được gắn vào giao diện **lúc build**, đổi giá trị thì phải deploy lại.
4. Deploy, lấy tên miền (VD `https://nitc.vercel.app`), quay lại Railway đặt `CORS_ORIGINS` bằng đúng tên miền đó. Railway tự deploy lại khi đổi biến.

Có tên miền riêng: gắn vào Vercel (giao diện) và thêm vào `CORS_ORIGINS` (cách nhau bằng dấu phẩy).

## 4. Kiểm tra trước khi mở cho thành viên

- [ ] `https://<railway>/api/health` trả `ok`; log Railway có dòng `✔ Scheduler khởi động`
- [ ] Mở tên miền Vercel, đăng nhập được; tải lại trang ở `/tasks`, `/calendar` không bị lỗi 404
- [ ] Tab Network của trình duyệt: yêu cầu `/api/...` đi tới tên miền Railway, không có lỗi CORS
- [ ] Đăng nhập bằng mật khẩu mặc định bị buộc đổi mật khẩu (`DEMO_MODE=false`)
- [ ] Giao một việc thử: chuông thông báo của người nhận hiện ngay (luồng SSE)
- [ ] Xóa kỳ họp và nhiệm vụ mẫu

## Cập nhật, sao lưu, khôi phục

- **Cập nhật**: push lên nhánh đã kết nối; Railway và Vercel tự build và deploy. Migration mới chạy tự động mỗi lần server khởi động (`npm start`).
- **Sao lưu**: bật sao lưu của dịch vụ Postgres trên Railway; thêm bản JSON định kỳ từ máy cá nhân:
  `npm run db:backup` với `DATABASE_URL` là `DATABASE_PUBLIC_URL` (tệp lưu ở `prisma/backups/`, chứa dữ liệu cá nhân thành viên, không đưa lên git).
- **Khôi phục**: `npm run db:import -- <tệp .json> --replace` với `DATABASE_URL` trỏ tới CSDL cần khôi phục.

## Chi phí và giới hạn

- Vercel gói Hobby: miễn phí, dành cho dự án phi thương mại.
- Railway: tính theo mức dùng tài nguyên; một dịch vụ Node nhỏ và một Postgres nhỏ thường nằm trong gói Hobby khoảng 5 USD/tháng. Xem bảng giá hiện hành trước khi bật.
- Chỉ chạy **một** bản (replica) backend: bộ lập lịch và danh sách người nghe SSE nằm trong tiến trình, chạy nhiều bản sẽ gửi trùng nhắc việc và lỡ thông báo.

## Tự chạy trên VPS

Vẫn dùng được `deploy/nitc.service` (systemd) và `deploy/Caddyfile` (HTTPS) với PostgreSQL cài trên máy: đặt `DATABASE_URL` trỏ tới Postgres, `TRUST_PROXY=loopback`, bỏ `CORS_ORIGINS` và `VITE_API_URL` (giao diện và API chạy chung server), sao lưu bằng `pg_dump` hoặc `npm run db:backup` qua cron.
