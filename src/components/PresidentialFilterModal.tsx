import { confirmDialog, toast } from './ui/Feedback';
import React, { useState, useMemo, useEffect } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  UserCheck,
  Calendar,
  Link as LinkIcon,
  FileCheck,
  Plus,
  Trash2,
  CheckCircle2,
  X,
  Clock,
  Search,
  Copy,
  Check,
  FileText,
  Users,
  Columns,
  ScrollText,
} from 'lucide-react';
import { Department, ExtractedDraftTask, Meeting, Member } from '../types';
import { AssigneeMultiSelect } from './AssigneeMultiSelect';
import { todayISO, formatDateVN } from '../utils/dateUtils';
import { foldVN, departmentLabel } from '../utils/text';
import { todayVN, addDays } from '../../shared/time';

interface PresidentialFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  meetingData: Partial<Meeting>;
  draftTasks: ExtractedDraftTask[];
  members: Member[];
  authMember: Member;
  onPublishTasks: (
    finalMeeting: Meeting,
    finalTasks: ExtractedDraftTask[]
  ) => void;
}

// Màu theo ban: vạch trái của thẻ việc và ô số thứ tự (khớp màu nhãn ban ở Lịch, Bảng việc)
const DEPT_ACCENT: Record<string, string> = {
  'Học thuật': 'border-l-sky-500',
  'Truyền thông': 'border-l-violet-500',
  'Sự kiện': 'border-l-emerald-500',
  'Đối ngoại': 'border-l-blue-600',
  'Ban Chủ nhiệm': 'border-l-amber-500',
};
const DEPT_BADGE: Record<string, string> = {
  'Học thuật': 'bg-sky-100 text-sky-800',
  'Truyền thông': 'bg-violet-100 text-violet-800',
  'Sự kiện': 'bg-emerald-100 text-emerald-800',
  'Đối ngoại': 'bg-blue-100 text-blue-800',
  'Ban Chủ nhiệm': 'bg-amber-100 text-amber-800',
};

/** Lời cảnh báo máy chủ gắn khi AI gán người không thuộc ban của việc (xem normalizeAiTasks) */
const crossDeptWarning = (t: ExtractedDraftTask): string =>
  (Array.isArray(t.warningMessages) ? t.warningMessages : []).find((w) => w.startsWith('Khác ban')) || '';

/** Việc nháp còn điều cần người duyệt xem lại */
const hasIssue = (t: ExtractedDraftTask): boolean =>
  t.hasAmbiguity ||
  t.isAbsentee ||
  Boolean(t.suggestedDeadline && t.suggestedDeadline < todayISO()) ||
  !t.suggestedAssigneeId ||
  Boolean(crossDeptWarning(t));

