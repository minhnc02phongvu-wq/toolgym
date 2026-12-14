import type { WeightUnit } from '@/domain/schemas';

const KG_TO_LB = 2.2046226218;
const LB_TO_KG = 0.45359237;

/**
 * Làm tròn giá trị theo bước nhảy nhỏ nhất (ví dụ: 2.5 kg hoặc 0.5 kg).
 */
export function roundToStep(value: number, step = 0.5): number {
  if (!Number.isFinite(value) || step <= 0) {
    return 0;
  }
  return Math.round(value / step) * step;
}

/**
 * Chuyển đổi khối lượng giữa kg và lb, giữ 2 chữ số thập phân mặc định.
 */
export function convertWeight(
  value: number,
  fromUnit: WeightUnit,
  toUnit: WeightUnit,
  decimals = 1
): number {
  if (!Number.isFinite(value) || value < 0) {
    return 0;
  }
  if (fromUnit === toUnit) {
    return Number(value.toFixed(decimals));
  }
  const raw = fromUnit === 'kg' ? value * KG_TO_LB : value * LB_TO_KG;
  const factor = 10 ** decimals;
  return Math.round(raw * factor) / factor;
}

/**
 * Chuẩn hóa khối lượng bất kỳ về đơn vị kg để phục vụ tính toán nội bộ.
 */
export function toKilograms(value: number, unit: WeightUnit): number {
  return convertWeight(value, unit, 'kg', 2);
}

/**
 * Định dạng chuỗi hiển thị khối lượng kèm đơn vị (ví dụ: "80 kg" hoặc "176.5 lb").
 */
export function formatWeight(value: number, unit: WeightUnit): string {
  const rounded = Number.isInteger(value) ? value.toString() : value.toFixed(1);
  return `${rounded} ${unit}`;
}
