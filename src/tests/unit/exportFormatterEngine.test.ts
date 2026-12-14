import { describe, expect, it } from 'vitest';
import { EXERCISE_BY_ID } from '@/data/exercises';
import {
  formatWorkoutDayToCsv,
  formatWorkoutDayToMarkdown,
  sanitizeCsvCell,
} from '@/domain/engines/exportFormatterEngine';
import type { WorkoutDayPlan } from '@/domain/schemas';

const SAMPLE_DAY: WorkoutDayPlan = {
  id: 'day_1',
  dayLabelVi: 'Buổi 1: Đẩy (Push)',
  focusVi: 'Ngực, Vai, Tay sau',
  weekdayIndex: 1,
  estimatedMinutes: 55,
  exercises: [
    {
      id: 'pe_1',
      exerciseId: 'barbell_bench_press',
      order: 1,
      targetSets: 4,
      targetRepMin: 8,
      targetRepMax: 10,
      targetRpe: 8,
      restSeconds: 150,
      supersetGroupId: null,
      notesVi: '=SUM(A1:A2)',
      recommendedWeightKg: 80,
    },
  ],
};

describe('Kiểm thử xuất & in giáo án nhanh (exportFormatterEngine)', () => {
  it('xuất giáo án sang Markdown đầy đủ thông tin tiếng Việt', () => {
    const md = formatWorkoutDayToMarkdown(SAMPLE_DAY, 'Giáo án Push Pull Legs', EXERCISE_BY_ID, 'kg');
    expect(md).toContain('# Giáo án Push Pull Legs — Buổi 1: Đẩy (Push)');
    expect(md).toContain('80 kg');
    expect(md).toContain('4 × 8–10');
  });

  it('xuất CSV có UTF-8 BOM và chống CSV Formula Injection', () => {
    const csv = formatWorkoutDayToCsv(SAMPLE_DAY, 'Giáo án Push Pull Legs', EXERCISE_BY_ID, 'kg');
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+cmd')).toBe("'+cmd");
    expect(sanitizeCsvCell('-10')).toBe("'-10");
    expect(sanitizeCsvCell('@evil')).toBe("'@evil");
  });
});
