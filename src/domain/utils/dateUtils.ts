/**
 * Các hàm tiện ích xử lý ngày giờ chuẩn ISO và định dạng tiếng Việt.
 */

const VIETNAMESE_WEEKDAYS = [
  'Chủ nhật',
  'Thứ hai',
  'Thứ ba',
  'Thứ tư',
  'Thứ năm',
  'Thứ sáu',
  'Thứ bảy',
] as const;

/**
 * Lấy thời điểm hiện tại dạng chuỗi ISO 8601.
 */
export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Trả về ngày theo múi giờ địa phương ở định dạng YYYY-MM-DD.
 */
export function toLocalDateKey(dateInput: Date | string = new Date()): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) {
    throw new Error('Ngày truyền vào không hợp lệ.');
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Tính số giờ chênh lệch giữa hai mốc thời gian (giá trị dương nếu to > from).
 */
export function diffHours(fromIso: string, toIso: string = nowIso()): number {
  const fromMs = Date.parse(fromIso);
  const toMs = Date.parse(toIso);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
    return 0;
  }
  return (toMs - fromMs) / (1000 * 60 * 60);
}

/**
 * Định dạng ngày giờ thân thiện bằng tiếng Việt (ví dụ: "Thứ hai, 13/12/2026 08:30").
 */
export function formatDateTimeVi(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return 'Không xác định';
  }
  const weekday = VIETNAMESE_WEEKDAYS[date.getDay()] ?? '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${weekday}, ${day}/${month}/${year} ${hours}:${minutes}`;
}

/**
 * Định dạng thời lượng tính bằng giây sang MM:SS (ví dụ: 90 -> "01:30").
 */
export function formatDurationSeconds(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
