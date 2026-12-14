import { MUSCLE_METADATA, ALL_MUSCLE_IDS } from '@/data/constants/muscleMetadata';
import {
  MUSCLE_TO_DEFAULT_PATTERNS,
  WEEKDAY_LABELS_VI,
  cloneSplitDay,
} from '@/data/presets/splitPresets';
import type {
  MuscleGroupId,
  SplitDayConfig,
  WorkoutSplit,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';

/**
 * Chiến lược xử lý tự động khi bỏ lỡ 1 buổi tập trong tuần.
 */
export type MissedWorkoutStrategy = 'shift_forward' | 'merge_priority';

/**
 * Kết quả kiểm tra tính hợp lệ của lịch chia nhóm cơ.
 */
export interface SplitValidationResult {
  isValid: boolean;
  errorsVi: string[];
}

/**
 * Báo cáo phân tích cân bằng Đẩy/Kéo, Thân trên/Dưới và độ phủ nhóm cơ của lịch tập.
 */
export interface SplitBalanceReport {
  pushCount: number;
  pullCount: number;
  upperCount: number;
  lowerCount: number;
  coreCount: number;
  /** Tỷ lệ Đẩy / Kéo (Infinity nếu có Đẩy mà hoàn toàn thiếu Kéo). */
  pushPullRatio: number;
  /** Độ lệch lớn hơn giữa hai phía Đẩy và Kéo (max / min). */
  pushPullImbalanceFactor: number;
  /** Tỷ lệ Thân trên / Thân dưới (Infinity nếu có Thân trên mà hoàn toàn thiếu Thân dưới). */
  upperLowerRatio: number;
  pushPullDominant: 'balanced' | 'push' | 'pull';
  isPushPullBalanced: boolean;
  isUpperLowerBalanced: boolean;
  status: 'balanced' | 'warning' | 'imbalanced';
  balanceScore: number;
  muscleFrequency: Record<MuscleGroupId, number>;
  missingPrimaryMuscles: MuscleGroupId[];
  missingAllMuscles: MuscleGroupId[];
  warningsVi: string[];
  recommendationsVi: string[];
}

/**
 * Chi tiết nhóm cơ được gộp thêm vào từng buổi khi dùng chiến lược `merge_priority`.
 */
export interface MergedDayAssignment {
  dayIndex: number;
  dayLabelVi: string;
  addedMuscles: MuscleGroupId[];
}

/**
 * Kết quả mô phỏng / áp dụng điều chỉnh lịch khi bỏ lỡ 1 buổi tập trong tuần.
 */
export interface MissedWorkoutRescheduleResult {
  strategy: MissedWorkoutStrategy;
  missedDay: SplitDayConfig;
  updatedSplit: WorkoutSplit;
  mergedAssignments: MergedDayAssignment[];
  changesVi: string[];
  warningsVi: string[];
  summaryVi: string;
}

/**
 * Các nhóm cơ chính cốt lõi cần có mặt tối thiểu trong một chu kỳ tuần cân bằng.
 */
const CORE_PRIMARY_MUSCLES: readonly MuscleGroupId[] = [
  'chest',
  'lats',
  'upper_back',
  'front_delts',
  'side_delts',
  'quads',
  'hamstrings',
  'glutes',
  'core',
];

/**
 * Thứ tự ưu tiên khi gộp nhóm cơ của buổi bị lỡ sang các buổi còn lại trong tuần.
 */
const PRIORITY_MUSCLE_ORDER: readonly MuscleGroupId[] = [
  'quads',
  'hamstrings',
  'glutes',
  'chest',
  'lats',
  'upper_back',
  'front_delts',
  'side_delts',
  'rear_delts',
  'lower_back',
  'biceps',
  'triceps',
  'calves',
  'core',
];

/**
 * Lấy nhãn thứ trong tuần tiếng Việt từ dayIndex (0..6).
 */
export function formatSplitDayWeekdayVi(dayIndex: number): string {
  return WEEKDAY_LABELS_VI[dayIndex] ?? `Ngày ${dayIndex + 1}`;
}

/**
 * Kiểm tra tính hợp lệ của lịch chia nhóm cơ tùy chỉnh:
 * - Tên lịch không trống
 * - Tối thiểu 2 ngày tập, tối đa 7 ngày tập
 * - Không trùng chỉ số ngày trong tuần (0..6)
 * - Mỗi ngày có tên buổi, ít nhất 1 nhóm cơ và `maxExercises` từ 2–10.
 */
export function validateCustomSplit(split: WorkoutSplit): SplitValidationResult {
  const errorsVi: string[] = [];

  if (!split.nameVi.trim()) {
    errorsVi.push('Tên lịch chia nhóm cơ không được để trống.');
  }

  if (split.days.length < 2) {
    errorsVi.push('Lịch chia nhóm cơ phải có tối thiểu 2 ngày tập mỗi tuần.');
  } else if (split.days.length > 7) {
    errorsVi.push('Lịch chia nhóm cơ không được vượt quá 7 ngày mỗi tuần.');
  }

  const seenDayIndices = new Set<number>();

  split.days.forEach((day, idx) => {
    const dayPrefix = `Buổi ${idx + 1}`;
    if (!Number.isInteger(day.dayIndex) || day.dayIndex < 0 || day.dayIndex > 6) {
      errorsVi.push(`${dayPrefix}: Chỉ số ngày tập phải nằm trong khoảng từ Thứ 2 (0) đến Chủ nhật (6).`);
    } else if (seenDayIndices.has(day.dayIndex)) {
      errorsVi.push(
        `${dayPrefix}: Bị trùng ngày tập (${formatSplitDayWeekdayVi(day.dayIndex)}) với một buổi khác.`
      );
    } else {
      seenDayIndices.add(day.dayIndex);
    }

    if (!day.labelVi.trim()) {
      errorsVi.push(`${dayPrefix}: Tên buổi tập không được để trống.`);
    }

    if (day.targetMuscles.length < 1) {
      errorsVi.push(`${dayPrefix} ("${day.labelVi || 'Chưa đặt tên'}"): Cần chọn ít nhất 1 nhóm cơ mục tiêu.`);
    }

    if (!Number.isInteger(day.maxExercises) || day.maxExercises < 2 || day.maxExercises > 10) {
      errorsVi.push(
        `${dayPrefix} ("${day.labelVi || 'Chưa đặt tên'}"): Số bài tập tối đa (maxExercises) phải từ 2 đến 10.`
      );
    }
  });

  return {
    isValid: errorsVi.length === 0,
    errorsVi,
  };
}

/**
 * Phân tích tỷ lệ cân bằng nhóm cơ Đẩy vs Kéo, Thân trên vs Thân dưới
 * và cảnh báo các nhóm cơ chính bị thiếu hoặc lệch > 1.5x.
 */
export function evaluateSplitBalance(split: WorkoutSplit): SplitBalanceReport {
  const muscleFrequency = ALL_MUSCLE_IDS.reduce(
    (acc, id) => {
      acc[id] = 0;
      return acc;
    },
    {} as Record<MuscleGroupId, number>
  );

  let pushCount = 0;
  let pullCount = 0;
  let lowerCount = 0;
  let coreCount = 0;

  for (const day of split.days) {
    // Khử trùng lặp nhóm cơ trong cùng 1 buổi trước khi cộng tần suất tuần
    const uniqueDayMuscles = new Set(day.targetMuscles);
    for (const muscleId of uniqueDayMuscles) {
      muscleFrequency[muscleId] += 1;
      const category = MUSCLE_METADATA[muscleId].regionCategory;
      if (category === 'upper_push') {
        pushCount += 1;
      } else if (category === 'upper_pull') {
        pullCount += 1;
      } else if (category === 'lower') {
        lowerCount += 1;
      } else {
        coreCount += 1;
      }
    }
  }

  const upperCount = pushCount + pullCount;

  // Phân tích Push vs Pull
  let pushPullRatio = 1;
  let pushPullImbalanceFactor = 1;
  let pushPullDominant: 'balanced' | 'push' | 'pull' = 'balanced';

  if (pushCount === 0 && pullCount === 0) {
    pushPullRatio = 1;
    pushPullImbalanceFactor = 1;
  } else if (pullCount === 0) {
    pushPullRatio = Number.POSITIVE_INFINITY;
    pushPullImbalanceFactor = Number.POSITIVE_INFINITY;
    pushPullDominant = 'push';
  } else if (pushCount === 0) {
    pushPullRatio = 0;
    pushPullImbalanceFactor = Number.POSITIVE_INFINITY;
    pushPullDominant = 'pull';
  } else {
    pushPullRatio = Number((pushCount / pullCount).toFixed(2));
    pushPullImbalanceFactor = Number(
      (Math.max(pushCount, pullCount) / Math.min(pushCount, pullCount)).toFixed(2)
    );
    if (pushPullImbalanceFactor > 1.5) {
      pushPullDominant = pushCount > pullCount ? 'push' : 'pull';
    }
  }

  const isPushPullBalanced =
    pushCount > 0 && pullCount > 0 && pushPullImbalanceFactor <= 1.5;

  // Phân tích Upper vs Lower
  let upperLowerRatio = 1;
  if (upperCount === 0 && lowerCount === 0) {
    upperLowerRatio = 1;
  } else if (lowerCount === 0) {
    upperLowerRatio = Number.POSITIVE_INFINITY;
  } else if (upperCount === 0) {
    upperLowerRatio = 0;
  } else {
    upperLowerRatio = Number((upperCount / lowerCount).toFixed(2));
  }

  const upperLowerImbalance =
    upperCount > 0 && lowerCount > 0
      ? Math.max(upperCount / lowerCount, lowerCount / upperCount)
      : Number.POSITIVE_INFINITY;

  const isUpperLowerBalanced =
    upperCount > 0 && lowerCount > 0 && upperLowerImbalance <= 2.5;

  const missingAllMuscles = ALL_MUSCLE_IDS.filter((id) => muscleFrequency[id] === 0);
  const missingPrimaryMuscles = CORE_PRIMARY_MUSCLES.filter(
    (id) => muscleFrequency[id] === 0
  );

  const warningsVi: string[] = [];
  const recommendationsVi: string[] = [];

  if (pushCount === 0 && pullCount === 0) {
    warningsVi.push('Lịch tập hiện chưa có bất kỳ nhóm cơ Thân trên (Đẩy hoặc Kéo) nào.');
    recommendationsVi.push('Bổ sung ít nhất 1 buổi có Cơ ngực, Cơ xô, Lưng trên và Vai.');
  } else if (pullCount === 0) {
    warningsVi.push(
      'Mất cân bằng Push/Pull nghiêm trọng: Lịch tập hoàn toàn thiếu nhóm cơ Kéo (Xô, Lưng trên, Vai sau).'
    );
    recommendationsVi.push(
      'Thêm nhóm Cơ xô, Lưng trên & Cầu vai và Vai sau để bảo vệ khớp vai và tư thế cột sống.'
    );
  } else if (pushCount === 0) {
    warningsVi.push(
      'Mất cân bằng Push/Pull nghiêm trọng: Lịch tập hoàn toàn thiếu nhóm cơ Đẩy (Ngực, Vai trước/giữa, Tay sau).'
    );
    recommendationsVi.push('Bổ sung Cơ ngực, Vai trước/giữa và Tay sau vào lịch tuần.');
  } else if (pushPullImbalanceFactor > 1.5) {
    const sideVi = pushPullDominant === 'push' ? 'Đẩy (Push)' : 'Kéo (Pull)';
    const oppositeVi =
      pushPullDominant === 'push'
        ? 'Kéo (Cơ xô, Lưng trên, Vai sau, Tay trước)'
        : 'Đẩy (Cơ ngực, Vai trước, Vai giữa, Tay sau)';
    warningsVi.push(
      `Tỷ lệ Đẩy/Kéo đang mất cân bằng (${pushPullImbalanceFactor}x nghiêng về nhóm ${sideVi}, vượt ngưỡng an toàn 1.5x).`
    );
    recommendationsVi.push(
      `Tăng thêm lượt tập cho nhóm ${oppositeVi} để đưa tỷ lệ Đẩy/Kéo về khoảng 0.8x – 1.2x.`
    );
  }

  if (lowerCount === 0) {
    warningsVi.push('Lịch tập hiện thiếu hoàn toàn nhóm cơ Thân dưới (Đùi trước, Đùi sau, Mông, Bắp chân).');
    recommendationsVi.push('Thêm ít nhất 1 buổi Thân dưới để đảm bảo phát triển toàn diện và nền tảng sức mạnh.');
  } else if (upperCount > 0 && upperLowerImbalance > 2.5) {
    const heavyPart = upperCount > lowerCount ? 'Thân trên' : 'Thân dưới';
    warningsVi.push(
      `Tỷ lệ Thân trên / Thân dưới đang lệch nhiều về phía ${heavyPart} (${upperCount} lượt Thân trên vs ${lowerCount} lượt Thân dưới).`
    );
    recommendationsVi.push('Điều chỉnh lại số buổi hoặc nhóm cơ mục tiêu giữa Thân trên và Thân dưới.');
  }

  if (missingPrimaryMuscles.length > 0) {
    const missingNames = missingPrimaryMuscles
      .map((id) => MUSCLE_METADATA[id].nameVi)
      .join(', ');
    warningsVi.push(`Thiếu ${missingPrimaryMuscles.length} nhóm cơ chính trong tuần: ${missingNames}.`);
    recommendationsVi.push(`Cân nhắc phân bổ thêm ${missingNames} vào các buổi phù hợp.`);
  }

  // Tính điểm cân bằng tổng thể (0–100)
  let score = 100;
  if (!isPushPullBalanced) {
    score -= Number.isFinite(pushPullImbalanceFactor) ? Math.min(35, Math.round((pushPullImbalanceFactor - 1.5) * 25 + 15)) : 40;
  }
  if (!isUpperLowerBalanced) {
    score -= lowerCount === 0 || upperCount === 0 ? 30 : 15;
  }
  score -= Math.min(30, missingPrimaryMuscles.length * 6);
  const balanceScore = Math.max(0, Math.min(100, score));

  let status: 'balanced' | 'warning' | 'imbalanced' = 'balanced';
  if (!isPushPullBalanced || lowerCount === 0 || upperCount === 0) {
    status = 'imbalanced';
  } else if (warningsVi.length > 0) {
    status = 'warning';
  }

  return {
    pushCount,
    pullCount,
    upperCount,
    lowerCount,
    coreCount,
    pushPullRatio,
    pushPullImbalanceFactor,
    upperLowerRatio,
    pushPullDominant,
    isPushPullBalanced,
    isUpperLowerBalanced,
    status,
    balanceScore,
    muscleFrequency,
    missingPrimaryMuscles,
    missingAllMuscles,
    warningsVi,
    recommendationsVi,
  };
}

/**
 * Tự động điều chỉnh lịch khi người dùng bỏ lỡ 1 buổi tập trong tuần:
 * - `shift_forward`: Giữ nguyên bài, dồn buổi bị lỡ và các buổi sau đó tiến thêm 1 ngày.
 * - `merge_priority`: Loại bỏ buổi bị lỡ và gộp các nhóm cơ chính của buổi đó vào các buổi còn lại.
 */
export function rescheduleMissedWorkout(
  split: WorkoutSplit,
  missedDayIndex: number,
  strategy: MissedWorkoutStrategy
): MissedWorkoutRescheduleResult {
  const sortedDays = [...split.days]
    .map(cloneSplitDay)
    .sort((a, b) => a.dayIndex - b.dayIndex);

  const missedDay = sortedDays.find((d) => d.dayIndex === missedDayIndex);
  if (!missedDay) {
    throw new Error(
      `Không tìm thấy buổi tập tại ${formatSplitDayWeekdayVi(missedDayIndex)} trong lịch "${split.nameVi}".`
    );
  }

  const timestamp = nowIso();
  const warningsVi: string[] = [];

  if (strategy === 'shift_forward') {
    const fixedDays = sortedDays.filter((d) => d.dayIndex < missedDayIndex);
    const toShiftDays = sortedDays.filter((d) => d.dayIndex >= missedDayIndex);

    const occupied = new Set<number>(fixedDays.map((d) => d.dayIndex));
    const changesVi: string[] = [];
    const shiftedDays: SplitDayConfig[] = [];

    for (const day of toShiftDays) {
      let targetIndex = (day.dayIndex + 1) % 7;
      let guard = 0;
      while (occupied.has(targetIndex) && guard < 7) {
        targetIndex = (targetIndex + 1) % 7;
        guard += 1;
      }
      occupied.add(targetIndex);

      const wrappedWeek = targetIndex <= day.dayIndex;
      const movedLabel = wrappedWeek
        ? `${formatSplitDayWeekdayVi(targetIndex)} (tuần kế tiếp)`
        : formatSplitDayWeekdayVi(targetIndex);

      changesVi.push(
        `Dời "${day.labelVi}" từ ${formatSplitDayWeekdayVi(day.dayIndex)} sang ${movedLabel}.`
      );
      shiftedDays.push({
        ...day,
        dayIndex: targetIndex,
      });
    }

    const nextDays = [...fixedDays, ...shiftedDays].sort((a, b) => a.dayIndex - b.dayIndex);
    const updatedSplit: WorkoutSplit = {
      ...split,
      days: nextDays,
      updatedAt: timestamp,
    };

    return {
      strategy,
      missedDay,
      updatedSplit,
      mergedAssignments: [],
      changesVi,
      warningsVi,
      summaryVi: `Đã dồn ${toShiftDays.length} buổi tập tiến thêm 1 ngày để không mất buổi "${missedDay.labelVi}".`,
    };
  }

  // Chiến lược 'merge_priority': gộp nhóm cơ chính của buổi bị lỡ vào các buổi còn lại
  const remainingDays = sortedDays.filter((d) => d.dayIndex !== missedDayIndex);
  if (remainingDays.length === 0) {
    throw new Error('Không thể gộp buổi bị lỡ vì lịch chỉ còn duy nhất 1 buổi tập.');
  }

  if (remainingDays.length < 2) {
    warningsVi.push(
      'Sau khi gộp chỉ còn 1 buổi trong tuần; bạn nên thêm ít nhất 1 buổi khác để đạt chuẩn tối thiểu 2 buổi/tuần.'
    );
  }

  const orderedMissedMuscles = [...missedDay.targetMuscles].sort((a, b) => {
    const rankA = PRIORITY_MUSCLE_ORDER.indexOf(a);
    const rankB = PRIORITY_MUSCLE_ORDER.indexOf(b);
    return (rankA === -1 ? 99 : rankA) - (rankB === -1 ? 99 : rankB);
  });

  const addedByDayIndex = new Map<number, MuscleGroupId[]>();

  for (const muscleId of orderedMissedMuscles) {
    const targetCategory = MUSCLE_METADATA[muscleId].regionCategory;
    const candidatesWithoutMuscle = remainingDays.filter(
      (day) => !day.targetMuscles.includes(muscleId)
    );

    if (candidatesWithoutMuscle.length === 0) {
      continue;
    }

    // Chấm điểm buổi phù hợp nhất: ưu tiên buổi sau missedDayIndex, có cùng vùng cơ thể và ít nhóm cơ hơn
    const scoredCandidates = candidatesWithoutMuscle.map((day) => {
      const sameCategoryCount = day.targetMuscles.filter(
        (m) => MUSCLE_METADATA[m].regionCategory === targetCategory
      ).length;
      const isAfterMissed = day.dayIndex > missedDayIndex ? 1 : 0;
      return {
        day,
        score: sameCategoryCount * 10 + isAfterMissed * 3 - day.targetMuscles.length * 2,
      };
    });

    scoredCandidates.sort((a, b) => b.score - a.score);
    const bestDay = scoredCandidates[0]!.day;

    bestDay.targetMuscles.push(muscleId);
    const defaultPatterns = MUSCLE_TO_DEFAULT_PATTERNS[muscleId];
    if (defaultPatterns && defaultPatterns[0] && !bestDay.targetPatterns.includes(defaultPatterns[0])) {
      bestDay.targetPatterns.push(defaultPatterns[0]);
    }
    if (bestDay.maxExercises < 10) {
      bestDay.maxExercises = Math.min(10, bestDay.maxExercises + 1);
    }

    const list = addedByDayIndex.get(bestDay.dayIndex) ?? [];
    list.push(muscleId);
    addedByDayIndex.set(bestDay.dayIndex, list);
  }

  const mergedAssignments: MergedDayAssignment[] = [];
  const changesVi: string[] = [];

  for (const day of remainingDays) {
    const added = addedByDayIndex.get(day.dayIndex) ?? [];
    if (added.length > 0) {
      mergedAssignments.push({
        dayIndex: day.dayIndex,
        dayLabelVi: day.labelVi,
        addedMuscles: added,
      });
      const addedNames = added.map((m) => MUSCLE_METADATA[m].nameVi).join(', ');
      changesVi.push(
        `Gộp thêm ${addedNames} vào "${day.labelVi}" (${formatSplitDayWeekdayVi(day.dayIndex)}, tối đa ${day.maxExercises} bài).`
      );
    }
  }

  if (changesVi.length === 0) {
    changesVi.push(
      `Các nhóm cơ của "${missedDay.labelVi}" đã có mặt đầy đủ trong các buổi còn lại của tuần.`
    );
  }

  const updatedSplit: WorkoutSplit = {
    ...split,
    days: remainingDays,
    updatedAt: timestamp,
  };

  return {
    strategy,
    missedDay,
    updatedSplit,
    mergedAssignments,
    changesVi,
    warningsVi,
    summaryVi: `Đã gộp nhóm cơ trọng tâm từ "${missedDay.labelVi}" vào ${Math.max(1, mergedAssignments.length)} buổi còn lại trong tuần.`,
  };
}
