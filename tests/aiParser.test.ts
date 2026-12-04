import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMemberCodes, decodeMemberCodes, normalizeAiTasks } from '../server/aiParser';

// Mã giả theo dạng cuid trong danh bạ (dài, na ná nhau) — gpt-4o-mini hay chép nhầm mã này sang mã khác
const members = [
  { id: 'cmx00mauan0001aaaa1b2c3d4', name: 'Phan Văn An', department: 'Sự kiện', role: 'Trưởng ban' },
  { id: 'cmx00maubi0002aaaa1b2c3d5', name: 'Lê Văn Bình', department: 'Sự kiện', role: 'Phó ban' },
  { id: 'cmx00maucu0003aaaa1b2c3d6', name: 'Vũ Gia Cường', department: 'Sự kiện', role: 'Thành viên' },
  { id: 'cmx00maudu0004aaaa1b2c3d7', name: 'Đỗ Thị Dung', department: 'Truyền thông', role: 'Thành viên' },
];
const [an, binh, cuong, dung] = members.map((m) => m.id);

const draft = (over: Record<string, unknown> = {}) => ({
  title: 'Lên kế hoạch và dự trù ngân sách sự kiện tháng 1',
  suggestedDepartment: 'Sự kiện',
  rawAssigneeText: 'Ban Sự kiện (Phan Văn An, Lê Văn Bình, Vũ Gia Cường)',
  suggestedAssigneeId: an,
  suggestedAssigneeName: 'Phan Văn An',
  suggestedAssigneeIds: [an, binh, cuong],
  hasAmbiguity: false,
  ambiguityMatches: [],
  warningMessages: [],
  ...over,
});

test('mã gửi cho AI ngắn và không trùng nhau', () => {
  const codes = buildMemberCodes(members);
  assert.equal(new Set(codes.map((c) => c.code)).size, members.length);
  for (const c of codes) assert.match(c.code, /^tv\d{2,}$/);
  assert.deepEqual(codes.map((c) => c.id), [an, binh, cuong, dung]);
});

test('đổi mã ngắn AI trả về thành mã thật ở mọi chỗ có mã', () => {
  const codes = buildMemberCodes(members);
  const [t] = decodeMemberCodes(
    [
      draft({
        suggestedAssigneeId: 'tv01',
        suggestedAssigneeIds: ['tv01', ' TV02 ', 'tv03'],
        ambiguityMatches: [{ id: 'tv04', name: 'Đỗ Thị Dung' }],
      }),
    ],
    codes
  );
  assert.equal(t.suggestedAssigneeId, an);
  assert.deepEqual(t.suggestedAssigneeIds, [an, binh, cuong]);
  assert.equal(t.ambiguityMatches[0].id, dung);
});

test('mã lạ AI tự nghĩ ra bị bỏ, không làm hỏng các mã còn lại', () => {
  const codes = buildMemberCodes(members);
  const [t] = normalizeAiTasks(decodeMemberCodes([draft({ suggestedAssigneeId: 'tv01', suggestedAssigneeIds: ['tv01', 'tv99'] })], codes), members);
  assert.deepEqual(t.suggestedAssigneeIds, [an]);
});

test('lỗi ảnh chụp 04/12: người khác ban bị bỏ kèm cảnh báo, việc vẫn ban hành được', () => {
  const [t] = normalizeAiTasks([draft({ suggestedAssigneeIds: [an, binh, dung] })], members);
  assert.deepEqual(t.suggestedAssigneeIds, [an, binh]);
  assert.equal(t.suggestedAssigneeId, an);
  assert.equal(t.warningMessages.length, 1);
  assert.match(t.warningMessages[0], /^Khác ban: .*Đỗ Thị Dung \(ban Truyền thông\)/);
});

test('phụ trách chính khác ban thì người kế tiếp trong ban lên thay', () => {
  const [t] = normalizeAiTasks([draft({ suggestedAssigneeId: dung, suggestedAssigneeName: 'Đỗ Thị Dung', suggestedAssigneeIds: [dung, binh] })], members);
  assert.equal(t.suggestedAssigneeId, binh);
  assert.equal(t.suggestedAssigneeName, 'Lê Văn Bình');
});

test('không còn ai trong ban thì để trống người phụ trách cho người duyệt chọn', () => {
  const [t] = normalizeAiTasks([draft({ suggestedAssigneeId: dung, suggestedAssigneeName: 'Đỗ Thị Dung', suggestedAssigneeIds: [dung] })], members);
  assert.equal(t.suggestedAssigneeId, '');
  assert.equal(t.suggestedAssigneeName, '');
  assert.deepEqual(t.suggestedAssigneeIds, []);
});

test('việc đúng ban giữ nguyên, không có cảnh báo', () => {
  const [t] = normalizeAiTasks([draft()], members);
  assert.deepEqual(t.suggestedAssigneeIds, [an, binh, cuong]);
  assert.deepEqual(t.warningMessages, []);
});

test('AI bỏ sót ban thì lấy ban của người phụ trách đầu tiên', () => {
  const [t] = normalizeAiTasks([draft({ suggestedDepartment: '' })], members);
  assert.equal(t.suggestedDepartment, 'Sự kiện');
  assert.deepEqual(t.suggestedAssigneeIds, [an, binh, cuong]);
});

test('AI quên cờ vắng họp: máy chủ tự đối chiếu danh sách vắng, kể cả người không đứng đầu', () => {
  const [t] = normalizeAiTasks([draft({ isAbsentee: false })], members, ['Vũ Gia Cường (Sự kiện - có phép)']);
  assert.equal(t.isAbsentee, true);
});

test('không ai vắng thì không gắn cờ; cờ AI đã gắn (tên viết tắt) vẫn giữ', () => {
  assert.equal(normalizeAiTasks([draft({ isAbsentee: false })], members, ['Đỗ Thị Dung'])[0].isAbsentee, false);
  assert.equal(normalizeAiTasks([draft({ isAbsentee: true })], members, ['Văn An'])[0].isAbsentee, true);
});
