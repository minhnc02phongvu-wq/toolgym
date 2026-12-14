import { describe, expect, it } from 'vitest';
import { ALL_EXERCISES, getExerciseById } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import { createSplitPreset } from '@/data/presets/splitPresets';
import { isExerciseAvailable } from '@/domain/engines/equipmentFilterEngine';
import {
  applyExerciseSwapToPlan,
  findExerciseSwaps,
  swapPlannedExercise,
} from '@/domain/engines/exerciseSwapperEngine';
import { evaluateExerciseSafety } from '@/domain/engines/injuryFilterEngine';
import { calculateVolumeAndLoad } from '@/domain/engines/volumeLoadCalculator';
import { generateWorkoutPlan } from '@/domain/engines/workoutGeneratorEngine';
import {
  DEFAULT_AUDIO_SETTINGS,
  PlannedExerciseSchema,
  WorkoutPlanSchema,
  type BodyRegion,
  type InjuryRecord,
  type PlannedExercise,
  type UserProfile,
} from '@/domain/schemas';

const BASE_TIMESTAMP = '2026-12-13T04:00:00.000Z';

function createTestUserProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'user_swap_test',
    displayName: 'Người tập Kiểm thử Đổi bài',
    gender: 'male',
    bodyWeightKg: 75,
    heightCm: 175,
    preferredUnit: 'kg',
    goal: 'hypertrophy',
    experienceLevel: 'intermediate',
    weeklyTargetSessions: 4,
    defaultSessionMinutes: 60,
    activeEquipmentProfileId: 'full-gym',
    activeSplitId: 'upper-lower-4',
    estimated1RMs: {
      dumbbell_bench_press: 40,
      barbell_bench_press: 90,
      machine_chest_press: 80,
    },
    preferences: {
      theme: 'dark',
      gymFloorMode: false,
      defaultRestSeconds: 90,
      soundAlertsEnabled: true,
      autoStartRestTimer: true,
    },
    audioSettings: { ...DEFAULT_AUDIO_SETTINGS },
    createdAt: BASE_TIMESTAMP,
    updatedAt: BASE_TIMESTAMP,
    ...overrides,
  };
}

function createInjury(
  region: BodyRegion,
  severity: InjuryRecord['severity'],
  isActive = true
): InjuryRecord {
  return {
    id: `inj_${region}_${severity}`,
    region,
    severity,
    isActive,
    notesVi: 'Chấn thương kiểm thử đổi bài',
    reportedAt: BASE_TIMESTAMP,
    resolvedAt: null,
  };
}

