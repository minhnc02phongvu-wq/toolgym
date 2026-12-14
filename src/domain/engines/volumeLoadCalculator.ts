import {
  isBodyweightOnlyExercise,
  roundWeightToEquipment,
} from '@/domain/engines/equipmentFilterEngine';
import type { ExerciseInjuryEvaluation } from '@/domain/engines/injuryFilterEngine';
import type {
  DifficultyLevel,
  EquipmentProfile,
  Exercise,
  Gender,
  MechanicType,
  MovementPattern,
  TrainingGoal,
  UserProfile,
  WeightUnit,
} from '@/domain/schemas';
import { getPercent1RMByRpe } from '@/domain/utils/rpeTable';
import { convertWeight, formatWeight } from '@/domain/utils/unitConversion';

/**
 * Mở rộng kiểu mục tiêu tập luyện cho phép hỗ trợ cả 'endurance' tương đương 'fat_loss'.
 */
export type VolumeCalculatorGoal = TrainingGoal | 'endurance';

/**
 * Thông tin hồ sơ tối thiểu cần thiết để tính toán Volume và Mức tạ.
 */
export type VolumeCalculatorUserInput = Pick<
  UserProfile,
  'bodyWeightKg' | 'experienceLevel' | 'preferredUnit'
> & {
  goal: VolumeCalculatorGoal;
  gender?: Gender;
  estimated1RMs?: Readonly<Record<string, number>>;
};

/**
 * Thông tin thiết bị tối thiểu cần thiết để làm tròn mức tạ thực tế.
 */
export type VolumeCalculatorEquipmentInput = Pick<
  EquipmentProfile,
  'dumbbellWeightsKg' | 'dumbbellStepKg' | 'barbellIncrementKg'
>;

/**
 * Thông tin đánh giá chấn thương tối thiểu (tùy chọn).
 */
export type VolumeCalculatorInjuryInput = Pick<
  ExerciseInjuryEvaluation,
  'status' | 'loadModifier'
> & {
  warningsVi?: readonly string[];
};

/**
 * Nguồn dữ liệu 1RM được sử dụng để tính mức tạ mục tiêu.
 */
export type OneRepMaxSource =
  | 'user_1rm'
  | 'bodyweight_estimate'
  | 'bodyweight_only'
  | 'unavailable';

/**
 * Kết quả tính toán Set / Rep / Mức tạ thông minh cho một bài tập.
 */
export interface VolumeLoadRecommendation {
  exerciseId: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  targetRpe: number;
  restSeconds: number;
  /** Mức tạ mục tiêu đã làm tròn theo thiết bị thực tế (đơn vị chuẩn nội bộ kg). */
  weightKg: number;
  /** Mức tạ quy đổi theo đơn vị ưa thích của người tập (kg hoặc lb). */
  displayWeight: number;
  displayUnit: WeightUnit;
  /** Chuỗi hiển thị mức tạ kèm đơn vị (ví dụ: "60 kg" hoặc "132.3 lb"). */
  formattedWeightVi: string;
  /** Giá trị 1RM tham chiếu (kg) dùng để tính toán. */
  estimated1RMKg: number;
  oneRepMaxSource: OneRepMaxSource;
  /** Hệ số tải áp dụng từ đánh giá chấn thương (1 = bình thường, < 1 = thận trọng, 0 = chống chỉ định). */
  appliedLoadModifier: number;
  isContraindicated: boolean;
  isBodyweightOnly: boolean;
  /** Volume dự kiến cho bài tập này (sets * trung bình reps * weightKg). */
  estimatedVolumeKg: number;
  /** Giải thích ngắn gọn bằng tiếng Việt về cơ sở tính toán. */
  rationaleVi: string;
}

/**
 * Tổng hợp khối lượng tập luyện (Volume) dự kiến cho cả một buổi tập.
 */
export interface SessionVolumeSummary {
  exerciseCount: number;
  excludedCount: number;
  totalSets: number;
  totalRepsEstimated: number;
  totalVolumeKg: number;
  estimatedDurationMinutes: number;
}

