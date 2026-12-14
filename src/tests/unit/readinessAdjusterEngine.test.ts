import { describe, expect, it } from 'vitest';
import { EXERCISE_BY_ID } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import {
  adjustSessionForReadiness,
  calculateReadinessScore,
} from '@/domain/engines/readinessAdjusterEngine';
import {
  DEFAULT_READINESS_INPUT,
  ReadinessInputSchema,
  type PlannedExercise,
  type ReadinessInput,
} from '@/domain/schemas';

function buildSampleExercises(): PlannedExercise[] {
  return [
    {
      id: 'pe_bench',
      exerciseId: 'barbell_bench_press',
      order: 1,
      targetSets: 4,
      targetRepMin: 6,
      targetRepMax: 8,
      targetRpe: 9,
      restSeconds: 150,
      supersetGroupId: null,
      notesVi: 'Giữ bả vai ổn định trên ghế.',
      recommendedWeightKg: 80,
      safetyStatus: 'caution',
      cautionWarningsVi: ['Khởi động kỹ khớp vai trước khi đẩy nặng.'],
    },
    {
      id: 'pe_db_incline',
      exerciseId: 'incline_dumbbell_press',
      order: 2,
      targetSets: 3,
      targetRepMin: 8,
      targetRepMax: 12,
      targetRpe: 8,
      restSeconds: 90,
      supersetGroupId: null,
      notesVi: '',
      recommendedWeightKg: 24,
    },
    {
      id: 'pe_push_up',
      exerciseId: 'push_up',
      order: 3,
      targetSets: 2,
      targetRepMin: 12,
      targetRepMax: 15,
      targetRpe: 7.5,
      restSeconds: 60,
      supersetGroupId: null,
      notesVi: '',
      recommendedWeightKg: 0,
    },
    {
      id: 'pe_plank',
      exerciseId: 'plank_hold',
      order: 4,
      targetSets: 1,
      targetRepMin: 45,
      targetRepMax: 60,
      restSeconds: 60,
      supersetGroupId: null,
      notesVi: '',
      recommendedWeightKg: 0,
    },
  ];
}

