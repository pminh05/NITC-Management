import React from 'react';
import { Building2, Crown, GraduationCap, Handshake, Megaphone, PartyPopper, type LucideIcon } from 'lucide-react';

/** Biểu tượng nét cho từng ban — cùng bộ với thanh bên (Sidebar), dùng thay emoji. */
export const DEPT_ICONS: Record<string, LucideIcon> = {
  'Học thuật': GraduationCap,
  'Truyền thông': Megaphone,
  'Sự kiện': PartyPopper,
  'Đối ngoại': Handshake,
  'Ban Chủ nhiệm': Crown,
};

/** Thứ tự các ban dùng cho bộ lọc và danh sách chọn. */
export const DEPARTMENTS = Object.keys(DEPT_ICONS);

export const DeptIcon: React.FC<{ dept: string; className?: string }> = ({ dept, className = 'size-4' }) => {
  const Icon = DEPT_ICONS[dept] || Building2;
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
};
