import { describe, expect, it } from 'vitest';
import { MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import { ALL_EXERCISES, EXERCISE_BY_ID, searchExercises } from '@/data/exercises';
import { EXERCISE_VISUAL_MAP } from '@/data/exercises/exerciseVisualMap';
import { ExerciseSchema, formatBilingualExerciseName } from '@/domain/schemas';

describe('Kiểm thử toàn vẹn danh mục bài tập cốt lõi (exerciseCatalogIntegrity)', () => {
  it('có tối thiểu 45 bài tập cốt lõi và không có mã ID trùng lặp', () => {
    expect(ALL_EXERCISES.length).toBeGreaterThanOrEqual(45);
    expect(EXERCISE_BY_ID.size).toBe(ALL_EXERCISES.length);
  });

  it('có đầy đủ 14 nhóm cơ trong MUSCLE_METADATA', () => {
    expect(Object.keys(MUSCLE_METADATA)).toHaveLength(14);
  });

  it('tất cả bài tập đều vượt qua ExerciseSchema, có >= 3 formCuesVi, tên song ngữ và SVG hợp lệ', () => {
    for (const exercise of ALL_EXERCISES) {
      const parsed = ExerciseSchema.safeParse(exercise);
      expect(parsed.success, `Bài tập "${exercise.id}" lỗi schema`).toBe(true);

      expect(exercise.nameVi.trim().length).toBeGreaterThan(2);
      expect(exercise.nameEn.trim().length).toBeGreaterThan(2);
      expect(formatBilingualExerciseName(exercise)).toBe(`${exercise.nameVi} (${exercise.nameEn})`);

      expect(
        exercise.formCuesVi.length,
        `Bài tập "${exercise.id}" phải có ít nhất 3 chỉ dẫn kỹ thuật`
      ).toBeGreaterThanOrEqual(3);

      expect(
        exercise.commonMistakesVi.length,
        `Bài tập "${exercise.id}" phải có ít nhất 2 lỗi thường gặp`
      ).toBeGreaterThanOrEqual(2);

      for (const muscle of [...exercise.primaryMuscles, ...exercise.secondaryMuscles]) {
        expect(
          MUSCLE_METADATA[muscle],
          `Nhóm cơ "${muscle}" ở bài "${exercise.id}" phải tồn tại trong MUSCLE_METADATA`
        ).toBeDefined();
      }

      const visual = EXERCISE_VISUAL_MAP[exercise.svgVisualId];
      expect(
        visual,
        `Mã SVG "${exercise.svgVisualId}" ở bài "${exercise.id}" chưa được khai báo`
      ).toBeDefined();
    }
  });

  it('hỗ trợ tìm kiếm bài tập theo cả tiếng Việt và tiếng Anh', () => {
    const byVi = searchExercises('Đẩy ngực');
    expect(byVi.length).toBeGreaterThanOrEqual(4);

    const byEn = searchExercises('Romanian Deadlift');
    expect(byEn.some((ex) => ex.id === 'romanian_deadlift')).toBe(true);
  });
});
