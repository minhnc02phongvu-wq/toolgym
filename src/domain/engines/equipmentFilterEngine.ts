import { ALL_MUSCLE_IDS, MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import type {
  EquipmentId,
  EquipmentProfile,
  Exercise,
  MuscleGroupId,
} from '@/domain/schemas';

/**
 * Chuẩn hóa số thập phân về tối đa 2 chữ số sau dấu phẩy để tránh sai số dấu phẩy động IEEE 754.
 */
function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Kiểm tra bài tập có phải bài thuần trọng lượng cơ thể (không yêu cầu thiết bị ngoài) hay không.
 */
export function isBodyweightOnlyExercise(
  exercise: Pick<Exercise, 'requiredEquipment'>
): boolean {
  return (
    exercise.requiredEquipment.length > 0 &&
    exercise.requiredEquipment.every((equipment) => equipment === 'bodyweight')
  );
}

/**
 * Trả về danh sách các thiết bị còn thiếu của một bài tập so với hồ sơ thiết bị hiện tại.
 * Lưu ý: `bodyweight` luôn được coi là khả dụng trong mọi hoàn cảnh.
 */
export function getMissingEquipment(
  exercise: Pick<Exercise, 'requiredEquipment'>,
  equipmentProfile: Pick<EquipmentProfile, 'availableEquipment'>
): EquipmentId[] {
  const availableSet = new Set<EquipmentId>(equipmentProfile.availableEquipment);
  const missing: EquipmentId[] = [];

  for (const equipment of exercise.requiredEquipment) {
    if (equipment === 'bodyweight') {
      continue;
    }
    if (!availableSet.has(equipment) && !missing.includes(equipment)) {
      missing.push(equipment);
    }
  }

  return missing;
}

/**
 * Kiểm tra một bài tập có thực hiện được với bộ thiết bị hiện có hay không.
 */
export function isExerciseAvailable(
  exercise: Pick<Exercise, 'requiredEquipment'>,
  equipmentProfile: Pick<EquipmentProfile, 'availableEquipment'>
): boolean {
  return getMissingEquipment(exercise, equipmentProfile).length === 0;
}

/**
 * Lọc danh sách bài tập mà TẤT CẢ `requiredEquipment` đều có trong `equipmentProfile.availableEquipment`
 * (bài tập `bodyweight` luôn khả dụng).
 */
export function filterExercisesByEquipment(
  catalog: readonly Exercise[],
  equipmentProfile: Pick<EquipmentProfile, 'availableEquipment'>
): Exercise[] {
  return catalog.filter((exercise) => isExerciseAvailable(exercise, equipmentProfile));
}

/**
 * Làm tròn mức tạ mục tiêu (kg) về mức tạ thực tế gần nhất theo thiết bị của bài tập:
 * - Bài dùng `dumbbell`: khớp theo danh sách `dumbbellWeightsKg` sẵn có (hoặc fallback `dumbbellStepKg`).
 * - Bài dùng `barbell` / `ez_bar`: làm tròn theo bội số `barbellIncrementKg`.
 * - Ca biên `weightKg <= 0` hoặc không hợp lệ: trả về `0`.
 */
export function roundWeightToEquipment(
  weightKg: number,
  exercise: Pick<Exercise, 'requiredEquipment' | 'barbellSpec'>,
  equipmentProfile: Pick<
    EquipmentProfile,
    'dumbbellWeightsKg' | 'dumbbellStepKg' | 'barbellIncrementKg'
  >
): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    return 0;
  }

  const usesBarbellOrEz =
    exercise.requiredEquipment.includes('barbell') ||
    exercise.requiredEquipment.includes('ez_bar') ||
    (exercise.barbellSpec.usesBarbell &&
      exercise.barbellSpec.barType !== 'none' &&
      exercise.barbellSpec.barType !== 'smith_bar');

  const usesDumbbell = exercise.requiredEquipment.includes('dumbbell') && !usesBarbellOrEz;

  if (usesDumbbell) {
    const validDumbbells = Array.from(
      new Set(
        equipmentProfile.dumbbellWeightsKg.filter((w) => Number.isFinite(w) && w > 0)
      )
    ).sort((a, b) => a - b);

    if (validDumbbells.length > 0) {
      let closest = validDumbbells[0]!;
      let smallestDiff = Math.abs(weightKg - closest);

      for (let i = 1; i < validDumbbells.length; i += 1) {
        const candidate = validDumbbells[i]!;
        const diff = Math.abs(weightKg - candidate);
        // Nếu chênh lệch nhỏ hơn hoặc bằng (khi cách đều), ưu tiên mức tạ cao hơn một chút
        if (diff < smallestDiff - 1e-9 || (Math.abs(diff - smallestDiff) <= 1e-9 && candidate > closest)) {
          closest = candidate;
          smallestDiff = diff;
        }
      }

      return roundToTwoDecimals(closest);
    }

    // Fallback khi dải tạ đơn rỗng: làm tròn theo bước nhảy tạ đơn (mặc định 2 kg)
    const fallbackStep =
      Number.isFinite(equipmentProfile.dumbbellStepKg) && equipmentProfile.dumbbellStepKg > 0
        ? equipmentProfile.dumbbellStepKg
        : 2;
    return roundToTwoDecimals(Math.round(weightKg / fallbackStep) * fallbackStep);
  }

  if (usesBarbellOrEz) {
    const increment =
      Number.isFinite(equipmentProfile.barbellIncrementKg) &&
      equipmentProfile.barbellIncrementKg > 0
        ? equipmentProfile.barbellIncrementKg
        : 2.5;
    return roundToTwoDecimals(Math.round(weightKg / increment) * increment);
  }

  // Các bài máy chuyên dụng / cáp / tạ ấm / bodyweight đeo thêm tạ: làm tròn bước 0.5 kg
  return roundToTwoDecimals(Math.round(weightKg / 0.5) * 0.5);
}

