# scripts/archive

Script dùng một lần trong quá trình phát triển, giữ lại để tra cứu lịch sử; không cần để chạy hệ thống.

- `patch-*.py`: script vá mã nguồn tự động ở các giai đoạn đầu, nội dung đã nằm trong mã hiện tại.
- `test-*.ts`, `test-*.mjs`: script kiểm thử thủ công gọi thẳng `http://localhost:3000`, tức máy chủ đang dùng `prisma/dev.db` có dữ liệu thành viên thật. **Không chạy lại** trên máy chủ đó; nếu cần, chạy trên bản sao CSDL ở cổng khác.
- `test-bbh-image.html`, `test-bbh-image.png`: ảnh biên bản mẫu cho `test-vision-parse.ts`.

Bộ kiểm thử phân quyền đang dùng là `scripts/test-permissions.cjs` (`npm run test:perm`).
