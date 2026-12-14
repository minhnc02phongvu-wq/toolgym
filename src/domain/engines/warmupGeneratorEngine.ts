import type { EquipmentProfile, Exercise, PlannedExercise } from '@/domain/schemas';
import { roundWeightToEquipment } from './equipmentFilterEngine';

/**
 * Tham số đầu vào để tính toán lộ trình các hiệp khởi động tự động.
 */
export interface GenerateWarmupSetsParams {
  workingWeightKg: number;
  barWeightKg?: number;
  isCompound: boolean;
  exercise?: Exercise;
  equipmentProfile?: EquipmentProfile;
}

/**
 * Thông tin chi tiết một hiệp khởi động được đề xuất.
 */
export interface WarmupSet {
  setNumber: number;
  percentOfWorking: number;
  rawWeightKg: number;
  weightKg: number;
  reps: number;
  repsDisplayVi: string;
  restSeconds: number;
  isBarOnly: boolean;
  noteVi: string;
}

/**
 * Chiến lược khởi động được hệ thống lựa chọn dựa trên loại bài và mức tạ làm việc.
 */
export type WarmupStrategyType =
  | 'heavy_compound'
  | 'isolation_or_moderate'
  | 'bar_only'
  | 'bodyweight_or_below_bar';

/**
 * Kết quả lộ trình khởi động hoàn chỉnh gồm danh sách hiệp và ghi chú tiếng Việt.
 */
export interface WarmupPlanResult {
  sets: WarmupSet[];
  workingWeightKg: number;
  barWeightKg: number;
  isCompound: boolean;
  strategy: WarmupStrategyType;
  noteVi: string;
  totalEstimatedMinutes: number;
}

interface WarmupTemplateStep {
  percentOfWorking: number;
  reps: number;
  repsDisplayVi: string;
  restSeconds: number;
  defaultNoteVi: string;
}

const HEAVY_COMPOUND_STEPS: readonly WarmupTemplateStep[] = [
  {
    percentOfWorking: 40,
    reps: 10,
    repsDisplayVi: '10 rep',
    restSeconds: 45,
    defaultNoteVi: 'Nhịp chậm có kiểm soát, làm nóng khớp và đánh thức nhóm cơ.',
  },
  {
    percentOfWorking: 60,
    reps: 5,
    repsDisplayVi: '5 rep',
    restSeconds: 60,
    defaultNoteVi: 'Tăng dần độ kích hoạt thần kinh - cơ, giữ chắc quỹ đạo.',
  },
  {
    percentOfWorking: 80,
    reps: 3,
    repsDisplayVi: '3 rep',
    restSeconds: 90,
    defaultNoteVi: 'Phát lực dứt khoát nhưng chưa tới ngưỡng mỏi, sẵn sàng vào hiệp chính.',
  },
];

const ISOLATION_OR_MODERATE_STEPS: readonly WarmupTemplateStep[] = [
  {
    percentOfWorking: 50,
    reps: 9,
    repsDisplayVi: '8–10 rep',
    restSeconds: 45,
    defaultNoteVi: 'Bơm máu nhẹ vào nhóm cơ mục tiêu, kiểm soát biên độ.',
  },
  {
    percentOfWorking: 75,
    reps: 5,
    repsDisplayVi: '5 rep',
    restSeconds: 60,
    defaultNoteVi: 'Làm quen lực cản trước khi bắt đầu hiệp làm việc.',
  },
];

/**
 * Chuẩn hóa số thập phân về tối đa 2 chữ số để tránh sai số dấu phẩy động.
 */
function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Xác định trọng lượng thanh đòn chuẩn từ tham số truyền vào hoặc thông số bài tập/thiết bị.
 */
