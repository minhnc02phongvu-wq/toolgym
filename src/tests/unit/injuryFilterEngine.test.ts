import { describe, expect, it } from 'vitest';
import { ALL_EXERCISES, getExerciseById } from '@/data/exercises';
import {
  ALL_INJURY_REGIONS,
  INJURY_GUIDELINES,
} from '@/data/presets/injuryGuidelines';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import {
  evaluateCombinedAvailability,
  evaluateExerciseSafety,
  filterSafeExercises,
  summarizeInjuryImpact,
} from '@/domain/engines/injuryFilterEngine';
import type { Exercise, InjuryRecord } from '@/domain/schemas';

function makeInjury(
  overrides: Partial<InjuryRecord> & Pick<InjuryRecord, 'id' | 'region' | 'severity'>
): InjuryRecord {
  return {
    isActive: true,
    notesVi: '',
    reportedAt: '2026-12-13T08:00:00.000Z',
    resolvedAt: null,
    ...overrides,
  };
}

describe('Kiểm thử bộ lọc chấn thương & vùng hạn chế (injuryFilterEngine)', () => {
  it('định nghĩa đầy đủ quy tắc bảo vệ khớp tiếng Việt cho đủ 8 vùng cơ thể', () => {
    expect(ALL_INJURY_REGIONS).toHaveLength(8);
    for (const region of ALL_INJURY_REGIONS) {
      const guideline = INJURY_GUIDELINES[region];
      expect(guideline).toBeDefined();
      expect(guideline.region).toBe(region);
      expect(guideline.nameVi.length).toBeGreaterThan(2);
      expect(guideline.riskDescriptionVi.length).toBeGreaterThan(15);
      expect(guideline.warmupSuggestionsVi.length).toBeGreaterThanOrEqual(3);
      expect(guideline.medicalSafetyNoteVi.length).toBeGreaterThan(15);
    }
  });

  it('trả về an toàn tuyệt đối (status: safe, loadModifier: 1) khi không có chấn thương hoặc isActive: false', () => {
    const squat = getExerciseById('barbell_back_squat')!;
    const bench = getExerciseById('barbell_bench_press')!;

    // Không có bản ghi nào
    expect(evaluateExerciseSafety(squat, [])).toEqual({
      status: 'safe',
      loadModifier: 1,
      warningsVi: [],
      matchedRegions: [],
      matchedStressTags: [],
      triggeringInjuries: [],
    });

    // Có chấn thương mức severe nhưng isActive = false -> không chặn bài tập
    const inactiveInjuries: InjuryRecord[] = [
      makeInjury({
        id: 'inj_inactive_01',
        region: 'knee',
        severity: 'severe',
        isActive: false,
        resolvedAt: '2026-12-12T10:00:00.000Z',
      }),
      makeInjury({
        id: 'inj_inactive_02',
        region: 'shoulder',
        severity: 'moderate',
        isActive: false,
        resolvedAt: '2026-12-12T10:00:00.000Z',
      }),
    ];

    expect(evaluateExerciseSafety(squat, inactiveInjuries).status).toBe('safe');
    expect(evaluateExerciseSafety(squat, inactiveInjuries).loadModifier).toBe(1);
    expect(evaluateExerciseSafety(bench, inactiveInjuries).status).toBe('safe');

    const safeList = filterSafeExercises(ALL_EXERCISES, inactiveInjuries);
    expect(safeList).toHaveLength(ALL_EXERCISES.length);
  });

  it('xử lý chính xác mức độ mild: trả về caution với loadModifier = 0.85 kèm cảnh báo tiếng Việt', () => {
    const bench = getExerciseById('barbell_bench_press')!;
    const squat = getExerciseById('barbell_back_squat')!;

    const mildShoulder: InjuryRecord[] = [
      makeInjury({
        id: 'inj_shoulder_mild',
        region: 'shoulder',
        severity: 'mild',
        notesVi: 'Nhức nhẹ vai phải',
      }),
    ];

    const benchResult = evaluateExerciseSafety(bench, mildShoulder);
    expect(benchResult.status).toBe('caution');
    expect(benchResult.loadModifier).toBe(0.85);
    expect(benchResult.warningsVi).toHaveLength(1);
    expect(benchResult.warningsVi[0]).toContain('85%');
    expect(benchResult.matchedRegions).toEqual(['shoulder']);

    // Squat không dính vai -> vẫn safe
    const squatResult = evaluateExerciseSafety(squat, mildShoulder);
    expect(squatResult.status).toBe('safe');
    expect(squatResult.loadModifier).toBe(1);
    expect(squatResult.warningsVi).toEqual([]);
  });

  it('xử lý chính xác mức moderate: loại bỏ (0) nếu trùng contraindicatedRegions, thận trọng (0.75) nếu chỉ trùng gián tiếp jointStressTags', () => {
    const backSquat = getExerciseById('barbell_back_squat')!;

    // Trường hợp 1: trùng trực tiếp contraindicatedRegions ('lower_back')
    const moderateLowerBack: InjuryRecord[] = [
      makeInjury({
        id: 'inj_lb_mod',
        region: 'lower_back',
        severity: 'moderate',
      }),
    ];

    const directResult = evaluateExerciseSafety(backSquat, moderateLowerBack);
    expect(directResult.status).toBe('contraindicated');
    expect(directResult.loadModifier).toBe(0);
    expect(directResult.warningsVi[0]).toContain('Chống chỉ định');

    // Trường hợp 2: chỉ trùng gián tiếp jointStressTags ('lumbar_shear') mà không nằm trong contraindicatedRegions
    const indirectStressExercise: Pick<Exercise, 'contraindicatedRegions' | 'jointStressTags'> = {
      contraindicatedRegions: ['hip'],
      jointStressTags: ['lumbar_shear'],
    };

    const indirectResult = evaluateExerciseSafety(indirectStressExercise, moderateLowerBack);
    expect(indirectResult.status).toBe('caution');
    expect(indirectResult.loadModifier).toBe(0.75);
    expect(indirectResult.matchedStressTags).toEqual(['lumbar_shear']);
    expect(indirectResult.warningsVi[0]).toContain('75%');
  });

  it('xử lý chính xác mức severe: trả về contraindicated và loadModifier = 0 cả trực tiếp lẫn gián tiếp', () => {
    const bench = getExerciseById('barbell_bench_press')!;
    const severeWrist: InjuryRecord[] = [
      makeInjury({
        id: 'inj_wrist_severe',
        region: 'wrist',
        severity: 'severe',
      }),
    ];

    const directSevere = evaluateExerciseSafety(bench, severeWrist);
    expect(directSevere.status).toBe('contraindicated');
    expect(directSevere.loadModifier).toBe(0);

    // Bài chỉ dính tag gián tiếp wrist_extension vẫn bị chặn tuyệt đối ở mức severe
    const indirectSevereExercise: Pick<Exercise, 'contraindicatedRegions' | 'jointStressTags'> = {
      contraindicatedRegions: [],
      jointStressTags: ['wrist_extension'],
    };
    const indirectSevere = evaluateExerciseSafety(indirectSevereExercise, severeWrist);
    expect(indirectSevere.status).toBe('contraindicated');
    expect(indirectSevere.loadModifier).toBe(0);
    expect(indirectSevere.warningsVi[0]).toContain('Chống chỉ định tuyệt đối');
  });

  it('hỗ trợ đa chấn thương chồng chéo: luôn lấy ngưỡng khắt khe nhất và gộp đầy đủ cảnh báo', () => {
    // Bài tập chạm cả vai (trực tiếp) lẫn thắt lưng (gián tiếp qua lumbar_shear)
    const hybridExercise: Pick<Exercise, 'contraindicatedRegions' | 'jointStressTags'> = {
      contraindicatedRegions: ['shoulder', 'knee'],
      jointStressTags: ['shoulder_impingement', 'lumbar_shear'],
    };

    // Chồng chéo: vai mức mild (0.85) + thắt lưng mức moderate gián tiếp (0.75) => lấy caution 0.75
    const mildPlusModerateIndirect: InjuryRecord[] = [
      makeInjury({ id: 'inj_1', region: 'shoulder', severity: 'mild' }),
      makeInjury({ id: 'inj_2', region: 'lower_back', severity: 'moderate' }),
    ];

    const res1 = evaluateExerciseSafety(hybridExercise, mildPlusModerateIndirect);
    expect(res1.status).toBe('caution');
    expect(res1.loadModifier).toBe(0.75);
    expect(res1.warningsVi).toHaveLength(2);
    expect(res1.matchedRegions).toEqual(['shoulder', 'lower_back']);

    // Chồng chéo thêm đầu gối severe (0) trên bài barbell_front_squat => lấy contraindicated 0
    const frontSquat = getExerciseById('barbell_front_squat')!;
    const overlappingWithSevere: InjuryRecord[] = [
      makeInjury({ id: 'inj_3', region: 'shoulder', severity: 'mild' }),
      makeInjury({ id: 'inj_4', region: 'knee', severity: 'severe' }),
    ];

    const res2 = evaluateExerciseSafety(frontSquat, overlappingWithSevere);
    expect(res2.status).toBe('contraindicated');
    expect(res2.loadModifier).toBe(0);
    expect(res2.warningsVi).toHaveLength(2);
    expect(res2.matchedRegions).toContain('shoulder');
    expect(res2.matchedRegions).toContain('knee');
  });

  it('filterSafeExercises và summarizeInjuryImpact hoạt động nhất quán với tùy chọn includeCaution', () => {
    const injuries: InjuryRecord[] = [
      makeInjury({ id: 'inj_lb', region: 'lower_back', severity: 'moderate' }),
      makeInjury({ id: 'inj_sh', region: 'shoulder', severity: 'mild' }),
    ];

    const summary = summarizeInjuryImpact(ALL_EXERCISES, injuries);
    expect(summary.totalCount).toBe(ALL_EXERCISES.length);
    expect(summary.safeCount + summary.cautionCount + summary.contraindicatedCount).toBe(
      summary.totalCount
    );
    expect(summary.allowedCount).toBe(summary.safeCount + summary.cautionCount);
    expect(summary.activeInjuryCount).toBe(2);
    expect(summary.contraindicatedCount).toBeGreaterThan(0);
    expect(summary.cautionCount).toBeGreaterThan(0);

    // Mặc định includeCaution = true: loại contraindicated, giữ safe + caution
    const defaultFiltered = filterSafeExercises(ALL_EXERCISES, injuries);
    expect(defaultFiltered).toHaveLength(summary.allowedCount);

    // includeCaution = false: chỉ giữ safe
    const strictSafeOnly = filterSafeExercises(ALL_EXERCISES, injuries, {
      includeCaution: false,
    });
    expect(strictSafeOnly).toHaveLength(summary.safeCount);
  });

  it('kết hợp lọc Thiết bị (#1) và Chấn thương (#2) phát hiện đúng ngưỡng khả dụng thấp (< 5 bài)', () => {
    const bodyweightOnly = createEquipmentPresetProfile('bodyweight-only');
    const fullGym = createEquipmentPresetProfile('full-gym');

    const heavyMultiInjuries: InjuryRecord[] = [
      makeInjury({ id: 'inj_a', region: 'shoulder', severity: 'severe' }),
      makeInjury({ id: 'inj_b', region: 'lower_back', severity: 'severe' }),
      makeInjury({ id: 'inj_c', region: 'knee', severity: 'severe' }),
      makeInjury({ id: 'inj_d', region: 'neck', severity: 'severe' }),
    ];

    const criticalCombined = evaluateCombinedAvailability(
      ALL_EXERCISES,
      bodyweightOnly,
      heavyMultiInjuries
    );
    expect(criticalCombined.combinedAllowedCount).toBeLessThan(5);
    expect(criticalCombined.isCriticallyLow).toBe(true);
    expect(criticalCombined.blockedByInjuryCount).toBeGreaterThan(0);

    const mildShoulderOnly: InjuryRecord[] = [
      makeInjury({ id: 'inj_e', region: 'shoulder', severity: 'mild' }),
    ];
    const comfortableCombined = evaluateCombinedAvailability(
      ALL_EXERCISES,
      fullGym,
      mildShoulderOnly
    );
    expect(comfortableCombined.combinedAllowedCount).toBe(ALL_EXERCISES.length);
    expect(comfortableCombined.isCriticallyLow).toBe(false);
  });
});
