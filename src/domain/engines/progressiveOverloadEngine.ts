import {
  isBodyweightOnlyExercise,
  roundWeightToEquipment,
} from '@/domain/engines/equipmentFilterEngine';
import type {
  EquipmentProfile,
  Exercise,
  LoggedSet,
  PlannedExercise,
  WorkoutPlan,
  WorkoutSessionLog,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';
import { toKilograms } from '@/domain/utils/unitConversion';

/**
 * Hành động gợi ý từ thuật toán lũy tiến quá tải (Double Progression).
 */
export type OverloadAction = 'increase_weight' | 'increase_reps' | 'maintain' | 'deload';

/**
 * Kết quả đánh giá lũy tiến quá tải cho một bài tập trong giáo án.
 */
export interface ProgressiveOverloadSuggestion {
  action: OverloadAction;
  currentWeightKg: number;
  nextWeightKg: number;
  nextRepMin: number;
  nextRepMax: number;
  suggestedRepDelta?: number;
  reasonVi: string;
  shortBadgeVi: string;
  hasHistory: boolean;
  analyzedSessionsCount: number;
}

/**
 * Chi tiết một thay đổi được áp dụng lên bài tập trong giáo án.
 */
export interface OverloadPlanChange {
  dayId: string;
  dayLabelVi: string;
  plannedExerciseId: string;
  exerciseId: string;
  exerciseNameVi: string;
  previousWeightKg: number;
  suggestion: ProgressiveOverloadSuggestion;
}

/**
 * Kết quả áp dụng thuật toán lũy tiến cho toàn bộ giáo án.
 */
export interface ApplyOverloadPlanResult {
  updatedPlan: WorkoutPlan;
  changes: OverloadPlanChange[];
  summaryVi: string;
}

interface SessionExercisePerformance {
  sessionId: string;
  timestampMs: number;
  workingSetsCount: number;
  representativeWeightKg: number;
  minReps: number;
  avgReps: number;
  maxRpe: number | null;
  totalVolumeKg: number;
}

function roundToTwoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

function getSetWeightKg(setItem: Pick<LoggedSet, 'weight' | 'unit'>): number {
  return setItem.unit === 'kg' ? setItem.weight : toKilograms(setItem.weight, 'lb');
}

/**
 * Tìm mức tạ cao hơn gần nhất trên thiết bị khi phép làm tròn thông thường bị kẹt ở mức cũ.
 */
function findNextHigherEquipmentWeight(
  currentWeightKg: number,
  targetRawWeightKg: number,
  exercise: Pick<Exercise, 'requiredEquipment' | 'barbellSpec'>,
  equipmentProfile: Pick<
    EquipmentProfile,
    'dumbbellWeightsKg' | 'dumbbellStepKg' | 'barbellIncrementKg'
  >
): number {
  const rounded = roundWeightToEquipment(targetRawWeightKg, exercise, equipmentProfile);
  if (rounded > currentWeightKg || currentWeightKg <= 0) {
    return rounded;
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
      new Set(equipmentProfile.dumbbellWeightsKg.filter((w) => Number.isFinite(w) && w > 0))
    ).sort((a, b) => a - b);

    const nextHigher = validDumbbells.find((w) => w > currentWeightKg + 1e-6);
    if (typeof nextHigher === 'number') {
      return roundToTwoDecimals(nextHigher);
    }

    const step =
      Number.isFinite(equipmentProfile.dumbbellStepKg) && equipmentProfile.dumbbellStepKg > 0
        ? equipmentProfile.dumbbellStepKg
        : 2;
    return roundWeightToEquipment(currentWeightKg + step, exercise, equipmentProfile);
  }

  if (usesBarbellOrEz) {
    const increment =
      Number.isFinite(equipmentProfile.barbellIncrementKg) &&
      equipmentProfile.barbellIncrementKg > 0
        ? equipmentProfile.barbellIncrementKg
        : 2.5;
    return roundWeightToEquipment(currentWeightKg + increment, exercise, equipmentProfile);
  }

  return roundWeightToEquipment(currentWeightKg + 0.5, exercise, equipmentProfile);
}

