/** Chuẩn hóa chuỗi tiếng Việt để so khớp, tìm kiếm: chữ thường, bỏ dấu, đ -> d, gộp khoảng trắng. */
export function foldVN(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Tên ban để hiển thị: "Học thuật" -> "Ban Học thuật", "Ban Chủ nhiệm" giữ nguyên. */
export function departmentLabel(department: string): string {
  return department.startsWith('Ban ') ? department : `Ban ${department}`;
}
