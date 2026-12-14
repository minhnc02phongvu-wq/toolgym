import { describe, expect, it } from 'vitest';
import { ALL_EXERCISES, getExerciseById } from '@/data/exercises';
import {
  CORE_EQUIPMENT_IDS,
  EQUIPMENT_PRESETS,
  EQUIPMENT_PRESET_MAP,
  createBodyweightProfileWithOptions,
  createEquipmentPresetProfile,
} from '@/data/presets/equipmentPresets';
import {
  filterExercisesByEquipment,
  getMissingEquipment,
  isExerciseAvailable,
  roundWeightToEquipment,
  summarizeEquipmentCoverage,
} from '@/domain/engines/equipmentFilterEngine';
import type { EquipmentProfile } from '@/domain/schemas';

describe('Kiểm thử bộ lọc dụng cụ & làm tròn mức tạ (equipmentFilterEngine)', () => {
  it('chứa đầy đủ 4 bộ preset chuẩn hợp lệ và 12 loại thiết bị cốt lõi', () => {
    expect(EQUIPMENT_PRESETS).toHaveLength(4);
    expect(CORE_EQUIPMENT_IDS).toHaveLength(12);
    expect(EQUIPMENT_PRESET_MAP['full-gym'].id).toBe('full-gym');
    expect(EQUIPMENT_PRESET_MAP['home-barbell'].id).toBe('home-barbell');
    expect(EQUIPMENT_PRESET_MAP['dumbbell-only'].id).toBe('dumbbell-only');
    expect(EQUIPMENT_PRESET_MAP['bodyweight-only'].id).toBe('bodyweight-only');
  });

  it('preset full-gym bao phủ 100% kho 48 bài tập chuẩn', () => {
    const fullGym = createEquipmentPresetProfile('full-gym');
    const filtered = filterExercisesByEquipment(ALL_EXERCISES, fullGym);

    expect(filtered).toHaveLength(ALL_EXERCISES.length);
    for (const ex of ALL_EXERCISES) {
      expect(getMissingEquipment(ex, fullGym)).toEqual([]);
    }
  });

  it('lọc chính xác cho các preset home-barbell, dumbbell-only và bodyweight-only', () => {
    const homeBarbell = createEquipmentPresetProfile('home-barbell');
    const dumbbellOnly = createEquipmentPresetProfile('dumbbell-only');
    const bodyweightOnly = createEquipmentPresetProfile('bodyweight-only');
    const bodyweightWithPullUp = createBodyweightProfileWithOptions({
      includePullUpBar: true,
      includeResistanceBand: true,
    });

    const homeResults = filterExercisesByEquipment(ALL_EXERCISES, homeBarbell);
    const dbResults = filterExercisesByEquipment(ALL_EXERCISES, dumbbellOnly);
    const bwResults = filterExercisesByEquipment(ALL_EXERCISES, bodyweightOnly);
    const bwPullUpResults = filterExercisesByEquipment(ALL_EXERCISES, bodyweightWithPullUp);

    expect(homeResults.length).toBeGreaterThan(dbResults.length);
    expect(dbResults.length).toBeGreaterThan(bwResults.length);
    expect(bwPullUpResults.length).toBeGreaterThan(bwResults.length);

    // Home barbell không bao gồm bài máy chuyên dụng hoặc cáp
    expect(homeResults.some((ex) => ex.requiredEquipment.includes('machine'))).toBe(false);
    expect(homeResults.some((ex) => ex.requiredEquipment.includes('cable'))).toBe(false);
    expect(homeResults.some((ex) => ex.id === 'barbell_bench_press')).toBe(true);
    expect(homeResults.some((ex) => ex.id === 'barbell_back_squat')).toBe(true);

    // Dumbbell-only loại bỏ các bài tạ đòn
    expect(dbResults.some((ex) => ex.requiredEquipment.includes('barbell'))).toBe(false);
    expect(dbResults.some((ex) => ex.id === 'dumbbell_bench_press')).toBe(true);

    // Bodyweight-only chỉ còn các bài bodyweight thuần
    expect(bwResults.length).toBeGreaterThan(0);
    expect(
      bwResults.every((ex) => ex.requiredEquipment.every((eq) => eq === 'bodyweight'))
    ).toBe(true);
    expect(bwPullUpResults.some((ex) => ex.requiredEquipment.includes('pull_up_bar'))).toBe(true);
  });

  it('loại bỏ bài tập khi thiếu dù chỉ 1 thiết bị trong requiredEquipment', () => {
    const benchPress = getExerciseById('barbell_bench_press');
    const backSquat = getExerciseById('barbell_back_squat');
    expect(benchPress).toBeDefined();
    expect(backSquat).toBeDefined();

    // Có tạ đòn nhưng thiếu ghế phẳng ('bench') và thiếu khung squat ('squat_rack')
    const barbellOnlyProfile: Pick<EquipmentProfile, 'availableEquipment'> = {
      availableEquipment: ['barbell', 'bodyweight'],
    };

    expect(isExerciseAvailable(benchPress!, barbellOnlyProfile)).toBe(false);
    expect(getMissingEquipment(benchPress!, barbellOnlyProfile)).toEqual(['bench']);

    expect(isExerciseAvailable(backSquat!, barbellOnlyProfile)).toBe(false);
    expect(getMissingEquipment(backSquat!, barbellOnlyProfile)).toEqual(['squat_rack']);

    const filtered = filterExercisesByEquipment(ALL_EXERCISES, barbellOnlyProfile);
    expect(filtered.some((ex) => ex.id === 'barbell_bench_press')).toBe(false);
    expect(filtered.some((ex) => ex.id === 'barbell_back_squat')).toBe(false);
  });

  it('không bao giờ loại các bài tập bodyweight kể cả khi không chọn bất kỳ dụng cụ tạ nào', () => {
    const pushUp = getExerciseById('push_up');
    expect(pushUp).toBeDefined();
    expect(pushUp!.requiredEquipment).toEqual(['bodyweight']);

    // Hồ sơ chỉ khai báo tạ ấm, cố tình không đưa 'bodyweight' vào mảng
    const profileWithoutBodyweightTag: Pick<EquipmentProfile, 'availableEquipment'> = {
      availableEquipment: ['kettlebell'],
    };

    expect(getMissingEquipment(pushUp!, profileWithoutBodyweightTag)).toEqual([]);
    expect(isExerciseAvailable(pushUp!, profileWithoutBodyweightTag)).toBe(true);

    const filtered = filterExercisesByEquipment(ALL_EXERCISES, profileWithoutBodyweightTag);
    expect(filtered.some((ex) => ex.id === 'push_up')).toBe(true);
  });

  it('làm tròn mức tạ chuẩn theo dải tạ đơn sẵn có và bước nhảy tạ đòn/EZ-Bar', () => {
    const dumbbellPress = getExerciseById('dumbbell_bench_press')!;
    const barbellBench = getExerciseById('barbell_bench_press')!;
    const ezCurl = ALL_EXERCISES.find((ex) => ex.requiredEquipment.includes('ez_bar'))!;

    const profile = {
      ...createEquipmentPresetProfile('home-barbell'),
      dumbbellWeightsKg: [5, 10, 12.5, 15, 20, 25],
      dumbbellStepKg: 2,
      barbellIncrementKg: 2.5,
    };

    // Tạ đơn khớp theo danh sách dumbbellWeightsKg
    expect(roundWeightToEquipment(11.8, dumbbellPress, profile)).toBe(12.5);
    expect(roundWeightToEquipment(10.4, dumbbellPress, profile)).toBe(10);
    // Cách đều giữa 10 và 12.5 (11.25) -> ưu tiên mức cao hơn 12.5
    expect(roundWeightToEquipment(11.25, dumbbellPress, profile)).toBe(12.5);
    expect(roundWeightToEquipment(99, dumbbellPress, profile)).toBe(25);

    // Tạ đòn & EZ-Bar làm tròn theo barbellIncrementKg = 2.5
    expect(roundWeightToEquipment(61, barbellBench, profile)).toBe(60);
    expect(roundWeightToEquipment(61.5, barbellBench, profile)).toBe(62.5);
    expect(roundWeightToEquipment(23.8, ezCurl, profile)).toBe(25);

    // Đổi bước nhảy tạ đòn siêu mịn 1.25 kg
    const microProfile = { ...profile, barbellIncrementKg: 1.25 };
    expect(roundWeightToEquipment(61.2, barbellBench, microProfile)).toBe(61.25);
  });

  it('xử lý an toàn các ca biên: trọng lượng 0, số âm, NaN và dải tạ đơn rỗng', () => {
    const dumbbellPress = getExerciseById('dumbbell_bench_press')!;
    const barbellBench = getExerciseById('barbell_bench_press')!;

    const emptyDumbbellProfile = {
      ...createEquipmentPresetProfile('dumbbell-only'),
      dumbbellWeightsKg: [],
      dumbbellStepKg: 2,
      barbellIncrementKg: 2.5,
    };

    // Ca biên 0, âm, NaN, Infinity
    expect(roundWeightToEquipment(0, dumbbellPress, emptyDumbbellProfile)).toBe(0);
    expect(roundWeightToEquipment(-15, dumbbellPress, emptyDumbbellProfile)).toBe(0);
    expect(roundWeightToEquipment(-0.5, barbellBench, emptyDumbbellProfile)).toBe(0);
    expect(roundWeightToEquipment(Number.NaN, barbellBench, emptyDumbbellProfile)).toBe(0);
    expect(
      roundWeightToEquipment(Number.POSITIVE_INFINITY, dumbbellPress, emptyDumbbellProfile)
    ).toBe(0);

    // Ca biên dải tạ đơn rỗng -> fallback dùng dumbbellStepKg = 2 kg
    expect(roundWeightToEquipment(13.2, dumbbellPress, emptyDumbbellProfile)).toBe(14);
    expect(roundWeightToEquipment(12.6, dumbbellPress, emptyDumbbellProfile)).toBe(12);
  });

  it('tổng hợp độ phủ 14 nhóm cơ chính xác qua summarizeEquipmentCoverage', () => {
    const dumbbellOnly = createEquipmentPresetProfile('dumbbell-only');
    const summary = summarizeEquipmentCoverage(ALL_EXERCISES, dumbbellOnly);

    expect(summary.totalCount).toBe(ALL_EXERCISES.length);
    expect(summary.availableCount + summary.unavailableCount).toBe(summary.totalCount);
    expect(summary.byMuscle).toHaveLength(14);
    expect(summary.coveragePercent).toBeGreaterThan(0);
    expect(summary.coveragePercent).toBeLessThan(100);
  });
});