interface GoalMechanicPrescription {
  repsMin: number;
  repsMax: number;
  setsByLevel: Record<DifficultyLevel, number>;
  targetRpe: number;
  restSeconds: number;
}

const GOAL_LABELS_VI: Record<VolumeCalculatorGoal, string> = {
  hypertrophy: 'Tăng cơ bắp',
  strength: 'Tăng sức mạnh tối đa',
  fat_loss: 'Giảm mỡ & Giữ cơ',
  endurance: 'Sức bền cơ bắp',
  general_fitness: 'Thể lực tổng quát',
};

const LEVEL_LABELS_VI: Record<DifficultyLevel, string> = {
  beginner: 'Mới bắt đầu',
  intermediate: 'Trung cấp',
  advanced: 'Nâng cao',
};

/**
 * Bảng tham số chuẩn hóa theo Mục tiêu và Tính chất bài tập (compound vs isolation).
 * - Compound có thời gian nghỉ dài hơn (120–180s) và dải rep thấp hơn nhẹ so với Isolation (60–90s).
 */
const PRESCRIPTION_TABLE: Record<
  VolumeCalculatorGoal,
  Record<MechanicType, GoalMechanicPrescription>
> = {
  hypertrophy: {
    compound: {
      repsMin: 8,
      repsMax: 10,
      setsByLevel: { beginner: 3, intermediate: 4, advanced: 4 },
      targetRpe: 8,
      restSeconds: 150,
    },
    isolation: {
      repsMin: 10,
      repsMax: 12,
      setsByLevel: { beginner: 3, intermediate: 3, advanced: 4 },
      targetRpe: 8.5,
      restSeconds: 75,
    },
  },
  strength: {
    compound: {
      repsMin: 3,
      repsMax: 5,
      setsByLevel: { beginner: 4, intermediate: 5, advanced: 5 },
      targetRpe: 8.5,
      restSeconds: 180,
    },
    isolation: {
      repsMin: 5,
      repsMax: 6,
      setsByLevel: { beginner: 4, intermediate: 4, advanced: 5 },
      targetRpe: 8,
      restSeconds: 90,
    },
  },
  fat_loss: {
    compound: {
      repsMin: 12,
      repsMax: 15,
      setsByLevel: { beginner: 3, intermediate: 3, advanced: 3 },
      targetRpe: 7.5,
      restSeconds: 120,
    },
    isolation: {
      repsMin: 14,
      repsMax: 18,
      setsByLevel: { beginner: 3, intermediate: 3, advanced: 3 },
      targetRpe: 8,
      restSeconds: 60,
    },
  },
  endurance: {
    compound: {
      repsMin: 12,
      repsMax: 15,
      setsByLevel: { beginner: 3, intermediate: 3, advanced: 3 },
      targetRpe: 7.5,
      restSeconds: 120,
    },
    isolation: {
      repsMin: 14,
      repsMax: 18,
      setsByLevel: { beginner: 3, intermediate: 3, advanced: 3 },
      targetRpe: 8,
      restSeconds: 60,
    },
  },
  general_fitness: {
    compound: {
      repsMin: 8,
      repsMax: 10,
      setsByLevel: { beginner: 3, intermediate: 3, advanced: 3 },
      targetRpe: 7.5,
      restSeconds: 120,
    },
    isolation: {
      repsMin: 10,
      repsMax: 12,
      setsByLevel: { beginner: 3, intermediate: 3, advanced: 3 },
      targetRpe: 7.5,
      restSeconds: 75,
    },
  },
};

/**
 * Tỷ lệ ước lượng 1RM khởi điểm an toàn so với trọng lượng cơ thể cho người trình độ Trung cấp.
 */
