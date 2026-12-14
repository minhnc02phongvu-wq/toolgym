import { describe, expect, it } from 'vitest';
import { ALL_EXERCISES, getExerciseById } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import { createSplitPreset } from '@/data/presets/splitPresets';
import { isExerciseAvailable } from '@/domain/engines/equipmentFilterEngine';
import { evaluateExerciseSafety } from '@/domain/engines/injuryFilterEngine';
import {
  generateWorkoutPlan,
  suggestTodayPlanDay,
} from '@/domain/engines/workoutGeneratorEngine';
import {
  DEFAULT_AUDIO_SETTINGS,
  WorkoutPlanSchema,
  type BodyRegion,
  type InjuryRecord,
  type UserProfile,
  type WorkoutSessionLog,
  type WorkoutSplit,
} from '@/domain/schemas';

const BASE_TIMESTAMP = '2026-12-10T08:00:00.000Z';

function createTestUserProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    id: 'user_test_1',
    displayName: 'Vận động viên Kiểm thử',
    gender: 'male',
    bodyWeightKg: 74,
    heightCm: 175,
    preferredUnit: 'kg',
    goal: 'hypertrophy',
    experienceLevel: 'intermediate',
    weeklyTargetSessions: 4,
    defaultSessionMinutes: 60,
    activeEquipmentProfileId: 'full-gym',
    activeSplitId: 'upper-lower-4',
    estimated1RMs: {},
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
    notesVi: 'Chấn thương kiểm thử',
    reportedAt: BASE_TIMESTAMP,
    resolvedAt: null,
  };
}

