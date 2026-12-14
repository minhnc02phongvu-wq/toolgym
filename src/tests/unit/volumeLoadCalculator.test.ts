import { describe, expect, it } from 'vitest';
import { getExerciseById } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import {
  calculateSessionVolumeSummary,
  calculateVolumeAndLoad,
  type VolumeCalculatorUserInput,
} from '@/domain/engines/volumeLoadCalculator';

function makeUser(
  overrides: Partial<VolumeCalculatorUserInput> = {}
): VolumeCalculatorUserInput {
  return {
    bodyWeightKg: 75,
    experienceLevel: 'intermediate',
    goal: 'hypertrophy',
    preferredUnit: 'kg',
    gender: 'male',
    estimated1RMs: {},
    ...overrides,
  };
}

describe('Kiểm thử bộ tính Set, Rep và Mức tạ thông minh (volumeLoadCalculator)', () => {
  const bench = getExerciseById('barbell_bench_press')!;
  const dumbbellCurl = getExerciseById('dumbbell_hammer_curl')!;
  const dumbbellBench = getExerciseById('dumbbell_bench_press')!;
  const pushUp = getExerciseById('push_up')!;
  const fullGym = createEquipmentPresetProfile('full-gym');

  it('tính đúng dải rep, số hiệp và thời gian nghỉ theo các mục tiêu (hypertrophy, strength, fat_loss, endurance, general_fitness)', () => {
    const hypertrophy = calculateVolumeAndLoad(
      bench,
      makeUser({ goal: 'hypertrophy' }),
      fullGym
    );
    expect(hypertrophy.sets).toBeGreaterThanOrEqual(3);
    expect(hypertrophy.sets).toBeLessThanOrEqual(4);
    expect(hypertrophy.repsMin).toBeGreaterThanOrEqual(8);
    expect(hypertrophy.repsMax).toBeLessThanOrEqual(12);

    const strength = calculateVolumeAndLoad(
      bench,
      makeUser({ goal: 'strength' }),
      fullGym
    );
    expect(strength.sets).toBeGreaterThanOrEqual(4);
    expect(strength.sets).toBeLessThanOrEqual(5);
    expect(strength.repsMin).toBeGreaterThanOrEqual(3);
    expect(strength.repsMax).toBeLessThanOrEqual(6);

    const fatLoss = calculateVolumeAndLoad(
      dumbbellCurl,
      makeUser({ goal: 'fat_loss' }),
      fullGym
    );
    expect(fatLoss.sets).toBe(3);
    expect(fatLoss.repsMin).toBeGreaterThanOrEqual(12);
    expect(fatLoss.repsMax).toBeLessThanOrEqual(18);

    const endurance = calculateVolumeAndLoad(
      dumbbellCurl,
      makeUser({ goal: 'endurance' }),
      fullGym
    );
    expect(endurance.sets).toBe(3);
    expect(endurance.repsMin).toBeGreaterThanOrEqual(12);
    expect(endurance.repsMax).toBeLessThanOrEqual(18);

    const general = calculateVolumeAndLoad(
      bench,
      makeUser({ goal: 'general_fitness' }),
      fullGym
    );
    expect(general.sets).toBe(3);
    expect(general.repsMin).toBeGreaterThanOrEqual(8);
    expect(general.repsMax).toBeLessThanOrEqual(12);
  });

  it('điều chỉnh số hiệp hợp lý theo trình độ và phân biệt compound vs isolation', () => {
    const beginnerCompound = calculateVolumeAndLoad(
      bench,
      makeUser({ goal: 'hypertrophy', experienceLevel: 'beginner' }),
      fullGym
    );
    const advancedCompound = calculateVolumeAndLoad(
      bench,
      makeUser({ goal: 'hypertrophy', experienceLevel: 'advanced' }),
      fullGym
    );
    expect(advancedCompound.sets).toBeGreaterThanOrEqual(beginnerCompound.sets);

    const compoundRec = calculateVolumeAndLoad(
      bench,
      makeUser({ goal: 'hypertrophy', experienceLevel: 'intermediate' }),
      fullGym
    );
    const isolationRec = calculateVolumeAndLoad(
      dumbbellCurl,
      makeUser({ goal: 'hypertrophy', experienceLevel: 'intermediate' }),
      fullGym
    );

    // Compound nghỉ 120-180s và dải rep thấp hơn nhẹ so với isolation (60-90s)
    expect(compoundRec.restSeconds).toBeGreaterThanOrEqual(120);
    expect(compoundRec.restSeconds).toBeLessThanOrEqual(180);
    expect(isolationRec.restSeconds).toBeGreaterThanOrEqual(60);
    expect(isolationRec.restSeconds).toBeLessThanOrEqual(90);
    expect(compoundRec.repsMax).toBeLessThan(isolationRec.repsMax);
  });

  it('ưu tiên 1RM của người dùng nếu có, và ước lượng an toàn theo cân nặng nếu chưa có 1RM', () => {
    // Trường hợp 1: có 1RM = 100 kg cho bài Barbell Bench Press
    const with1RM = calculateVolumeAndLoad(
      bench,
      makeUser({
        goal: 'strength',
        estimated1RMs: { [bench.id]: 100 },
      }),
      fullGym
    );
    expect(with1RM.oneRepMaxSource).toBe('user_1rm');
    expect(with1RM.estimated1RMKg).toBe(100);
    // 4 reps @ RPE 8.5 theo rpeTable -> 85% của 100 kg = 85 kg (chia hết cho 2.5 kg)
    expect(with1RM.weightKg).toBe(85);
    expect(with1RM.rationaleVi).toContain('1RM cá nhân');

    // Trường hợp 2: chưa có 1RM -> ước lượng theo bodyWeightKg + experienceLevel + difficulty
    const beginnerNo1RM = calculateVolumeAndLoad(
      bench,
      makeUser({ bodyWeightKg: 70, experienceLevel: 'beginner', estimated1RMs: {} }),
      fullGym
    );
    const advancedNo1RM = calculateVolumeAndLoad(
      bench,
      makeUser({ bodyWeightKg: 70, experienceLevel: 'advanced', estimated1RMs: {} }),
      fullGym
    );
    expect(beginnerNo1RM.oneRepMaxSource).toBe('bodyweight_estimate');
    expect(beginnerNo1RM.weightKg).toBeGreaterThan(0);
    expect(advancedNo1RM.weightKg).toBeGreaterThan(beginnerNo1RM.weightKg);

    // Trường hợp 3: bài tập bodyweight thuần khi chưa nhập 1RM tạ đeo thêm
    const bwOnly = calculateVolumeAndLoad(pushUp, makeUser(), fullGym);
    expect(bwOnly.isBodyweightOnly).toBe(true);
    expect(bwOnly.oneRepMaxSource).toBe('bodyweight_only');
    expect(bwOnly.weightKg).toBe(0);
    expect(bwOnly.sets).toBeGreaterThan(0);
  });

  it('áp dụng hệ số loadModifier khi chấn thương ở mức caution và làm tròn theo bước nhảy thiết bị', () => {
    const customEquipment = {
      ...fullGym,
      barbellIncrementKg: 2.5,
      dumbbellWeightsKg: [6, 10, 12.5, 15, 20, 25],
    };

    const userWith1RM = makeUser({
      goal: 'hypertrophy',
      estimated1RMs: {
        [bench.id]: 100,
        [dumbbellBench.id]: 30,
      },
    });

    const safeBench = calculateVolumeAndLoad(bench, userWith1RM, customEquipment, {
      status: 'safe',
      loadModifier: 1,
    });
    const cautionBench = calculateVolumeAndLoad(bench, userWith1RM, customEquipment, {
      status: 'caution',
      loadModifier: 0.75,
    });

    expect(cautionBench.appliedLoadModifier).toBe(0.75);
    expect(cautionBench.weightKg).toBeLessThan(safeBench.weightKg);
    // Đảm bảo chia hết cho bước nhảy tạ đòn 2.5 kg
    expect(cautionBench.weightKg % 2.5).toBe(0);
    expect(cautionBench.rationaleVi).toContain('75%');

    // Tạ đơn phải khớp đúng một giá trị trong dumbbellWeightsKg
    const dbRec = calculateVolumeAndLoad(dumbbellBench, userWith1RM, customEquipment, {
      status: 'caution',
      loadModifier: 0.85,
    });
    expect(customEquipment.dumbbellWeightsKg).toContain(dbRec.weightKg);
  });

  it('quy đổi chính xác đơn vị hiển thị lb khi hồ sơ chọn preferredUnit = lb', () => {
    const lbUser = makeUser({
      preferredUnit: 'lb',
      goal: 'strength',
      estimated1RMs: { [bench.id]: 100 },
    });
    const result = calculateVolumeAndLoad(bench, lbUser, fullGym);
    expect(result.displayUnit).toBe('lb');
    expect(result.weightKg).toBe(85);
    expect(result.displayWeight).toBeCloseTo(187.4, 1);
    expect(result.formattedWeightVi).toContain('lb');
  });

  it('xử lý an toàn các ca biên: bodyWeightKg <= 0 và bài tập contraindicated', () => {
    const zeroBwUser = makeUser({ bodyWeightKg: 0, estimated1RMs: {} });
    const negativeBwUser = makeUser({ bodyWeightKg: -65, estimated1RMs: {} });

    const zeroRes = calculateVolumeAndLoad(bench, zeroBwUser, fullGym);
    const negRes = calculateVolumeAndLoad(bench, negativeBwUser, fullGym);

    expect(zeroRes.weightKg).toBe(0);
    expect(zeroRes.estimated1RMKg).toBe(0);
    expect(zeroRes.oneRepMaxSource).toBe('unavailable');
    expect(negRes.weightKg).toBe(0);
    expect(negRes.rationaleVi).toContain('≤ 0 kg');

    // Ca biên contraindicated trả về 0 kg và 0 hiệp
    const blocked = calculateVolumeAndLoad(
      bench,
      makeUser({ estimated1RMs: { [bench.id]: 100 } }),
      fullGym,
      { status: 'contraindicated', loadModifier: 0 }
    );
    expect(blocked.isContraindicated).toBe(true);
    expect(blocked.weightKg).toBe(0);
    expect(blocked.sets).toBe(0);
    expect(blocked.estimatedVolumeKg).toBe(0);
    expect(blocked.rationaleVi).toContain('chống chỉ định');
  });

  it('tổng hợp chính xác tổng số hiệp và tổng volume dự kiến qua calculateSessionVolumeSummary', () => {
    const user = makeUser({
      goal: 'hypertrophy',
      estimated1RMs: {
        [bench.id]: 100,
        [dumbbellCurl.id]: 20,
      },
    });

    const benchRec = calculateVolumeAndLoad(bench, user, fullGym);
    const curlRec = calculateVolumeAndLoad(dumbbellCurl, user, fullGym);
    const blockedRec = calculateVolumeAndLoad(dumbbellBench, user, fullGym, {
      status: 'contraindicated',
      loadModifier: 0,
    });
    const bwRec = calculateVolumeAndLoad(pushUp, user, fullGym);

    const summary = calculateSessionVolumeSummary([benchRec, curlRec, blockedRec, bwRec]);

    expect(summary.exerciseCount).toBe(3);
    expect(summary.excludedCount).toBe(1);
    expect(summary.totalSets).toBe(benchRec.sets + curlRec.sets + bwRec.sets);
    expect(summary.totalVolumeKg).toBeCloseTo(
      benchRec.estimatedVolumeKg + curlRec.estimatedVolumeKg,
      1
    );
    expect(summary.estimatedDurationMinutes).toBeGreaterThan(0);

    // Mảng rỗng trả về toàn bộ 0
    expect(calculateSessionVolumeSummary([])).toEqual({
      exerciseCount: 0,
      excludedCount: 0,
      totalSets: 0,
      totalRepsEstimated: 0,
      totalVolumeKg: 0,
      estimatedDurationMinutes: 0,
    });
  });
});
