import { z } from 'zod';
import { IsoDateStringSchema, MuscleGroupIdSchema } from './common.types';

/**
 * Trạng thái sẵn sàng tập luyện của một nhóm cơ tại thời điểm hiện tại.
 */
export const MuscleReadinessStatusSchema = z.enum(['ready', 'recovering', 'fatigued']);
export type MuscleReadinessStatus = z.infer<typeof MuscleReadinessStatusSchema>;

/**
 * Trạng thái phục hồi của từng nhóm cơ được tính hoặc lưu trữ.
 */
export const MuscleRecoveryEntrySchema = z.object({
  muscleId: MuscleGroupIdSchema,
  fatigueScore: z.number().min(0).max(100),
  readinessPercent: z.number().min(0).max(100),
  status: MuscleReadinessStatusSchema,
  lastTrainedAt: IsoDateStringSchema.nullable().default(null),
  estimatedFullRecoveryAt: IsoDateStringSchema.nullable().default(null),
});
export type MuscleRecoveryEntry = z.infer<typeof MuscleRecoveryEntrySchema>;

/**
 * Nhật ký check-in sinh học hằng ngày (giấc ngủ, đau nhức DOMS, căng thẳng).
 */
export const DailyCheckInSchema = z.object({
  id: z.string().min(2),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày check-in phải có dạng YYYY-MM-DD.'),
  sleepHours: z.number().min(0).max(24),
  sleepQuality: z.number().int().min(1).max(5),
  energyLevel: z.number().int().min(1).max(5),
  sorenessLevel: z.number().int().min(1).max(5),
  stressLevel: z.number().int().min(1).max(5),
  bodyWeightKg: z.number().min(25).max(300).nullable().default(null),
  notesVi: z.string().max(300).default(''),
  createdAt: IsoDateStringSchema,
});
export type DailyCheckIn = z.infer<typeof DailyCheckInSchema>;

/**
 * Tổng hợp trạng thái phục hồi hiện tại trong cơ sở dữ liệu ứng dụng.
 */
export const RecoverySnapshotSchema = z.object({
  updatedAt: IsoDateStringSchema,
  muscleStates: z.record(MuscleGroupIdSchema, MuscleRecoveryEntrySchema).optional().default({}),
  checkIns: z.array(DailyCheckInSchema).default([]),
});
export type RecoverySnapshot = z.infer<typeof RecoverySnapshotSchema>;
