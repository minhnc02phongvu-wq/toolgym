import { describe, expect, it } from 'vitest';
import { EXERCISE_BY_ID } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import {
  applyOverloadSuggestionsToPlan,
  evaluateProgressiveOverload,
} from '@/domain/engines/progressiveOverloadEngine';
import type {
  EquipmentProfile,
  PlannedExercise,
  WorkoutPlan,
  WorkoutSessionLog,
} from '@/domain/schemas';

function createPlannedExercise(overrides: Partial<PlannedExercise> = {}): PlannedExercise {
  return {
    id: 'pe_test_1',
    exerciseId: 'barbell_bench_press',
    order: 1,
    targetSets: 3,
    targetRepMin: 8,
    targetRepMax: 12,
    targetRpe: 8,
    restSeconds: 120,
    supersetGroupId: null,
    notesVi: '',
    recommendedWeightKg: 60,
    ...overrides,
  };
}

function createCompletedLog(
  id: string,
  endedAt: string,
  exerciseId: string,
  sets: Array<{
    weight: number;
    reps: number;
    rpe?: number | null;
    setType?: 'warmup' | 'working' | 'drop' | 'failure';
    isCompleted?: boolean;
    unit?: 'kg' | 'lb';
  }>,
  status: 'completed' | 'in_progress' | 'cancelled' = 'completed'
): WorkoutSessionLog {
  return {
    id,
    planId: 'plan_1',
    planDayId: 'day_1',
    titleVi: 'Buổi tập thử nghiệm',
    startedAt: endedAt,
    endedAt,
    durationMinutes: 50,
    sessionRpe: 8,
    status,
    entries: [
      {
        id: `entry_${id}`,
        exerciseId,
        order: 1,
        sets: sets.map((s, idx) => ({
          id: `set_${id}_${idx}`,
          setNumber: idx + 1,
          setType: s.setType ?? 'working',
          weight: s.weight,
          unit: s.unit ?? 'kg',
          reps: s.reps,
          rpe: s.rpe ?? null,
          isCompleted: s.isCompleted ?? true,
          completedAt: endedAt,
        })),
        notesVi: '',
      },
    ],
    notesVi: '',
  };
}