function resolveBarWeightKg(params: GenerateWarmupSetsParams): number {
  if (typeof params.barWeightKg === 'number') {
    if (!Number.isFinite(params.barWeightKg) || params.barWeightKg < 0) {
      return 0;
    }
    return roundToTwoDecimals(params.barWeightKg);
  }

  const { exercise, equipmentProfile } = params;
  if (!exercise) {
    return 0;
  }

  if (exercise.barbellSpec?.usesBarbell && exercise.barbellSpec.standardBarWeightKg > 0) {
    return roundToTwoDecimals(exercise.barbellSpec.standardBarWeightKg);
  }

  if (exercise.requiredEquipment.includes('barbell')) {
    return roundToTwoDecimals(equipmentProfile?.barbellWeightKg ?? 20);
  }

  if (exercise.requiredEquipment.includes('ez_bar')) {
    return 10;
  }

  return 0;
}

/**
 * Làm tròn mức tạ khởi động sao cho sát thiết bị nhất nhưng không bao giờ vượt quá mức tạ làm việc.
 */
function clampAndRoundWarmupWeight(
  rawWeightKg: number,
  workingWeightKg: number,
  barWeightKg: number,
  exercise?: Exercise,
  equipmentProfile?: EquipmentProfile
): { weightKg: number; isBarOnly: boolean } {
  // Nếu bài dùng thanh đòn và mức % mục tiêu nhẹ hơn đòn -> dùng thanh đòn không
  if (barWeightKg > 0 && rawWeightKg < barWeightKg) {
    return {
      weightKg: roundToTwoDecimals(Math.min(barWeightKg, workingWeightKg)),
      isBarOnly: workingWeightKg >= barWeightKg,
    };
  }

  let rounded: number;
  if (exercise && equipmentProfile) {
    rounded = roundWeightToEquipment(rawWeightKg, exercise, equipmentProfile);
  } else {
    rounded = roundToTwoDecimals(Math.round(rawWeightKg * 2) / 2);
  }

  // Bảo vệ không cho mức khởi động sau khi làm tròn vượt quá mức tạ làm việc
  if (rounded > workingWeightKg) {
    if (exercise && equipmentProfile) {
      const usesBarbellOrEz =
        exercise.requiredEquipment.includes('barbell') ||
        exercise.requiredEquipment.includes('ez_bar') ||
        (exercise.barbellSpec.usesBarbell &&
          exercise.barbellSpec.barType !== 'none' &&
          exercise.barbellSpec.barType !== 'smith_bar');

      if (!usesBarbellOrEz && exercise.requiredEquipment.includes('dumbbell')) {
        const lowerDumbbell = [...equipmentProfile.dumbbellWeightsKg]
          .filter((w) => Number.isFinite(w) && w > 0 && w <= workingWeightKg)
          .sort((a, b) => b - a)[0];
        rounded = lowerDumbbell ?? workingWeightKg;
      } else if (usesBarbellOrEz) {
        const step =
          Number.isFinite(equipmentProfile.barbellIncrementKg) &&
          equipmentProfile.barbellIncrementKg > 0
            ? equipmentProfile.barbellIncrementKg
            : 2.5;
        const steppedDown = roundToTwoDecimals(Math.floor(workingWeightKg / step) * step);
        rounded = steppedDown >= barWeightKg ? steppedDown : workingWeightKg;
      } else {
        rounded = workingWeightKg;
      }
    } else {
      rounded = workingWeightKg;
    }
  }

  if (barWeightKg > 0 && rounded < barWeightKg && workingWeightKg >= barWeightKg) {
    return {
      weightKg: roundToTwoDecimals(barWeightKg),
      isBarOnly: true,
    };
  }

  const safeWeight = roundToTwoDecimals(Math.max(0, Math.min(workingWeightKg, rounded)));
  const isBarOnly = barWeightKg > 0 && Math.abs(safeWeight - barWeightKg) < 0.01;
  return {
    weightKg: safeWeight,
    isBarOnly,
  };
}

