import { z } from 'zod';
import {
  AnimationTypeSchema,
  BodyRegionSchema,
  DifficultyLevelSchema,
  EquipmentIdSchema,
  JointStressTagSchema,
  MechanicTypeSchema,
  MovementPatternSchema,
  MuscleGroupIdSchema,
} from './common.types';

/**
 * Thông số đòn tạ cho các bài dùng thanh đòn (Barbell/EZ-Bar/Smith) phục vụ tính bánh tạ.
 */
export const BarbellSpecSchema = z.object({
  usesBarbell: z.boolean(),
  standardBarWeightKg: z.number().min(0).max(50),
  standardBarWeightLb: z.number().min(0).max(110),
  barType: z.enum(['olympic_20kg', 'womens_15kg', 'ez_bar_10kg', 'smith_bar', 'none']),
});
export type BarbellSpec = z.infer<typeof BarbellSpecSchema>;

/**
 * Schema đầy đủ của một bài tập chuẩn trong thư viện Tool Gym.
 */
export const ExerciseSchema = z.object({
  id: z.string().min(2, 'Mã bài tập không được để trống.'),
  nameVi: z.string().min(2, 'Tên bài tập tiếng Việt không được để trống.'),
  nameEn: z.string().min(2, 'Tên bài tập tiếng Anh không được để trống.'),
  movementPattern: MovementPatternSchema,
  mechanic: MechanicTypeSchema,
  primaryMuscles: z
    .array(MuscleGroupIdSchema)
    .min(1, 'Bài tập phải có ít nhất một nhóm cơ chính.'),
  secondaryMuscles: z.array(MuscleGroupIdSchema),
  requiredEquipment: z
    .array(EquipmentIdSchema)
    .min(1, 'Bài tập phải khai báo ít nhất một loại thiết bị hoặc trọng lượng cơ thể.'),
  contraindicatedRegions: z.array(BodyRegionSchema),
  jointStressTags: z.array(JointStressTagSchema),
  difficulty: DifficultyLevelSchema,
  isUnilateral: z.boolean(),
  barbellSpec: BarbellSpecSchema,
  swapGroupId: z.string().min(2, 'Mã nhóm thay thế bài tập không được để trống.'),
  formCuesVi: z
    .array(z.string().min(5))
    .min(3, 'Mỗi bài tập bắt buộc có tối thiểu 3 chỉ dẫn kỹ thuật tiếng Việt.'),
  commonMistakesVi: z
    .array(z.string().min(5))
    .min(2, 'Mỗi bài tập cần nêu ít nhất 2 lỗi thường gặp bằng tiếng Việt.'),
  breathingCueVi: z.string().min(5, 'Hướng dẫn nhịp thở tiếng Việt không được để trống.'),
  svgVisualId: z.string().min(2, 'Mã hình minh họa SVG không được để trống.'),
  animationType: AnimationTypeSchema,
});

export type Exercise = z.infer<typeof ExerciseSchema>;

/**
 * Định dạng hiển thị tên bài tập song ngữ chuẩn: "Tên Việt (English Name)".
 */
export function formatBilingualExerciseName(exercise: Pick<Exercise, 'nameVi' | 'nameEn'>): string {
  return `${exercise.nameVi} (${exercise.nameEn})`;
}
