import type { Exercise, WeightUnit, WorkoutDayPlan } from '@/domain/schemas';
import { convertWeight, formatWeight } from '@/domain/utils/unitConversion';

/**
 * Chống CSV Formula Injection: thêm dấu nháy đơn phía trước nếu ô bắt đầu bằng ký tự công thức.
 */
export function sanitizeCsvCell(value: string): string {
  const str = String(value ?? '');
  const formulaPrefix = /^[=+\-@\t\r]/;
  const safe = formulaPrefix.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Xuất giáo án một buổi tập sang định dạng Markdown.
 */
export function formatWorkoutDayToMarkdown(
  day: WorkoutDayPlan,
  planNameVi: string,
  catalogMap: ReadonlyMap<string, Exercise>,
  unit: WeightUnit = 'kg'
): string {
  const lines: string[] = [
    `# ${planNameVi} — ${day.dayLabelVi}`,
    '',
    `- **Trọng tâm:** ${day.focusVi || 'Toàn diện'}`,
    `- **Thời lượng ước tính:** ~${day.estimatedMinutes} phút`,
    `- **Số bài tập:** ${day.exercises.length} bài`,
    '',
    '| # | Bài tập | Hiệp × Rep | Mức tạ | RPE | Nghỉ |',
    '| :---: | :--- | :---: | :---: | :---: | :---: |',
  ];

  for (const item of day.exercises) {
    const ex = catalogMap.get(item.exerciseId);
    const name = ex ? `${ex.nameVi} (${ex.nameEn})` : item.exerciseId;
    const reps = `${item.targetRepMin}–${item.targetRepMax}`;
    const weightVal =
      typeof item.recommendedWeightKg === 'number' && item.recommendedWeightKg > 0
        ? formatWeight(convertWeight(item.recommendedWeightKg, 'kg', unit), unit)
        : 'Bodyweight';
    const rpe = item.targetRpe ? `${item.targetRpe}` : '—';
    const rest = `${item.restSeconds}s`;

    lines.push(
      `| ${item.order} | ${name} | ${item.targetSets} × ${reps} | ${weightVal} | ${rpe} | ${rest} |`
    );
  }

  lines.push('', '> Xuất từ ứng dụng **Tool Gym** (100% Offline-First).');
  return lines.join('\n');
}

/**
 * Xuất giáo án một buổi tập sang định dạng CSV (có UTF-8 BOM cho Excel & Google Sheets).
 */
export function formatWorkoutDayToCsv(
  day: WorkoutDayPlan,
  planNameVi: string,
  catalogMap: ReadonlyMap<string, Exercise>,
  unit: WeightUnit = 'kg'
): string {
  const header = [
    'Giáo án',
    'Buổi tập',
    'Thứ tự',
    'Bài tập',
    'Số hiệp',
    'Số rep mục tiêu',
    `Mức tạ (${unit})`,
    'RPE',
    'Nghỉ (giây)',
    'Ghi chú',
  ].map(sanitizeCsvCell);

  const rows: string[] = [header.join(',')];

  for (const item of day.exercises) {
    const ex = catalogMap.get(item.exerciseId);
    const name = ex ? `${ex.nameVi} (${ex.nameEn})` : item.exerciseId;
    const weightVal =
      typeof item.recommendedWeightKg === 'number' && item.recommendedWeightKg > 0
        ? String(Math.round(convertWeight(item.recommendedWeightKg, 'kg', unit) * 10) / 10)
        : '0';

    const row = [
      planNameVi,
      day.dayLabelVi,
      String(item.order),
      name,
      String(item.targetSets),
      `${item.targetRepMin}-${item.targetRepMax}`,
      weightVal,
      item.targetRpe ? String(item.targetRpe) : '',
      String(item.restSeconds),
      item.notesVi || '',
    ].map(sanitizeCsvCell);

    rows.push(row.join(','));
  }

  return `\uFEFF${rows.join('\n')}`;
}