export const PresidentialFilterModal: React.FC<PresidentialFilterModalProps> = ({
  isOpen,
  onClose,
  meetingData,
  draftTasks: initialDraftTasks,
  members,
  authMember,
  onPublishTasks,
}) => {
  // 1. Phân quyền và phòng ban được phép
  const isDeptHead = authMember?.role === 'Trưởng ban' || authMember?.role === 'Phó ban';
  const myDepartment = authMember?.department || 'Ban Chủ nhiệm';
  const allowedDepartments: Department[] = isDeptHead
    ? [myDepartment]
    : ['Học thuật', 'Truyền thông', 'Sự kiện', 'Đối ngoại', 'Ban Chủ nhiệm'];

  // 2. State hooks (Luôn ở top-level)
  const [tasks, setTasks] = useState<ExtractedDraftTask[]>([]);
  const [meeting, setMeeting] = useState<Partial<Meeting>>({});
  const [crossDeptRemoved, setCrossDeptRemoved] = useState(0);

  // Split-screen controls & tabs
  const [isSplitScreen, setIsSplitScreen] = useState(true);
  const [leftTab, setLeftTab] = useState<'raw' | 'summary'>('raw');
  const [mobileTab, setMobileTab] = useState<'bbh' | 'tasks'>('tasks');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedRaw, setCopiedRaw] = useState(false);
  const [taskFilter, setTaskFilter] = useState<'all' | 'issues'>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');

  // 3. Effect hooks
  useEffect(() => {
    const rawList = Array.isArray(initialDraftTasks) ? initialDraftTasks : [];
    if (isDeptHead) {
      const kept = rawList.filter(
        (t) => t && (t.suggestedDepartment === myDepartment || t.hasAmbiguity)
      );
      const removedCount = rawList.length - kept.length;
      setTasks(kept.map((t) => ({ ...t, suggestedDepartment: myDepartment })));
      setCrossDeptRemoved(removedCount);
    } else {
      setTasks(rawList);
    }
  }, [initialDraftTasks, isDeptHead, myDepartment]);

  useEffect(() => {
    setMeeting(meetingData || {});
  }, [meetingData]);

  // 4. Memoized values (Luôn gọi trước lệnh return)
  const safeTasks = useMemo(() => (Array.isArray(tasks) ? tasks.filter(Boolean) : []), [tasks]);

  const rawAttendees = useMemo(() => {
    return Array.isArray(meeting.attendees)
      ? meeting.attendees.map((x: any) => (typeof x === 'string' ? x : x?.name || JSON.stringify(x))).filter(Boolean)
      : [];
  }, [meeting.attendees]);

  const rawAbsentees = useMemo(() => {
    return Array.isArray(meeting.absentees)
      ? meeting.absentees.map((x: any) => (typeof x === 'string' ? x : x?.name || JSON.stringify(x))).filter(Boolean)
      : [];
  }, [meeting.absentees]);

  const rawLatecomers = useMemo(() => {
    return Array.isArray(meeting.latecomers)
      ? meeting.latecomers.map((x: any) => (typeof x === 'string' ? x : x?.name || JSON.stringify(x))).filter(Boolean)
      : [];
  }, [meeting.latecomers]);

  const safeObjectives = typeof meeting.objectives === 'string' ? meeting.objectives : '';
  const safeDiscussion = typeof meeting.discussionSummary === 'string' ? meeting.discussionSummary : '';
  const safeRawContent = typeof meeting.rawContent === 'string' ? meeting.rawContent : '';

  const issueCount = useMemo(() => {
    return safeTasks.filter(hasIssue).length;
  }, [safeTasks]);

  const filteredTasks = useMemo(() => {
    return safeTasks.filter((t) => {
      if (taskFilter === 'issues' && !hasIssue(t)) return false;
      if (departmentFilter !== 'all' && t.suggestedDepartment !== departmentFilter) {
        return false;
      }
      return true;
    });
  }, [safeTasks, taskFilter, departmentFilter]);

  // 5. Early return (ĐẶT SAU TẤT CẢ CÁC HOOKS để tuân thủ Rules of Hooks)
  if (!isOpen) return null;

  // Handlers
  const handleUpdateTask = (tempId: string, updates: Partial<ExtractedDraftTask>) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.tempId !== tempId) return t;
        const updated = { ...t, ...updates };

        // Người duyệt đã chọn lại người hoặc ban → cảnh báo khác ban hết tác dụng
        if (updates.suggestedAssigneeIds || updates.suggestedDepartment) {
          updated.warningMessages = (updated.warningMessages || []).filter((w) => !w.startsWith('Khác ban'));
        }

        // Đổi ban: nếu người đang chọn không thuộc ban mới thì reset
        if (updates.suggestedDepartment && updates.suggestedDepartment !== t.suggestedDepartment) {
          const currentAssignee = members.find((m) => m.id === updated.suggestedAssigneeId);
          if (!currentAssignee || currentAssignee.department !== updates.suggestedDepartment) {
            updated.suggestedAssigneeId = '';
            updated.suggestedAssigneeName = '';
            updated.suggestedAssigneeIds = [];
          }
        }

        // Khi người phụ trách thay đổi
        if (updates.suggestedAssigneeId) {
          const selectedMember = members.find((m) => m.id === updates.suggestedAssigneeId);
          if (selectedMember) {
            updated.suggestedAssigneeName = selectedMember.name;
            updated.suggestedDepartment = selectedMember.department;
            updated.hasAmbiguity = false;

            // Kiểm tra vắng mặt an toàn
            const isAbs = rawAbsentees.some(
              (abs) =>
                abs.toLowerCase().includes(selectedMember.name.toLowerCase()) ||
                selectedMember.name.toLowerCase().includes(abs.toLowerCase())
            );
            updated.isAbsentee = isAbs;
            const currentWarnings = Array.isArray(updated.warningMessages) ? updated.warningMessages : [];
            if (isAbs) {
              if (!currentWarnings.some((m) => m.includes('VẮNG HỌP'))) {
                updated.warningMessages = [
                  ...currentWarnings,
                  `Cảnh báo: ${selectedMember.name} VẮNG HỌP`,
                ];
              }
            } else {
              updated.warningMessages = currentWarnings.filter(
                (m) => !m.includes('VẮNG HỌP') && !m.includes('Quy tắc "Minh"') && !m.includes('TRÙNG TÊN')
              );
            }
          }
        }

        return updated;
      })
    );
  };

  const handleDeleteTask = (tempId: string) => {
    setTasks((prev) => prev.filter((t) => t.tempId !== tempId));
  };

  const handleAddNewTask = () => {
    const defaultMember = members[1] || members[0] || { id: 'mem-1', name: 'Thành viên', department: 'Học thuật' };
    const newTask: ExtractedDraftTask = {
      tempId: `draft-manual-${Date.now()}`,
      title: 'Công việc bổ sung mới',
      rawAssigneeText: defaultMember.name,
      suggestedAssigneeId: defaultMember.id,
      suggestedAssigneeName: defaultMember.name,
      suggestedAssigneeIds: [defaultMember.id],
      suggestedDepartment: defaultMember.department as Department,
      rawDeadlinetext: '7 ngày tới',
      suggestedDeadline: addDays(todayVN(), 7),
      verificationType: 'link_required',
      hasAmbiguity: false,
      ambiguityMatches: [],
      isAbsentee: false,
      warningMessages: [],
      approved: true,
      priority: 'high',
      reasoning: 'Lãnh đạo bổ sung thủ công',
    };
    setTasks((prev) => [...prev, newTask]);
  };

  const handleCopyRaw = () => {
    if (safeRawContent) {
      navigator.clipboard.writeText(safeRawContent);
      setCopiedRaw(true);
      setTimeout(() => setCopiedRaw(false), 2000);
    }
  };

  const handleFixPastDeadline = (tempId: string) => {
    const nextWeek = addDays(todayVN(), 7);
    handleUpdateTask(tempId, { suggestedDeadline: nextWeek });
  };

  /**
   * Ứng viên khi trùng tên: chỉ lấy trong ban của công việc.
   * Ưu tiên ứng viên AI nêu (đối chiếu lại với danh bạ), rồi người có họ tên đầy đủ
   * trong câu biên bản, rồi người trùng tên gọi, cuối cùng là cả ban.
   */
  const getAmbiguityCandidates = (task: ExtractedDraftTask): Member[] => {
    const deptMembers = (members || []).filter((m) => m && m.department === task.suggestedDepartment);
    const fromAI: Member[] = [];
    for (const match of Array.isArray(task.ambiguityMatches) ? task.ambiguityMatches : []) {
      const found =
        deptMembers.find((m) => match?.id && m.id === match.id) ||
        deptMembers.find((m) => match?.name && foldVN(m.name) === foldVN(match.name));
      if (found && !fromAI.includes(found)) fromAI.push(found);
    }
    if (fromAI.length > 0) return fromAI;

    const raw = foldVN(task.rawAssigneeText || '');
    const byFullName = deptMembers.filter((m) => raw.includes(foldVN(m.name)));
    if (byFullName.length > 0) return byFullName;

    const rawWords = new Set(raw.split(/[^a-z0-9]+/).filter(Boolean));
    const byGivenName = deptMembers.filter((m) => rawWords.has(foldVN(m.name).split(' ').pop() || ''));
    if (byGivenName.length > 0) return byGivenName;

    return deptMembers;
  };

  // Biên bản không ghi người chủ trì: mặc định là Chủ nhiệm hiện tại trong danh bạ
  const defaultChair = (members || []).find((m) => m.role === 'Chủ nhiệm' && (m.status ?? 'active') === 'active')?.name || '';

  const handlePublish = () => {
    const unresolvedTask = safeTasks.find((t) => !t.suggestedAssigneeId || t.hasAmbiguity);
    if (unresolvedTask) {
      toast(
        'Chưa thể ban hành',
        `Công việc "${unresolvedTask.title}" chưa được gán người phụ trách cụ thể hoặc còn trùng tên! Vui lòng chọn người trước khi ban hành.`,
        'warn'
      );
      return;
    }

    const finalMeeting: Meeting = {
      id: `meet-${Date.now()}`,
      title: typeof meeting.title === 'string' ? meeting.title : 'Biên bản họp Ban Điều Hành',
      date: typeof meeting.date === 'string' ? meeting.date : todayVN(),
      chairperson: typeof meeting.chairperson === 'string' && meeting.chairperson ? meeting.chairperson : defaultChair,
      secretary: typeof meeting.secretary === 'string' ? meeting.secretary : '',
      attendees: rawAttendees,
      absentees: rawAbsentees,
      discussionSummary: safeDiscussion,
      actionPlan: typeof meeting.actionPlan === 'string' ? meeting.actionPlan : '',
      rawContent: safeRawContent,
      taskCount: safeTasks.length,
      completedTaskCount: 0,
      createdAt: new Date().toISOString(),
    };

    onPublishTasks(finalMeeting, safeTasks);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#101828]/50 backdrop-blur-sm overflow-hidden">
      <div className="bg-surface border border-border rounded-2xl w-full max-w-[1560px] h-[95vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 text-fg">
        
        {/* 1. Modal Top Header */}
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between bg-surface shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-info-bg text-info border border-info-bar/30 shadow-2xs">
              <CheckCircle2 className="w-5 h-5 text-info" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-fg tracking-tight">
                  Đối soát và chuẩn hóa nhiệm vụ
                </h2>
                <div className="flex items-center gap-1.5">
                  <span className="bg-info-bg text-info text-xs px-2.5 py-0.5 rounded-full font-bold border border-info-bar/30">
                    {safeTasks.length} nhiệm vụ
                  </span>
                  {issueCount > 0 ? (
                    <span className="bg-warning-bg text-warning text-xs px-2.5 py-0.5 rounded-full font-bold border border-warning-bar/30 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-warning" />
                      {issueCount} cần lưu ý
                    </span>
                  ) : (
                    <span className="bg-success-bg text-success text-xs px-2.5 py-0.5 rounded-full font-bold border border-success-bar/30 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 text-success" />
                      Sẵn sàng ban hành
                    </span>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted hidden sm:block">
                Giao diện đối soát song song: Đối chiếu văn bản gốc bên trái và điều chỉnh nhiệm vụ bên phải trước khi ban hành
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Split Screen Desktop Toggle */}
            <button
              type="button"
              onClick={() => setIsSplitScreen(!isSplitScreen)}
              className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-border bg-surface-2 hover:bg-[#F2F4F7] text-fg transition cursor-pointer shadow-2xs"
              title="Bật/Tắt chế độ xem song song biên bản họp"
            >
              <Columns className="w-4 h-4 text-info" />
              <span>{isSplitScreen ? 'Tắt chia đôi màn hình' : 'Bật chia đôi màn hình'}</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-muted hover:text-fg hover:bg-surface-2 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 2. Meeting Details Strip */}
        <div className="bg-primary-light/70 px-5 py-2.5 border-b border-primary/15 text-xs flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-4 flex-wrap text-fg-2">
            <div>
              <span className="text-muted font-medium">Cuộc họp:</span>{' '}
              <strong className="text-fg font-bold">{meeting.title || 'Biên bản họp Ban Điều Hành'}</strong>
            </div>
            <div>
              <span className="text-muted font-medium">Ngày họp:</span>{' '}
              <strong className="text-info font-bold">{formatDateVN(meeting.date)}</strong>
            </div>
            <div>
              <span className="text-muted font-medium">Chủ trì:</span>{' '}
              <strong className="text-fg font-semibold">{meeting.chairperson || defaultChair || 'Chưa ghi'}</strong>
            </div>
            {meeting.secretary && (
              <div>
                <span className="text-muted font-medium">Thư ký:</span>{' '}
                <strong className="text-fg font-semibold">{meeting.secretary}</strong>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {rawAbsentees.length > 0 && (
              <div className="flex items-center gap-1.5 bg-danger-bg text-danger px-2.5 py-1 rounded-lg border border-danger-bar/30 font-medium shadow-2xs">
                <AlertTriangle className="w-3.5 h-3.5 text-danger shrink-0" />
                <span>
                  <strong className="font-bold">Vắng mặt:</strong> {rawAbsentees.join(', ')}
                </span>
              </div>
            )}

            {rawLatecomers.length > 0 && (
              <div className="flex items-center gap-1.5 bg-warning-bg text-warning px-2.5 py-1 rounded-lg border border-warning-bar/30 font-medium shadow-2xs">
                <Clock className="w-3.5 h-3.5 text-warning shrink-0" />
                <span>
                  <strong className="font-bold">Đi muộn:</strong> {rawLatecomers.join(', ')}
                </span>
              </div>
            )}
          </div>
        </div>

        {crossDeptRemoved > 0 && (
          <div className="mx-5 mt-2.5 p-2.5 bg-warning-bg border border-warning-bar/30 rounded-xl text-warning text-xs shrink-0 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
            <span>
              Đã ẩn <strong>{crossDeptRemoved}</strong> công việc thuộc ban khác khỏi kỳ họp riêng này. Những việc đó do Ban Điều hành xử lý ở kỳ họp toàn CLB.
            </span>
          </div>
        )}

        {/* 3. Mobile View Switcher (Tab BBH vs Tab Tasks) */}
        <div className="lg:hidden px-4 py-2 bg-surface border-b border-border flex items-center justify-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobileTab('bbh')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              mobileTab === 'bbh'
                ? 'bg-primary text-white shadow-2xs'
                : 'text-muted hover:text-fg'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Xem biên bản gốc</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('tasks')}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              mobileTab === 'tasks'
                ? 'bg-primary text-white shadow-2xs'
                : 'text-muted hover:text-fg'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Danh sách việc ({safeTasks.length})</span>
          </button>
        </div>

        {/* 4. Main Body: Split-Screen Content */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden bg-[#EEF2F7]">
          
          {/* CỘT TRÁI: Bản gốc Biên bản họp (Đối soát) */}
          {(isSplitScreen || mobileTab === 'bbh') && (
            <div
              className={`border-r border-border-strong/60 flex flex-col bg-[#EEF2F7] overflow-hidden ${
                isSplitScreen ? 'lg:col-span-5' : 'hidden'
              } ${mobileTab === 'bbh' ? 'col-span-1 flex' : 'hidden lg:flex'}`}
            >
              {/* Left Column Header */}
              <div className="p-3.5 border-b border-border bg-surface flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLeftTab('raw')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                      leftTab === 'raw'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-muted hover:bg-surface-2 hover:text-fg'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Toàn văn BBH</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab('summary')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
                      leftTab === 'summary'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-muted hover:bg-surface-2 hover:text-fg'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Điểm danh & Tóm tắt</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyRaw}
                  className="p-1.5 rounded-lg text-fg-2 hover:text-fg hover:bg-surface-2 transition cursor-pointer border border-border text-xs flex items-center gap-1 shadow-2xs bg-surface-2"
                  title="Sao chép văn bản biên bản họp"
                >
                  {copiedRaw ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-success" />
                      <span className="text-xs text-success font-semibold">Đã copy</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-muted" />
                      <span className="text-xs font-medium hidden sm:inline">Sao chép</span>
                    </>
                  )}
                </button>
              </div>

              {/* Left Column Search Input */}
              {leftTab === 'raw' && (
                <div className="px-3.5 py-2 border-b border-border bg-surface flex items-center gap-2 shrink-0">
                  <Search className="w-3.5 h-3.5 text-muted shrink-0" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Tìm từ khóa trong biên bản để đối chiếu..."
                    className="w-full text-xs bg-transparent focus:outline-none text-fg placeholder:text-muted font-medium"
                  />
                  {searchTerm && (
                    <button
                      onClick={() => setSearchTerm('')}
                      className="text-xs text-muted hover:text-fg px-1"
                      aria-label="Xóa từ khóa tìm kiếm"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              {/* Left Column Content Area */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {leftTab === 'raw' ? (
                  <div className="bg-surface border border-border rounded-xl p-5 shadow-sm font-mono text-xs text-fg whitespace-pre-wrap leading-relaxed select-text">
                    {safeRawContent ? (
                      searchTerm.trim() ? (
                        (() => {
                          try {
                            const escaped = searchTerm.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                            const regex = new RegExp(`(${escaped})`, 'gi');
                            return safeRawContent.split(regex).map((part, i) =>
                              part.toLowerCase() === searchTerm.trim().toLowerCase() ? (
                                <mark key={i} className="bg-warning-bg text-warning px-0.5 rounded font-bold">
                                  {part}
                                </mark>
                              ) : (
                                part
                              )
                            );
                          } catch {
                            return safeRawContent;
                          }
                        })()
                      ) : (
                        safeRawContent
                      )
                    ) : (
                      <div className="text-muted italic py-8 text-center font-sans">
                        Chưa có toàn văn biên bản họp. Bạn có thể xem tab "Điểm danh & Tóm tắt".
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    {/* Objectives */}
                    {safeObjectives && (
                      <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1 shadow-2xs">
                        <h4 className="font-bold text-fg flex items-center gap-1.5">
                          <ScrollText className="w-3.5 h-3.5 text-warning" />
                          <span>Mục tiêu cuộc họp</span>
                        </h4>
                        <p className="text-fg-2 leading-relaxed whitespace-pre-wrap">{safeObjectives}</p>
                      </div>
                    )}

                    {/* Attendees & Absentees Card */}
                    <div className="bg-surface rounded-xl border border-border p-3.5 space-y-3 shadow-2xs">
                      <h4 className="font-bold text-fg flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-info" />
                        <span>Danh sách điểm danh thành viên</span>
                      </h4>

                      <div className="space-y-2">
                        <div>
                          <span className="text-xs font-semibold text-muted block mb-1">
                            Có mặt tham gia ({rawAttendees.length}):
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {rawAttendees.length > 0 ? (
                              rawAttendees.map((name, i) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 bg-surface-2 text-fg rounded-md text-xs font-medium border border-border"
                                >
                                  {name}
                                </span>
                              ))
                            ) : (
                              <span className="text-muted italic">Không có dữ liệu</span>
                            )}
                          </div>
                        </div>

                        {rawAbsentees.length > 0 && (
                          <div className="pt-1">
                            <span className="text-xs font-semibold text-danger block mb-1">
                              Vắng mặt ({rawAbsentees.length}):
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {rawAbsentees.map((name, i) => (
                                <span
                                  key={i}
                                  className="px-2 py-0.5 bg-danger-bg text-danger rounded-md text-xs font-bold border border-danger-bar/30"
                                >
                                  {name}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Discussion & Action plan */}
                    {safeDiscussion && (
                      <div className="bg-surface rounded-xl border border-border p-3.5 space-y-1 shadow-2xs">
                        <h4 className="font-bold text-fg">Tóm tắt nội dung thảo luận</h4>
                        <p className="text-fg-2 whitespace-pre-wrap leading-relaxed">
                          {safeDiscussion}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* CỘT PHẢI: Danh sách việc trích xuất & Chuẩn hóa */}
          <div
            className={`flex flex-col bg-[#EEF2F7] overflow-hidden ${
              isSplitScreen ? 'lg:col-span-7' : 'lg:col-span-12'
            } ${mobileTab === 'tasks' ? 'col-span-1 flex' : 'hidden lg:flex'}`}
          >
            {/* Right Column Header Controls */}
            <div className="p-3.5 border-b border-border bg-surface flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-fg-2">Bộ lọc xem:</span>
                <div className="inline-flex p-0.5 bg-surface rounded-lg border border-border">
                  <button
                    type="button"
                    onClick={() => setTaskFilter('all')}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                      taskFilter === 'all'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-muted hover:text-fg'
                    }`}
                  >
                    Tất cả ({safeTasks.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaskFilter('issues')}
                    className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer flex items-center gap-1 ${
                      taskFilter === 'issues'
                        ? 'bg-amber-600 text-white shadow-2xs'
                        : 'text-muted hover:text-fg'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3" />
                    <span>Cần xử lý ({issueCount})</span>
                  </button>
                </div>
              </div>

              {/* Department Filter */}
              <div className="flex items-center gap-2">
                <select
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-surface border border-border text-xs font-bold text-fg focus:outline-none focus:border-primary shadow-2xs cursor-pointer"
                >
                  <option value="all">Tất cả các ban</option>
                  {allowedDepartments.map((dept) => (
                    <option key={dept} value={dept} className="bg-surface text-fg">
                      {departmentLabel(dept)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Tasks Cards List */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {filteredTasks.length === 0 ? (
                <div className="py-12 text-center space-y-2 bg-surface-2 rounded-2xl border border-border p-8 shadow-xs">
                  <CheckCircle2 className="w-10 h-10 text-success mx-auto" />
                  <h4 className="text-sm font-bold text-fg">Không có công việc nào cần xử lý</h4>
                  <p className="text-xs text-muted">
                    Tất cả các công việc đã được gán đầy đủ người phụ trách và không có cảnh báo.
                  </p>
                </div>
              ) : (
                filteredTasks.map((task) => {
                  const originalIndex = safeTasks.findIndex((t) => t.tempId === task.tempId);
                  const isMinhAmbiguity = task.hasAmbiguity;
                  const isAbsent = task.isAbsentee;
                  // Giao nhiều người: nêu đúng người vắng trong nhóm, không mặc định là người phụ trách chính
                  const absentNames = members
                    .filter((m) => (task.suggestedAssigneeIds || []).includes(m.id))
                    .filter((m) => rawAbsentees.some((a) => a.toLowerCase().includes(m.name.toLowerCase())))
                    .map((m) => m.name)
                    .join(', ');
                  const isPastDeadline = !!task.suggestedDeadline && task.suggestedDeadline < todayISO();

                  return (
                    <div
                      key={task.tempId}
                      className={`p-4 sm:p-5 rounded-2xl border transition duration-200 relative shadow-sm ${
                        isMinhAmbiguity
                          ? 'border-2 border-warning-bar/30 bg-warning-bg'
                          : isAbsent
                          ? 'border-2 border-danger-bar/30 bg-danger-bg'
                          : `bg-surface border border-border border-l-4 ${DEPT_ACCENT[task.suggestedDepartment] || 'border-l-border-strong'} hover:shadow-md`
                      }`}
                    >
                      {/* Task Card Header */}
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs ${DEPT_BADGE[task.suggestedDepartment] || 'bg-surface-2 text-fg border border-border'}`}>
                            {originalIndex + 1}
                          </span>

                          {/* Department Selector */}
                          <select
                            value={task.suggestedDepartment}
                            onChange={(e) =>
                              handleUpdateTask(task.tempId, {
                                suggestedDepartment: e.target.value as Department,
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg border text-xs font-bold cursor-pointer shadow-2xs ${
                              task.suggestedDepartment === 'Học thuật'
                                ? 'bg-sky-50 border-sky-200 text-sky-800'
                                : task.suggestedDepartment === 'Truyền thông'
                                ? 'bg-violet-50 border-violet-200 text-violet-700'
                                : task.suggestedDepartment === 'Sự kiện'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : task.suggestedDepartment === 'Đối ngoại'
                                ? 'bg-blue-50 border-blue-200 text-blue-800'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            {allowedDepartments.map((dept) => (
                              <option key={dept} value={dept} className="bg-surface text-fg">
                                {departmentLabel(dept)}
                              </option>
                            ))}
                          </select>

                          {/* Verification Type Toggle */}
                          <div className="inline-flex rounded-lg bg-surface p-0.5 border border-border text-xs">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateTask(task.tempId, {
                                  verificationType: 'link_required',
                                })
                              }
                              className={`px-2.5 py-1 rounded-md flex items-center gap-1 font-bold transition cursor-pointer ${
                                task.verificationType === 'link_required'
                                  ? 'bg-primary text-white shadow-2xs'
                                  : 'text-muted hover:text-fg'
                              }`}
                            >
                              <LinkIcon className="w-3 h-3" />
                              <span>Cần link</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateTask(task.tempId, {
                                  verificationType: 'report_required',
                                })
                              }
                              className={`px-2.5 py-1 rounded-md flex items-center gap-1 font-bold transition cursor-pointer ${
                                task.verificationType === 'report_required'
                                  ? 'bg-primary text-white shadow-2xs'
                                  : 'text-muted hover:text-fg'
                              }`}
                            >
                              <FileCheck className="w-3 h-3" />
                              <span>Cần báo cáo</span>
                            </button>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteTask(task.tempId)}
                          className="p-1.5 rounded-lg text-muted hover:text-danger hover:bg-danger-bg border border-transparent hover:border-danger-bar/30 transition cursor-pointer"
                          title="Xóa công việc này"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Task Title & Description Input */}
                      <div className="mb-3 space-y-2">
                        <input
                          type="text"
                          value={task.title}
                          onChange={(e) =>
                            handleUpdateTask(task.tempId, { title: e.target.value })
                          }
                          className="w-full px-3.5 py-2 bg-surface border border-border rounded-xl text-sm font-bold text-fg placeholder:text-muted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-inner"
                          placeholder="Tiêu đề nhiệm vụ..."
                        />
                        <textarea
                          value={task.description || ''}
                          onChange={(e) =>
                            handleUpdateTask(task.tempId, { description: e.target.value })
                          }
                          rows={2}
                          className="w-full px-3.5 py-2 bg-[#F5F7FA] border border-border rounded-xl text-xs text-fg-2 placeholder:text-muted focus:bg-surface-2 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary resize-none shadow-inner leading-relaxed"
                          placeholder="Mô tả chi tiết công việc hoặc ghi chú yêu cầu (AI tự động điền nếu biên bản có ghi rõ)..."
                        />
                      </div>

                      {/* SPECIAL AI LOGIC WARNINGS */}
                      
                      {/* 1. Trùng tên thành viên Warning */}
                      {isMinhAmbiguity && (
                        <div className="mb-3.5 p-3.5 bg-warning-bg border border-warning-bar/30 rounded-xl text-xs space-y-2.5 animate-in fade-in duration-150 shadow-2xs">
                          <div className="flex items-center gap-2 font-bold text-warning">
                            <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
                            <span>Trùng tên: tên "{task.rawAssigneeText}" trùng với nhiều thành viên</span>
                          </div>
                          <p className="text-warning font-medium">
                            Biên bản họp ghi: <em>"{task.rawAssigneeText}"</em>. AI không tự ý suy đoán. Vui lòng bấm chọn người phụ trách trong {departmentLabel(task.suggestedDepartment)} bên dưới, hoặc tìm ở ô Người phụ trách:
                          </p>
                          <div className="flex flex-wrap gap-2 pt-0.5">
                            {getAmbiguityCandidates(task).map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() =>
                                  handleUpdateTask(task.tempId, {
                                    suggestedAssigneeId: m.id,
                                    suggestedAssigneeName: m.name,
                                    suggestedDepartment: m.department,
                                    suggestedAssigneeIds: [m.id],
                                    hasAmbiguity: false,
                                  })
                                }
                                className="px-3 py-1.5 rounded-lg bg-surface-2 hover:bg-amber-500 hover:text-fg text-warning border border-warning-bar/30 text-xs font-bold flex items-center gap-1.5 transition active:scale-95 cursor-pointer shadow-2xs"
                              >
                                <UserCheck className="w-3.5 h-3.5 text-warning" />
                                <span>{m.name}</span>
                                <span className="opacity-80 font-normal">({m.role})</span>
                              </button>
                            ))}
                            {getAmbiguityCandidates(task).length === 0 && (
                              <span className="text-warning">
                                {departmentLabel(task.suggestedDepartment)} chưa có thành viên. Hãy đổi ban của công việc.
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {/* 2. Cảnh báo hạn chót đã qua */}
                      {isPastDeadline && (
                        <div className="mb-3.5 p-3 bg-warning-bg border border-warning-bar/30 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-warning font-medium shadow-2xs">
                          <div className="flex items-center gap-2 font-bold text-warning">
                            <Calendar className="w-4 h-4 text-warning shrink-0" />
                            <span>
                              Hạn chót <strong>{task.suggestedDeadline}</strong> đã ở quá khứ (do AI hiểu nhầm năm).
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleFixPastDeadline(task.tempId)}
                            className="px-2.5 py-1 rounded-md bg-orange-600 text-white font-bold hover:bg-orange-500 transition cursor-pointer self-start sm:self-auto shrink-0 shadow-2xs"
                          >
                            + Đổi sang 7 ngày tới
                          </button>
                        </div>
                      )}

                      {/* 3. Cảnh báo vắng mặt */}
                      {isAbsent && (
                        <div className="mb-3.5 p-3 bg-danger-bg border border-danger-bar/30 rounded-xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-danger shadow-2xs">
                          <div className="flex items-center gap-2 font-bold text-danger">
                            <AlertTriangle className="w-4 h-4 text-danger shrink-0" />
                            <span>
                              Vắng mặt: <strong>{absentNames || task.suggestedAssigneeName}</strong> có trong danh sách vắng họp của biên bản này
                            </span>
                          </div>
                          <span className="text-xs text-danger font-bold self-start sm:self-auto">
                            Cân nhắc chọn lại người khác bên dưới
                          </span>
                        </div>
                      )}

                      {/* 4. Người khác ban đã bị bỏ: báo để người duyệt chọn bù nếu cần */}
                      {crossDeptWarning(task) && (
                        <div className="mb-3.5 p-3 bg-warning-bg border border-warning-bar/30 rounded-xl text-xs flex items-center gap-2 text-warning font-bold shadow-2xs">
                          <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
                          <span>{crossDeptWarning(task)}. Kiểm tra lại người phụ trách bên dưới.</span>
                        </div>
                      )}

                      {/* Assignee & Deadline Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs pt-1">
                        {/* Assignee Selector */}
                        <div>
                          <label className="block text-fg-2 font-bold mb-1.5 flex items-center gap-1.5">
                            <UserCheck className="w-3.5 h-3.5 text-info" />
                            <span>Người phụ trách (chọn nhiều người hoặc cả ban):</span>
                          </label>
                          <AssigneeMultiSelect
                            darkMode={true}
                            members={members.filter((m) => m.department === task.suggestedDepartment)}
                            selectedIds={
                              task.suggestedAssigneeIds ||
                              (task.suggestedAssigneeId ? [task.suggestedAssigneeId] : [])
                            }
                            onChange={(ids) =>
                              handleUpdateTask(task.tempId, {
                                suggestedAssigneeIds: ids,
                                suggestedAssigneeId: ids[0] || '',
                              })
                            }
                          />
                          <p className="text-xs text-muted font-medium mt-1">
                            Người đầu tiên được chọn là người phụ trách chính nhận đôn đốc.
                          </p>
                        </div>

                        {/* Deadline Selector */}
                        <div>
                          <label className="block text-fg-2 font-bold mb-1.5 flex items-center justify-between">
                            <span className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-info" />
                              <span>Hạn chót cụ thể (Deadline):</span>
                            </span>
                            {task.rawDeadlinetext && (
                              <span className="text-xs text-muted font-normal italic">
                                (Gốc: {task.rawDeadlinetext})
                              </span>
                            )}
                          </label>
                          <input
                            type="date"
                            value={task.suggestedDeadline}
                            onChange={(e) =>
                              handleUpdateTask(task.tempId, {
                                suggestedDeadline: e.target.value,
                              })
                            }
                            className="w-full px-3 py-2 bg-surface border border-border rounded-lg text-xs font-bold text-fg focus:outline-none focus:border-primary shadow-inner"
                          />
                        </div>
                      </div>

                    </div>
                  );
                })
              )}

              {/* Add manual task button */}
              <button
                type="button"
                onClick={handleAddNewTask}
                className="w-full py-3.5 rounded-2xl border-2 border-dashed border-border hover:border-primary hover:bg-info-bg text-fg-2 hover:text-fg text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer bg-surface-2"
              >
                <Plus className="w-4 h-4 text-info" />
                <span>Thêm công việc thủ công nếu AI trích xuất thiếu</span>
              </button>
            </div>
          </div>

        </div>

        {/* 5. Modal Footer */}
        <div className="px-6 py-3.5 border-t border-border bg-surface flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-fg-2 flex items-center gap-2">
            <span className="font-bold text-fg">Đã kiểm tra {safeTasks.length} công việc.</span>
            <span className="text-muted hidden md:inline">|</span>
            <span className="text-warning font-semibold hidden md:inline">
              Việc chưa có người phụ trách hoặc còn trùng tên phải được xử lý trước khi ban hành.
            </span>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-bold text-muted hover:text-fg hover:bg-surface-2 transition cursor-pointer w-full sm:w-auto border border-border"
            >
              Quay lại
            </button>

            <button
              type="button"
              onClick={handlePublish}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer w-full sm:w-auto"
            >
              <CheckCircle2 className="w-4 h-4 text-fg" />
              <span>Phê Duyệt & Ban Hành Nhiệm Vụ</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
