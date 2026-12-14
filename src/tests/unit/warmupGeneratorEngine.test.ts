import { describe, expect, it } from 'vitest';
import { getExerciseById } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import {
  generateWarmupSets,
  shouldSuggestAutoWarmup,
} from '@/domain/engines/warmupGeneratorEngine';

describe('Kiểm thử bộ sinh hiệp khởi động tự động (warmupGeneratorEngine)', () => {
  it('bài compound nặng (> 1.3 × thanh đòn) sinh đủ 3 hiệp 40% / 60% / 80% tăng dần với rep giảm dần và nghỉ hợp lý', () => {
    const fullGym = createEquipmentPresetProfile('full-gym');
    const barbellBench = getExerciseById('barbell_bench_press')!;

    const result = generateWarmupSets({
      workingWeightKg: 100,
      barWeightKg: 20,
      isCompound: true,
      exercise: barbellBench,
      equipmentProfile: fullGym,
    });

    expect(result.strategy).toBe('heavy_compound');
    expect(result.sets).toHaveLength(3);
    expect(result.sets.map((s) => s.percentOfWorking)).toEqual([40, 60, 80]);
    expect(result.sets.map((s) => s.weightKg)).toEqual([40, 60, 80]);
    expect(result.sets.map((s) => s.reps)).toEqual([10, 5, 3]);
    expect(result.sets.map((s) => s.restSeconds)).toEqual([45, 60, 90]);
    expect(result.sets[0]!.weightKg).toBeLessThan(result.sets[1]!.weightKg);
    expect(result.sets[1]!.weightKg).toBeLessThan(result.sets[2]!.weightKg);
    expect(result.noteVi.length).toBeGreaterThan(10);
  });

  it('tự động dùng thanh đòn không cho hiệp khởi động nếu 40% mức tạ làm việc nhẹ hơn thanh đòn', () => {
    const fullGym = createEquipmentPresetProfile('full-gym');
    const barbellBench = getExerciseById('barbell_bench_press')!;

    // 40% của 35 kg = 14 kg (< 20 kg thanh đòn), 60% = 21 kg, 80% = 28 kg
    const result = generateWarmupSets({
      workingWeightKg: 35,
      barWeightKg: 20,
      isCompound: true,
      exercise: barbellBench,
      equipmentProfile: fullGym,
    });

    expect(result.strategy).toBe('heavy_compound');
    expect(result.sets).toHaveLength(3);
    expect(result.sets[0]!.weightKg).toBe(20);
    expect(result.sets[0]!.isBarOnly).toBe(true);
    expect(result.sets[1]!.weightKg).toBeGreaterThanOrEqual(20);
    expect(result.sets[2]!.weightKg).toBeLessThanOrEqual(35);
  });

  it('bài isolation sinh 2 hiệp 50% / 75% và làm tròn sát theo dải tạ đơn sẵn có không vượt mức tạ làm việc', () => {
    const fullGym = {
      ...createEquipmentPresetProfile('full-gym'),
      dumbbellWeightsKg: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20],
    };
    const dbCurl = getExerciseById('dumbbell_hammer_curl')!;

    const result = generateWarmupSets({
      workingWeightKg: 16,
      isCompound: false,
      exercise: dbCurl,
      equipmentProfile: fullGym,
    });

    expect(result.strategy).toBe('isolation_or_moderate');
    expect(result.sets).toHaveLength(2);
    expect(result.sets.map((s) => s.percentOfWorking)).toEqual([50, 75]);
    expect(result.sets[0]!.weightKg).toBe(8);
    expect(result.sets[1]!.weightKg).toBe(12);
    expect(result.sets[0]!.repsDisplayVi).toContain('8');
    expect(result.sets[1]!.reps).toBe(5);
    expect(result.sets.every((s) => s.weightKg <= 16)).toBe(true);
  });

  it('bài compound mức tạ vừa (workingWeightKg <= barWeightKg * 1.3) sinh 2 hiệp 50% / 75%', () => {
    const fullGym = createEquipmentPresetProfile('full-gym');
    const barbellBench = getExerciseById('barbell_bench_press')!;

    // 25 kg <= 20 * 1.3 (26 kg)
    const result = generateWarmupSets({
      workingWeightKg: 25,
      barWeightKg: 20,
      isCompound: true,
      exercise: barbellBench,
      equipmentProfile: fullGym,
    });

    expect(result.strategy).toBe('isolation_or_moderate');
    expect(result.sets).toHaveLength(2);
    expect(result.sets.every((s) => s.weightKg >= 20 && s.weightKg <= 25)).toBe(true);
  });

  it('xử lý an toàn ca biên: mức tạ <= thanh đòn, bodyweight (0 kg), số âm và NaN — không bao giờ sinh tạ âm', () => {
    const fullGym = createEquipmentPresetProfile('full-gym');
    const barbellBench = getExerciseById('barbell_bench_press')!;
    const pushUp = getExerciseById('push_up')!;

    // Ca 1: Bodyweight 0 kg
    const bodyweightResult = generateWarmupSets({
      workingWeightKg: 0,
      isCompound: true,
      exercise: pushUp,
      equipmentProfile: fullGym,
    });
    expect(bodyweightResult.sets).toEqual([]);
    expect(bodyweightResult.strategy).toBe('bodyweight_or_below_bar');
    expect(bodyweightResult.noteVi.toLowerCase()).toContain('bodyweight');

    // Ca 2: Số âm và NaN
    const negativeResult = generateWarmupSets({
      workingWeightKg: -40,
      barWeightKg: 20,
      isCompound: true,
    });
    expect(negativeResult.sets).toEqual([]);
    expect(negativeResult.workingWeightKg).toBe(0);
    expect(negativeResult.noteVi.length).toBeGreaterThan(10);

    const nanResult = generateWarmupSets({
      workingWeightKg: Number.NaN,
      barWeightKg: 20,
      isCompound: false,
    });
    expect(nanResult.sets).toEqual([]);
    expect(nanResult.workingWeightKg).toBe(0);

    // Ca 3: Bằng đúng trọng lượng thanh đòn (20 kg) -> 1 hiệp thanh đòn nhẹ
    const equalBarResult = generateWarmupSets({
      workingWeightKg: 20,
      barWeightKg: 20,
      isCompound: true,
      exercise: barbellBench,
      equipmentProfile: fullGym,
    });
    expect(equalBarResult.strategy).toBe('bar_only');
    expect(equalBarResult.sets).toHaveLength(1);
    expect(equalBarResult.sets[0]!.weightKg).toBe(20);
    expect(equalBarResult.sets[0]!.isBarOnly).toBe(true);
    expect(equalBarResult.noteVi).toContain('thanh đòn');

    // Ca 4: Nhỏ hơn thanh đòn (15 kg < 20 kg) -> trả về mảng rỗng kèm giải thích
    const belowBarResult = generateWarmupSets({
      workingWeightKg: 15,
      barWeightKg: 20,
      isCompound: true,
      exercise: barbellBench,
      equipmentProfile: fullGym,
    });
    expect(belowBarResult.sets).toEqual([]);
    expect(belowBarResult.noteVi).toContain('nhẹ hơn thanh đòn');
  });

  it('đảm bảo không vượt quá mức tạ làm việc sau khi làm tròn thiết bị hẹp', () => {
    const tightProfile = {
      ...createEquipmentPresetProfile('dumbbell-only'),
      dumbbellWeightsKg: [6, 12, 20],
    };
    const dbCurl = getExerciseById('dumbbell_hammer_curl')!;

    // 75% của 9 kg = 6.75 kg -> tạ đơn gần nhất là 6 kg (<= 9 kg), nếu là 10 kg -> 75% = 7.5 kg (gần 6), nếu 11 kg -> 75% = 8.25 (gần 6), nếu 11.5 kg -> 75% = 8.625 (gần 6)
    // Test trường hợp gần mức lớn hơn workingWeight: workingWeightKg = 10, dumbbellWeightsKg = [4, 12]
    const strictProfile = {
      ...tightProfile,
      dumbbellWeightsKg: [4, 12],
    };
    const res = generateWarmupSets({
      workingWeightKg: 10,
      isCompound: false,
      exercise: dbCurl,
      equipmentProfile: strictProfile,
    });

    expect(res.sets).toHaveLength(2);
    expect(res.sets.every((s) => s.weightKg >= 0 && s.weightKg <= 10)).toBe(true);
  });

  it('shouldSuggestAutoWarmup gợi ý đúng cho bài compound đầu buổi hoặc mức tạ >= 40 kg', () => {
    const compoundEx = getExerciseById('barbell_bench_press')!;
    const isolationEx = getExerciseById('dumbbell_hammer_curl')!;

    // Bài compound đầu tiên trong ngày (dù tạ nhẹ) -> true
    expect(
      shouldSuggestAutoWarmup({ recommendedWeightKg: 20 }, 0, compoundEx)
    ).toBe(true);

    // Bài compound thứ 2 nhưng tạ < 40 kg -> false
    expect(
      shouldSuggestAutoWarmup({ recommendedWeightKg: 30 }, 1, compoundEx)
    ).toBe(false);

    // Bài isolation nhưng tạ >= 40 kg -> true
    expect(
      shouldSuggestAutoWarmup({ recommendedWeightKg: 40 }, 2, isolationEx)
    ).toBe(true);

    // Bài isolation đầu buổi nhưng tạ < 40 kg -> false
    expect(
      shouldSuggestAutoWarmup({ recommendedWeightKg: 12 }, 0, isolationEx)
    ).toBe(false);
  });
});