/**
 * Ước tính tổng thời lượng khởi động (phút) dựa trên tổng thời gian nghỉ và thực hiện hiệp.
 */
function estimateWarmupMinutes(sets: readonly WarmupSet[]): number {
  if (sets.length === 0) {
    return 0;
  }
  const totalSeconds = sets.reduce((sum, item) => sum + item.restSeconds + 25, 0);
  return Math.max(1, Math.round(totalSeconds / 60));
}

/**
 * Sinh tự động lộ trình các hiệp khởi động tăng dần trước khi vào hiệp chính:
 * - Bài compound nặng (`workingWeightKg > barWeightKg * 1.3`): 3 hiệp 40% -> 60% -> 80%.
 * - Bài isolation hoặc mức tạ vừa: 2 hiệp 50% -> 75%.
 * - Bodyweight (`<= 0`) hoặc nhẹ hơn/bằng thanh đòn: không sinh tạ âm, trả về mảng rỗng hoặc 1 hiệp thanh đòn nhẹ kèm giải thích.
 */
export function generateWarmupSets(params: GenerateWarmupSetsParams): WarmupPlanResult {
  const rawWorking = params.workingWeightKg;
  const safeWorkingWeightKg =
    Number.isFinite(rawWorking) && rawWorking > 0 ? roundToTwoDecimals(rawWorking) : 0;
  const barWeightKg = resolveBarWeightKg(params);

  // Ca biên 1: Bodyweight thuần hoặc mức tạ <= 0 / không hợp lệ
  if (safeWorkingWeightKg <= 0) {
    const isNegativeInput = Number.isFinite(rawWorking) && rawWorking < 0;
    return {
      sets: [],
      workingWeightKg: 0,
      barWeightKg,
      isCompound: params.isCompound,
      strategy: 'bodyweight_or_below_bar',
      noteVi: isNegativeInput
        ? 'Mức tạ làm việc không hợp lệ (nhỏ hơn hoặc bằng 0 kg). Hãy vận động khớp nhẹ nhàng trước khi tập.'
        : 'Bài tập trọng lượng cơ thể (Bodyweight): nên thực hiện 1–2 hiệp biến thể nhẹ hơn hoặc xoay khớp 3–5 phút trước khi vào hiệp chính.',
      totalEstimatedMinutes: 0,
    };
  }

  // Ca biên 2: Mức tạ làm việc <= trọng lượng thanh đòn chuẩn
  if (barWeightKg > 0 && safeWorkingWeightKg <= barWeightKg) {
    if (safeWorkingWeightKg < barWeightKg) {
      return {
        sets: [],
        workingWeightKg: safeWorkingWeightKg,
        barWeightKg,
        isCompound: params.isCompound,
        strategy: 'bodyweight_or_below_bar',
        noteVi: `Mức tạ làm việc (${safeWorkingWeightKg} kg) nhẹ hơn thanh đòn chuẩn (${barWeightKg} kg). Nên khởi động bằng động tác không tạ hoặc tạ đơn nhẹ trước khi tập.`,
        totalEstimatedMinutes: 0,
      };
    }

    const barOnlySet: WarmupSet = {
      setNumber: 1,
      percentOfWorking: 100,
      rawWeightKg: barWeightKg,
      weightKg: barWeightKg,
      reps: 10,
      repsDisplayVi: '10 rep',
      restSeconds: 45,
      isBarOnly: true,
      noteVi: 'Thanh đòn không — làm nóng khớp và cảm nhận quỹ đạo chuyển động.',
    };

    return {
      sets: [barOnlySet],
      workingWeightKg: safeWorkingWeightKg,
      barWeightKg,
      isCompound: params.isCompound,
      strategy: 'bar_only',
      noteVi: `Mức tạ làm việc bằng đúng trọng lượng thanh đòn (${barWeightKg} kg). Chỉ cần 1 hiệp thanh đòn không nhẹ nhàng trước khi vào hiệp chính.`,
      totalEstimatedMinutes: estimateWarmupMinutes([barOnlySet]),
    };
  }

  // Xác định bài compound nặng hay bài isolation / mức tạ vừa
  const isHeavyCompound =
    params.isCompound &&
    (barWeightKg > 0
      ? safeWorkingWeightKg > barWeightKg * 1.3
      : safeWorkingWeightKg >= 20);

  const templateSteps = isHeavyCompound ? HEAVY_COMPOUND_STEPS : ISOLATION_OR_MODERATE_STEPS;
  const strategy: WarmupStrategyType = isHeavyCompound
    ? 'heavy_compound'
    : 'isolation_or_moderate';

  const sets: WarmupSet[] = [];
  let previousWeightKg = 0;

  templateSteps.forEach((step, idx) => {
    const rawStepWeight = roundToTwoDecimals(
      (safeWorkingWeightKg * step.percentOfWorking) / 100
    );
    const { weightKg: roundedWeight, isBarOnly } = clampAndRoundWarmupWeight(
      rawStepWeight,
      safeWorkingWeightKg,
      barWeightKg,
      params.exercise,
      params.equipmentProfile
    );

    const monotonicWeight =
      idx > 0 && roundedWeight < previousWeightKg
        ? roundToTwoDecimals(Math.min(safeWorkingWeightKg, previousWeightKg))
        : roundedWeight;
    previousWeightKg = monotonicWeight;

    sets.push({
      setNumber: idx + 1,
      percentOfWorking: step.percentOfWorking,
      rawWeightKg: rawStepWeight,
      weightKg: monotonicWeight,
      reps: step.reps,
      repsDisplayVi: step.repsDisplayVi,
      restSeconds: step.restSeconds,
      isBarOnly,
      noteVi: isBarOnly
        ? `Thanh đòn không (${barWeightKg} kg) — ${step.defaultNoteVi}`
        : step.defaultNoteVi,
    });
  });

  const noteVi = isHeavyCompound
    ? `Lộ trình 3 hiệp tăng tiến (40% → 60% → 80%) giúp bôi trơn khớp và kích hoạt hệ thần kinh cho bài đa khớp nặng (${safeWorkingWeightKg} kg).`
    : `Lộ trình 2 hiệp gọn nhẹ (50% → 75%) giúp bơm máu và làm quen lực cản cho bài ${
        params.isCompound ? 'đa khớp mức tạ vừa' : 'đơn khớp'
      } (${safeWorkingWeightKg} kg).`;

  return {
    sets,
    workingWeightKg: safeWorkingWeightKg,
    barWeightKg,
    isCompound: params.isCompound,
    strategy,
    noteVi,
    totalEstimatedMinutes: estimateWarmupMinutes(sets),
  };
}

/**
 * Quyết định xem có nên hiển thị huy hiệu gợi ý "Nên khởi động" trên thẻ bài tập hay không:
 * Trả về `true` nếu là bài compound đầu tiên trong ngày hoặc mức tạ làm việc >= 40 kg.
 */
export function shouldSuggestAutoWarmup(
  plannedExercise: Pick<PlannedExercise, 'recommendedWeightKg'>,
  indexInDay: number,
  exercise?: Pick<Exercise, 'mechanic'> | null,
  fallbackWorkingWeightKg?: number
): boolean {
  const isFirstCompoundInDay = indexInDay === 0 && exercise?.mechanic === 'compound';

  const workingWeightKg =
    typeof plannedExercise.recommendedWeightKg === 'number' &&
    Number.isFinite(plannedExercise.recommendedWeightKg)
      ? plannedExercise.recommendedWeightKg
      : typeof fallbackWorkingWeightKg === 'number' &&
          Number.isFinite(fallbackWorkingWeightKg)
        ? fallbackWorkingWeightKg
        : 0;

  return isFirstCompoundInDay || workingWeightKg >= 40;
}
