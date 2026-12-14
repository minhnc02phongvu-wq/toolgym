import { BODY_REGION_LABELS_VI, MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import { isExerciseAvailable } from '@/domain/engines/equipmentFilterEngine';
import {
  evaluateExerciseSafety,
  type ExerciseInjuryEvaluation,
} from '@/domain/engines/injuryFilterEngine';
import {
  calculateSessionVolumeSummary,
  calculateVolumeAndLoad,
  type VolumeCalculatorUserInput,
} from '@/domain/engines/volumeLoadCalculator';
import {
  formatBilingualExerciseName,
  type EquipmentProfile,
  type Exercise,
  type InjuryRecord,
  type MovementPattern,
  type MuscleGroupId,
  type PlannedExercise,
  type TrainingGoal,
  type UserProfile,
  type WorkoutPlan,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';

/**
 * Nhãn tiếng Việt cho 14 mẫu chuyển động sinh cơ học.
 */
export const MOVEMENT_PATTERN_LABELS_VI: Record<MovementPattern, string> = {
  horizontal_push: 'Đẩy ngang',
  vertical_push: 'Đẩy dọc qua đầu',
  horizontal_pull: 'Kéo ngang',
  vertical_pull: 'Kéo dọc',
  squat: 'Ngồi xổm (Squat)',
  hinge: 'Gập hông (Hinge)',
  lunge: 'Chùng chân (Lunge)',
  carry: 'Xách tạ di chuyển',
  isolation_push: 'Cô lập nhóm Đẩy',
  isolation_pull: 'Cô lập nhóm Kéo',
  isolation_legs: 'Cô lập thân dưới',
  core_anti_extension: 'Ổn định cột sống',
  core_flexion: 'Gập bụng',
  core_rotation: 'Xoay thân',
};

/**
 * Tùy chọn cho hàm tìm kiếm bài tập thay thế tương đương.
 */
export interface FindExerciseSwapsOptions {
  /** Danh sách ID các bài tập đã có trong cùng ngày tập (để tránh trùng lặp). */
  excludedExerciseIds?: readonly string[];
  /** Số lượng gợi ý tối đa trả về (mặc định 5). */
  limit?: number;
}

/**
 * Tùy chọn bổ sung khi đổi bài tập trong giáo án.
 */
export interface SwapPlannedExerciseOptions {
  /** Mục tiêu của giáo án đang chỉnh sửa (ưu tiên hơn mục tiêu mặc định trong hồ sơ nếu có). */
  planGoal?: TrainingGoal;
}

/**
 * Thông tin một bài tập ứng viên thay thế kèm điểm tương thích và lý do tiếng Việt.
 */
export interface ExerciseSwapCandidate {
  exercise: Exercise;
  compatibilityScore: number;
  safetyEvaluation: ExerciseInjuryEvaluation;
  sameSwapGroup: boolean;
  matchedPrimaryMuscles: MuscleGroupId[];
  sameMovementPattern: boolean;
  sameMechanic: boolean;
  reasonVi: string;
}

interface ScoredCandidateDetail {
  candidate: ExerciseSwapCandidate;
  isRelevantEquivalent: boolean;
}

/**
 * Xây dựng câu giải thích ngắn gọn bằng tiếng Việt về lý do tương đồng và mức độ an toàn khớp.
 */
function buildSwapReasonVi(
  sourceExercise: Exercise,
  candidateExercise: Exercise,
  sameSwapGroup: boolean,
  matchedPrimaryMuscles: readonly MuscleGroupId[],
  matchedSecondaryBridge: readonly MuscleGroupId[],
  sameMovementPattern: boolean,
  sameMechanic: boolean,
  safetyEvaluation: ExerciseInjuryEvaluation,
  activeInjuries: readonly InjuryRecord[]
): string {
  const similarityParts: string[] = [];

  if (matchedPrimaryMuscles.length > 0) {
    const muscleNames = matchedPrimaryMuscles
      .slice(0, 2)
      .map((muscleId) => MUSCLE_METADATA[muscleId].nameVi)
      .join(', ');
    similarityParts.push(`Cùng nhóm cơ ${muscleNames}`);
  } else if (matchedSecondaryBridge.length > 0) {
    const muscleNames = matchedSecondaryBridge
      .slice(0, 2)
      .map((muscleId) => MUSCLE_METADATA[muscleId].nameVi)
      .join(', ');
    similarityParts.push(`Hỗ trợ nhóm cơ ${muscleNames}`);
  } else if (sameSwapGroup) {
    similarityParts.push('Cùng nhóm bài thay thế tương đương');
  } else {
    const primaryLabel = candidateExercise.primaryMuscles
      .slice(0, 2)
      .map((muscleId) => MUSCLE_METADATA[muscleId].nameVi)
      .join(', ');
    similarityParts.push(`Nhóm cơ ${primaryLabel}`);
  }

  if (sameMovementPattern) {
    const patternLabel = MOVEMENT_PATTERN_LABELS_VI[candidateExercise.movementPattern];
    if (similarityParts.length > 0) {
      similarityParts[0] = `${similarityParts[0]} & mẫu ${patternLabel}`;
    } else {
      similarityParts.push(`Cùng mẫu ${patternLabel}`);
    }
  }

  if (sameSwapGroup && matchedPrimaryMuscles.length > 0 && !sameMovementPattern) {
    similarityParts.push('Cùng nhóm thay thế chuẩn');
  } else if (sameMechanic && sourceExercise.mechanic === candidateExercise.mechanic) {
    similarityParts.push(
      candidateExercise.mechanic === 'compound' ? 'Đa khớp tương đương' : 'Đơn khớp tương đương'
    );
  }

  if (activeInjuries.length > 0) {
    if (safetyEvaluation.status === 'safe') {
      const protectedRegions = activeInjuries
        .slice(0, 2)
        .map((inj) => BODY_REGION_LABELS_VI[inj.region].toLowerCase())
        .join(', ');
      similarityParts.push(`An toàn ${protectedRegions}`);
    } else {
      similarityParts.push(`Thận trọng (${Math.round(safetyEvaluation.loadModifier * 100)}% tải)`);
    }
  } else if (similarityParts.length < 2) {
    similarityParts.push('Phù hợp thiết bị hiện có');
  }

  return similarityParts.join(' • ');
}

/**
 * Đánh giá và chấm điểm mức độ tương thích (0–100) của một ứng viên thay thế so với bài gốc.
 */
function scoreSwapCandidate(
  sourceExercise: Exercise,
  candidateExercise: Exercise,
  safetyEvaluation: ExerciseInjuryEvaluation,
  activeInjuries: readonly InjuryRecord[]
): ScoredCandidateDetail {
  const sameSwapGroup = candidateExercise.swapGroupId === sourceExercise.swapGroupId;

  const matchedPrimaryMuscles = sourceExercise.primaryMuscles.filter((muscleId) =>
    candidateExercise.primaryMuscles.includes(muscleId)
  );
  const matchedSecondaryBridge = sourceExercise.primaryMuscles.filter((muscleId) =>
    candidateExercise.secondaryMuscles.includes(muscleId)
  );
  const sameMovementPattern =
    candidateExercise.movementPattern === sourceExercise.movementPattern;
  const sameMechanic = candidateExercise.mechanic === sourceExercise.mechanic;

  let rawScore = 0;

  // 1. Ưu tiên cao nhất: cùng mã nhóm thay thế chuẩn (swapGroupId)
  if (sameSwapGroup) {
    rawScore += 40;
  }

  // 2. Độ trùng khớp nhóm cơ chính (tối đa 30 điểm theo tỷ lệ Jaccard)
  if (matchedPrimaryMuscles.length > 0) {
    const unionCount = new Set([
      ...sourceExercise.primaryMuscles,
      ...candidateExercise.primaryMuscles,
    ]).size;
    const jaccardRatio = unionCount > 0 ? matchedPrimaryMuscles.length / unionCount : 0;
    rawScore += Math.round(30 * jaccardRatio);
  } else if (matchedSecondaryBridge.length > 0) {
    rawScore += 10;
  }

  // 3. Trùng mẫu chuyển động sinh cơ học
  if (sameMovementPattern) {
    rawScore += 15;
  }

  // 4. Cùng phân loại đa khớp / đơn khớp
  if (sameMechanic) {
    rawScore += 8;
  }

  // 5. Cộng điểm nếu hoàn toàn an toàn, trừ nhẹ nếu cần thận trọng
  if (safetyEvaluation.status === 'safe') {
    rawScore += 7;
  } else if (safetyEvaluation.status === 'caution') {
    rawScore -= 8;
  }

  const compatibilityScore = Math.max(0, Math.min(100, Math.round(rawScore)));
  const isRelevantEquivalent =
    sameSwapGroup ||
    matchedPrimaryMuscles.length > 0 ||
    sameMovementPattern ||
    matchedSecondaryBridge.length > 0;

  const reasonVi = buildSwapReasonVi(
    sourceExercise,
    candidateExercise,
    sameSwapGroup,
    matchedPrimaryMuscles,
    matchedSecondaryBridge,
    sameMovementPattern,
    sameMechanic,
    safetyEvaluation,
    activeInjuries
  );

  return {
    candidate: {
      exercise: candidateExercise,
      compatibilityScore,
      safetyEvaluation,
      sameSwapGroup,
      matchedPrimaryMuscles,
      sameMovementPattern,
      sameMechanic,
      reasonVi,
    },
    isRelevantEquivalent,
  };
}

/**
 * Sắp xếp danh sách ứng viên đổi bài theo độ tương thích giảm dần và thứ tự tất định.
 */
function compareSwapCandidates(a: ExerciseSwapCandidate, b: ExerciseSwapCandidate): number {
  if (b.compatibilityScore !== a.compatibilityScore) {
    return b.compatibilityScore - a.compatibilityScore;
  }
  if (a.sameSwapGroup !== b.sameSwapGroup) {
    return a.sameSwapGroup ? -1 : 1;
  }
  const aIsSafe = a.safetyEvaluation.status === 'safe';
  const bIsSafe = b.safetyEvaluation.status === 'safe';
  if (aIsSafe !== bIsSafe) {
    return aIsSafe ? -1 : 1;
  }
  if (b.matchedPrimaryMuscles.length !== a.matchedPrimaryMuscles.length) {
    return b.matchedPrimaryMuscles.length - a.matchedPrimaryMuscles.length;
  }
  if (a.sameMechanic !== b.sameMechanic) {
    return a.sameMechanic ? -1 : 1;
  }
  return a.exercise.nameVi.localeCompare(b.exercise.nameVi, 'vi');
}

/**
 * Lọc và chấm điểm toàn bộ các bài tập khả thi (đủ thiết bị #1, không chống chỉ định #2,
 * không trùng bài gốc và không trùng các bài khác trong ngày tập).
 */
export function evaluateSwappableCatalog(
  sourceExercise: Exercise,
  catalog: readonly Exercise[],
  equipmentProfile: Pick<EquipmentProfile, 'availableEquipment'>,
  injuryProfile: readonly InjuryRecord[],
  excludedExerciseIds: readonly string[] = []
): ScoredCandidateDetail[] {
  const excludedSet = new Set<string>(excludedExerciseIds);
  excludedSet.add(sourceExercise.id);

  const activeInjuries = injuryProfile.filter((item) => item.isActive);
  const results: ScoredCandidateDetail[] = [];

  for (const candidateExercise of catalog) {
    if (excludedSet.has(candidateExercise.id)) {
      continue;
    }
    if (!isExerciseAvailable(candidateExercise, equipmentProfile)) {
      continue;
    }

    const safetyEvaluation = evaluateExerciseSafety(candidateExercise, injuryProfile);
    if (safetyEvaluation.status === 'contraindicated') {
      continue;
    }

    results.push(
      scoreSwapCandidate(sourceExercise, candidateExercise, safetyEvaluation, activeInjuries)
    );
  }

  results.sort((a, b) => compareSwapCandidates(a.candidate, b.candidate));
  return results;
}

/**
 * Tìm 3–5 bài tập thay thế tương đương tốt nhất cho bài tập gốc:
 * - Đảm bảo thực hiện được với `equipmentProfile` (#1).
 * - Loại bỏ bài chống chỉ định bởi `injuryProfile` (#2) và bài đã có trong ngày tập.
 * - Chấm điểm tương thích 0–100 và giải thích lý do bằng tiếng Việt.
 */
export function findExerciseSwaps(
  sourceExercise: Exercise,
  catalog: readonly Exercise[],
  equipmentProfile: Pick<EquipmentProfile, 'availableEquipment'>,
  injuryProfile: readonly InjuryRecord[],
  options?: FindExerciseSwapsOptions
): ExerciseSwapCandidate[] {
  const limit = options?.limit ?? 5;
  if (limit <= 0) {
    return [];
  }

  const evaluated = evaluateSwappableCatalog(
    sourceExercise,
    catalog,
    equipmentProfile,
    injuryProfile,
    options?.excludedExerciseIds ?? []
  );

  return evaluated
    .filter((item) => item.isRelevantEquivalent)
    .slice(0, limit)
    .map((item) => item.candidate);
}

/**
 * Trả về toàn bộ danh sách bài tập khả thi (đủ thiết bị, không chống chỉ định, không trùng ngày tập)
 * được chấm điểm tương thích sẵn để phục vụ tìm kiếm nhanh trong hộp thoại đổi bài.
 */
export function findAllSafeSwappableExercises(
  sourceExercise: Exercise,
  catalog: readonly Exercise[],
  equipmentProfile: Pick<EquipmentProfile, 'availableEquipment'>,
  injuryProfile: readonly InjuryRecord[],
  excludedExerciseIds: readonly string[] = []
): ExerciseSwapCandidate[] {
  return evaluateSwappableCatalog(
    sourceExercise,
    catalog,
    equipmentProfile,
    injuryProfile,
    excludedExerciseIds
  ).map((item) => item.candidate);
}

/**
 * Tạo đối tượng `PlannedExercise` mới khi người dùng đổi sang `targetExercise`:
 * - Lưu vết `swappedFromExerciseId = plannedExercise.exerciseId`.
 * - Đánh giá an toàn chấn thương và tính lại Set, Rep, RPE, Thời gian nghỉ, Mức tạ bằng `calculateVolumeAndLoad`.
 */
export function swapPlannedExercise(
  plannedExercise: PlannedExercise,
  targetExercise: Exercise,
  userProfile: UserProfile,
  equipmentProfile: EquipmentProfile,
  injuryProfile: readonly InjuryRecord[],
  options?: SwapPlannedExerciseOptions
): PlannedExercise {
  if (!isExerciseAvailable(targetExercise, equipmentProfile)) {
    throw new Error(
      `Không thể đổi sang bài "${formatBilingualExerciseName(targetExercise)}" vì thiếu thiết bị trong hồ sơ "${equipmentProfile.nameVi}".`
    );
  }

  const safetyEvaluation = evaluateExerciseSafety(targetExercise, injuryProfile);
  if (safetyEvaluation.status === 'contraindicated') {
    throw new Error(
      `Không thể đổi sang bài "${formatBilingualExerciseName(targetExercise)}" vì đang chống chỉ định với hồ sơ chấn thương hiện tại.`
    );
  }

  const calculatorUserInput: VolumeCalculatorUserInput = {
    bodyWeightKg: userProfile.bodyWeightKg,
    experienceLevel: userProfile.experienceLevel,
    preferredUnit: userProfile.preferredUnit,
    goal: options?.planGoal ?? userProfile.goal,
    gender: userProfile.gender,
    estimated1RMs: userProfile.estimated1RMs,
  };

  const volume = calculateVolumeAndLoad(
    targetExercise,
    calculatorUserInput,
    equipmentProfile,
    safetyEvaluation
  );

  const notesParts: string[] = [];
  if (safetyEvaluation.status === 'caution') {
    notesParts.push(
      `Thận trọng chấn thương: giảm tải còn ${Math.round(safetyEvaluation.loadModifier * 100)}%.`
    );
  }

  return {
    id: plannedExercise.id,
    exerciseId: targetExercise.id,
    swappedFromExerciseId: plannedExercise.exerciseId,
    order: plannedExercise.order,
    targetSets: Math.max(1, volume.sets),
    targetRepMin: Math.max(1, volume.repsMin),
    targetRepMax: Math.max(Math.max(1, volume.repsMin), volume.repsMax),
    targetRpe: volume.targetRpe,
    restSeconds: Math.max(15, Math.min(600, volume.restSeconds)),
    supersetGroupId: plannedExercise.supersetGroupId,
    notesVi: notesParts.join(' ').slice(0, 240),
    recommendedWeightKg: volume.weightKg,
    safetyStatus: safetyEvaluation.status === 'caution' ? 'caution' : 'safe',
    cautionWarningsVi: safetyEvaluation.status === 'caution' ? [...safetyEvaluation.warningsVi] : [],
    rationaleVi: volume.rationaleVi.slice(0, 400),
  };
}

/**
 * Cập nhật trực tiếp một bài tập đã đổi vào trong `WorkoutPlan` và tính lại tổng hiệp/thời lượng ngày tập.
 */
export function applyExerciseSwapToPlan(
  plan: WorkoutPlan,
  dayId: string,
  plannedExerciseId: string,
  swappedExercise: PlannedExercise
): WorkoutPlan {
  const dayExists = plan.days.some((day) => day.id === dayId);
  if (!dayExists) {
    throw new Error('Không tìm thấy ngày tập cần cập nhật bài tập trong giáo án.');
  }

  let exerciseReplaced = false;

  const updatedDays = plan.days.map((day) => {
    if (day.id !== dayId) {
      return day;
    }

    const updatedExercises = day.exercises.map((item) => {
      if (item.id !== plannedExerciseId) {
        return item;
      }
      exerciseReplaced = true;
      return swappedExercise;
    });

    const summary = calculateSessionVolumeSummary(
      updatedExercises.map((pe) => ({
        sets: pe.targetSets,
        repsMin: pe.targetRepMin,
        repsMax: pe.targetRepMax,
        weightKg: pe.recommendedWeightKg ?? 0,
        restSeconds: pe.restSeconds,
        isContraindicated: false,
      }))
    );

    return {
      ...day,
      totalSets: summary.totalSets,
      estimatedMinutes: Math.max(
        10,
        Math.min(240, summary.estimatedDurationMinutes || 10)
      ),
      exercises: updatedExercises,
    };
  });

  if (!exerciseReplaced) {
    throw new Error('Không tìm thấy bài tập cần thay thế trong ngày tập đã chọn.');
  }

  return {
    ...plan,
    days: updatedDays,
    updatedAt: nowIso(),
  };
}
