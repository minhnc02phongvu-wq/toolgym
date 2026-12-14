import { describe, expect, it } from 'vitest';
import { formatDurationSeconds } from '@/domain/utils/dateUtils';
import { estimate1RM, estimateWeightForReps } from '@/domain/utils/oneRepMax';
import { estimate1RMWithRpe, getPercent1RMByRpe } from '@/domain/utils/rpeTable';
import { convertWeight, formatWeight, roundToStep } from '@/domain/utils/unitConversion';

describe('Kiểm thử tiện ích miền nghiệp vụ (domain utils)', () => {
  it('quy đổi chính xác giữa kg và lb và làm tròn theo bước tạ', () => {
    expect(convertWeight(100, 'kg', 'lb', 1)).toBeCloseTo(220.5, 1);
    expect(convertWeight(220.5, 'lb', 'kg', 1)).toBeCloseTo(100, 0);
    expect(roundToStep(81.3, 2.5)).toBe(82.5);
    expect(formatWeight(80, 'kg')).toBe('80 kg');
  });

  it('ước tính 1RM theo Epley, Brzycki, Lombardi và tính ngược mức tạ', () => {
    expect(estimate1RM(100, 1, 'epley')).toBe(100);
    expect(estimate1RM(100, 5, 'epley')).toBeCloseTo(116.7, 1);
    expect(estimate1RM(100, 5, 'brzycki')).toBeCloseTo(112.5, 1);
    expect(estimate1RM(0, 5)).toBe(0);
    expect(estimateWeightForReps(120, 6)).toBe(100);
  });

  it('tra cứu %1RM theo RPE chuẩn xác', () => {
    expect(getPercent1RMByRpe(1, 10)).toBe(1.0);
    expect(getPercent1RMByRpe(5, 8)).toBeCloseTo(0.811, 3);
    expect(estimate1RMWithRpe(100, 5, 8)).toBeCloseTo(123.3, 1);
  });

  it('định dạng thời lượng MM:SS đúng chuẩn', () => {
    expect(formatDurationSeconds(90)).toBe('01:30');
    expect(formatDurationSeconds(-5)).toBe('00:00');
  });
});
