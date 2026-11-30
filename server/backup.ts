import fs from 'fs';
import path from 'path';
import { Prisma } from '@prisma/client';
import { prisma } from './db';

// ===== Sao lưu CSDL =====
// Xuất toàn bộ bảng ra một tệp JSON trong một transaction REPEATABLE READ (bản chụp nhất quán
// ngay cả khi server đang phục vụ request). Khôi phục: npm run db:import -- <tệp .json>.
// Thư mục: BACKUP_DIR, mặc định prisma/backups/. Sao lưu ở cấp hạ tầng (pg_dump, PITR của nhà cung cấp)
// vẫn nên bật song song khi chạy thật.

/** Thứ tự bảng theo khóa ngoại: bảng được tham chiếu đứng trước. Dùng cả khi sao lưu và khôi phục. */
export const TABLE_ORDER = [
  'Term',
  'Member',
  'User',
  'Meeting',
  'Task',
  'Notification',
  'NotificationPref',
  'NotificationLog',
  'Setting',
  'Doc',
] as const;
export type TableName = (typeof TABLE_ORDER)[number];

export interface BackupFile {
  format: 'nitc-backup';
  version: 1;
  createdAt: string;
  tables: Record<TableName, Record<string, unknown>[]>;
}

/** Tên model → delegate của Prisma Client (prisma.term, prisma.member...). */
export function delegateOf(client: Prisma.TransactionClient, table: TableName) {
  const key = (table[0].toLowerCase() + table.slice(1)) as Uncapitalize<TableName>;
  return client[key] as unknown as {
    findMany(args?: object): Promise<Record<string, unknown>[]>;
    createMany(args: { data: Record<string, unknown>[] }): Promise<{ count: number }>;
    deleteMany(args?: object): Promise<{ count: number }>;
    count(): Promise<number>;
  };
}

export function backupDir(): string {
  return process.env.BACKUP_DIR?.trim() || path.join(process.cwd(), 'prisma', 'backups');
}

/** Đọc toàn bộ dữ liệu thành một bản chụp nhất quán. */
export async function snapshotDatabase(): Promise<BackupFile> {
  const tables = await prisma.$transaction(
    async (tx) => {
      const out = {} as BackupFile['tables'];
      for (const table of TABLE_ORDER) out[table] = await delegateOf(tx, table).findMany();
      return out;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 60_000 }
  );
  return { format: 'nitc-backup', version: 1, createdAt: new Date().toISOString(), tables };
}

/** Sao lưu toàn bộ CSDL; trả về đường dẫn tệp sao lưu. `reason` chỉ dùng đặt tên tệp. */
export async function backupDatabase(reason: string): Promise<string> {
  const dir = backupDir();
  fs.mkdirSync(dir, { recursive: true });

  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const safeReason = reason.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'manual';
  const target = path.join(dir, `nitc-${stamp}-${safeReason}.json`);

  const snapshot = await snapshotDatabase();
  fs.writeFileSync(target, JSON.stringify(snapshot), { mode: 0o600 });
  return target;
}
