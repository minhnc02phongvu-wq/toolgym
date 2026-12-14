import { describe, expect, it } from 'vitest';
import { calculatePlateDistribution } from '@/domain/engines/plateMathEngine';

describe('Kiểm thử bộ tính toán lắp bánh tạ đối xứng (plateMathEngine)', () => {
  it('chia chính xác 100 kg với đòn 20 kg (bộ bánh chuẩn có 25 kg -> mỗi bên 25+15 kg)', () => {
    const result = calculatePlateDistribution(100, 20);

    expect(result.status).toBe('exact');
    expect(result.isExact).toBe(true);
    expect(result.achievedWeight).toBe(100);
    expect(result.remainder).toBe(0);
    expect(result.perSideWeight).toBe(40);
    expect(result.perSidePlates.map((p) => p.weight)).toEqual([25, 15]);
    expect(result.perSidePlates[0]?.colorHex).toBe('#DC2626');
    expect(result.perSidePlates[0]?.diameterRatio).toBe(1);
    expect(result.perSidePlates[0]?.thicknessRatio).toBeGreaterThan(0);
    expect(result.summaryVi).toContain('1×25kg + 1×15kg');
    expect(result.summaryVi).toContain('100 kg');
  });

  it('chia chính xác 100 kg với đòn 20 kg khi phòng tập không có bánh 25 kg -> mỗi bên 20+20 kg', () => {
    const result = calculatePlateDistribution(100, 20, [20, 15, 10, 5, 2.5, 1.25], 'kg');

    expect(result.status).toBe('exact');
    expect(result.isExact).toBe(true);
    expect(result.achievedWeight).toBe(100);
    expect(result.remainder).toBe(0);
    expect(result.perSidePlates.map((p) => p.weight)).toEqual([20, 20]);
    expect(result.groupedPerSide[0]?.count).toBe(2);
    expect(result.summaryVi).toContain('2×20kg');
  });

  it('chia chính xác 70 kg với đòn 20 kg (bộ chuẩn có 25 kg -> mỗi bên 1×25kg; không có 25 kg -> 1×20kg + 1×5kg)', () => {
    const with25 = calculatePlateDistribution(70, 20);
    expect(with25.status).toBe('exact');
    expect(with25.isExact).toBe(true);
    expect(with25.perSidePlates.map((p) => p.weight)).toEqual([25]);
    expect(with25.achievedWeight).toBe(70);
    expect(with25.summaryVi).toBe('Mỗi bên: 1×25kg • Tổng đạt 70 kg');

    const without25 = calculatePlateDistribution(70, 20, [20, 15, 10, 5, 2.5, 1.25], 'kg');
    expect(without25.status).toBe('exact');
    expect(without25.perSidePlates.map((p) => p.weight)).toEqual([20, 5]);
    expect(without25.summaryVi).toBe('Mỗi bên: 1×20kg + 1×5kg • Tổng đạt 70 kg');
  });

  it('xử lý mục tiêu lẻ không chia hết (63 kg -> lắp gần nhất 62.5 kg, isExact: false, remainder: 0.5)', () => {
    const result = calculatePlateDistribution(63, 20);

    expect(result.status).toBe('approximate');
    expect(result.isExact).toBe(false);
    expect(result.achievedWeight).toBe(62.5);
    expect(result.remainder).toBe(0.5);
    expect(result.perSidePlates.map((p) => p.weight)).toEqual([20, 1.25]);
    expect(result.summaryVi).toContain('Mục tiêu 63 kg');
    expect(result.summaryVi).toContain('62.5 kg');
    expect(result.summaryVi).toContain('-0.5 kg');
  });

  it('trả về bar_only và mảng rỗng khi mức tạ mục tiêu bằng đúng trọng lượng thanh đòn', () => {
    const result = calculatePlateDistribution(20, 20);

    expect(result.status).toBe('bar_only');
    expect(result.isExact).toBe(true);
    expect(result.perSidePlates).toEqual([]);
    expect(result.achievedWeight).toBe(20);
    expect(result.remainder).toBe(0);
    expect(result.summaryVi).toContain('Chỉ dùng thanh đòn 20 kg');
  });

  it('trả về below_bar khi mức tạ mục tiêu nhẹ hơn thanh đòn', () => {
    const result = calculatePlateDistribution(15, 20);

    expect(result.status).toBe('below_bar');
    expect(result.isExact).toBe(false);
    expect(result.perSidePlates).toEqual([]);
    expect(result.achievedWeight).toBe(20);
    expect(result.remainder).toBe(-5);
    expect(result.summaryVi).toContain('nhẹ hơn thanh đòn');
  });

  it('trả về invalid khi mức tạ mục tiêu <= 0 hoặc không hợp lệ', () => {
    const zeroResult = calculatePlateDistribution(0, 20);
    expect(zeroResult.status).toBe('invalid');
    expect(zeroResult.isExact).toBe(false);
    expect(zeroResult.perSidePlates).toEqual([]);

    const negativeResult = calculatePlateDistribution(-10, 20);
    expect(negativeResult.status).toBe('invalid');

    const nanResult = calculatePlateDistribution(Number.NaN, 20);
    expect(nanResult.status).toBe('invalid');
  });

  it('hỗ trợ tính toán chính xác và xấp xỉ theo đơn vị pound (lb)', () => {
    const exactLb = calculatePlateDistribution(225, 45, undefined, 'lb');
    expect(exactLb.status).toBe('exact');
    expect(exactLb.isExact).toBe(true);
    expect(exactLb.unit).toBe('lb');
    expect(exactLb.achievedWeight).toBe(225);
    expect(exactLb.perSidePlates.map((p) => p.weight)).toEqual([45, 45]);
    expect(exactLb.summaryVi).toContain('2×45lb');

    const approxLb = calculatePlateDistribution(138, 45, undefined, 'lb');
    expect(approxLb.status).toBe('approximate');
    expect(approxLb.isExact).toBe(false);
    expect(approxLb.achievedWeight).toBe(135);
    expect(approxLb.remainder).toBe(3);
  });
});
