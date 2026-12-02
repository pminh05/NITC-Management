import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { config } from './server/config';
import {
  authConfigHandler,
  authenticateToken,
  changePasswordHandler,
  loginHandler,
  meHandler,
  requireAuth,
  requireAuthAllowPending,
} from './server/auth';
import { apiRouter } from './server/api';
import { canPublishMeeting, requireCan } from './server/permissions';
import { parseBBHHandler } from './server/aiParser';
import { seedIfEmpty } from './server/seed';
import { prisma } from './server/db';
import { subscribeMember } from './server/notifications';
import { calendarIcsHandler } from './server/calendar';
import { registerDocsRoutes } from './server/docs';
import { startScheduler } from './server/scheduler';
import { HttpError, apiNotFound, errorHandler, installProcessGuards, wrap } from './server/http';

// Promise bị reject ngoài vòng đời request (cron, SSE, email) chỉ ghi log, không làm sập server
installProcessGuards();

const app = express();
const PORT = config.port;

app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

// CORS: chỉ các tên miền giao diện được khai báo trong CORS_ORIGINS (VD: giao diện trên Vercel) được gọi API.
// Xác thực bằng header Authorization (không dùng cookie) nên không cần Allow-Credentials.
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && config.corsOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Max-Age', '600');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
// API đọc biên bản nhận ảnh/PDF dạng base64 nên cần giới hạn riêng lớn hơn (đăng ký TRƯỚC bộ đọc JSON chung)
app.use('/api/ai/parse-bbh', express.json({ limit: '25mb' }));
app.use(express.json({ limit: '2mb' })); // minh chứng là đường link, BBH là văn bản — 2MB là dư dả

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Auth
app.get('/api/auth/config', wrap(authConfigHandler)); // công khai: trang đăng nhập hỏi có ở chế độ demo không
app.post('/api/auth/login', wrap(loginHandler));
// Hai route dưới cho qua tài khoản đang chờ đổi mật khẩu mặc định
app.get('/api/auth/me', requireAuthAllowPending, wrap(meHandler));
app.post('/api/auth/change-password', requireAuthAllowPending, wrap(changePasswordHandler));

// SSE stream thông báo realtime — EventSource không gửi được header, xác thực qua ?token=
app.get(
  '/api/notifications/stream',
  wrap(async (req, res) => {
    const auth = await authenticateToken(String(req.query.token || ''));
    if (auth.mustChangePassword) {
      throw new HttpError(403, 'Bạn cần đổi mật khẩu mặc định trước khi sử dụng hệ thống', 'PASSWORD_CHANGE_REQUIRED');
    }
    const memberId = auth.member.id;

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // Nginx không gom bộ đệm luồng SSE
    });
    res.write(`data: ${JSON.stringify({ hello: true })}\n\n`);

    const unsubscribe = subscribeMember(memberId, (data) => {
      res.write(`data: ${data}\n\n`);
    });
    // Heartbeat 25s giữ kết nối sống
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);
    req.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  })
);

// Xuất lịch ICS (Google/Apple Calendar)
app.get('/api/calendar.ics', requireAuth, wrap(calendarIcsHandler));

// AI BBH Parser: Ban lãnh đạo + Trưởng/Phó ban (họp riêng ban)
app.post(
  '/api/ai/parse-bbh',
  requireAuth,
  requireCan(canPublishMeeting, 'Chỉ Ban lãnh đạo hoặc Trưởng ban/Phó ban được đọc biên bản họp'),
  wrap(parseBBHHandler)
);

// Toàn bộ API nghiệp vụ (cần đăng nhập)
app.use('/api', requireAuth, apiRouter);
registerDocsRoutes(apiRouter);

// Đường dẫn /api không tồn tại → 404 JSON; mọi lỗi của API → JSON qua errorHandler (không sập tiến trình)
app.use('/api', apiNotFound);
app.use(errorHandler);

// Vite & Static Asset Handling
async function startServer() {
  // Seed dữ liệu mẫu khi CSDL trống (lần chạy đầu)
  const seeded = await seedIfEmpty();
  if (seeded) {
    console.log(`✔ Database seeded với dữ liệu demo NITC (mật khẩu mặc định: ${config.defaultPassword})`);
  }
  // Dữ liệu cũ từng lưu "overdue" vào CSDL — nay "quá hạn" được tính theo hạn chót lúc đọc (shared/taskState.ts),
  // nên chuẩn hóa về "đang làm". Màn hình vẫn hiện quá hạn nếu đã trễ hạn.
  const legacy = await prisma.task.updateMany({ where: { status: 'overdue' }, data: { status: 'in_progress' } });
  if (legacy.count > 0) console.log(`✔ Chuẩn hóa ${legacy.count} việc trạng thái cũ "overdue" → "in_progress"`);

  if (!config.isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist', 'client');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (path.extname(req.path)) return next();
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NITC Command Center Server (v3 backend) running on http://localhost:${PORT}`);
    if (config.demoMode) {
      console.log('⚠ DEMO_MODE=true: hiện nút đăng nhập nhanh và không buộc đổi mật khẩu mặc định — tắt khi dùng thật.');
    }
  });

  // Cron: quét deadline 6h · digest 20h · báo cáo tuần Chủ Nhật 21h
  startScheduler();
}

startServer().catch((e) => {
  console.error('✘ Không khởi động được server:', e);
  process.exit(1);
});
