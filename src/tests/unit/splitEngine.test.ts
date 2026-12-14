import { describe, expect, it } from 'vitest';
import { ALL_MUSCLE_IDS } from '@/data/constants/muscleMetadata';
import {
  SPLIT_PRESETS,
  SPLIT_PRESET_MAP,
  cloneSplitAsCustom,
  createDefaultSplitPresets,
  createSplitPreset,
} from '@/data/presets/splitPresets';
import {
  evaluateSplitBalance,
  rescheduleMissedWorkout,
  validateCustomSplit,
} from '@/domain/engines/splitEngine';
import { WorkoutSplitSchema, type WorkoutSplit } from '@/domain/schemas';

const TIMESTAMP = '2026-12-13T08:00:00.000Z';

describe('Kiểm thử Preset & Split Engine (splitPresets & splitEngine)', () => {
  it('định nghĩa đầy đủ 5 preset chuẩn hợp lệ và cân bằng Push/Pull', () => {
    expect(SPLIT_PRESETS).toHaveLength(5);
    expect(SPLIT_PRESET_MAP['full-body-3'].days).toHaveLength(3);
    expect(SPLIT_PRESET_MAP['upper-lower-4'].days).toHaveLength(4);
    expect(SPLIT_PRESET_MAP['ppl-3'].days).toHaveLength(3);
    expect(SPLIT_PRESET_MAP['ppl-6'].days).toHaveLength(6);
    expect(SPLIT_PRESET_MAP['bro-split-5'].days).toHaveLength(5);

    const defaults = createDefaultSplitPresets(TIMESTAMP);
    expect(defaults).toHaveLength(5);

    for (const preset of defaults) {
      const schemaCheck = WorkoutSplitSchema.safeParse(preset);
      expect(schemaCheck.success).toBe(true);

      const validation = validateCustomSplit(preset);
      expect(validation.isValid).toBe(true);
      expect(validation.errorsVi).toHaveLength(0);

      for (const day of preset.days) {
        expect(day.labelVi.trim().length).toBeGreaterThan(0);
        expect(day.targetMuscles.length).toBeGreaterThanOrEqual(1);
        expect(day.targetPatterns.length).toBeGreaterThanOrEqual(1);
        expect(day.maxExercises).toBeGreaterThanOrEqual(2);
        expect(day.maxExercises).toBeLessThanOrEqual(10);
        for (const muscle of day.targetMuscles) {
          expect(ALL_MUSCLE_IDS).toContain(muscle);
        }
      }

      const balance = evaluateSplitBalance(preset);
      expect(balance.isPushPullBalanced).toBe(true);
      expect(balance.isUpperLowerBalanced).toBe(true);
      expect(balance.pushPullImbalanceFactor).toBeLessThanOrEqual(1.5);
    }
  });

  it('nhân bản preset thành lịch tùy chỉnh độc lập không làm biến đổi bản gốc', () => {
    const source = createSplitPreset('ppl-3', TIMESTAMP);
    const cloned = cloneSplitAsCustom(source, 'PPL Tùy Chỉnh Của Tôi', TIMESTAMP);

    expect(cloned.id).not.toBe(source.id);
    expect(cloned.isPreset).toBe(false);
    expect(cloned.presetId).toBeNull();
    expect(cloned.nameVi).toBe('PPL Tùy Chỉnh Của Tôi');

    cloned.days[0]!.targetMuscles.push('core');
    expect(source.days[0]!.targetMuscles).not.toContain('core');
  });

  it('evaluateSplitBalance phát hiện chính xác lệch Push/Pull > 1.5x và thiếu nhóm cơ chính', () => {
    const pushHeavySplit: WorkoutSplit = {
      id: 'test_push_heavy',
      nameVi: 'Lịch thiên Đẩy mất cân bằng',
      descriptionVi: '',
      isPreset: false,
      presetId: null,
      days: [
        {
          dayIndex: 0,
          labelVi: 'Đẩy 1',
          targetMuscles: ['chest', 'front_delts', 'side_delts', 'triceps'],
          targetPatterns: ['horizontal_push', 'vertical_push'],
          maxExercises: 6,
        },
        {
          dayIndex: 2,
          labelVi: 'Đẩy 2',
          targetMuscles: ['chest', 'front_delts', 'side_delts', 'triceps'],
          targetPatterns: ['horizontal_push', 'isolation_push'],
          maxExercises: 6,
        },
        {
          dayIndex: 4,
          labelVi: 'Kéo nhẹ',
          targetMuscles: ['lats', 'biceps'],
          targetPatterns: ['vertical_pull'],
          maxExercises: 4,
        },
      ],
      updatedAt: TIMESTAMP,
    };

    const report = evaluateSplitBalance(pushHeavySplit);
    // Push = 8 lượt, Pull = 2 lượt -> lệch 4.0x (> 1.5x)
    expect(report.pushCount).toBe(8);
    expect(report.pullCount).toBe(2);
    expect(report.pushPullImbalanceFactor).toBe(4);
    expect(report.pushPullDominant).toBe('push');
    expect(report.isPushPullBalanced).toBe(false);
    expect(report.lowerCount).toBe(0);
    expect(report.isUpperLowerBalanced).toBe(false);
    expect(report.status).toBe('imbalanced');
    expect(report.missingPrimaryMuscles).toContain('quads');
    expect(report.missingPrimaryMuscles).toContain('upper_back');
    expect(report.warningsVi.some((w) => w.includes('1.5x'))).toBe(true);
    expect(report.warningsVi.some((w) => w.includes('Thân dưới'))).toBe(true);
  });

  it('evaluateSplitBalance phát hiện khi hoàn toàn thiếu nhóm Kéo hoặc hoàn toàn thiếu nhóm Đẩy', () => {
    const noPullSplit: WorkoutSplit = {
      id: 'test_no_pull',
      nameVi: 'Lịch thiếu Kéo',
      descriptionVi: '',
      isPreset: false,
      presetId: null,
      days: [
        {
          dayIndex: 0,
          labelVi: 'Đẩy',
          targetMuscles: ['chest', 'front_delts', 'triceps'],
          targetPatterns: ['horizontal_push'],
          maxExercises: 5,
        },
        {
          dayIndex: 3,
          labelVi: 'Chân',
          targetMuscles: ['quads', 'hamstrings', 'glutes', 'core'],
          targetPatterns: ['squat', 'hinge'],
          maxExercises: 6,
        },
      ],
      updatedAt: TIMESTAMP,
    };

    const report = evaluateSplitBalance(noPullSplit);
    expect(report.pullCount).toBe(0);
    expect(report.pushPullRatio).toBe(Number.POSITIVE_INFINITY);
    expect(report.isPushPullBalanced).toBe(false);
    expect(report.status).toBe('imbalanced');
    expect(report.warningsVi.some((w) => w.includes('thiếu nhóm cơ Kéo'))).toBe(true);
  });

  it('rescheduleMissedWorkout với chiến lược shift_forward dồn lịch từ buổi bỏ lỡ sang ngày kế tiếp', () => {
    const upperLower = createSplitPreset('upper-lower-4', TIMESTAMP);
    // Upper/Lower 4d mặc định có dayIndex: 0, 1, 3, 4
    // Giả sử bỏ lỡ buổi dayIndex = 1 (Thứ 3 - Thân dưới A)
    const result = rescheduleMissedWorkout(upperLower, 1, 'shift_forward');

    expect(result.strategy).toBe('shift_forward');
    expect(result.missedDay.dayIndex).toBe(1);
    expect(result.updatedSplit.days).toHaveLength(4);
    // Buổi 0 giữ nguyên (0); buổi 1 -> 2; buổi 3 -> 4; buổi 4 -> 5
    expect(result.updatedSplit.days.map((d) => d.dayIndex)).toEqual([0, 2, 4, 5]);
    expect(result.changesVi).toHaveLength(3);
    expect(validateCustomSplit(result.updatedSplit).isValid).toBe(true);
  });

  it('rescheduleMissedWorkout với shift_forward xử lý xoay vòng an toàn khi buổi cuối ở Chủ nhật (dayIndex = 6)', () => {
    const customWithSunday: WorkoutSplit = {
      id: 'sunday_split',
      nameVi: 'Lịch có Chủ nhật',
      descriptionVi: '',
      isPreset: false,
      presetId: null,
      days: [
        {
          dayIndex: 1,
          labelVi: 'Thân trên',
          targetMuscles: ['chest', 'lats'],
          targetPatterns: ['horizontal_push', 'vertical_pull'],
          maxExercises: 6,
        },
        {
          dayIndex: 4,
          labelVi: 'Thân dưới',
          targetMuscles: ['quads', 'hamstrings'],
          targetPatterns: ['squat', 'hinge'],
          maxExercises: 6,
        },
        {
          dayIndex: 6,
          labelVi: 'Toàn thân bổ trợ',
          targetMuscles: ['glutes', 'side_delts', 'core'],
          targetPatterns: ['lunge'],
          maxExercises: 5,
        },
      ],
      updatedAt: TIMESTAMP,
    };

    // Bỏ lỡ buổi Chủ nhật (dayIndex = 6) -> dời sang Thứ 2 (dayIndex = 0)
    const result = rescheduleMissedWorkout(customWithSunday, 6, 'shift_forward');
    expect(result.updatedSplit.days.map((d) => d.dayIndex)).toEqual([0, 1, 4]);
    expect(validateCustomSplit(result.updatedSplit).isValid).toBe(true);
  });

  it('rescheduleMissedWorkout với chiến lược merge_priority gộp nhóm cơ chính của buổi lỡ vào các buổi còn lại', () => {
    const ppl3 = createSplitPreset('ppl-3', TIMESTAMP);
    // PPL 3d: dayIndex 0 (Đẩy), 2 (Kéo), 4 (Chân)
    // Giả sử bỏ lỡ buổi Đẩy (dayIndex = 0)
    const result = rescheduleMissedWorkout(ppl3, 0, 'merge_priority');

    expect(result.strategy).toBe('merge_priority');
    expect(result.updatedSplit.days).toHaveLength(2);
    expect(result.mergedAssignments.length).toBeGreaterThanOrEqual(1);

    // Các nhóm cơ chính của buổi Đẩy phải xuất hiện trong các buổi còn lại
    const remainingMuscles = new Set(
      result.updatedSplit.days.flatMap((d) => d.targetMuscles)
    );
    expect(remainingMuscles.has('chest')).toBe(true);
    expect(remainingMuscles.has('front_delts')).toBe(true);
    expect(remainingMuscles.has('side_delts')).toBe(true);
    expect(remainingMuscles.has('triceps')).toBe(true);

    // Không vượt quá giới hạn maxExercises = 10
    for (const day of result.updatedSplit.days) {
      expect(day.maxExercises).toBeLessThanOrEqual(10);
    }
    expect(validateCustomSplit(result.updatedSplit).isValid).toBe(true);
  });

  it('rescheduleMissedWorkout ném lỗi rõ ràng khi missedDayIndex không tồn tại', () => {
    const ppl3 = createSplitPreset('ppl-3', TIMESTAMP);
    expect(() => rescheduleMissedWorkout(ppl3, 5, 'shift_forward')).toThrow(
      /Không tìm thấy buổi tập/
    );
  });

  it('validateCustomSplit kiểm tra chặt chẽ các ca biên (số ngày, nhóm cơ, maxExercises, trùng ngày)', () => {
    const baseValid = createSplitPreset('full-body-3', TIMESTAMP);
    expect(validateCustomSplit(baseValid).isValid).toBe(true);

    // Ca biên hợp lệ: đúng 2 ngày, maxExercises = 2 và 10, đúng 1 nhóm cơ mỗi ngày
    const boundaryValid: WorkoutSplit = {
      id: 'boundary_valid',
      nameVi: 'Lịch biên hợp lệ',
      descriptionVi: '',
      isPreset: false,
      presetId: null,
      days: [
        {
          dayIndex: 0,
          labelVi: 'Ngày 1',
          targetMuscles: ['chest'],
          targetPatterns: [],
          maxExercises: 2,
        },
        {
          dayIndex: 6,
          labelVi: 'Ngày 2',
          targetMuscles: ['quads'],
          targetPatterns: [],
          maxExercises: 10,
        },
      ],
      updatedAt: TIMESTAMP,
    };
    expect(validateCustomSplit(boundaryValid).isValid).toBe(true);

    // Ca lỗi 1: Chỉ có 1 ngày tập (< 2)
    const oneDayInvalid: WorkoutSplit = {
      ...boundaryValid,
      days: [boundaryValid.days[0]!],
    };
    const res1 = validateCustomSplit(oneDayInvalid);
    expect(res1.isValid).toBe(false);
    expect(res1.errorsVi.some((e) => e.includes('tối thiểu 2 ngày'))).toBe(true);

    // Ca lỗi 2: Ngày không có nhóm cơ & maxExercises ngoài 2..10 & trùng dayIndex & tên trống
    const multiInvalid: WorkoutSplit = {
      ...boundaryValid,
      nameVi: '   ',
      days: [
        {
          dayIndex: 1,
          labelVi: '',
          targetMuscles: [],
          targetPatterns: [],
          maxExercises: 1,
        },
        {
          dayIndex: 1,
          labelVi: 'Ngày bị trùng',
          targetMuscles: ['lats'],
          targetPatterns: [],
          maxExercises: 11,
        },
      ],
    };
    const res2 = validateCustomSplit(multiInvalid);
    expect(res2.isValid).toBe(false);
    expect(res2.errorsVi.length).toBeGreaterThanOrEqual(5);
    expect(res2.errorsVi.some((e) => e.includes('từ 2 đến 10'))).toBe(true);
    expect(res2.errorsVi.some((e) => e.includes('ít nhất 1 nhóm cơ'))).toBe(true);
    expect(res2.errorsVi.some((e) => e.includes('trùng ngày'))).toBe(true);
  });
});
