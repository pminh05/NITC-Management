import assert from 'node:assert/strict';
import test from 'node:test';
import { buildKpi, KPI_RULES } from '../server/kpi';

const TODAY = '2026-12-01';
const members = [
  { id: 'tu', name: 'Đoàn Anh Tú', role: 'Trưởng ban', department: 'Sự kiện' },
  { id: 'duong', name: 'Trần Xuân Dương', role: 'Thành viên', department: 'Sự kiện' },
  { id: 'hoa', name: 'Trịnh Thị Ngọc Hoa', role: 'Thành viên', department: 'Đối ngoại' },
  { id: 'ttu', name: 'Hoàng Thanh Tú', role: 'Trưởng ban', department: 'Đối ngoại' },
  { id: 'idle', name: 'An Văn Bình', role: 'Thành viên', department: 'Đối ngoại' },
];

const task = (
  department: string,
  assignees: string[],
  status: string,
  deadline: string,
  evidenceSubmittedAt: string | null = null
) => ({
  department,
  assigneeId: assignees[0],
  assigneeIds: JSON.stringify(assignees),
  status,
  deadline,
  evidenceSubmittedAt,
  approvedAt: null,
  updatedAt: new Date('2026-11-20T03:00:00Z'),
});

const tasks = [
  // Ban Đối ngoại có 6 việc, 2 việc giao cho người ban Sự kiện
  task('Đối ngoại', ['hoa'], 'in_progress', '2026-11-11'),
  task('Đối ngoại', ['ttu'], 'in_progress', '2026-12-20'),
  task('Đối ngoại', ['ttu'], 'completed', '2026-11-30', '2026-11-29T02:00:00Z'),
  task('Đối ngoại', ['ttu'], 'in_progress', '2026-11-25'),
  task('Đối ngoại', ['tu'], 'completed', '2026-11-30', '2026-11-28T02:00:00Z'),
  task('Đối ngoại', ['tu'], 'pending_approval', '2026-11-30', '2026-11-27T02:00:00Z'),
  // Việc giao cả ban Sự kiện: một việc, hai người
  task('Sự kiện', ['tu', 'duong'], 'in_progress', '2026-11-20'),
];

test('tiến độ ban tính theo ban của công việc, mỗi việc một lần', () => {
  const { departments } = buildKpi(members, tasks, KPI_RULES, TODAY);
  const doiNgoai = departments.find((d) => d.department === 'Đối ngoại')!;
  assert.equal(doiNgoai.total, 6);
  assert.equal(doiNgoai.completed, 2);
  assert.equal(doiNgoai.overdue, 2);
  assert.equal(doiNgoai.memberCount, 3);
  assert.equal(doiNgoai.completionRate, 33);
  // 2 việc xong đúng hạn (+3, +3), 1 chờ duyệt đúng hạn (+1), 2 quá hạn (−2, −2), 1 đang làm (0)
  assert.equal(doiNgoai.points, 3);

  const suKien = departments.find((d) => d.department === 'Sự kiện')!;
  assert.equal(suKien.total, 1, 'việc giao cho 2 người vẫn chỉ là 1 việc của ban');
  assert.equal(suKien.memberCount, 2);
});

test('thành viên được tính cả việc của ban khác giao cho mình', () => {
  const { members: rows } = buildKpi(members, tasks, KPI_RULES, TODAY);
  const tu = rows.find((r) => r.memberId === 'tu')!;
  assert.equal(tu.total, 3);
  assert.equal(tu.completed, 1);
  assert.equal(tu.pending, 1);
  assert.equal(tu.overdue, 1);
  assert.equal(tu.points, 3 + 1 - 2);
});

test('người chưa được giao việc xếp sau người đã có việc, kể cả khi điểm âm', () => {
  const { members: rows } = buildKpi(members, tasks, KPI_RULES, TODAY);
  const order = rows.map((r) => r.memberId);
  assert.equal(order.at(-1), 'idle');
  const hoa = rows.find((r) => r.memberId === 'hoa')!;
  assert.equal(hoa.points, -2);
  assert.ok(order.indexOf('hoa') < order.indexOf('idle'));
});
