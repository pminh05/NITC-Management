// Sao lưu CSDL ra tệp JSON trong BACKUP_DIR (mặc định prisma/backups/) — an toàn cả khi server đang chạy.
// Chạy: npm run db:backup            (hoặc --out <tệp> để ghi ra đường dẫn chỉ định)
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { backupDatabase, backupDir, snapshotDatabase } from '../server/backup';
import { prisma } from '../server/db';

const outIndex = process.argv.indexOf('--out');
const out = outIndex > -1 ? process.argv[outIndex + 1] : undefined;

try {
  if (out) {
    fs.writeFileSync(out, JSON.stringify(await snapshotDatabase()), { mode: 0o600 });
  } else {
    const target = await backupDatabase('manual');
    const size = fs.statSync(target).size;
    const count = fs.readdirSync(backupDir()).filter((f) => f.endsWith('.json')).length;
    console.log(`✔ Đã sao lưu CSDL: ${path.relative(process.cwd(), target)} (${(size / 1024).toFixed(0)} KB) — hiện có ${count} bản sao lưu`);
  }
} catch (e) {
  console.error('✘ Sao lưu thất bại:', e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