const MOVEMENT_PATTERN_BW_RATIO: Record<MovementPattern, number> = {
  squat: 1.05,
  hinge: 1.15,
  horizontal_push: 0.75,
  vertical_push: 0.5,
  horizontal_pull: 0.72,
  vertical_pull: 0.75,
  lunge: 0.6,
  carry: 0.65,
  isolation_push: 0.32,
  isolation_pull: 0.32,
  isolation_legs: 0.48,
  core_anti_extension: 0.25,
  core_flexion: 0.25,
  core_rotation: 0.25,
};

const EXPERIENCE_MULTIPLIER: Record<DifficultyLevel, number> = {
  beginner: 0.65,
  intermediate: 1.0,
  advanced: 1.3,
};

const EXERCISE_DIFFICULTY_MULTIPLIER: Record<DifficultyLevel, number> = {
  beginner: 0.9,
  intermediate: 1.0,
  advanced: 1.1,
};

const GENDER_MULTIPLIER: Record<Gender, number> = {
  male: 1.0,
  female: 0.72,
  other: 0.85,
};

/**
 * Ước lượng 1RM khởi điểm an toàn (kg) dựa trên cân nặng cơ thể, trình độ, giới tính và đặc tính bài tập.
 */
export function estimateBaseline1RMKg(
  exercise: Pick<
    Exercise,
    'movementPattern' | 'difficulty' | 'isUnilateral' | 'requiredEquipment' | 'barbellSpec'
  >,
  bodyWeightKg: number,
  experienceLevel: DifficultyLevel,
  gender: Gender = 'male'
): number {
  if (!Number.isFinite(bodyWeightKg) || bodyWeightKg <= 0) {
    return 0;
  }

  const patternRatio = MOVEMENT_PATTERN_BW_RATIO[exercise.movementPattern] ?? 0.5;
  const levelFactor = EXPERIENCE_MULTIPLIER[experienceLevel] ?? 1.0;
  const difficultyFactor = EXERCISE_DIFFICULTY_MULTIPLIER[exercise.difficulty] ?? 1.0;
  const genderFactor = GENDER_MULTIPLIER[gender] ?? 1.0;

  // Các bài dùng tạ đơn hoặc tạ ấm tính mức tạ trên từng quả tạ cầm tay nên chia tỷ lệ phù hợp
  const usesBarbell =
    exercise.requiredEquipment.includes('barbell') ||
    exercise.requiredEquipment.includes('ez_bar') ||
    exercise.barbellSpec.usesBarbell;
  const usesHandheldPair =
    !usesBarbell &&
    (exercise.requiredEquipment.includes('dumbbell') ||
      exercise.requiredEquipment.includes('kettlebell'));

  const equipmentFactor = usesHandheldPair ? 0.42 : exercise.isUnilateral ? 0.55 : 1.0;

  const estimated =
    bodyWeightKg *
    patternRatio *
    levelFactor *
    difficultyFactor *
    genderFactor *
    equipmentFactor;

  return Number(Math.max(2, estimated).toFixed(1));
}

/**
 * Tính tỷ lệ %1RM theo số reps mục tiêu và RPE (hỗ trợ cả dải > 10 reps qua công thức Epley mở rộng).
 */
function resolveTargetIntensityPercent(reps: number, rpe: number): number {
  if (reps <= 10) {
    return getPercent1RMByRpe(reps, rpe);
  }
  const effectiveReps = reps + Math.max(0, 10 - rpe);
  return 1 / (1 + effectiveReps / 30);
}

/**
 * Tính toán Set, Rep, RPE, Thời gian nghỉ và Mức tạ thông minh cho một bài tập cụ thể.
 */