/**
 * Thống kê mức độ bao phủ kho bài tập theo nhóm cơ đối với bộ thiết bị hiện tại.
 */
export interface MuscleCoverageSummary {
  muscleId: MuscleGroupId;
  muscleNameVi: string;
  colorHex: string;
  availableExercises: Exercise[];
  totalCountForMuscle: number;
}

export interface EquipmentCoverageSummary {
  totalCount: number;
  availableCount: number;
  unavailableCount: number;
  coveragePercent: number;
  availableExercises: Exercise[];
  unavailableExercises: Array<{
    exercise: Exercise;
    missingEquipment: EquipmentId[];
  }>;
  byMuscle: MuscleCoverageSummary[];
}

/**
 * Tổng hợp chi tiết số lượng bài tập khả dụng, bài tập thiếu thiết bị và phân bổ theo 14 nhóm cơ.
 */
export function summarizeEquipmentCoverage(
  catalog: readonly Exercise[],
  equipmentProfile: Pick<EquipmentProfile, 'availableEquipment'>
): EquipmentCoverageSummary {
  const availableExercises: Exercise[] = [];
  const unavailableExercises: Array<{ exercise: Exercise; missingEquipment: EquipmentId[] }> = [];

  for (const exercise of catalog) {
    const missing = getMissingEquipment(exercise, equipmentProfile);
    if (missing.length === 0) {
      availableExercises.push(exercise);
    } else {
      unavailableExercises.push({ exercise, missingEquipment: missing });
    }
  }

  const byMuscle: MuscleCoverageSummary[] = ALL_MUSCLE_IDS.map((muscleId) => {
    const meta = MUSCLE_METADATA[muscleId];
    const totalForMuscle = catalog.filter((ex) => ex.primaryMuscles.includes(muscleId));
    const availableForMuscle = availableExercises.filter((ex) =>
      ex.primaryMuscles.includes(muscleId)
    );
    return {
      muscleId,
      muscleNameVi: meta.nameVi,
      colorHex: meta.colorHex,
      availableExercises: availableForMuscle,
      totalCountForMuscle: totalForMuscle.length,
    };
  });

  const totalCount = catalog.length;
  const availableCount = availableExercises.length;
  const unavailableCount = unavailableExercises.length;
  const coveragePercent =
    totalCount > 0 ? Math.round((availableCount / totalCount) * 100) : 0;

  return {
    totalCount,
    availableCount,
    unavailableCount,
    coveragePercent,
    availableExercises,
    unavailableExercises,
    byMuscle,
  };
}
