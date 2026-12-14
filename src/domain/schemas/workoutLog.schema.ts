import { z } from 'zod';
import { IsoDateStringSchema, WeightUnitSchema } from './common.types';

/**
 * Phân loại hiệp tập (khởi động, hiệp chính, drop set, thất bại cơ).
 */
export const SetTypeSchema = z.enum(['warmup', 'working', 'drop', 'failure']);
export type SetType = z.infer<typeof SetTypeSchema>;

/**
 * Một hiệp tập thực tế đã thực hiện.
 */
export const LoggedSetSchema = z.object({
  id: z.string().min(2),
  setNumber: z.number().int().min(1),
  setType: SetTypeSchema.default('working'),
  weight: z.number().min(0, 'Mức tạ không được âm.').max(2000),
  unit: WeightUnitSchema.default('kg'),
  reps: z.number().int().min(0, 'Số lần lặp không được âm.').max(500),
  rpe: z.number().min(5).max(10).nullable().default(null),
  isCompleted: z.boolean().default(true),
  completedAt: IsoDateStringSchema.nullable().default(null),
  estimated1RM: z.number().min(0).max(5000).optional(),
  isPR: z.boolean().optional(),
});
export type LoggedSet = z.infer<typeof LoggedSetSchema>;

/**
 * Tóm tắt kỷ lục cá nhân (PR) mới đạt được trong buổi tập.
 */
export const PersonalRecordSummarySchema = z.object({
  exerciseId: z.string().min(2),
  exerciseNameVi: z.string().min(1),
  previousBest1RMKg: z.number().min(0).max(5000),
  newBest1RMKg: z.number().min(0).max(5000),
  achievedWeightKg: z.number().min(0).max(2000),
  achievedReps: z.number().int().min(1).max(500),
});
export type PersonalRecordSummary = z.infer<typeof PersonalRecordSummarySchema>;

/**
 * Nhóm hiệp của một bài tập trong buổi tập.
 */
export const LoggedExerciseEntrySchema = z.object({
  id: z.string().min(2),
  exerciseId: z.string().min(2),
  order: z.number().int().min(1),
  sets: z.array(LoggedSetSchema),
  notesVi: z.string().max(300).default(''),
  restSeconds: z.number().int().min(15).max(600).optional(),
  targetRepMin: z.number().int().min(1).max(100).optional(),
  targetRepMax: z.number().int().min(1).max(100).optional(),
  targetRpe: z.number().min(5).max(10).optional(),
});
export type LoggedExerciseEntry = z.infer<typeof LoggedExerciseEntrySchema>;

/**
 * Nhật ký của một buổi tập hoàn chỉnh hoặc đang diễn ra.
 */
export const WorkoutSessionLogSchema = z.object({
  id: z.string().min(2, 'Mã buổi tập không được để trống.'),
  planId: z.string().nullable().default(null),
  planDayId: z.string().nullable().default(null),
  titleVi: z.string().min(1, 'Tiêu đề buổi tập không được để trống.'),
  startedAt: IsoDateStringSchema,
  endedAt: IsoDateStringSchema.nullable().default(null),
  durationMinutes: z.number().min(0).max(600).default(0),
  sessionRpe: z.number().min(1).max(10).nullable().default(null),
  status: z.enum(['in_progress', 'completed', 'cancelled']).default('completed'),
  entries: z.array(LoggedExerciseEntrySchema),
  notesVi: z.string().max(600).default(''),
  totalVolumeKg: z.number().min(0).max(1000000).optional(),
  completedSetsCount: z.number().int().min(0).max(1000).optional(),
  personalRecords: z.array(PersonalRecordSummarySchema).optional(),
});

export type WorkoutSessionLog = z.infer<typeof WorkoutSessionLogSchema>;
export type WorkoutLog = WorkoutSessionLog;