export function calculateVolumeAndLoad(
  exercise: Exercise,
  userProfile: VolumeCalculatorUserInput,
  equipmentProfile: VolumeCalculatorEquipmentInput,
  injuryAssessment?: VolumeCalculatorInjuryInput
): VolumeLoadRecommendation {
  const displayUnit: WeightUnit = userProfile.preferredUnit === 'lb' ? 'lb' : 'kg';
  const isBwOnly = isBodyweightOnlyExercise(exercise);

  // Ca biên 1: Bài tập bị chống chỉ định tuyệt đối do chấn thương
  if (
    injuryAssessment &&
    (injuryAssessment.status === 'contraindicated' || injuryAssessment.loadModifier <= 0)
  ) {
    return {
      exerciseId: exercise.id,
      sets: 0,
      repsMin: 0,
      repsMax: 0,
      targetRpe: 0,
      restSeconds: 0,
      weightKg: 0,
      displayWeight: 0,
      displayUnit,
      formattedWeightVi: formatWeight(0, displayUnit),
      estimated1RMKg: 0,
      oneRepMaxSource: 'unavailable',
      appliedLoadModifier: 0,
      isContraindicated: true,
      isBodyweightOnly: isBwOnly,
      estimatedVolumeKg: 0,
      rationaleVi:
        'Bài tập đang ở trạng thái chống chỉ định do chấn thương hiện tại, hệ thống đặt tải trọng 0 kg để bảo vệ khớp.',
    };
  }

  const goalPrescription =
    PRESCRIPTION_TABLE[userProfile.goal]?.[exercise.mechanic] ??
    PRESCRIPTION_TABLE.hypertrophy[exercise.mechanic];

  const sets =
    goalPrescription.setsByLevel[userProfile.experienceLevel] ??
    goalPrescription.setsByLevel.intermediate;
  const { repsMin, repsMax, targetRpe, restSeconds } = goalPrescription;
  const representativeReps = Math.round((repsMin + repsMax) / 2);

  // Xác định 1RM tham chiếu (ưu tiên 1RM của người dùng nhập/lưu sẵn)
  const userStored1RM = userProfile.estimated1RMs?.[exercise.id];
  const hasValidUser1RM =
    typeof userStored1RM === 'number' && Number.isFinite(userStored1RM) && userStored1RM > 0;

  let estimated1RMKg = 0;
  let oneRepMaxSource: OneRepMaxSource = 'unavailable';

  if (hasValidUser1RM) {
    estimated1RMKg = Number(userStored1RM.toFixed(1));
    oneRepMaxSource = 'user_1rm';
  } else if (isBwOnly) {
    estimated1RMKg = 0;
    oneRepMaxSource = 'bodyweight_only';
  } else if (Number.isFinite(userProfile.bodyWeightKg) && userProfile.bodyWeightKg > 0) {
    estimated1RMKg = estimateBaseline1RMKg(
      exercise,
      userProfile.bodyWeightKg,
      userProfile.experienceLevel,
      userProfile.gender ?? 'male'
    );
    oneRepMaxSource = 'bodyweight_estimate';
  } else {
    estimated1RMKg = 0;
    oneRepMaxSource = 'unavailable';
  }

  // Áp dụng hệ số điều chỉnh chấn thương nếu bài tập ở mức Cần thận trọng
  const rawLoadModifier =
    injuryAssessment?.status === 'caution' && Number.isFinite(injuryAssessment.loadModifier)
      ? Math.max(0, Math.min(1, injuryAssessment.loadModifier))
      : 1;

  let weightKg = 0;
  if (estimated1RMKg > 0 && rawLoadModifier > 0) {
    const intensityPct = resolveTargetIntensityPercent(representativeReps, targetRpe);
    const rawTargetWeightKg = estimated1RMKg * intensityPct * rawLoadModifier;
    weightKg = roundWeightToEquipment(rawTargetWeightKg, exercise, equipmentProfile);
  }

  const displayWeight =
    displayUnit === 'kg' ? weightKg : convertWeight(weightKg, 'kg', 'lb', 1);
  const formattedWeightVi = formatWeight(displayWeight, displayUnit);
  const avgReps = (repsMin + repsMax) / 2;
  const estimatedVolumeKg =
    weightKg > 0 ? Number((sets * avgReps * weightKg).toFixed(1)) : 0;

  // Xây dựng câu giải thích ngắn gọn bằng tiếng Việt
  const goalLabelVi = GOAL_LABELS_VI[userProfile.goal] ?? 'Tăng cơ bắp';
  const levelLabelVi = LEVEL_LABELS_VI[userProfile.experienceLevel] ?? 'Trung cấp';
  const mechanicLabelVi = exercise.mechanic === 'compound' ? 'đa khớp' : 'đơn khớp';

  const parts: string[] = [
    `Mục tiêu ${goalLabelVi} (${levelLabelVi}) cho bài ${mechanicLabelVi}: ${sets} hiệp × ${repsMin}–${repsMax} lần ở RPE ${targetRpe}, nghỉ ${restSeconds} giây.`,
  ];

  if (oneRepMaxSource === 'user_1rm') {
    parts.push(`Mức tạ tính từ 1RM cá nhân (${estimated1RMKg} kg) và làm tròn theo thiết bị.`);
  } else if (oneRepMaxSource === 'bodyweight_only') {
    parts.push('Bài tập sử dụng trọng lượng cơ thể, không yêu cầu lắp tạ ngoài.');
  } else if (oneRepMaxSource === 'bodyweight_estimate') {
    parts.push(
      `Chưa có 1RM riêng, tạm ước lượng khởi điểm an toàn (~${estimated1RMKg} kg 1RM) theo cân nặng ${userProfile.bodyWeightKg} kg.`
    );
  } else {
    parts.push('Cân nặng cơ thể chưa hợp lệ (≤ 0 kg) nên chưa thể ước lượng mức tạ khởi điểm.');
  }

  if (injuryAssessment?.status === 'caution' && rawLoadModifier < 1) {
    parts.push(
      `Đã tự động giảm tải còn ${Math.round(rawLoadModifier * 100)}% do cảnh báo chấn thương.`
    );
  }

  return {
    exerciseId: exercise.id,
    sets,
    repsMin,
    repsMax,
    targetRpe,
    restSeconds,
    weightKg,
    displayWeight,
    displayUnit,
    formattedWeightVi,
    estimated1RMKg,
    oneRepMaxSource,
    appliedLoadModifier: rawLoadModifier,
    isContraindicated: false,
    isBodyweightOnly: isBwOnly,
    estimatedVolumeKg,
    rationaleVi: parts.join(' '),
  };
}