/**
 * Tìm mức tạ thấp hơn hợp lý khi cần Deload ~10–15% theo thiết bị thực tế.
 */
function findDeloadEquipmentWeight(
  currentWeightKg: number,
  exercise: Pick<Exercise, 'requiredEquipment' | 'barbellSpec'>,
  equipmentProfile: Pick<
    EquipmentProfile,
    'dumbbellWeightsKg' | 'dumbbellStepKg' | 'barbellIncrementKg'
  >
): number {
  if (currentWeightKg <= 0) {
    return 0;
  }

  const targetDeloadKg = currentWeightKg * 0.875;
  const rounded = roundWeightToEquipment(targetDeloadKg, exercise, equipmentProfile);
  if (rounded < currentWeightKg) {
    return rounded;
  }

  return roundWeightToEquipment(Math.max(0, currentWeightKg * 0.85), exercise, equipmentProfile);
}

/**
 * Trích xuất lịch sử hiệu suất các buổi tập `completed` gần nhất cho một bài tập (chỉ xét hiệp `working` đã hoàn thành).
 */
function extractCompletedPerformances(
  exerciseId: string,
  recentLogs: readonly WorkoutSessionLog[]
): SessionExercisePerformance[] {
  const performances: SessionExercisePerformance[] = [];

  for (const log of recentLogs) {
    if (log.status !== 'completed') {
      continue;
    }

    const workingSets: LoggedSet[] = [];
    for (const entry of log.entries) {
      if (entry.exerciseId !== exerciseId) {
        continue;
      }
      for (const setItem of entry.sets) {
        if (setItem.isCompleted && setItem.setType === 'working') {
          workingSets.push(setItem);
        }
      }
    }

    if (workingSets.length === 0) {
      continue;
    }

    const weightsKg = workingSets.map((s) => getSetWeightKg(s));
    const repsList = workingSets.map((s) => s.reps);
    const rpeValues = workingSets
      .map((s) => s.rpe)
      .filter((rpe): rpe is number => typeof rpe === 'number' && Number.isFinite(rpe));

    const representativeWeightKg = roundToTwoDecimals(Math.max(...weightsKg));
    const minReps = Math.min(...repsList);
    const avgReps = repsList.reduce((sum, r) => sum + r, 0) / repsList.length;
    const maxRpe = rpeValues.length > 0 ? Math.max(...rpeValues) : null;
    const totalVolumeKg = workingSets.reduce(
      (sum, setItem) => sum + getSetWeightKg(setItem) * setItem.reps,
      0
    );

    const timestampRaw = log.endedAt ?? log.startedAt;
    const parsedTime = Date.parse(timestampRaw);
    const timestampMs = Number.isFinite(parsedTime) ? parsedTime : 0;

    performances.push({
      sessionId: log.id,
      timestampMs,
      workingSetsCount: workingSets.length,
      representativeWeightKg,
      minReps,
      avgReps,
      maxRpe,
      totalVolumeKg: roundToTwoDecimals(totalVolumeKg),
    });
  }

  return performances.sort((a, b) => b.timestampMs - a.timestampMs);
}

/**
 * Đánh giá lũy tiến quá tải (Double Progression) cho một bài tập dựa trên nhật ký buổi tập gần nhất.
 */
