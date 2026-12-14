import { z } from 'zod';
import { IsoDateStringSchema } from './common.types';
import { EquipmentProfileSchema } from './equipment.schema';
import { InjuryRecordSchema } from './injury.schema';
import { RecoverySnapshotSchema } from './recovery.schema';
import { UserProfileSchema } from './user.schema';
import { WorkoutSessionLogSchema } from './workoutLog.schema';
import { WorkoutPlanSchema, WorkoutSplitSchema } from './workoutPlan.schema';

export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Toàn bộ trạng thái cơ sở dữ liệu cục bộ của ứng dụng Tool Gym.
 */
export const AppDatabaseStateSchema = z.object({
  schemaVersion: z.number().int().min(1),
  userProfile: UserProfileSchema,
  equipmentProfile: EquipmentProfileSchema,
  equipmentProfiles: z.array(EquipmentProfileSchema).default([]),
  injuries: z.array(InjuryRecordSchema),
  customSplits: z.array(WorkoutSplitSchema).default([]),
  workoutPlans: z.array(WorkoutPlanSchema),
  workoutLogs: z.array(WorkoutSessionLogSchema),
  recovery: RecoverySnapshotSchema,
  lastModifiedAt: IsoDateStringSchema,
});
export type AppDatabaseState = z.infer<typeof AppDatabaseStateSchema>;

/**
 * Cấu trúc gói sao lưu JSON xuất/nhập của Tool Gym.
 */
export const BackupEnvelopeSchema = z.object({
  appName: z.literal('Tool Gym'),
  backupFormatVersion: z.literal(1),
  exportedAt: IsoDateStringSchema,
  checksum: z.string().min(8, 'Mã kiểm tra toàn vẹn dữ liệu không hợp lệ.'),
  data: AppDatabaseStateSchema,
});
export type BackupEnvelope = z.infer<typeof BackupEnvelopeSchema>;
