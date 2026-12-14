/**
 * Bảng quy đổi RPE (Rating of Perceived Exertion) sang % 1RM và RIR (Reps In Reserve).
 * Tham chiếu chuẩn Mike Tuchscherer / Reactive Training Systems.
 */

export interface RpeLevelDescription {
  rpe: number;
  rir: number;
  labelVi: string;
  descriptionVi: string;
}

export const RPE_DESCRIPTIONS: readonly RpeLevelDescription[] = [
  { rpe: 10, rir: 0, labelVi: 'RPE 10 (Tối đa)', descriptionVi: 'Hết sức hoàn toàn, không thể thêm rep nào.' },
  { rpe: 9.5, rir: 0.5, labelVi: 'RPE 9.5', descriptionVi: 'Có thể tăng thêm chút tạ nhưng không chắc thêm được 1 rep.' },
  { rpe: 9, rir: 1, labelVi: 'RPE 9 (Còn 1 rep)', descriptionVi: 'Có thể thực hiện thêm đúng 1 rep nữa.' },
  { rpe: 8.5, rir: 1.5, labelVi: 'RPE 8.5', descriptionVi: 'Chắc chắn còn 1 rep, có thể cố được 2 rep.' },
  { rpe: 8, rir: 2, labelVi: 'RPE 8 (Còn 2 rep)', descriptionVi: 'Có thể thực hiện thêm 2 rep nữa với kỹ thuật tốt.' },
  { rpe: 7.5, rir: 2.5, labelVi: 'RPE 7.5', descriptionVi: 'Còn khoảng 2-3 rep dự trữ.' },
  { rpe: 7, rir: 3, labelVi: 'RPE 7 (Còn 3 rep)', descriptionVi: 'Tốc độ thanh đòn nhanh, còn 3 rep dự trữ.' },
  { rpe: 6, rir: 4, labelVi: 'RPE 6 (Nhẹ - Khởi động)', descriptionVi: 'Còn 4 rep dự trữ, phù hợp khởi động hoặc tập tốc độ.' },
] as const;

/**
 * Bảng phần trăm 1RM theo [RPE][Reps từ 1..10].
 */
const RPE_PERCENT_MATRIX: Record<number, readonly number[]> = {
  10: [1.0, 0.955, 0.922, 0.892, 0.863, 0.837, 0.811, 0.786, 0.762, 0.739],
  9.5: [0.978, 0.939, 0.907, 0.878, 0.85, 0.824, 0.799, 0.774, 0.751, 0.728],
  9: [0.955, 0.922, 0.892, 0.863, 0.837, 0.811, 0.786, 0.762, 0.739, 0.717],
  8.5: [0.939, 0.907, 0.878, 0.85, 0.824, 0.799, 0.774, 0.751, 0.728, 0.706],
  8: [0.922, 0.892, 0.863, 0.837, 0.811, 0.786, 0.762, 0.739, 0.717, 0.695],
  7.5: [0.907, 0.878, 0.85, 0.824, 0.799, 0.774, 0.751, 0.728, 0.706, 0.685],
  7: [0.892, 0.863, 0.837, 0.811, 0.786, 0.762, 0.739, 0.717, 0.695, 0.674],
  6.5: [0.878, 0.85, 0.824, 0.799, 0.774, 0.751, 0.728, 0.706, 0.685, 0.665],
  6: [0.863, 0.837, 0.811, 0.786, 0.762, 0.739, 0.717, 0.695, 0.674, 0.654],
};

/**
 * Tra cứu phần trăm 1RM tương ứng với số reps (1..10) và RPE (6..10).
 */
export function getPercent1RMByRpe(reps: number, rpe: number): number {
  const clampedReps = Math.max(1, Math.min(10, Math.round(reps)));
  const normalizedRpe = Math.max(6, Math.min(10, Math.round(rpe * 2) / 2));
  const row = RPE_PERCENT_MATRIX[normalizedRpe] ?? RPE_PERCENT_MATRIX[8]!;
  return row[clampedReps - 1] ?? 0.75;
}

/**
 * Ước tính 1RM có xét đến chỉ số RPE thực tế của hiệp tập.
 */
export function estimate1RMWithRpe(weight: number, reps: number, rpe: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  const effectiveReps = reps + Math.max(0, 10 - rpe);
  if (reps <= 10 && rpe >= 6 && rpe <= 10) {
    const pct = getPercent1RMByRpe(reps, rpe);
    return Number((weight / pct).toFixed(1));
  }
  return Number((weight * (1 + effectiveReps / 30)).toFixed(1));
}