export function evaluateProgressiveOverload(
  exercise: Exercise,
  plannedExercise: PlannedExercise,
  recentLogs: readonly WorkoutSessionLog[],
  equipmentProfile: Pick<
    EquipmentProfile,
    'dumbbellWeightsKg' | 'dumbbellStepKg' | 'barbellIncrementKg'
  >
): ProgressiveOverloadSuggestion {
  const performances = extractCompletedPerformances(exercise.id, recentLogs);
  const plannedWeightKg =
    typeof plannedExercise.recommendedWeightKg === 'number'
      ? plannedExercise.recommendedWeightKg
      : 0;

  if (performances.length === 0) {
    return {
      action: 'maintain',
      currentWeightKg: plannedWeightKg,
      nextWeightKg: plannedWeightKg,
      nextRepMin: plannedExercise.targetRepMin,
      nextRepMax: plannedExercise.targetRepMax,
      shortBadgeVi: 'Giữ nguyên (chưa có lịch sử)',
      reasonVi:
        'Chưa có nhật ký buổi tập hoàn thành nào cho bài tập này. Hãy giữ nguyên thông số hiện tại và ghi lại buổi tập đầu tiên để hệ thống phân tích lũy tiến.',
      hasHistory: false,
      analyzedSessionsCount: 0,
    };
  }

  const latest = performances[0]!;
  const baseWeightKg =
    latest.representativeWeightKg > 0 ? latest.representativeWeightKg : plannedWeightKg;

  // 1. Kiểm tra Deload: 2 buổi gần nhất liên tiếp có hiệu suất giảm
  if (performances.length >= 2) {
    const previous = performances[1]!;
    const isLatestUnderMin = latest.minReps < plannedExercise.targetRepMin;
    const isPreviousUnderMin = previous.minReps < plannedExercise.targetRepMin;
    const isLatestVolumeDrop =
      previous.totalVolumeKg > 0 && latest.totalVolumeKg <= previous.totalVolumeKg * 0.9;
    const isLatestWeightDrop = latest.representativeWeightKg < previous.representativeWeightKg;
    const isOlderVolumeDrop =
      performances.length >= 3 &&
      performances[2]!.totalVolumeKg > 0 &&
      previous.totalVolumeKg <= performances[2]!.totalVolumeKg * 0.9;

    const shouldDeload =
      (isLatestUnderMin && isPreviousUnderMin) ||
      ((isLatestVolumeDrop || isLatestWeightDrop) && (isPreviousUnderMin || isOlderVolumeDrop));

    if (shouldDeload) {
      const deloadWeightKg = findDeloadEquipmentWeight(
        baseWeightKg,
        exercise,
        equipmentProfile
      );
      return {
        action: 'deload',
        currentWeightKg: baseWeightKg,
        nextWeightKg: deloadWeightKg,
        nextRepMin: plannedExercise.targetRepMin,
        nextRepMax: plannedExercise.targetRepMax,
        shortBadgeVi:
          deloadWeightKg < baseWeightKg
            ? `Deload về ${deloadWeightKg} kg`
            : 'Đề xuất Deload phục hồi',
        reasonVi:
          'Hiệu suất giảm trong 2 buổi gần nhất liên tiếp (tụt dưới ngưỡng rep mục tiêu hoặc giảm tải rõ rệt). Đề xuất giảm ~10–15% mức tạ trong 1 tuần để phục hồi.',
        hasHistory: true,
        analyzedSessionsCount: performances.length,
      };
    }
  }

  // 2. Kiểm tra Tăng tạ: TẤT CẢ hiệp working ở buổi gần nhất đạt >= targetRepMax và RPE <= 9 (hoặc chưa nhập RPE)
  const hitRepCeilingAllSets = latest.minReps >= plannedExercise.targetRepMax;
  const rpeUnderControl = latest.maxRpe === null || latest.maxRpe <= 9;

  if (hitRepCeilingAllSets && rpeUnderControl) {
    const isBwOnly = isBodyweightOnlyExercise(exercise);
    const isSmallOrIsolation =
      exercise.mechanic === 'isolation' || (baseWeightKg > 0 && baseWeightKg < 20);
    const incrementKg = isSmallOrIsolation ? 1.25 : 2.5;

    if (isBwOnly && baseWeightKg === 0) {
      return {
        action: 'increase_weight',
        currentWeightKg: 0,
        nextWeightKg: incrementKg,
        nextRepMin: plannedExercise.targetRepMin,
        nextRepMax: plannedExercise.targetRepMax,
        shortBadgeVi: `Đề xuất +${incrementKg} kg`,
        reasonVi: `Bạn đã hoàn thành toàn bộ hiệp chính ở mức trần ${plannedExercise.targetRepMax} rep. Có thể đeo thêm ${incrementKg} kg và đặt lại mục tiêu từ ${plannedExercise.targetRepMin} rep.`,
        hasHistory: true,
        analyzedSessionsCount: performances.length,
      };
    }

    const nextWeightKg = findNextHigherEquipmentWeight(
      baseWeightKg,
      baseWeightKg + incrementKg,
      exercise,
      equipmentProfile
    );
    const actualDeltaKg = roundToTwoDecimals(nextWeightKg - baseWeightKg);

    return {
      action: 'increase_weight',
      currentWeightKg: baseWeightKg,
      nextWeightKg,
      nextRepMin: plannedExercise.targetRepMin,
      nextRepMax: plannedExercise.targetRepMax,
      shortBadgeVi: actualDeltaKg > 0 ? `Đề xuất +${actualDeltaKg} kg` : 'Đề xuất tăng tạ',
      reasonVi: `Ở buổi gần nhất, tất cả hiệp chính đều đạt tối thiểu ${plannedExercise.targetRepMax} rep với RPE kiểm soát tốt. Đề xuất tăng +${actualDeltaKg} kg lên ${nextWeightKg} kg và bắt đầu lại từ ${plannedExercise.targetRepMin} rep.`,
      hasHistory: true,
      analyzedSessionsCount: performances.length,
    };
  }

  // 3. Kiểm tra Tăng rep: Đã đạt >= targetRepMin nhưng chưa chạm targetRepMax (hoặc chạm nhưng RPE > 9)
  const hitMinRepThreshold =
    latest.minReps >= plannedExercise.targetRepMin ||
    latest.avgReps >= plannedExercise.targetRepMin;

  if (hitMinRepThreshold) {
    const normalizedWeightKg =
      baseWeightKg > 0 ? roundWeightToEquipment(baseWeightKg, exercise, equipmentProfile) : 0;
    const repGap = Math.max(1, plannedExercise.targetRepMax - Math.floor(latest.avgReps));
    const suggestedRepDelta = hitRepCeilingAllSets ? 1 : repGap >= 2 ? 2 : 1;

    return {
      action: 'increase_reps',
      currentWeightKg: baseWeightKg,
      nextWeightKg: normalizedWeightKg,
      nextRepMin: plannedExercise.targetRepMin,
      nextRepMax: plannedExercise.targetRepMax,
      suggestedRepDelta,
      shortBadgeVi: hitRepCeilingAllSets ? 'Giữ tạ • Hạ RPE' : `Tăng +${suggestedRepDelta} rep`,
      reasonVi: hitRepCeilingAllSets
        ? `Bạn đã chạm ${plannedExercise.targetRepMax} rep nhưng RPE > 9 (gần ngưỡng quá sức). Hãy giữ mức tạ ${normalizedWeightKg} kg để kiểm soát nhịp độ tốt hơn trước khi tăng tạ.`
        : `Bạn đã đạt vùng ${plannedExercise.targetRepMin}–${plannedExercise.targetRepMax} rep (trung bình ${Math.round(latest.avgReps)} rep). Giữ nguyên mức tạ ${normalizedWeightKg} kg và cố gắng tăng +${suggestedRepDelta} rep ở buổi tới.`,
      hasHistory: true,
      analyzedSessionsCount: performances.length,
    };
  }

  // 4. Còn lại: Giữ nguyên mức tạ và củng cố kỹ thuật
  const maintainedWeightKg =
    baseWeightKg > 0 ? roundWeightToEquipment(baseWeightKg, exercise, equipmentProfile) : 0;

  return {
    action: 'maintain',
    currentWeightKg: baseWeightKg,
    nextWeightKg: maintainedWeightKg,
    nextRepMin: plannedExercise.targetRepMin,
    nextRepMax: plannedExercise.targetRepMax,
    shortBadgeVi: 'Giữ mức tạ',
    reasonVi: `Buổi gần nhất có hiệp đạt ${latest.minReps} rep (dưới ngưỡng ${plannedExercise.targetRepMin} rep). Giữ nguyên mức tạ ${maintainedWeightKg} kg để củng cố kỹ thuật và hoàn thành đủ số rep mục tiêu.`,
    hasHistory: true,
    analyzedSessionsCount: performances.length,
  };
}

