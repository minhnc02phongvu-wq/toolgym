/**
 * Các công thức ước tính mức tạ tối đa 1 lần nâng (1RM - One-Rep Maximum).
 */

export type OneRepMaxFormula = 'epley' | 'brzycki' | 'lombardi' | 'average';

/**
 * Tính 1RM ước tính theo công thức Epley: w * (1 + r / 30).
 */
export function calcEpley1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

/**
 * Tính 1RM ước tính theo công thức Brzycki: w * (36 / (37 - r)).
 */
export function calcBrzycki1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return weight;
  // Brzycki mất ổn định khi reps >= 37 nên giới hạn hợp lý ở 36
  const clampedReps = Math.min(reps, 36);
  return weight * (36 / (37 - clampedReps));
}

/**
 * Tính 1RM ước tính theo công thức Lombardi: w * r^0.10.
 */
export function calcLombardi1RM(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return weight;
  return weight * reps ** 0.1;
}

/**
 * Tính 1RM ước tính theo công thức được chọn hoặc trung bình Epley/Brzycki/Lombardi.
 */
export function estimate1RM(
  weight: number,
  reps: number,
  formula: OneRepMaxFormula = 'epley'
): number {
  if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) {
    return 0;
  }
  if (reps === 1) {
    return Number(weight.toFixed(1));
  }

  let result = 0;
  switch (formula) {
    case 'epley':
      result = calcEpley1RM(weight, reps);
      break;
    case 'brzycki':
      result = calcBrzycki1RM(weight, reps);
      break;
    case 'lombardi':
      result = calcLombardi1RM(weight, reps);
      break;
    case 'average': {
      const epley = calcEpley1RM(weight, reps);
      const brzycki = calcBrzycki1RM(weight, reps);
      const lombardi = calcLombardi1RM(weight, reps);
      result = (epley + brzycki + lombardi) / 3;
      break;
    }
  }
  return Number(result.toFixed(1));
}

/**
 * Tính ngược mức tạ khuyến nghị từ 1RM và số reps mục tiêu.
 */
export function estimateWeightForReps(oneRepMax: number, targetReps: number): number {
  if (oneRepMax <= 0 || targetReps <= 0) return 0;
  if (targetReps === 1) return Number(oneRepMax.toFixed(1));
  const raw = oneRepMax / (1 + targetReps / 30);
  return Number(raw.toFixed(1));
}
