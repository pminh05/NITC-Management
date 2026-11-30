// Nạp dữ liệu vào CSDL PostgreSQL đang cấu hình (DATABASE_URL) từ:
//   - tệp SQLite cũ (.db) của bản trước khi chuyển sang PostgreSQL, hoặc
//   - tệp sao lưu JSON (.json) do npm run db:backup / server tạo ra.
// Chạy: npm run db:import -- <tệp nguồn> [--replace]
//   Mặc định chỉ nạp khi CSDL đích còn trống. --replace: sao lưu dữ liệu hiện có rồi xóa và nạp lại.
// Toàn bộ thao tác ghi chạy trong một transaction: lỗi giữa chừng thì CSDL đích giữ nguyên.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Prisma } from '@prisma/client';
import { prisma } from '../server/db';
import { TABLE_ORDER, backupDatabase, delegateOf, type BackupFile, type TableName } from '../server/backup';

type Row = Record<string, unknown>;

const args = process.argv.slice(2);
const source = args.find((a) => !a.startsWith('--'));
const replace = args.includes('--replace');
if (!source) {
  console.error('Cách dùng: npm run db:import -- <tệp .db hoặc .json> [--replace]');
  process.exit(1);
}

/** Kiểu của từng cột theo schema Prisma: chuyển giá trị SQLite (ms, 0/1) hoặc JSON (chuỗi ISO) về đúng kiểu. */
const fieldTypes = new Map<string, Map<string, string>>(
  Prisma.dmmf.datamodel.models.map((m) => [
    m.name,
    new Map(m.fields.filter((f) => f.kind === 'scalar').map((f) => [f.name, f.type])),
  ])
);

function convertRow(table: TableName, row: Row): Row {
  const types = fieldTypes.get(table)!;
  const out: Row = {};
  for (const [name, type] of types) {
    const v = row[name];
    if (v === undefined) continue;
    if (v === null) out[name] = null;
    else if (type === 'DateTime') out[name] = new Date(typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : (v as string | number));
    else if (type === 'Boolean') out[name] = v === true || v === 1 || v === '1' || v === 'true';
    else if (type === 'Int') out[name] = Number(v);
    else out[name] = typeof v === 'bigint' ? Number(v) : v;
  }
  return out;
}

function readSqlite(file: string): BackupFile['tables'] {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const out = {} as BackupFile['tables'];
    for (const table of TABLE_ORDER) out[table] = db.prepare(`SELECT * FROM "${table}"`).all() as Row[];
    return out;
  } finally {
    db.close();
  }
}

function readJson(file: string): BackupFile['tables'] {
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as BackupFile;
  if (data.format !== 'nitc-backup') throw new Error('Tệp JSON không phải bản sao lưu NITC');
  return data.tables;
}

try {
  const file = path.resolve(source);
  const tables = file.endsWith('.json') ? readJson(file) : readSqlite(file);

  const existing = await prisma.member.count();
  if (existing > 0 && !replace) {
    throw new Error(`CSDL đích đã có ${existing} thành viên. Thêm --replace để sao lưu, xóa và nạp lại.`);
  }
  if (existing > 0) console.log(`• Đã sao lưu dữ liệu hiện có: ${path.basename(await backupDatabase('pre-import-data'))}`);

  await prisma.$transaction(
    async (tx) => {
      for (const table of [...TABLE_ORDER].reverse()) await delegateOf(tx, table).deleteMany();
      for (const table of TABLE_ORDER) {
        const rows = (tables[table] ?? []).map((r) => convertRow(table, r));
        for (let i = 0; i < rows.length; i += 500) {
          await delegateOf(tx, table).createMany({ data: rows.slice(i, i + 500) });
        }
        console.log(`  ${table.padEnd(17)} ${rows.length}`);
      }
    },
    { timeout: 300_000, maxWait: 15_000 }
  );
  console.log(`✔ Đã nạp dữ liệu từ ${path.basename(file)}`);
} catch (e) {
  console.error('✘ Nạp dữ liệu thất bại:', e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