/**
 * Áp dụng đề xuất lũy tiến quá tải từ nhật ký tập luyện lên toàn bộ giáo án.
 */
export function applyOverloadSuggestionsToPlan(
  plan: WorkoutPlan,
  logs: readonly WorkoutSessionLog[],
  catalogMap: Readonly<Record<string, Exercise>> | ReadonlyMap<string, Exercise>,
  equipmentProfile: Pick<
    EquipmentProfile,
    'dumbbellWeightsKg' | 'dumbbellStepKg' | 'barbellIncrementKg'
  >
): ApplyOverloadPlanResult {
  const changes: OverloadPlanChange[] = [];

  const getFromCatalog = (exerciseId: string): Exercise | undefined => {
    if (catalogMap instanceof Map) {
      return catalogMap.get(exerciseId);
    }
    return (catalogMap as Readonly<Record<string, Exercise>>)[exerciseId];
  };

  const updatedDays = plan.days.map((day) => {
    const updatedExercises = day.exercises.map((plannedExercise) => {
      const exercise = getFromCatalog(plannedExercise.exerciseId);
      if (!exercise) {
        return plannedExercise;
      }

      const suggestion = evaluateProgressiveOverload(
        exercise,
        plannedExercise,
        logs,
        equipmentProfile
      );

      const previousWeightKg =
        typeof plannedExercise.recommendedWeightKg === 'number'
          ? plannedExercise.recommendedWeightKg
          : suggestion.currentWeightKg;

      const hasWeightChange =
        Math.abs(suggestion.nextWeightKg - previousWeightKg) > 1e-6 &&
        (suggestion.action === 'increase_weight' ||
          suggestion.action === 'deload' ||
          suggestion.hasHistory);

      const hasRepChange =
        suggestion.nextRepMin !== plannedExercise.targetRepMin ||
        suggestion.nextRepMax !== plannedExercise.targetRepMax;

      if (!hasWeightChange && !hasRepChange && suggestion.action === 'maintain') {
        return plannedExercise;
      }

      if (hasWeightChange || suggestion.action !== 'maintain') {
        changes.push({
          dayId: day.id,
          dayLabelVi: day.dayLabelVi,
          plannedExerciseId: plannedExercise.id,
          exerciseId: plannedExercise.exerciseId,
          exerciseNameVi: exercise.nameVi,
          previousWeightKg,
          suggestion,
        });
      }

      if (!hasWeightChange && !hasRepChange) {
        return plannedExercise;
      }

      return {
        ...plannedExercise,
        recommendedWeightKg: suggestion.nextWeightKg,
        targetRepMin: suggestion.nextRepMin,
        targetRepMax: suggestion.nextRepMax,
      };
    });

    return {
      ...day,
      exercises: updatedExercises,
    };
  });

  const weightChangedCount = changes.filter(
    (c) => Math.abs(c.suggestion.nextWeightKg - c.previousWeightKg) > 1e-6
  ).length;
  const repIncreaseCount = changes.filter((c) => c.suggestion.action === 'increase_reps').length;

  const updatedPlan: WorkoutPlan = {
    ...plan,
    days: updatedDays,
    updatedAt: nowIso(),
  };

  const summaryVi =
    changes.length === 0
      ? 'Chưa có bài tập nào cần điều chỉnh lũy tiến từ nhật ký hiện có.'
      : `Đã phân tích nhật ký: ${weightChangedCount} bài cập nhật mức tạ, ${repIncreaseCount} bài gợi ý tăng rep.`;

  return {
    updatedPlan,
    changes,
    summaryVi,
  };
}