describe('Kiểm thử Bộ sinh giáo án tự động (workoutGeneratorEngine)', () => {
  it('sinh giáo án hợp lệ theo Zod Schema, không chứa bài chống chỉ định hoặc thiếu thiết bị', () => {
    const userProfile = createTestUserProfile({
      goal: 'hypertrophy',
      preferredUnit: 'kg',
    });
    const dumbbellOnly = createEquipmentPresetProfile('dumbbell-only');
    const injuries: InjuryRecord[] = [
      createInjury('shoulder', 'severe'),
      createInjury('lower_back', 'moderate'),
      createInjury('wrist', 'mild'),
    ];
    const split = createSplitPreset('upper-lower-4');

    const result = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: dumbbellOnly,
        injuryProfile: injuries,
        split,
        sessionDurationMinutes: 60,
      },
      ALL_EXERCISES
    );

    const parsed = WorkoutPlanSchema.safeParse(result.plan);
    expect(parsed.success).toBe(true);
    expect(result.plan.days).toHaveLength(split.days.length);

    for (const day of result.plan.days) {
      const seenIds = new Set<string>();
      let sawIsolation = false;

      for (const planned of day.exercises) {
        // Không trùng lặp bài trong cùng một ngày
        expect(seenIds.has(planned.exerciseId)).toBe(false);
        seenIds.add(planned.exerciseId);

        const exercise = getExerciseById(planned.exerciseId);
        expect(exercise).toBeDefined();
        if (!exercise) continue;

        // Phải khả dụng với bộ thiết bị hiện tại
        expect(isExerciseAvailable(exercise, dumbbellOnly)).toBe(true);

        // Tuyệt đối không chứa bài chống chỉ định
        const safety = evaluateExerciseSafety(exercise, injuries);
        expect(safety.status).not.toBe('contraindicated');

        // Compound luôn xếp trước Isolation trong cùng ngày
        if (exercise.mechanic === 'isolation') {
          sawIsolation = true;
        } else if (exercise.mechanic === 'compound') {
          expect(sawIsolation).toBe(false);
        }
      }
    }
  });

  it('giới hạn số bài tập theo thời gian rảnh (30 phút ít bài hơn 60–90 phút) và không vượt day.maxExercises', () => {
    const userProfile = createTestUserProfile({ goal: 'hypertrophy' });
    const fullGym = createEquipmentPresetProfile('full-gym');
    const baseSplit = createSplitPreset('upper-lower-4');
    const highCapSplit: WorkoutSplit = {
      ...baseSplit,
      days: baseSplit.days.map((day) => ({ ...day, maxExercises: 9 })),
    };

    const plan30 = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: fullGym,
        injuryProfile: [],
        split: highCapSplit,
        sessionDurationMinutes: 30,
      },
      ALL_EXERCISES
    );

    const plan60 = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: fullGym,
        injuryProfile: [],
        split: highCapSplit,
        sessionDurationMinutes: 60,
      },
      ALL_EXERCISES
    );

    const plan90 = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: fullGym,
        injuryProfile: [],
        split: highCapSplit,
        sessionDurationMinutes: 90,
      },
      ALL_EXERCISES
    );

    const total30 = plan30.plan.days.reduce((sum, d) => sum + d.exercises.length, 0);
    const total60 = plan60.plan.days.reduce((sum, d) => sum + d.exercises.length, 0);
    const total90 = plan90.plan.days.reduce((sum, d) => sum + d.exercises.length, 0);

    for (const day of plan30.plan.days) {
      expect(day.exercises.length).toBeLessThanOrEqual(4);
    }
    expect(total30).toBeLessThan(total60);
    expect(total60).toBeLessThanOrEqual(total90);

    // Kiểm tra tôn trọng day.maxExercises = 2 ngay cả khi thời gian rảnh là 90 phút
    const cappedSplit: WorkoutSplit = {
      ...baseSplit,
      days: baseSplit.days.map((day) => ({ ...day, maxExercises: 2 })),
    };
    const cappedPlan = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: fullGym,
        injuryProfile: [],
        split: cappedSplit,
        sessionDurationMinutes: 90,
      },
      ALL_EXERCISES
    );
    for (const day of cappedPlan.plan.days) {
      expect(day.exercises.length).toBeLessThanOrEqual(2);
    }
  });

  it('xử lý an toàn trường hợp biên: chấn thương quá nhiều làm danh sách bài rỗng vẫn trả về plan có warningsVi và không crash', () => {
    const userProfile = createTestUserProfile();
    const bodyweightOnly = createEquipmentPresetProfile('bodyweight-only');
    const allSevereRegions: BodyRegion[] = [
      'shoulder',
      'elbow',
      'wrist',
      'lower_back',
      'neck',
      'hip',
      'knee',
      'ankle',
    ];
    const severeInjuries = allSevereRegions.map((region) => createInjury(region, 'severe'));
    const split = createSplitPreset('full-body-3');

    const result = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: bodyweightOnly,
        injuryProfile: severeInjuries,
        split,
        sessionDurationMinutes: 60,
      },
      ALL_EXERCISES
    );

    const parsed = WorkoutPlanSchema.safeParse(result.plan);
    expect(parsed.success).toBe(true);
    expect(result.warningsVi.length).toBeGreaterThan(0);
    expect(result.plan.warningsVi?.length ?? 0).toBeGreaterThan(0);

    // Không chứa bất kỳ bài tập nào bị chống chỉ định
    for (const day of result.plan.days) {
      for (const planned of day.exercises) {
        const exercise = getExerciseById(planned.exerciseId)!;
        expect(evaluateExerciseSafety(exercise, severeInjuries).status).not.toBe(
          'contraindicated'
        );
      }
    }
  });

  it('áp dụng recoveryOverrides giảm 1 hiệp cho nhóm cơ đang mệt mỏi dưới 50% readiness', () => {
    const userProfile = createTestUserProfile({ goal: 'hypertrophy' });
    const fullGym = createEquipmentPresetProfile('full-gym');
    const split = createSplitPreset('ppl-3');

    const normalResult = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: fullGym,
        injuryProfile: [],
        split,
        sessionDurationMinutes: 45,
      },
      ALL_EXERCISES
    );

    const fatiguedResult = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: fullGym,
        injuryProfile: [],
        split,
        sessionDurationMinutes: 45,
        recoveryOverrides: {
          chest: 30,
          front_delts: 35,
          triceps: 40,
          side_delts: 40,
        },
      },
      ALL_EXERCISES
    );

    const normalPushSets = normalResult.plan.days[0]!.exercises.reduce(
      (sum, ex) => sum + ex.targetSets,
      0
    );
    const fatiguedPushSets = fatiguedResult.plan.days[0]!.exercises.reduce(
      (sum, ex) => sum + ex.targetSets,
      0
    );
    expect(fatiguedPushSets).toBeLessThan(normalPushSets);
  });

  it('suggestTodayPlanDay xoay vòng đúng ngày tiếp theo dựa trên recentLogs và quay vòng về ngày đầu sau buổi cuối', () => {
    const userProfile = createTestUserProfile();
    const fullGym = createEquipmentPresetProfile('full-gym');
    const split = createSplitPreset('ppl-3');
    const { plan } = generateWorkoutPlan(
      {
        userProfile,
        equipmentProfile: fullGym,
        injuryProfile: [],
        split,
        sessionDurationMinutes: 60,
      },
      ALL_EXERCISES
    );

    // Khi chưa có lịch sử -> gợi ý buổi đầu tiên (index 0)
    const initialSuggestion = suggestTodayPlanDay(plan, []);
    expect(initialSuggestion).not.toBeNull();
    expect(initialSuggestion!.suggestedDay.id).toBe(plan.days[0]!.id);
    expect(initialSuggestion!.suggestedDayIndex).toBe(0);

    // Khi vừa hoàn thành buổi 0 và có log cũ hơn hoặc bị huỷ -> gợi ý buổi 1
    const logsAfterDay0: WorkoutSessionLog[] = [
      {
        id: 'log_cancelled_new',
        planId: plan.id,
        planDayId: plan.days[2]!.id,
        titleVi: 'Buổi bị huỷ',
        startedAt: '2026-12-12T09:00:00.000Z',
        endedAt: null,
        durationMinutes: 0,
        sessionRpe: null,
        status: 'cancelled',
        entries: [],
        notesVi: '',
      },
      {
        id: 'log_day_0',
        planId: plan.id,
        planDayId: plan.days[0]!.id,
        titleVi: plan.days[0]!.dayLabelVi,
        startedAt: '2026-12-11T08:00:00.000Z',
        endedAt: '2026-12-11T09:00:00.000Z',
        durationMinutes: 60,
        sessionRpe: 8,
        status: 'completed',
        entries: [],
        notesVi: '',
      },
    ];

    const suggestionDay1 = suggestTodayPlanDay(plan, logsAfterDay0);
    expect(suggestionDay1!.suggestedDay.id).toBe(plan.days[1]!.id);
    expect(suggestionDay1!.suggestedDayIndex).toBe(1);

    // Khi buổi gần nhất là buổi cuối cùng trong tuần -> xoay vòng về buổi đầu tiên (index 0)
    const lastDayIndex = plan.days.length - 1;
    const logsAfterLastDay: WorkoutSessionLog[] = [
      ...logsAfterDay0,
      {
        id: 'log_day_last',
        planId: plan.id,
        planDayId: plan.days[lastDayIndex]!.id,
        titleVi: plan.days[lastDayIndex]!.dayLabelVi,
        startedAt: '2026-12-12T18:00:00.000Z',
        endedAt: '2026-12-12T19:00:00.000Z',
        durationMinutes: 58,
        sessionRpe: 8.5,
        status: 'completed',
        entries: [],
        notesVi: '',
      },
    ];

    const wrappedSuggestion = suggestTodayPlanDay(plan, logsAfterLastDay);
    expect(wrappedSuggestion!.suggestedDay.id).toBe(plan.days[0]!.id);
    expect(wrappedSuggestion!.suggestedDayIndex).toBe(0);
  });
});
