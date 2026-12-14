import type { WeightUnit } from '@/domain/schemas';

/**
 * Thông số một bánh tạ chuẩn dùng cho máy tính lắp tạ trực quan.
 */
export interface PlateSpec {
  weight: number;
  unit: WeightUnit;
  colorHex: string;
  label: string;
  diameterRatio: number;
}

/**
 * Bộ bánh tạ chuẩn IPF hệ kilôgam (kg).
 */
export const STANDARD_PLATES_KG: readonly PlateSpec[] = [
  { weight: 25, unit: 'kg', colorHex: '#DC2626', label: '25 kg', diameterRatio: 1.0 },
  { weight: 20, unit: 'kg', colorHex: '#2563EB', label: '20 kg', diameterRatio: 1.0 },
  { weight: 15, unit: 'kg', colorHex: '#EAB308', label: '15 kg', diameterRatio: 0.9 },
  { weight: 10, unit: 'kg', colorHex: '#16A34A', label: '10 kg', diameterRatio: 0.8 },
  { weight: 5, unit: 'kg', colorHex: '#F8FAFC', label: '5 kg', diameterRatio: 0.68 },
  { weight: 2.5, unit: 'kg', colorHex: '#1E293B', label: '2.5 kg', diameterRatio: 0.56 },
  { weight: 1.25, unit: 'kg', colorHex: '#94A3B8', label: '1.25 kg', diameterRatio: 0.48 },
];

/**
 * Bộ bánh tạ chuẩn hệ pound (lb).
 */
export const STANDARD_PLATES_LB: readonly PlateSpec[] = [
  { weight: 45, unit: 'lb', colorHex: '#2563EB', label: '45 lb', diameterRatio: 1.0 },
  { weight: 35, unit: 'lb', colorHex: '#EAB308', label: '35 lb', diameterRatio: 0.92 },
  { weight: 25, unit: 'lb', colorHex: '#16A34A', label: '25 lb', diameterRatio: 0.84 },
  { weight: 10, unit: 'lb', colorHex: '#F8FAFC', label: '10 lb', diameterRatio: 0.72 },
  { weight: 5, unit: 'lb', colorHex: '#1E293B', label: '5 lb', diameterRatio: 0.6 },
  { weight: 2.5, unit: 'lb', colorHex: '#94A3B8', label: '2.5 lb', diameterRatio: 0.5 },
];

export const DEFAULT_PLATE_WEIGHTS_KG = STANDARD_PLATES_KG.map((p) => p.weight);
export const DEFAULT_PLATE_WEIGHTS_LB = STANDARD_PLATES_LB.map((p) => p.weight);

/**
 * Danh sách thanh đòn chuẩn phổ biến tại phòng gym.
 */
export const STANDARD_BARBELLS = [
  { id: 'olympic_20kg', nameVi: 'Đòn Olympic nam (20 kg / 45 lb)', weightKg: 20, weightLb: 45 },
  { id: 'womens_15kg', nameVi: 'Đòn Olympic nữ (15 kg / 35 lb)', weightKg: 15, weightLb: 35 },
  { id: 'ez_bar_10kg', nameVi: 'Đòn cong EZ-Bar (10 kg / 22 lb)', weightKg: 10, weightLb: 22 },
  { id: 'ez_bar_7_5kg', nameVi: 'Đòn cong EZ-Bar nhẹ (7.5 kg / 16.5 lb)', weightKg: 7.5, weightLb: 16.5 },
  { id: 'smith_bar', nameVi: 'Thanh khung Smith (15 kg / 33 lb)', weightKg: 15, weightLb: 33 },
] as const;
