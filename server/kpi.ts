import { prisma } from './db';
import { AuthMember } from './auth';
import { isLeadership } from './permissions';
import { getSettings } from './settings';
import { todayVN, ymdVN } from '../shared/time';
import { taskAssigneeIds } from '../shared/permissions';

// ===== G3: KPI thành viên — tự tính từ dữ liệu công việc =====
// Thang điểm (quy tắc nghiệp vụ NITC, sẽ đưa vào Settings ở G5):
//   Hoàn thành đúng hạn          +3
//   Hoàn thành trễ hạn           +1
//   Đã nộp minh chứng chờ duyệt  +1
//   Quá hạn chưa hoàn thành      −2
//   Đang làm (chưa đến hạn)       0
// Công việc nhóm (nhiều người phụ trách): mỗi người đều được tính điểm công việc đó.

// Mặc định — giá trị thật đọc từ bảng Settings (PUT /api/settings để chỉnh)
export const KPI_RULES = {
  completedOnTime: 3,
  completedLate: 1,
  submittedPending: 1,
  overdueUnfinished: -2,
};

/** Ngày nộp theo giờ Việt Nam (mốc thời gian lưu dạng ISO/UTC — cắt chuỗi sẽ lệch ngày với lượt nộp trước 7h sáng) */
function dateOf(iso?: string | null): string | null {
  if (!iso) return null;
  return ymdVN(iso) || null;
}

export interface MemberKpiRow {
  memberId: string;
  name: string;
  role: string;
  department: string;
  total: number;
  completed: number;
  onTime: number;
  late: number;
  pending: number;
  overdue: number;
  inProgress: number;
  points: number;
  completionRate: number;
}

export interface DeptKpiRow {
  department: string;
  total: number;
  completed: number;
  overdue: number;
  points: number;
  completionRate: number;
  memberCount: number;
}

type ScoredTask = { deadline: string; status: string; evidenceSubmittedAt: string | null; approvedAt: Date | null; updatedAt: Date };

/**
 * Ngày hoàn thành dùng để xét đúng/trễ hạn: ngày nộp minh chứng → ngày duyệt (Chủ nhiệm duyệt nhanh, không minh chứng)
 * → ngày sửa cuối (chỉ cho dữ liệu cũ chưa có hai mốc trên). Không dùng updatedAt trước tiên vì sửa tiêu đề/mô tả
 * sau khi xong cũng làm nó đổi, khiến việc đúng hạn bị tính thành trễ hạn.
 */
function doneDateOf(t: ScoredTask): string {
  return dateOf(t.evidenceSubmittedAt) || (t.approvedAt ? ymdVN(t.approvedAt) : '') || ymdVN(t.updatedAt);
}

/** Điểm 1 công việc cho 1 người dựa trên trạng thái + ngày nộp/hạn */
function scoreTaskFor(t: ScoredTask, rules: typeof KPI_RULES, today: string): number {
  const { deadline, status } = t;
  if (status === 'completed') {
    return doneDateOf(t) <= deadline ? rules.completedOnTime : rules.completedLate;
  }
  if (status === 'pending_approval') {
    return doneDateOf(t) <= deadline ? rules.submittedPending : 0;
  }
  if (deadline < today) return rules.overdueUnfinished;
  return 0;
}

type KpiMember = { id: string; name: string; role: string; department: string };
type KpiTask = ScoredTask & { department: string; assigneeId: string; assigneeIds: string };

/**
 * Tính KPI từ danh bạ và công việc (hàm thuần, không đọc CSDL).
 * - Thành viên: mỗi việc tính cho từng người phụ trách (việc nhóm: mỗi người đều được tính).
 * - Ban: theo ban của CÔNG VIỆC, mỗi việc đếm một lần — khớp số việc ở Bảng việc. Điểm ban = tổng điểm các việc của ban.
 * - Xếp hạng: người đã có việc đứng trước người chưa được giao việc nào, rồi điểm giảm dần, số việc xong giảm dần.
 */