describe('Kiểm thử bộ điều chỉnh theo mức độ sẵn sàng (readinessAdjusterEngine)', () => {
  const fullGymProfile = createEquipmentPresetProfile('full-gym');

  it('ReadinessInputSchema cung cấp giá trị mặc định an toàn khi thiếu trường', () => {
    const parsed = ReadinessInputSchema.parse({});
    expect(parsed.sleepQuality).toBe(DEFAULT_READINESS_INPUT.sleepQuality);
    expect(parsed.sorenessLevel).toBe(DEFAULT_READINESS_INPUT.sorenessLevel);
    expect(parsed.energyLevel).toBe(DEFAULT_READINESS_INPUT.energyLevel);
    expect(parsed.stressLevel).toBe(DEFAULT_READINESS_INPUT.stressLevel);
  });

  it('chấm điểm và phân loại chính xác 4 mức: peak, normal, moderate_fatigue, high_fatigue', () => {
    const peakInput: ReadinessInput = {
      sleepHours: 8.5,
      sleepQuality: 5,
      energyLevel: 5,
      sorenessLevel: 1,
      stressLevel: 1,
    };
    const normalInput: ReadinessInput = {
      sleepHours: 7,
      sleepQuality: 4,
      energyLevel: 4,
      sorenessLevel: 2,
      stressLevel: 2,
    };
    const moderateInput: ReadinessInput = {
      sleepHours: 6.5,
      sleepQuality: 3,
      energyLevel: 3,
      sorenessLevel: 3,
      stressLevel: 3,
    };
    const highFatigueInput: ReadinessInput = {
      sleepHours: 4.5,
      sleepQuality: 1,
      energyLevel: 2,
      sorenessLevel: 5,
      stressLevel: 5,
    };

    const peakRes = calculateReadinessScore(peakInput);
    const normalRes = calculateReadinessScore(normalInput);
    const moderateRes = calculateReadinessScore(moderateInput);
    const highRes = calculateReadinessScore(highFatigueInput);

    expect(peakRes.score).toBeGreaterThanOrEqual(80);
    expect(peakRes.status).toBe('peak');
    expect(peakRes.visualColor).toBe('green');

    expect(normalRes.score).toBeGreaterThanOrEqual(60);
    expect(normalRes.score).toBeLessThan(80);
    expect(normalRes.status).toBe('normal');
    expect(normalRes.visualColor).toBe('green');

    expect(moderateRes.score).toBeGreaterThanOrEqual(40);
    expect(moderateRes.score).toBeLessThan(60);
    expect(moderateRes.status).toBe('moderate_fatigue');
    expect(moderateRes.visualColor).toBe('yellow');

    expect(highRes.score).toBeLessThan(40);
    expect(highRes.status).toBe('high_fatigue');
    expect(highRes.visualColor).toBe('red');
  });

  it('mức peak (>= 80): giữ nguyên số hiệp & tạ, tăng nhẹ RPE (+0.5, tối đa 9.5)', () => {
    const exercises = buildSampleExercises();
    const result = adjustSessionForReadiness(
      exercises,
      { sleepQuality: 5, energyLevel: 5, sorenessLevel: 1, stressLevel: 1 },
      EXERCISE_BY_ID,
      fullGymProfile
    );

    expect(result.status).toBe('peak');
    expect(result.volumeMultiplier).toBe(1);
    expect(result.loadMultiplier).toBe(1);

    // Bài 1 RPE 9 -> 9.5 (không vượt quá 9.5)
    expect(result.adjustedExercises[0]!.targetSets).toBe(4);
    expect(result.adjustedExercises[0]!.recommendedWeightKg).toBe(80);
    expect(result.adjustedExercises[0]!.targetRpe).toBe(9.5);

    // Bài 2 RPE 8 -> 8.5
    expect(result.adjustedExercises[1]!.targetRpe).toBe(8.5);
    // Bài 4 không có targetRpe ban đầu vẫn giữ undefined
    expect(result.adjustedExercises[3]!.targetRpe).toBeUndefined();
  });

  it('mức normal (60–79): giữ nguyên toàn bộ số hiệp, mức tạ và RPE', () => {
    const exercises = buildSampleExercises();
    const result = adjustSessionForReadiness(
      exercises,
      { sleepQuality: 4, energyLevel: 4, sorenessLevel: 2, stressLevel: 2 },
      EXERCISE_BY_ID,
      fullGymProfile
    );

    expect(result.status).toBe('normal');
    expect(result.volumeMultiplier).toBe(1);
    expect(result.loadMultiplier).toBe(1);
    expect(result.adjustedTotalSets).toBe(result.originalTotalSets);
    expect(result.adjustedExercises[0]!.targetSets).toBe(4);
    expect(result.adjustedExercises[0]!.recommendedWeightKg).toBe(80);
    expect(result.adjustedExercises[0]!.targetRpe).toBe(9);
    expect(result.adjustedExercises[1]!.recommendedWeightKg).toBe(24);
  });

  it('mức moderate_fatigue (40–59): giảm 1 hiệp (tối thiểu 2), giảm ~10% tạ làm tròn theo thiết bị, RPE -1', () => {
    const exercises = buildSampleExercises();
    const result = adjustSessionForReadiness(
      exercises,
      { sleepQuality: 3, energyLevel: 3, sorenessLevel: 3, stressLevel: 3 },
      EXERCISE_BY_ID,
      fullGymProfile
    );

    expect(result.status).toBe('moderate_fatigue');
    expect(result.loadMultiplier).toBe(0.9);

    // Barbell Bench: 4 -> 3 hiệp; 80 * 0.9 = 72 -> làm tròn bước 2.5 kg => 72.5 kg; RPE 9 -> 8
    expect(result.adjustedExercises[0]!.targetSets).toBe(3);
    expect(result.adjustedExercises[0]!.recommendedWeightKg).toBe(72.5);
    expect(result.adjustedExercises[0]!.targetRpe).toBe(8);

    // Dumbbell Incline: 3 -> 2 hiệp; 24 * 0.9 = 21.6 -> khớp dumbbellWeightsKg gần nhất (22.5 kg); RPE 8 -> 7
    expect(result.adjustedExercises[1]!.targetSets).toBe(2);
    expect(result.adjustedExercises[1]!.recommendedWeightKg).toBe(22.5);
    expect(result.adjustedExercises[1]!.targetRpe).toBe(7);

    // Push-up (2 hiệp): tối thiểu giữ 2 hiệp khi bài gốc >= 2 hiệp; tạ 0 giữ 0
    expect(result.adjustedExercises[2]!.targetSets).toBe(2);
    expect(result.adjustedExercises[2]!.recommendedWeightKg).toBe(0);
    expect(result.adjustedExercises[2]!.targetRpe).toBe(6.5);

    // Plank (1 hiệp): không vô lý tăng lên 2 khi đang mệt -> giữ 1 hiệp
    expect(result.adjustedExercises[3]!.targetSets).toBe(1);
    expect(result.recommendationsVi.length).toBeGreaterThan(0);
  });

  it('mức high_fatigue (< 40): giảm ~35–40% hiệp (tối thiểu 1), giảm ~20% tạ, hạ RPE <= 6.5', () => {
    const exercises = buildSampleExercises();
    const result = adjustSessionForReadiness(
      exercises,
      { sleepHours: 4.5, sleepQuality: 1, energyLevel: 1, sorenessLevel: 5, stressLevel: 5 },
      EXERCISE_BY_ID,
      fullGymProfile
    );

    expect(result.status).toBe('high_fatigue');
    expect(result.loadMultiplier).toBe(0.8);
    expect(result.volumeMultiplier).toBeLessThan(0.7);

    // Barbell Bench: 4 * 0.62 = 2.48 -> 2 hiệp; 80 * 0.8 = 64 -> làm tròn 2.5 => 65 kg; RPE <= 6.5
    expect(result.adjustedExercises[0]!.targetSets).toBe(2);
    expect(result.adjustedExercises[0]!.recommendedWeightKg).toBe(65);
    expect(result.adjustedExercises[0]!.targetRpe).toBeLessThanOrEqual(6.5);

    // Dumbbell Incline: 3 * 0.62 = 1.86 -> 2 hiệp; 24 * 0.8 = 19.2 -> khớp tạ đơn 20 kg; RPE 8 - 2 = 6 <= 6.5
    expect(result.adjustedExercises[1]!.targetSets).toBe(2);
    expect(result.adjustedExercises[1]!.recommendedWeightKg).toBe(20);
    expect(result.adjustedExercises[1]!.targetRpe).toBe(6);

    // Push-up: 2 * 0.62 = 1.24 -> 1 hiệp (tối thiểu >= 1)
    expect(result.adjustedExercises[2]!.targetSets).toBe(1);
    expect(result.adjustedExercises[2]!.recommendedWeightKg).toBe(0);

    // Plank: 1 hiệp giữ tối thiểu 1 hiệp, RPE mặc định <= 6.5
    expect(result.adjustedExercises[3]!.targetSets).toBe(1);
    expect(result.adjustedExercises[3]!.targetRpe).toBeLessThanOrEqual(6.5);
  });

  it('tuyệt đối không mutate mảng exercises hay phần tử PlannedExercise gốc', () => {
    const original = buildSampleExercises();
    const snapshot = JSON.stringify(original);

    const result = adjustSessionForReadiness(
      original,
      { sleepQuality: 1, energyLevel: 1, sorenessLevel: 5, stressLevel: 5 },
      EXERCISE_BY_ID,
      fullGymProfile
    );

    expect(JSON.stringify(original)).toBe(snapshot);
    expect(result.adjustedExercises).not.toBe(original);
    expect(result.adjustedExercises[0]).not.toBe(original[0]);
    expect(result.adjustedExercises[0]!.cautionWarningsVi).not.toBe(
      original[0]!.cautionWarningsVi
    );
  });

  it('xử lý an toàn các ca biên: số hiệp luôn >= 1, mức tạ không âm, input lệch biên được giới hạn', () => {
    const edgeExercises: PlannedExercise[] = [
      {
        id: 'pe_edge_zero',
        exerciseId: 'barbell_bench_press',
        order: 1,
        targetSets: 1,
        targetRepMin: 5,
        targetRepMax: 5,
        targetRpe: 5.5,
        restSeconds: 120,
        supersetGroupId: null,
        notesVi: '',
        recommendedWeightKg: -10,
      },
      {
        id: 'pe_edge_unknown',
        exerciseId: 'unknown_custom_exercise',
        order: 2,
        targetSets: 5,
        targetRepMin: 8,
        targetRepMax: 10,
        targetRpe: 10,
        restSeconds: 90,
        supersetGroupId: null,
        notesVi: '',
        recommendedWeightKg: 51,
      },
    ];

    const outOfRangeScore = calculateReadinessScore({
      sleepHours: -2,
      sleepQuality: 99,
      energyLevel: -5,
      sorenessLevel: 0,
      stressLevel: 10,
    });
    expect(outOfRangeScore.score).toBeGreaterThanOrEqual(0);
    expect(outOfRangeScore.score).toBeLessThanOrEqual(100);

    const result = adjustSessionForReadiness(
      edgeExercises,
      { sleepQuality: 1, energyLevel: 1, sorenessLevel: 5, stressLevel: 5 },
      EXERCISE_BY_ID,
      fullGymProfile
    );

    for (const item of result.adjustedExercises) {
      expect(item.targetSets).toBeGreaterThanOrEqual(1);
      expect(item.recommendedWeightKg ?? 0).toBeGreaterThanOrEqual(0);
      if (typeof item.targetRpe === 'number') {
        expect(item.targetRpe).toBeGreaterThanOrEqual(5);
        expect(item.targetRpe).toBeLessThanOrEqual(6.5);
      }
    }
    // Bài unknown fallback bước 0.5 kg: 51 * 0.8 = 40.8 -> 41 kg
    expect(result.adjustedExercises[1]!.recommendedWeightKg).toBe(41);
  });
});
