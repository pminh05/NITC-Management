// CSDL tạm cho bộ thử và bản demo: một schema PostgreSQL riêng, nạp bản chụp dữ liệu hiện có.
// Không ghi gì vào schema chính; gọi drop() để xóa schema tạm khi xong.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PROJ = path.resolve(__dirname, '..', '..');
require('dotenv').config({ path: path.join(PROJ, '.env'), quiet: true });

const NODE = process.execPath;
const PRISMA = path.join(PROJ, 'node_modules/prisma/build/index.js');
const TSX = path.join(PROJ, 'node_modules/tsx/dist/cli.mjs');

function withSchema(url, schema) {
  const u = new URL(url);
  u.searchParams.set('schema', schema);
  return u.toString();
}

function run(args, env, input) {
  execFileSync(NODE, args, { cwd: PROJ, env: { ...process.env, ...env }, stdio: input ? ['pipe', 'pipe', 'pipe'] : 'pipe', input });
}

/** Tạo schema tạm `nitc_<label>_...` chứa bản sao dữ liệu của CSDL chính (DATABASE_URL). */
function createTempDb(label) {
  const base = process.env.DATABASE_URL;
  if (!base || !/^postgres(ql)?:\/\//.test(base)) throw new Error('DATABASE_URL phải là chuỗi kết nối PostgreSQL');
  const schema = `nitc_${label}_${process.pid}_${Date.now().toString(36)}`;
  const url = withSchema(base, schema);
  const snapshot = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nitc-snap-')), 'snapshot.json');
  try {
    run([TSX, 'scripts/backup-db.ts', '--out', snapshot], { DATABASE_URL: base });
    run([PRISMA, 'migrate', 'deploy'], { DATABASE_URL: url });
    run([TSX, 'scripts/import-data.ts', snapshot], { DATABASE_URL: url });
  } finally {
    fs.rmSync(path.dirname(snapshot), { recursive: true, force: true });
  }
  return {
    url,
    drop() {
      try {
        run([PRISMA, 'db', 'execute', '--stdin', '--url', base], {}, `DROP SCHEMA IF EXISTS "${schema}" CASCADE;`);
      } catch (e) {
        console.error(`Không xóa được schema tạm ${schema}:`, e.message);
      }
    },
  };
}

module.exports = { createTempDb, PROJ };