export function buildKpi(
  members: KpiMember[],
  tasks: KpiTask[],
  rules: typeof KPI_RULES,
  today: string
): { members: MemberKpiRow[]; departments: DeptKpiRow[] } {
  const rows = new Map<string, MemberKpiRow>();
  for (const m of members) {
    rows.set(m.id, {
      memberId: m.id,
      name: m.name,
      role: m.role,
      department: m.department,
      total: 0,
      completed: 0,
      onTime: 0,
      late: 0,
      pending: 0,
      overdue: 0,
      inProgress: 0,
      points: 0,
      completionRate: 0,
    });
  }

  // Ban: khởi tạo từ danh bạ (số thành viên), việc của ban chưa có thành viên vẫn được tính
  const deptMap = new Map<string, DeptKpiRow>();
  const deptOf = (name: string) => {
    let d = deptMap.get(name);
    if (!d) {
      d = { department: name, total: 0, completed: 0, overdue: 0, points: 0, completionRate: 0, memberCount: 0 };
      deptMap.set(name, d);
    }
    return d;
  };
  for (const m of members) deptOf(m.department).memberCount += 1;

  for (const t of tasks) {
    const points = scoreTaskFor(t, rules, today);
    const isOverdue = t.status !== 'completed' && t.status !== 'pending_approval' && t.deadline < today;

    const d = deptOf(t.department);
    d.total += 1;
    d.points += points;
    if (t.status === 'completed') d.completed += 1;
    else if (isOverdue) d.overdue += 1;

    for (const id of taskAssigneeIds(t)) {
      const row = rows.get(id);
      if (!row) continue;
      row.total += 1;
      row.points += points;
      if (t.status === 'completed') {
        row.completed += 1;
        if (doneDateOf(t) <= t.deadline) row.onTime += 1;
        else row.late += 1;
      } else if (t.status === 'pending_approval') {
        row.pending += 1;
      } else if (isOverdue) {
        row.overdue += 1;
      } else {
        row.inProgress += 1;
      }
    }
  }

  const memberRows = [...rows.values()].map((r) => ({
    ...r,
    completionRate: r.total > 0 ? Math.round((r.completed / r.total) * 100) : 0,
  }));
  memberRows.sort(
    (a, b) =>
      Number(b.total > 0) - Number(a.total > 0) ||
      b.points - a.points ||
      b.completed - a.completed ||
      a.name.localeCompare(b.name, 'vi')
  );

  const departments = [...deptMap.values()]
    .map((d) => ({ ...d, completionRate: d.total > 0 ? Math.round((d.completed / d.total) * 100) : 0 }))
    .sort((a, b) => b.points - a.points || b.completionRate - a.completionRate);

  return { members: memberRows, departments };
}

/** Tính KPI toàn CLB; người không phải Ban lãnh đạo chỉ thấy ban mình */
export async function computeKpi(me: AuthMember): Promise<{
  rules: typeof KPI_RULES;
  members: MemberKpiRow[];
  departments: DeptKpiRow[];
}> {
  const settings = await getSettings();
  const rules: typeof KPI_RULES = {
    completedOnTime: settings.kpiOnTime,
    completedLate: settings.kpiLate,
    submittedPending: settings.kpiPending,
    overdueUnfinished: settings.kpiOverdue,
  };

  const [members, tasks] = await Promise.all([
    prisma.member.findMany({
      where: { status: 'active', term: { isActive: true } },
      orderBy: [{ department: 'asc' }, { name: 'asc' }],
    }),
    // Chỉ việc của nhiệm kỳ hiện hành — sang nhiệm kỳ mới bảng thi đua bắt đầu lại từ đầu
    prisma.task.findMany({ where: { term: { isActive: true } } }),
  ]);

  const all = buildKpi(members, tasks, rules, todayVN());

  // Phân quyền: không phải Ban lãnh đạo -> chỉ ban mình (vẫn giữ dòng của chính mình)
  const leader = isLeadership(me);
  return {
    rules,
    members: leader ? all.members : all.members.filter((r) => r.department === me.department || r.memberId === me.id),
    departments: leader ? all.departments : all.departments.filter((d) => d.department === me.department),
  };
}