/**
 * Tổng hợp tổng số hiệp, tổng số rep dự kiến, tổng volume (kg) và thời lượng ước tính cho một buổi tập.
 */
export function calculateSessionVolumeSummary(
  items: readonly Pick<
    VolumeLoadRecommendation,
    'sets' | 'repsMin' | 'repsMax' | 'weightKg' | 'restSeconds' | 'isContraindicated'
  >[]
): SessionVolumeSummary {
  let exerciseCount = 0;
  let excludedCount = 0;
  let totalSets = 0;
  let totalRepsEstimated = 0;
  let totalVolumeKg = 0;
  let totalWorkAndRestSeconds = 0;

  for (const item of items) {
    if (item.isContraindicated || item.sets <= 0) {
      excludedCount += 1;
      continue;
    }

    exerciseCount += 1;
    const avgReps = (item.repsMin + item.repsMax) / 2;
    const itemReps = item.sets * avgReps;

    totalSets += item.sets;
    totalRepsEstimated += itemReps;
    if (item.weightKg > 0) {
      totalVolumeKg += itemReps * item.weightKg;
    }

    // Ước tính trung bình ~40 giây thực hiện mỗi hiệp + thời gian nghỉ giữa các hiệp
    const restCount = Math.max(0, item.sets - 1);
    totalWorkAndRestSeconds += item.sets * 40 + restCount * Math.max(0, item.restSeconds);
  }

  return {
    exerciseCount,
    excludedCount,
    totalSets,
    totalRepsEstimated: Math.round(totalRepsEstimated),
    totalVolumeKg: Number(totalVolumeKg.toFixed(1)),
    estimatedDurationMinutes:
      totalSets > 0 ? Math.max(1, Math.round(totalWorkAndRestSeconds / 60)) : 0,
  };
}