describe('Kiểm thử thuật toán lũy tiến quá tải (progressiveOverloadEngine)', () => {
  const fullGymProfile = createEquipmentPresetProfile('full-gym');
  const benchPress = EXERCISE_BY_ID.get('barbell_bench_press')!;
  const bicepCurl = EXERCISE_BY_ID.get('dumbbell_hammer_curl')!;

  it('trả về maintain khi chưa có lịch sử hoàn thành (hoặc chỉ có hiệp warmup / buổi cancelled)', () => {
    const planned = createPlannedExercise({ recommendedWeightKg: 60 });

    const emptyResult = evaluateProgressiveOverload(benchPress, planned, [], fullGymProfile);
    expect(emptyResult.action).toBe('maintain');
    expect(emptyResult.hasHistory).toBe(false);
    expect(emptyResult.nextWeightKg).toBe(60);
    expect(emptyResult.nextRepMin).toBe(8);
    expect(emptyResult.nextRepMax).toBe(12);

    const ignoredLogs: WorkoutSessionLog[] = [
      createCompletedLog(
        'log_cancelled',
        '2026-12-10T10:00:00.000Z',
        benchPress.id,
        [{ weight: 60, reps: 12, rpe: 8 }],
        'cancelled'
      ),
      createCompletedLog('log_warmup_only', '2026-12-11T10:00:00.000Z', benchPress.id, [
        { weight: 40, reps: 12, setType: 'warmup' },
      ]),
    ];

    const ignoredResult = evaluateProgressiveOverload(
      benchPress,
      planned,
      ignoredLogs,
      fullGymProfile
    );
    expect(ignoredResult.action).toBe('maintain');
    expect(ignoredResult.hasHistory).toBe(false);
  });

  it('đề xuất increase_weight (+2.5 kg cho compound) khi tất cả hiệp working đạt >= targetRepMax và RPE <= 9', () => {
    const planned = createPlannedExercise({
      exerciseId: benchPress.id,
      targetRepMin: 8,
      targetRepMax: 12,
      recommendedWeightKg: 60,
    });

    const log = createCompletedLog('log_hit_max', '2026-12-12T10:00:00.000Z', benchPress.id, [
      { weight: 40, reps: 10, setType: 'warmup' },
      { weight: 60, reps: 12, rpe: 8 },
      { weight: 60, reps: 12, rpe: 8.5 },
      { weight: 60, reps: 13, rpe: 9 },
    ]);

    const result = evaluateProgressiveOverload(benchPress, planned, [log], fullGymProfile);
    expect(result.action).toBe('increase_weight');
    expect(result.nextWeightKg).toBe(62.5);
    expect(result.nextRepMin).toBe(8);
    expect(result.nextRepMax).toBe(12);
    expect(result.reasonVi).toContain('62.5 kg');
  });

  it('đề xuất increase_reps khi đạt >= targetRepMin nhưng chưa chạm targetRepMax ở tất cả hiệp', () => {
    const planned = createPlannedExercise({
      exerciseId: benchPress.id,
      targetRepMin: 8,
      targetRepMax: 12,
      recommendedWeightKg: 60,
    });

    const log = createCompletedLog('log_mid_range', '2026-12-12T10:00:00.000Z', benchPress.id, [
      { weight: 60, reps: 10, rpe: 8 },
      { weight: 60, reps: 9, rpe: 8.5 },
      { weight: 60, reps: 9, rpe: 9 },
    ]);

    const result = evaluateProgressiveOverload(benchPress, planned, [log], fullGymProfile);
    expect(result.action).toBe('increase_reps');
    expect(result.nextWeightKg).toBe(60);
    expect(result.suggestedRepDelta).toBeGreaterThanOrEqual(1);
    expect(result.suggestedRepDelta).toBeLessThanOrEqual(2);
    expect(result.shortBadgeVi).toContain('Tăng +');
  });

  it('không tăng tạ mà giữ tạ để kiểm soát kỹ thuật nếu đạt targetRepMax nhưng RPE > 9', () => {
    const planned = createPlannedExercise({
      exerciseId: benchPress.id,
      targetRepMin: 8,
      targetRepMax: 12,
      recommendedWeightKg: 60,
    });

    const log = createCompletedLog('log_high_rpe', '2026-12-12T10:00:00.000Z', benchPress.id, [
      { weight: 60, reps: 12, rpe: 9.5 },
      { weight: 60, reps: 12, rpe: 10 },
    ]);

    const result = evaluateProgressiveOverload(benchPress, planned, [log], fullGymProfile);
    expect(result.action).toBe('increase_reps');
    expect(result.nextWeightKg).toBe(60);
  });

  it('trả về maintain khi 1 buổi gần nhất có hiệp tụt dưới targetRepMin', () => {
    const planned = createPlannedExercise({
      exerciseId: benchPress.id,
      targetRepMin: 8,
      targetRepMax: 12,
      recommendedWeightKg: 65,
    });

    const log = createCompletedLog('log_under_min', '2026-12-12T10:00:00.000Z', benchPress.id, [
      { weight: 65, reps: 8, rpe: 9 },
      { weight: 65, reps: 6, rpe: 9.5 },
    ]);

    const result = evaluateProgressiveOverload(benchPress, planned, [log], fullGymProfile);
    expect(result.action).toBe('maintain');
    expect(result.nextWeightKg).toBe(65);
  });

  it('đề xuất deload (giảm ~10–15% tạ) khi 2 buổi gần nhất liên tiếp rớt tải', () => {
    const planned = createPlannedExercise({
      exerciseId: benchPress.id,
      targetRepMin: 8,
      targetRepMax: 12,
      recommendedWeightKg: 80,
    });

    const olderDropLog = createCompletedLog(
      'log_drop_1',
      '2026-12-09T10:00:00.000Z',
      benchPress.id,
      [
        { weight: 80, reps: 7, rpe: 9.5 },
        { weight: 80, reps: 6, rpe: 10 },
      ]
    );
    const latestDropLog = createCompletedLog(
      'log_drop_2',
      '2026-12-12T10:00:00.000Z',
      benchPress.id,
      [
        { weight: 80, reps: 6, rpe: 9.5 },
        { weight: 80, reps: 5, rpe: 10 },
      ]
    );

    const result = evaluateProgressiveOverload(
      benchPress,
      planned,
      [olderDropLog, latestDropLog],
      fullGymProfile
    );
    expect(result.action).toBe('deload');
    expect(result.nextWeightKg).toBeLessThan(80);
    expect(result.nextWeightKg).toBeGreaterThanOrEqual(67.5);
    expect(result.nextWeightKg).toBeLessThanOrEqual(72.5);
  });

  it('làm tròn chính xác theo bước nhảy thiết bị (tạ đơn danh sách cố định & thanh đòn)', () => {
    const customDumbbellProfile: EquipmentProfile = {
      ...fullGymProfile,
      dumbbellWeightsKg: [6, 8, 10, 12, 14, 16],
      barbellIncrementKg: 5,
    };

    const plannedCurl = createPlannedExercise({
      id: 'pe_curl',
      exerciseId: bicepCurl.id,
      targetRepMin: 10,
      targetRepMax: 15,
      recommendedWeightKg: 10,
    });

    const curlLog = createCompletedLog('log_curl', '2026-12-12T10:00:00.000Z', bicepCurl.id, [
      { weight: 10, reps: 15, rpe: 8 },
      { weight: 10, reps: 15, rpe: 8.5 },
    ]);

    const curlResult = evaluateProgressiveOverload(
      bicepCurl,
      plannedCurl,
      [curlLog],
      customDumbbellProfile
    );
    expect(curlResult.action).toBe('increase_weight');
    // 10 kg tăng +1.25 kg -> phải nhích lên mức tạ đơn kế tiếp là 12 kg (không kẹt ở 10 kg)
    expect(curlResult.nextWeightKg).toBe(12);

    const plannedBench = createPlannedExercise({
      exerciseId: benchPress.id,
      targetRepMin: 6,
      targetRepMax: 8,
      recommendedWeightKg: 60,
    });
    const benchLog = createCompletedLog('log_bench', '2026-12-12T10:00:00.000Z', benchPress.id, [
      { weight: 60, reps: 8, rpe: 8 },
      { weight: 60, reps: 8, rpe: 8 },
    ]);

    const benchResult = evaluateProgressiveOverload(
      benchPress,
      plannedBench,
      [benchLog],
      customDumbbellProfile
    );
    expect(benchResult.action).toBe('increase_weight');
    // barbellIncrementKg = 5 -> làm tròn từ 62.5 về 65 kg
    expect(benchResult.nextWeightKg).toBe(65);
  });

  it('applyOverloadSuggestionsToPlan cập nhật toàn bộ giáo án và trả về danh sách thay đổi', () => {
    const plan: WorkoutPlan = {
      id: 'plan_overload_test',
      nameVi: 'Giáo án kiểm thử lũy tiến',
      descriptionVi: '',
      splitType: 'upper_lower',
      goal: 'hypertrophy',
      isActive: true,
      days: [
        {
          id: 'day_upper',
          dayLabelVi: 'Thân trên',
          focusVi: 'Ngực & Tay',
          weekdayIndex: 0,
          estimatedMinutes: 60,
          exercises: [
            createPlannedExercise({
              id: 'pe_1',
              exerciseId: benchPress.id,
              order: 1,
              targetRepMin: 8,
              targetRepMax: 12,
              recommendedWeightKg: 60,
            }),
            createPlannedExercise({
              id: 'pe_2',
              exerciseId: bicepCurl.id,
              order: 2,
              targetRepMin: 10,
              targetRepMax: 15,
              recommendedWeightKg: 10,
            }),
          ],
        },
      ],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };

    const logs: WorkoutSessionLog[] = [
      createCompletedLog('log_bench_hit', '2026-12-12T10:00:00.000Z', benchPress.id, [
        { weight: 60, reps: 12, rpe: 8 },
        { weight: 60, reps: 12, rpe: 8.5 },
      ]),
      createCompletedLog('log_curl_mid', '2026-12-12T10:00:00.000Z', bicepCurl.id, [
        { weight: 10, reps: 12, rpe: 8 },
        { weight: 10, reps: 12, rpe: 8.5 },
      ]),
    ];

    const result = applyOverloadSuggestionsToPlan(plan, logs, EXERCISE_BY_ID, fullGymProfile);
    expect(result.changes.length).toBe(2);
    expect(result.updatedPlan.days[0]!.exercises[0]!.recommendedWeightKg).toBe(62.5);
    expect(result.updatedPlan.days[0]!.exercises[1]!.recommendedWeightKg).toBe(10);
    expect(result.summaryVi).toContain('1 bài cập nhật mức tạ');
  });
});
