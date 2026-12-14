import { z } from 'zod';
import {
  IsoDateStringSchema,
  MovementPatternSchema,
  MuscleGroupIdSchema,
  TrainingGoalSchema,
} from './common.types';

/**
 * Kiểu chia lịch tập phổ biến.
 */
export const SplitTypeSchema = z.enum([
  'full_body',
  'upper_lower',
  'push_pull_legs',
  'custom',
]);
export type SplitType = z.infer<typeof SplitTypeSchema>;

/**
 * Mã định danh của 5 mẫu lịch chia nhóm cơ phổ biến (Preset).
 */
export const SplitPresetIdSchema = z.enum([
  'full-body-3',
  'upper-lower-4',
  'ppl-3',
  'ppl-6',
  'bro-split-5',
]);
export type SplitPresetId = z.infer<typeof SplitPresetIdSchema>;

/**
 * Cấu hình từng buổi tập trong lịch chia nhóm cơ tuần (Workout Split).
 */
export const SplitDayConfigSchema = z.object({
  dayIndex: z.number().int().min(0).max(6),
  labelVi: z
    .string()
    .trim()
    .min(1, 'Tên buổi tập không được để trống.')
    .max(80, 'Tên buổi tập tối đa 80 ký tự.'),
  targetMuscles: z
    .array(MuscleGroupIdSchema)
    .min(1, 'Mỗi buổi tập cần chọn ít nhất 1 nhóm cơ mục tiêu.'),
  targetPatterns: z.array(MovementPatternSchema).default([]),
  maxExercises: z
    .number()
    .int()
    .min(2, 'Số bài tập tối đa mỗi buổi tối thiểu là 2.')
    .max(10, 'Số bài tập tối đa mỗi buổi không vượt quá 10.')
    .default(6),
});
export type SplitDayConfig = z.infer<typeof SplitDayConfigSchema>;

/**
 * Lịch chia nhóm cơ tuần (Preset hoặc tùy chỉnh bởi người dùng).
 */
export const WorkoutSplitSchema = z.object({
  id: z.string().trim().min(1, 'Mã lịch chia nhóm cơ không được để trống.'),
  nameVi: z
    .string()
    .trim()
    .min(1, 'Tên lịch chia nhóm cơ không được để trống.')
    .max(80, 'Tên lịch chia nhóm cơ tối đa 80 ký tự.'),
  descriptionVi: z.string().trim().max(300).default(''),
  isPreset: z.boolean().default(false),
  presetId: SplitPresetIdSchema.nullable().default(null),
  days: z
    .array(SplitDayConfigSchema)
    .min(2, 'Lịch chia nhóm cơ cần tối thiểu 2 buổi tập mỗi tuần.')
    .max(7, 'Lịch chia nhóm cơ tối đa 7 buổi tập mỗi tuần.'),
  updatedAt: IsoDateStringSchema,
});
export type WorkoutSplit = z.infer<typeof WorkoutSplitSchema>;

/**
 * Một bài tập được lên lịch trong ngày tập của giáo án.
 */
export const PlannedExerciseSchema = z.object({
  id: z.string().min(2),
  exerciseId: z.string().min(2),
  order: z.number().int().min(1),
  targetSets: z.number().int().min(1).max(20),
  targetRepMin: z.number().int().min(1).max(100),
  targetRepMax: z.number().int().min(1).max(100),
  targetRpe: z.number().min(5).max(10).optional(),
  restSeconds: z.number().int().min(15).max(600).default(90),
  supersetGroupId: z.string().nullable().default(null),
  notesVi: z.string().max(240).default(''),
  swappedFromExerciseId: z.string().min(2).optional(),
  recommendedWeightKg: z.number().min(0).max(2000).optional(),
  safetyStatus: z.enum(['safe', 'caution']).optional(),
  cautionWarningsVi: z.array(z.string()).optional(),
  rationaleVi: z.string().max(400).optional(),
});
export type PlannedExercise = z.infer<typeof PlannedExerciseSchema>;

/**
 * Một ngày tập trong giáo án tuần.
 */
export const WorkoutDayPlanSchema = z.object({
  id: z.string().min(2),
  dayLabelVi: z.string().min(1, 'Tên ngày tập không được để trống.'),
  focusVi: z.string().max(120).default(''),
  weekdayIndex: z.number().int().min(0).max(6).nullable().default(null),
  estimatedMinutes: z.number().int().min(10).max(240).default(60),
  targetMuscles: z.array(MuscleGroupIdSchema).optional(),
  totalSets: z.number().int().min(0).optional(),
  dayWarningsVi: z.array(z.string()).optional(),
  exercises: z.array(PlannedExerciseSchema),
});
export type WorkoutDayPlan = z.infer<typeof WorkoutDayPlanSchema>;

/**
 * Giáo án tập luyện đầy đủ.
 */
export const WorkoutPlanSchema = z.object({
  id: z.string().min(2, 'Mã giáo án không được để trống.'),
  nameVi: z.string().min(2, 'Tên giáo án không được để trống.'),
  descriptionVi: z.string().max(500).default(''),
  splitType: SplitTypeSchema.default('upper_lower'),
  splitId: z.string().optional(),
  goal: TrainingGoalSchema.default('hypertrophy'),
  sessionDurationMinutes: z.number().int().min(15).max(180).optional(),
  isActive: z.boolean().default(false),
  days: z.array(WorkoutDayPlanSchema).min(1, 'Giáo án phải có ít nhất 1 ngày tập.'),
  warningsVi: z.array(z.string()).optional(),
  createdAt: IsoDateStringSchema,
  updatedAt: IsoDateStringSchema,
});

export type WorkoutPlan = z.infer<typeof WorkoutPlanSchema>;