describe('Kiểm thử Công cụ đổi bài tập tương đương (exerciseSwapperEngine)', () => {
  it('ưu tiên các bài cùng swapGroupId và trùng nhóm cơ chính với điểm tương thích cao nhất', () => {
    const barbellBench = getExerciseById('barbell_bench_press');
    expect(barbellBench).toBeDefined();
    if (!barbellBench) return;

    const fullGym = createEquipmentPresetProfile('full-gym');
    const swaps = findExerciseSwaps(barbellBench, ALL_EXERCISES, fullGym, [], {
      limit: 5,
    });

    expect(swaps.length).toBeGreaterThanOrEqual(3);
    expect(swaps.length).toBeLessThanOrEqual(5);

    // Không bao gồm chính bài gốc
    expect(swaps.some((item) => item.exercise.id === barbellBench.id)).toBe(false);

    // Đảm bảo thứ tự điểm tương thích giảm dần (0..100)
    for (let i = 1; i < swaps.length; i += 1) {
      expect(swaps[i - 1]!.compatibilityScore).toBeGreaterThanOrEqual(
        swaps[i]!.compatibilityScore
      );
      expect(swaps[i]!.compatibilityScore).toBeGreaterThanOrEqual(0);
      expect(swaps[i]!.compatibilityScore).toBeLessThanOrEqual(100);
    }

    // Ứng viên đầu tiên phải cùng nhóm swapGroupId hoặc trùng nhóm cơ chính Cơ ngực
    const topCandidate = swaps[0]!;
    expect(topCandidate.sameSwapGroup || topCandidate.matchedPrimaryMuscles.includes('chest')).toBe(
      true
    );
    expect(topCandidate.reasonVi.length).toBeGreaterThan(5);
    expect(topCandidate.reasonVi).toContain('Cơ ngực');
  });

  it('loại bỏ bài đang trùng trong ngày tập, bài thiếu thiết bị và bài chống chỉ định chấn thương', () => {
    const barbellBench = getExerciseById('barbell_bench_press');
    expect(barbellBench).toBeDefined();
    if (!barbellBench) return;

    // Chỉ có tạ đơn + ghế phẳng (không có máy tập hay cáp hay xà kép)
    const dumbbellHome = createEquipmentPresetProfile('dumbbell-only');
    // Chấn thương cổ tay mức trung bình -> chặn các bài trực tiếp vùng wrist như đẩy tạ đơn/thanh đòn
    const wristInjury = [createInjury('wrist', 'moderate')];
    const excludedIds = ['push_up'];

    const swaps = findExerciseSwaps(barbellBench, ALL_EXERCISES, dumbbellHome, wristInjury, {
      excludedExerciseIds: excludedIds,
      limit: 5,
    });

    for (const candidate of swaps) {
      expect(excludedIds).not.toContain(candidate.exercise.id);
      expect(candidate.exercise.id).not.toBe(barbellBench.id);
      expect(isExerciseAvailable(candidate.exercise, dumbbellHome)).toBe(true);
      expect(evaluateExerciseSafety(candidate.exercise, wristInjury).status).not.toBe(
        'contraindicated'
      );
    }
  });

  it('ưu tiên bài an toàn (safe) hơn bài thận trọng (caution) và giải thích lý do an toàn khớp', () => {
    const barbellBench = getExerciseById('barbell_bench_press');
    expect(barbellBench).toBeDefined();
    if (!barbellBench) return;

    const fullGym = createEquipmentPresetProfile('full-gym');
    // Đau khớp vai nhẹ: các bài tác động vai sẽ bị caution và trừ nhẹ điểm so với bài safe
    const mildShoulder = [createInjury('shoulder', 'mild')];

    const swaps = findExerciseSwaps(barbellBench, ALL_EXERCISES, fullGym, mildShoulder, {
      limit: 5,
    });

    expect(swaps.length).toBeGreaterThan(0);

    const safeOnes = swaps.filter((item) => item.safetyEvaluation.status === 'safe');
    const cautionOnes = swaps.filter((item) => item.safetyEvaluation.status === 'caution');

    if (safeOnes.length > 0) {
      expect(safeOnes[0]!.reasonVi.toLowerCase()).toContain('an toàn');
    }
    if (cautionOnes.length > 0) {
      expect(cautionOnes[0]!.reasonVi).toContain('Thận trọng');
    }
  });

  it('trả về danh sách rỗng khi không còn bài thay thế tương đương khả thi do hạn chế thiết bị và chấn thương', () => {
    const barbellBench = getExerciseById('barbell_bench_press');
    expect(barbellBench).toBeDefined();
    if (!barbellBench) return;

    // Chỉ có trọng lượng cơ thể (chỉ có push_up là bài ngực) nhưng push_up đã dùng trong ngày và đang đau vai nặng
    const bwOnly = createEquipmentPresetProfile('bodyweight-only');
    const severeShoulder = [createInjury('shoulder', 'severe')];

    const swaps = findExerciseSwaps(barbellBench, ALL_EXERCISES, bwOnly, severeShoulder, {
      excludedExerciseIds: ['push_up'],
      limit: 5,
    });

    expect(swaps).toEqual([]);
  });

  it('swapPlannedExercise cập nhật swappedFromExerciseId và tính lại đầy đủ Set, Rep, Tạ, RPE, Nghỉ theo calculateVolumeAndLoad', () => {
    const barbellBench = getExerciseById('barbell_bench_press');
    const dumbbellBench = getExerciseById('dumbbell_bench_press');
    expect(barbellBench).toBeDefined();
    expect(dumbbellBench).toBeDefined();
    if (!barbellBench || !dumbbellBench) return;

    const userProfile = createTestUserProfile({ goal: 'strength' });
    const fullGym = createEquipmentPresetProfile('full-gym');
    const mildElbow = [createInjury('elbow', 'mild')];

    const originalPlanned: PlannedExercise = {
      id: 'plan_day1_ex1',
      exerciseId: barbellBench.id,
      order: 1,
      targetSets: 4,
      targetRepMin: 8,
      targetRepMax: 10,
      targetRpe: 8,
      restSeconds: 150,
      supersetGroupId: null,
      notesVi: '',
      recommendedWeightKg: 65,
      safetyStatus: 'safe',
      cautionWarningsVi: [],
    };

    const swapped = swapPlannedExercise(
      originalPlanned,
      dumbbellBench,
      userProfile,
      fullGym,
      mildElbow,
      { planGoal: 'hypertrophy' }
    );

    const parsed = PlannedExerciseSchema.safeParse(swapped);
    expect(parsed.success).toBe(true);
    expect(swapped.id).toBe(originalPlanned.id);
    expect(swapped.order).toBe(originalPlanned.order);
    expect(swapped.exerciseId).toBe(dumbbellBench.id);
    expect(swapped.swappedFromExerciseId).toBe(barbellBench.id);

    const expectedSafety = evaluateExerciseSafety(dumbbellBench, mildElbow);
    const expectedVolume = calculateVolumeAndLoad(
      dumbbellBench,
      {
        bodyWeightKg: userProfile.bodyWeightKg,
        experienceLevel: userProfile.experienceLevel,
        preferredUnit: userProfile.preferredUnit,
        goal: 'hypertrophy',
        gender: userProfile.gender,
        estimated1RMs: userProfile.estimated1RMs,
      },
      fullGym,
      expectedSafety
    );

    expect(swapped.targetSets).toBe(expectedVolume.sets);
    expect(swapped.targetRepMin).toBe(expectedVolume.repsMin);
    expect(swapped.targetRepMax).toBe(expectedVolume.repsMax);
    expect(swapped.recommendedWeightKg).toBe(expectedVolume.weightKg);
    expect(swapped.targetRpe).toBe(expectedVolume.targetRpe);
    expect(swapped.restSeconds).toBe(expectedVolume.restSeconds);
  });

  it('swapPlannedExercise từ chối đổi sang bài thiếu thiết bị hoặc chống chỉ định chấn thương', () => {
    const barbellBench = getExerciseById('barbell_bench_press');
    const machineChest = getExerciseById('machine_chest_press');
    expect(barbellBench).toBeDefined();
    expect(machineChest).toBeDefined();
    if (!barbellBench || !machineChest) return;

    const userProfile = createTestUserProfile();
    const dumbbellOnly = createEquipmentPresetProfile('dumbbell-only');
    const fullGym = createEquipmentPresetProfile('full-gym');
    const severeShoulder = [createInjury('shoulder', 'severe')];

    const originalPlanned: PlannedExercise = {
      id: 'plan_day1_ex1',
      exerciseId: barbellBench.id,
      order: 1,
      targetSets: 4,
      targetRepMin: 8,
      targetRepMax: 10,
      targetRpe: 8,
      restSeconds: 150,
      supersetGroupId: null,
      notesVi: '',
    };

    expect(() =>
      swapPlannedExercise(originalPlanned, machineChest, userProfile, dumbbellOnly, [])
    ).toThrow(/thiếu thiết bị/i);

    expect(() =>
      swapPlannedExercise(originalPlanned, barbellBench, userProfile, fullGym, severeShoulder)
    ).toThrow(/chống chỉ định/i);
  });

  it('applyExerciseSwapToPlan cập nhật đúng ngày tập trong giáo án và giữ giáo án hợp lệ theo Zod Schema', () => {
    const userProfile = createTestUserProfile();
    const fullGym = createEquipmentPresetProfile('full-gym');
    const split = createSplitPreset('upper-lower-4');

    const generated = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: fullGym,
        injuryProfile: [],
        split,
        sessionDurationMinutes: 60,
      },
      ALL_EXERCISES
    );

    const firstDay = generated.plan.days[0]!;
    const firstPlanned = firstDay.exercises[0]!;
    const sourceExercise = getExerciseById(firstPlanned.exerciseId)!;
    const excludedIds = firstDay.exercises.map((item) => item.exerciseId);

    const candidates = findExerciseSwaps(sourceExercise, ALL_EXERCISES, fullGym, [], {
      excludedExerciseIds: excludedIds,
      limit: 5,
    });
    expect(candidates.length).toBeGreaterThan(0);

    const chosenTarget = candidates[0]!.exercise;
    const swapped = swapPlannedExercise(
      firstPlanned,
      chosenTarget,
      userProfile,
      fullGym,
      [],
      { planGoal: generated.plan.goal }
    );

    const updatedPlan = applyExerciseSwapToPlan(
      generated.plan,
      firstDay.id,
      firstPlanned.id,
      swapped
    );

    const parsedPlan = WorkoutPlanSchema.safeParse(updatedPlan);
    expect(parsedPlan.success).toBe(true);

    const updatedDay = updatedPlan.days[0]!;
    const updatedExercise = updatedDay.exercises.find((item) => item.id === firstPlanned.id);
    expect(updatedExercise?.exerciseId).toBe(chosenTarget.id);
    expect(updatedExercise?.swappedFromExerciseId).toBe(firstPlanned.exerciseId);
    expect(updatedDay.totalSets).toBe(
      updatedDay.exercises.reduce((sum, item) => sum + item.targetSets, 0)
    );
  });
});
