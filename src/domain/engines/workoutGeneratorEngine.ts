import { MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import { formatSplitDayWeekdayVi } from '@/domain/engines/splitEngine';
import { filterExercisesByEquipment } from '@/domain/engines/equipmentFilterEngine';
import {
  evaluateExerciseSafety,
  filterSafeExercises,
  type ExerciseInjuryEvaluation,
} from '@/domain/engines/injuryFilterEngine';
import {
  calculateSessionVolumeSummary,
  calculateVolumeAndLoad,
  type VolumeCalculatorUserInput,
} from '@/domain/engines/volumeLoadCalculator';
import type {
  EquipmentProfile,
  Exercise,
  InjuryRecord,
  MuscleGroupId,
  PlannedExercise,
  SplitDayConfig,
  SplitType,
  TrainingGoal,
  UserProfile,
  WorkoutDayPlan,
  WorkoutPlan,
  WorkoutSessionLog,
  WorkoutSplit,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';

/**
 * Các mốc thời lượng rảnh phổ biến cho mỗi buổi tập (phút).
 */
export const SESSION_DURATION_OPTIONS = [30, 45, 60, 75, 90] as const;
export type SessionDurationOption = (typeof SESSION_DURATION_OPTIONS)[number];

/**
 * Mức độ sẵn sàng ghi đè theo từng nhóm cơ (0–100%), dùng khi kết hợp với Recovery Engine.
 */
export type MuscleRecoveryOverrideMap = Readonly<Partial<Record<MuscleGroupId, number>>>;

/**
 * Đầu vào cho bộ sinh giáo án tự động.
 */
export interface GenerateWorkoutPlanParams {
  userProfile: UserProfile;
  equipmentProfile: EquipmentProfile;
  injuryProfile: readonly InjuryRecord[];
  split: WorkoutSplit;
  sessionDurationMinutes: number;
  recentLogs?: readonly WorkoutSessionLog[];
  recoveryOverrides?: MuscleRecoveryOverrideMap;
  goalOverride?: TrainingGoal;
  planNameVi?: string;
}

/**
 * Thống kê kết quả sinh giáo án tự động.
 */
export interface WorkoutPlanGenerationStats {
  totalExercises: number;
  totalSets: number;
  equipmentFilteredCount: number;
  injuryAllowedCount: number;
  cautionExercisesCount: number;
}

/**
 * Kết quả trả về từ `generateWorkoutPlan`.
 */
export interface GeneratedWorkoutPlanResult {
  plan: WorkoutPlan;
  warningsVi: string[];
  stats: WorkoutPlanGenerationStats;
}

/**
 * Kết quả gợi ý buổi tập hôm nay từ lịch sử tập luyện gần nhất.
 */
export interface TodayPlanSuggestion {
  suggestedDay: WorkoutDayPlan;
  suggestedDayIndex: number;
  lastCompletedLog: WorkoutSessionLog | null;
  reasonVi: string;
}

const GOAL_NAMES_VI: Record<TrainingGoal, string> = {
  hypertrophy: 'Tăng cơ bắp',
  strength: 'Tăng sức mạnh',
  fat_loss: 'Giảm mỡ & Giữ cơ',
  general_fitness: 'Thể lực tổng quát',
};

/**
 * Xác định kiểu SplitType chuẩn hóa từ cấu hình WorkoutSplit.
 */
function inferSplitType(split: WorkoutSplit): SplitType {
  const idLower = `${split.presetId ?? ''} ${split.id}`.toLowerCase();
  if (idLower.includes('full-body') || idLower.includes('full_body')) {
    return 'full_body';
  }
  if (idLower.includes('upper-lower') || idLower.includes('upper_lower')) {
    return 'upper_lower';
  }
  if (idLower.includes('ppl') || idLower.includes('push')) {
    return 'push_pull_legs';
  }
  return 'custom';
}

/**
 * Tính ngân sách số lượng bài tập cho mỗi buổi dựa vào thời lượng rảnh (phút),
 * mục tiêu tập và giới hạn `day.maxExercises`.
 */
export function computeExerciseBudgetForDuration(
  sessionDurationMinutes: number,
  dayMaxExercises: number,
  goal: TrainingGoal
): number {
  const minutes = Number.isFinite(sessionDurationMinutes)
    ? Math.max(15, Math.min(180, sessionDurationMinutes))
    : 60;

  let durationBudget: number;
  if (minutes <= 30) {
    durationBudget = 3;
  } else if (minutes <= 45) {
    durationBudget = goal === 'strength' ? 4 : 5;
  } else if (minutes <= 60) {
    durationBudget = goal === 'strength' ? 5 : 6;
  } else if (minutes <= 75) {
    durationBudget = goal === 'strength' ? 6 : 7;
  } else {
    durationBudget = goal === 'strength' ? 7 : 8;
  }

  return Math.max(1, Math.min(durationBudget, Math.max(1, dayMaxExercises)));
}

/**
 * Chấm điểm mức độ phù hợp của một bài tập ứng viên cho ngày tập đang xét.
 */
function scoreCandidateExercise(
  exercise: Exercise,
  day: SplitDayConfig,
  safety: ExerciseInjuryEvaluation,
  coveredMuscles: ReadonlySet<MuscleGroupId>,
  coveredPatterns: ReadonlySet<string>,
  weeklyUsedExerciseIds: ReadonlySet<string>,
  weeklyUsedSwapGroups: ReadonlySet<string>,
  recentExerciseIds: ReadonlySet<string>,
  recoveryOverrides?: MuscleRecoveryOverrideMap
): number {
  const primaryMatches = exercise.primaryMuscles.filter((m) => day.targetMuscles.includes(m));
  const secondaryMatches = exercise.secondaryMuscles.filter((m) =>
    day.targetMuscles.includes(m)
  );
  const patternMatch = day.targetPatterns.includes(exercise.movementPattern);

  // Loại bỏ hoàn toàn bài tập không liên quan tới nhóm cơ hoặc mẫu chuyển động của ngày tập
  if (primaryMatches.length === 0 && secondaryMatches.length === 0 && !patternMatch) {
    return Number.NEGATIVE_INFINITY;
  }

  let score = 0;

  // 1. Ưu tiên bài an toàn tuyệt đối (safe) hơn bài cần thận trọng (caution)
  score += safety.status === 'safe' ? 120 : 20;

  // 2. Ưu tiên bài đa khớp (compound) trước bài đơn khớp (isolation)
  score += exercise.mechanic === 'compound' ? 85 : 15;

  // 3. Điểm khớp nhóm cơ chính, nhóm cơ phụ và mẫu chuyển động
  score += primaryMatches.length * 48;
  score += secondaryMatches.length * 14;
  if (patternMatch) {
    score += 36;
  }

  // 4. Thưởng mạnh khi bài tập phủ vào nhóm cơ/mẫu chuyển động chưa được chọn trong ngày
  for (const muscle of primaryMatches) {
    if (!coveredMuscles.has(muscle)) {
      score += 42;
    }
  }
  if (patternMatch && !coveredPatterns.has(exercise.movementPattern)) {
    score += 26;
  }

  // 5. Khuyến khích đa dạng bài tập giữa các buổi trong tuần và so với buổi vừa tập
  if (weeklyUsedExerciseIds.has(exercise.id)) {
    score -= 24;
  } else if (weeklyUsedSwapGroups.has(exercise.swapGroupId)) {
    score -= 8;
  }

  if (recentExerciseIds.has(exercise.id)) {
    score -= 10;
  }

  // 6. Điều chỉnh nhẹ nếu nhóm cơ chính đang mệt mỏi (< 50% readiness) theo recoveryOverrides
  if (recoveryOverrides) {
    const lowestReadiness = exercise.primaryMuscles.reduce((minVal, muscleId) => {
      const overrideVal = recoveryOverrides[muscleId];
      if (typeof overrideVal === 'number' && Number.isFinite(overrideVal)) {
        return Math.min(minVal, overrideVal);
      }
      return minVal;
    }, 100);

    if (lowestReadiness < 50) {
      score -= 28;
    }
  }

  return score;
}

/**
 * Rút trích tập mã bài tập trong buổi tập gần nhất từ nhật ký.
 */
function extractMostRecentExerciseIds(recentLogs?: readonly WorkoutSessionLog[]): Set<string> {
  if (!recentLogs || recentLogs.length === 0) {
    return new Set();
  }
  const latestLog = [...recentLogs]
    .filter((log) => log.status !== 'cancelled')
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];

  if (!latestLog) {
    return new Set();
  }
  return new Set(latestLog.entries.map((entry) => entry.exerciseId));
}

/**
 * Sinh giáo án tập luyện tuần tự động dựa trên:
 * - Thiết bị khả dụng (#1)
 * - Hồ sơ chấn thương (#2)
 * - Lịch chia nhóm cơ tuần (#3)
 * - Bộ tính Set/Rep/Mức tạ thông minh (#4)
 * - Thời gian rảnh mỗi buổi (30/45/60/75/90 phút) và trạng thái phục hồi tùy chọn.
 */
export function generateWorkoutPlan(
  params: GenerateWorkoutPlanParams,
  catalog: readonly Exercise[]
): GeneratedWorkoutPlanResult {
  const {
    userProfile,
    equipmentProfile,
    injuryProfile,
    split,
    sessionDurationMinutes,
    recentLogs,
    recoveryOverrides,
    goalOverride,
    planNameVi,
  } = params;

  const effectiveGoal: TrainingGoal = goalOverride ?? userProfile.goal;
  const effectiveUser: VolumeCalculatorUserInput = {
    bodyWeightKg: userProfile.bodyWeightKg,
    experienceLevel: userProfile.experienceLevel,
    preferredUnit: userProfile.preferredUnit,
    goal: effectiveGoal,
    gender: userProfile.gender,
    estimated1RMs: userProfile.estimated1RMs,
  };

  // Bước 1 & 2: Lọc bài tập khả thi theo Thiết bị (#1) và An toàn chấn thương (#2)
  const equipmentAvailable = filterExercisesByEquipment(catalog, equipmentProfile);
  const safeAndCautionExercises = filterSafeExercises(equipmentAvailable, injuryProfile, {
    includeCaution: true,
  });

  const safetyEvaluationMap = new Map<string, ExerciseInjuryEvaluation>();
  for (const exercise of safeAndCautionExercises) {
    safetyEvaluationMap.set(exercise.id, evaluateExerciseSafety(exercise, injuryProfile));
  }

  const warningsVi: string[] = [];
  if (equipmentAvailable.length === 0) {
    warningsVi.push(
      `Bộ thiết bị "${equipmentProfile.nameVi}" không khớp với bài tập nào trong kho dữ liệu.`
    );
  } else if (safeAndCautionExercises.length === 0) {
    warningsVi.push(
      'Hồ sơ chấn thương hiện tại đang loại trừ toàn bộ bài tập khả dụng với thiết bị của bạn. Hãy điều chỉnh lại vùng chấn thương hoặc mở rộng thiết bị tập.'
    );
  } else if (safeAndCautionExercises.length < 5) {
    warningsVi.push(
      `Số bài tập an toàn hợp thiết bị đang rất ít (chỉ còn ${safeAndCautionExercises.length} bài), giáo án có thể thiếu đa dạng ở một số buổi.`
    );
  }

  const sortedSplitDays = [...split.days].sort((a, b) => a.dayIndex - b.dayIndex);
  const recentExerciseIds = extractMostRecentExerciseIds(recentLogs);
  const weeklyUsedExerciseIds = new Set<string>();
  const weeklyUsedSwapGroups = new Set<string>();

  let totalExercisesCount = 0;
  let totalSetsCount = 0;
  let cautionExercisesCount = 0;

  const timestamp = nowIso();
  const planId = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const generatedDays: WorkoutDayPlan[] = sortedSplitDays.map((day, idx) => {
    const budget = computeExerciseBudgetForDuration(
      sessionDurationMinutes,
      day.maxExercises,
      effectiveGoal
    );

    const selectedForDay: Exercise[] = [];
    const seenInDay = new Set<string>();
    const coveredMuscles = new Set<MuscleGroupId>();
    const coveredPatterns = new Set<string>();

    // Chọn tham lam từng bài một để cân bằng nhóm cơ mục tiêu và mẫu chuyển động
    while (selectedForDay.length < budget) {
      let bestExercise: Exercise | null = null;
      let bestScore = Number.NEGATIVE_INFINITY;

      for (const candidate of safeAndCautionExercises) {
        if (seenInDay.has(candidate.id)) {
          continue;
        }
        const safety = safetyEvaluationMap.get(candidate.id)!;
        const score = scoreCandidateExercise(
          candidate,
          day,
          safety,
          coveredMuscles,
          coveredPatterns,
          weeklyUsedExerciseIds,
          weeklyUsedSwapGroups,
          recentExerciseIds,
          recoveryOverrides
        );

        if (score > bestScore) {
          bestScore = score;
          bestExercise = candidate;
        }
      }

      if (!bestExercise || !Number.isFinite(bestScore)) {
        break;
      }

      seenInDay.add(bestExercise.id);
      selectedForDay.push(bestExercise);
      weeklyUsedExerciseIds.add(bestExercise.id);
      weeklyUsedSwapGroups.add(bestExercise.swapGroupId);

      for (const muscle of bestExercise.primaryMuscles) {
        coveredMuscles.add(muscle);
      }
      coveredPatterns.add(bestExercise.movementPattern);
    }

    // Đảm bảo bài đa khớp (compound) luôn đứng trước bài đơn khớp (isolation) trong cùng buổi
    const orderedDayExercises = [...selectedForDay].sort((a, b) => {
      if (a.mechanic !== b.mechanic) {
        return a.mechanic === 'compound' ? -1 : 1;
      }
      return 0;
    });

    const dayWarningsVi: string[] = [];
    if (orderedDayExercises.length === 0) {
      dayWarningsVi.push(
        `Buổi "${day.labelVi}" không có bài tập phù hợp do bộ thiết bị hoặc các vùng chấn thương đang kích hoạt đã loại trừ hết bài tập liên quan.`
      );
      warningsVi.push(dayWarningsVi[0]!);
    } else if (orderedDayExercises.length < budget) {
      const msg = `Buổi "${day.labelVi}" chỉ chọn được ${orderedDayExercises.length}/${budget} bài phù hợp với thiết bị và giới hạn chấn thương hiện tại.`;
      dayWarningsVi.push(msg);
      if (!warningsVi.includes(msg)) {
        warningsVi.push(msg);
      }
    }

    const recommendations = orderedDayExercises.map((exercise) => {
      const safety = safetyEvaluationMap.get(exercise.id)!;
      return {
        exercise,
        safety,
        volume: calculateVolumeAndLoad(exercise, effectiveUser, equipmentProfile, safety),
      };
    });

    const plannedExercises: PlannedExercise[] = recommendations.map((item, orderIdx) => {
      const { exercise, safety, volume } = item;
      let adjustedSets = volume.sets;
      const notesParts: string[] = [];

      // Điều chỉnh giảm nhẹ 1 hiệp nếu nhóm cơ chính đang mệt mỏi nặng theo recoveryOverrides
      if (recoveryOverrides) {
        const minReadiness = exercise.primaryMuscles.reduce((acc, m) => {
          const val = recoveryOverrides[m];
          return typeof val === 'number' && Number.isFinite(val) ? Math.min(acc, val) : acc;
        }, 100);
        if (minReadiness < 50 && adjustedSets > 1) {
          adjustedSets -= 1;
          notesParts.push(
            `Giảm 1 hiệp do nhóm cơ chính mới phục hồi ${Math.round(minReadiness)}%.`
          );
        }
      }

      if (safety.status === 'caution') {
        cautionExercisesCount += 1;
        notesParts.push(
          `Thận trọng chấn thương: giảm tải còn ${Math.round(safety.loadModifier * 100)}%.`
        );
      }

      return {
        id: `${planId}_d${idx + 1}_e${orderIdx + 1}`,
        exerciseId: exercise.id,
        order: orderIdx + 1,
        targetSets: Math.max(1, adjustedSets),
        targetRepMin: volume.repsMin,
        targetRepMax: volume.repsMax,
        targetRpe: volume.targetRpe,
        restSeconds: volume.restSeconds,
        supersetGroupId: null,
        notesVi: notesParts.join(' ').slice(0, 240),
        recommendedWeightKg: volume.weightKg,
        safetyStatus: safety.status === 'caution' ? 'caution' : 'safe',
        cautionWarningsVi: safety.status === 'caution' ? safety.warningsVi : [],
        rationaleVi: volume.rationaleVi.slice(0, 400),
      };
    });

    const sessionSummary = calculateSessionVolumeSummary(
      plannedExercises.map((pe) => ({
        sets: pe.targetSets,
        repsMin: pe.targetRepMin,
        repsMax: pe.targetRepMax,
        weightKg: pe.recommendedWeightKg ?? 0,
        restSeconds: pe.restSeconds,
        isContraindicated: false,
      }))
    );

    totalExercisesCount += plannedExercises.length;
    totalSetsCount += sessionSummary.totalSets;

    const focusMusclesVi = day.targetMuscles
      .slice(0, 4)
      .map((m) => MUSCLE_METADATA[m].nameVi)
      .join(' • ');

    return {
      id: `${planId}_day_${day.dayIndex}`,
      dayLabelVi: `${formatSplitDayWeekdayVi(day.dayIndex)}: ${day.labelVi}`,
      focusVi: focusMusclesVi.slice(0, 120),
      weekdayIndex: day.dayIndex,
      // Giữ tối thiểu 10 phút theo ràng buộc WorkoutDayPlanSchema ngay cả khi ngày không có bài
      estimatedMinutes: Math.max(
        10,
        Math.min(240, sessionSummary.estimatedDurationMinutes || 10)
      ),
      targetMuscles: [...day.targetMuscles],
      totalSets: sessionSummary.totalSets,
      dayWarningsVi,
      exercises: plannedExercises,
    };
  });

  const normalizedMinutes = Math.max(15, Math.min(180, Math.round(sessionDurationMinutes || 60)));
  const defaultPlanName = `${split.nameVi} — ${GOAL_NAMES_VI[effectiveGoal]} (${normalizedMinutes} phút)`;

  const plan: WorkoutPlan = {
    id: planId,
    nameVi: (planNameVi?.trim() || defaultPlanName).slice(0, 120),
    descriptionVi: `Sinh tự động theo bộ thiết bị "${equipmentProfile.nameVi}", ${
      injuryProfile.filter((i) => i.isActive).length
    } vùng chấn thương đang bảo vệ và lịch "${split.nameVi}".`.slice(0, 500),
    splitType: inferSplitType(split),
    splitId: split.id,
    goal: effectiveGoal,
    sessionDurationMinutes: normalizedMinutes,
    isActive: true,
    days: generatedDays,
    warningsVi,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  return {
    plan,
    warningsVi,
    stats: {
      totalExercises: totalExercisesCount,
      totalSets: totalSetsCount,
      equipmentFilteredCount: equipmentAvailable.length,
      injuryAllowedCount: safeAndCautionExercises.length,
      cautionExercisesCount,
    },
  };
}

/**
 * Gợi ý buổi tập hôm nay dựa trên giáo án hiện hành và lịch sử tập gần nhất (`recentLogs`).
 * Khi hoàn thành một buổi trong giáo án, hàm tự động xoay vòng sang buổi kế tiếp.
 */
export function suggestTodayPlanDay(
  plan: WorkoutPlan,
  recentLogs: readonly WorkoutSessionLog[] = []
): TodayPlanSuggestion | null {
  if (plan.days.length === 0) {
    return null;
  }

  const validLogs = [...recentLogs]
    .filter((log) => log.status !== 'cancelled')
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  // Ưu tiên tìm buổi đã hoàn thành gần nhất thuộc giáo án này
  const completedLogs = validLogs.filter((log) => log.status === 'completed');
  const candidateLogs = completedLogs.length > 0 ? completedLogs : validLogs;

  const matchedLog =
    candidateLogs.find(
      (log) =>
        log.planId === plan.id &&
        log.planDayId !== null &&
        plan.days.some((day) => day.id === log.planDayId)
    ) ??
    candidateLogs.find(
      (log) => log.planDayId !== null && plan.days.some((day) => day.id === log.planDayId)
    ) ??
    null;

  if (!matchedLog || !matchedLog.planDayId) {
    const firstDay = plan.days[0]!;
    return {
      suggestedDay: firstDay,
      suggestedDayIndex: 0,
      lastCompletedLog: candidateLogs[0] ?? null,
      reasonVi:
        'Chưa có lịch sử hoàn thành buổi nào trong giáo án này — gợi ý bắt đầu từ buổi đầu tiên.',
    };
  }

  const lastIndex = plan.days.findIndex((day) => day.id === matchedLog.planDayId);
  if (lastIndex === -1) {
    const firstDay = plan.days[0]!;
    return {
      suggestedDay: firstDay,
      suggestedDayIndex: 0,
      lastCompletedLog: matchedLog,
      reasonVi: 'Gợi ý bắt đầu chu kỳ tuần mới từ buổi đầu tiên của giáo án.',
    };
  }

  const nextIndex = (lastIndex + 1) % plan.days.length;
  const previousDay = plan.days[lastIndex]!;
  const nextDay = plan.days[nextIndex]!;

  return {
    suggestedDay: nextDay,
    suggestedDayIndex: nextIndex,
    lastCompletedLog: matchedLog,
    reasonVi: `Xoay vòng kế tiếp sau buổi gần nhất "${previousDay.dayLabelVi}".`,
  };
}
