import { formatBilingualExerciseName, type Exercise, type MuscleGroupId } from '@/domain/schemas';
import { CORE_AND_ACCESSORY_EXERCISES } from './coreAndAccessory';
import { LEG_EXERCISES } from './legExercises';
import { PULL_EXERCISES } from './pullExercises';
import { PUSH_EXERCISES } from './pushExercises';

/**
 * Danh sách hợp nhất toàn bộ 48 bài tập cốt lõi trong Tool Gym.
 */
export const ALL_EXERCISES: readonly Exercise[] = [
  ...PUSH_EXERCISES,
  ...PULL_EXERCISES,
  ...LEG_EXERCISES,
  ...CORE_AND_ACCESSORY_EXERCISES,
];

/**
 * Tra cứu nhanh bài tập theo mã ID.
 */
export const EXERCISE_BY_ID: ReadonlyMap<string, Exercise> = new Map(
  ALL_EXERCISES.map((exercise) => [exercise.id, exercise])
);

/**
 * Lấy thông tin bài tập theo ID (trả về undefined nếu không tồn tại).
 */
export function getExerciseById(id: string): Exercise | undefined {
  return EXERCISE_BY_ID.get(id);
}

/**
 * Tìm kiếm bài tập theo từ khóa tiếng Việt hoặc tiếng Anh (không phân biệt hoa thường).
 */
export function searchExercises(query: string): Exercise[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [...ALL_EXERCISES];
  }
  return ALL_EXERCISES.filter((exercise) => {
    const bilingual = formatBilingualExerciseName(exercise).toLowerCase();
    return (
      bilingual.includes(normalized) ||
      exercise.id.toLowerCase().includes(normalized) ||
      exercise.swapGroupId.toLowerCase().includes(normalized)
    );
  });
}

/**
 * Lọc bài tập theo nhóm cơ chính.
 */
export function getExercisesByPrimaryMuscle(muscleId: MuscleGroupId): Exercise[] {
  return ALL_EXERCISES.filter((exercise) => exercise.primaryMuscles.includes(muscleId));
}
