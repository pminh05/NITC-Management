import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search, Users } from 'lucide-react';
import { Member } from '../types';
import { foldVN } from '../utils/text';

/** Chiều cao bảng chọn (px): tối đa khi đủ chỗ, tối thiểu khi chật; khoảng cách tới ô bấm. */
const PANEL_MAX_HEIGHT = 320;
const PANEL_MIN_HEIGHT = 160;
const PANEL_GAP = 8;

interface AssigneeMultiSelectProps {
  members: Member[]; // danh sách đã lọc theo ban
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  darkMode?: boolean;
}

/**
 * Chọn nhiều người phụ trách: ô tìm kiếm (không phân biệt dấu), checkbox từng thành viên
 * và nút "Chọn tất cả (cả ban)".
 * Người đầu tiên trong danh sách là phụ trách chính.
 */
export const AssigneeMultiSelect: React.FC<AssigneeMultiSelectProps> = ({
  members,
  selectedIds,
  onChange,
  darkMode = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  // Mở danh sách thì đặt con trỏ vào ô tìm kiếm; đóng thì xóa từ khóa
  useEffect(() => {
    if (open) searchRef.current?.focus({ preventScroll: true });
    else setQuery('');
  }, [open]);

  // Hướng mở: phía dưới không đủ chỗ (bị khung cuộn hoặc mép màn hình che) thì mở lên trên
  const [dropUp, setDropUp] = useState(false);
  const [panelMaxHeight, setPanelMaxHeight] = useState(PANEL_MAX_HEIGHT);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const el = wrapRef.current;
      if (!el) return;
      // Vùng nhìn thấy = màn hình giao với mọi khung cha có cắt nội dung (overflow khác visible)
      let top = 0;
      let bottom = window.innerHeight;
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowY)) {
          const r = p.getBoundingClientRect();
          top = Math.max(top, r.top);
          bottom = Math.min(bottom, r.bottom);
        }
      }
      const rect = el.getBoundingClientRect();
      const below = bottom - rect.bottom - PANEL_GAP;
      const above = rect.top - top - PANEL_GAP;
      const up = below < Math.min(PANEL_MAX_HEIGHT, PANEL_MIN_HEIGHT * 1.5) && above > below;
      setDropUp(up);
      setPanelMaxHeight(Math.max(PANEL_MIN_HEIGHT, Math.min(PANEL_MAX_HEIGHT, up ? above : below)));
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true); // true: bắt cả cuộn trong các khung con
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  const safeMembers = Array.isArray(members) ? members : [];
  const safeSelectedIds = Array.isArray(selectedIds) ? selectedIds : [];

  const q = foldVN(query);
  const visibleMembers = q
    ? safeMembers.filter((m) => foldVN(`${m.name} ${m.role || ''}`).includes(q))
    : safeMembers;

  const allSelected = safeMembers.length > 0 && safeMembers.every((m) => safeSelectedIds.includes(m.id));
  const firstName = safeMembers.find((m) => m.id === safeSelectedIds[0])?.name;

  const summary = (() => {
    if (safeSelectedIds.length === 0) return '-- Chưa chọn người phụ trách --';
    if (allSelected) return `👥 Cả ban (${safeMembers.length} người)`;
    if (safeSelectedIds.length === 1) return firstName || '1 người';
    return `${firstName} +${safeSelectedIds.length - 1} người`;
  })();

  const toggle = (id: string) => {
    if (safeSelectedIds.includes(id)) {
      onChange(safeSelectedIds.filter((x) => x !== id));
    } else {
      onChange([...safeSelectedIds, id]);
    }
  };

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-1.5 px-3 py-2 border rounded-lg text-xs font-medium text-left transition shadow-2xs ${
          darkMode
            ? selectedIds.length === 0
              ? 'bg-warning-bg border-warning-bar/30 text-warning hover:bg-warning-bg'
              : 'bg-surface border-border text-fg hover:border-border-strong'
            : selectedIds.length === 0
            ? 'border-amber-400 text-amber-800 bg-amber-50/70 hover:bg-amber-50'
            : 'border-border-strong text-fg hover:border-border-strong bg-surface'
        }`}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" />
      </button>

      {open && (
        <div
          style={{ maxHeight: panelMaxHeight }}
          className={`absolute z-30 ${dropUp ? 'bottom-full mb-1' : 'top-full mt-1'} w-full min-w-[240px] overflow-y-auto rounded-xl shadow-2xl animate-in fade-in zoom-in-95 duration-150 ${
            darkMode
              ? 'bg-surface border border-border text-fg '
              : 'bg-surface border border-border text-fg shadow-xl'
          }`}
        >
          {/* Chọn tất cả / Bỏ chọn + ô tìm kiếm (dính trên cùng khi cuộn) */}
          <div
            className={`sticky top-0 px-2.5 py-2 space-y-2 border-b z-10 backdrop-blur ${
              darkMode
                ? 'bg-surface-2 border-border'
                : 'bg-surface-2 border-border'
            }`}
          >
            <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChange(safeMembers.map((m) => m.id))}
              disabled={safeMembers.length === 0}
              className={`flex-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1 ${
                allSelected
                  ? 'bg-primary text-white shadow-xs'
                  : darkMode
                  ? 'bg-info-bg text-info hover:bg-info-bg border border-info-bar/30'
                  : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
              }`}
            >
              <Users className="w-3 h-3" />
              Chọn tất cả ({safeMembers.length})
            </button>
            <button
              type="button"
              onClick={() => onChange([])}
              disabled={safeSelectedIds.length === 0}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold disabled:opacity-40 transition cursor-pointer border ${
                darkMode
                  ? 'bg-surface-2 text-fg-2 hover:bg-[#F2F4F7] hover:text-fg border-border'
                  : 'bg-[#F2F4F7] text-muted hover:bg-[#EAECF0] border-border'
              }`}
            >
              Bỏ chọn
            </button>
            </div>

          {safeMembers.length > 0 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setOpen(false);
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      if (visibleMembers.length > 0) toggle(visibleMembers[0].id);
                    }
                  }}
                  placeholder="Tìm theo tên hoặc chức vụ..."
                  aria-label="Tìm người phụ trách"
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-border bg-surface text-fg placeholder:text-muted focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                />
              </div>
          )}
          </div>

          {safeMembers.length === 0 && (
            <div className="px-3 py-4 text-xs text-muted text-center">
              Ban này chưa có thành viên
            </div>
          )}
          {safeMembers.length > 0 && visibleMembers.length === 0 && (
            <div className="px-3 py-3 text-xs text-muted text-center">
              Không tìm thấy thành viên phù hợp
            </div>
          )}
          <div className="py-1">
            {visibleMembers.map((m) => {
              const checked = safeSelectedIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggle(m.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition cursor-pointer ${
                    darkMode
                      ? checked
                        ? 'bg-info-bg hover:bg-info-bg'
                        : 'hover:bg-surface-2'
                      : checked
                      ? 'bg-blue-50/60 hover:bg-blue-50'
                      : 'hover:bg-surface-2'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition ${
                      checked
                        ? 'bg-primary border-primary text-white shadow-2xs'
                        : darkMode
                        ? 'border-border-strong bg-surface'
                        : 'border-border-strong bg-surface'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3 stroke-[3]" />}
                  </span>
                  <span
                    className={`text-xs truncate flex-1 font-medium ${
                      darkMode ? 'text-fg' : 'text-fg'
                    }`}
                  >
                    {m.name}
                    <span className="text-muted font-normal ml-1">({m.role})</span>
                  </span>
                  {safeSelectedIds[0] === m.id && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold shrink-0 border ${
                        darkMode
                          ? 'bg-warning-bg text-warning border-warning-bar/30'
                          : 'bg-amber-100 text-amber-800 border-amber-200'
                      }`}
                    >
                      phụ trách chính
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
