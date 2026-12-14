import { z } from 'zod';
import {
  DifficultyLevelSchema,
  GenderSchema,
  IsoDateStringSchema,
  ThemeModeSchema,
  TrainingGoalSchema,
  WeightUnitSchema,
} from './common.types';

/**
 * Kiểu âm báo khi kết thúc thời gian nghỉ giữa hiệp.
 */
export const AudioToneSchema = z.enum(['beep_single', 'beep_triple', 'chime']);
export type AudioTone = z.infer<typeof AudioToneSchema>;

/**
 * Tùy chọn âm thanh cho bộ đếm thời gian nghỉ thông minh.
 */
export const AudioSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  tone: AudioToneSchema.default('beep_triple'),
  volume: z.number().min(0).max(1).default(0.7),
  countdownTickEnabled: z.boolean().default(true),
});
export type AudioSettings = z.infer<typeof AudioSettingsSchema>;

/**
 * Giá trị mặc định cho cấu hình âm thanh bộ đếm nghỉ.
 */
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  enabled: true,
  tone: 'beep_triple',
  volume: 0.7,
  countdownTickEnabled: true,
};

/**
 * Tùy chọn giao diện và trải nghiệm trong phòng tập.
 */
export const UserPreferencesSchema = z.object({
  theme: ThemeModeSchema.default('dark'),
  gymFloorMode: z.boolean().default(false),
  defaultRestSeconds: z.number().int().min(15).max(600).default(90),
  soundAlertsEnabled: z.boolean().default(true),
  autoStartRestTimer: z.boolean().default(true),
});
export type UserPreferences = z.infer<typeof UserPreferencesSchema>;

/**
 * Hồ sơ người tập lưu cục bộ trên trình duyệt.
 */
export const UserProfileSchema = z.object({
  id: z.string().min(1, 'Mã hồ sơ không được để trống.'),
  displayName: z
    .string()
    .trim()
    .min(1, 'Tên hiển thị không được để trống.')
    .max(60, 'Tên hiển thị tối đa 60 ký tự.'),
  gender: GenderSchema.default('male'),
  bodyWeightKg: z.number().min(25, 'Cân nặng tối thiểu 25 kg.').max(300, 'Cân nặng tối đa 300 kg.'),
  heightCm: z.number().min(100, 'Chiều cao tối thiểu 100 cm.').max(250, 'Chiều cao tối đa 250 cm.'),
  preferredUnit: WeightUnitSchema.default('kg'),
  goal: TrainingGoalSchema.default('hypertrophy'),
  experienceLevel: DifficultyLevelSchema.default('intermediate'),
  weeklyTargetSessions: z.number().int().min(1).max(7).default(4),
  defaultSessionMinutes: z.number().int().min(15).max(180).default(60),
  activeEquipmentProfileId: z
    .string()
    .trim()
    .min(1, 'Mã bộ dụng cụ đang dùng không được để trống.')
    .default('full-gym'),
  activeSplitId: z
    .string()
    .trim()
    .min(1, 'Mã lịch chia nhóm cơ đang dùng không được để trống.')
    .default('upper-lower-4'),
  estimated1RMs: z
    .record(z.string().trim().min(1), z.number().min(0).max(2000))
    .default({}),
  preferences: UserPreferencesSchema.default({}),
  audioSettings: AudioSettingsSchema.default({}),
  createdAt: IsoDateStringSchema,
  updatedAt: IsoDateStringSchema,
});

export type UserProfile = z.infer<typeof UserProfileSchema>;

/**
 * Phân loại mức độ sẵn sàng tập luyện đầu ngày.
 */
export const ReadinessStatusSchema = z.enum([
  'peak',
  'normal',
  'moderate_fatigue',
  'high_fatigue',
]);
export type ReadinessStatus = z.infer<typeof ReadinessStatusSchema>;

/**
 * Dữ liệu đầu vào đánh giá mức độ sẵn sàng & mệt mỏi đầu ngày của người tập.
 */
export const ReadinessInputSchema = z.object({
  sleepHours: z.number().min(0).max(24).optional(),
  sleepQuality: z.number().int().min(1).max(5).default(4),
  sorenessLevel: z.number().int().min(1).max(5).default(2),
  energyLevel: z.number().int().min(1).max(5).default(4),
  stressLevel: z.number().int().min(1).max(5).default(2),
});
export type ReadinessInput = z.infer<typeof ReadinessInputSchema>;

/**
 * Giá trị mặc định an toàn cho biểu mẫu kiểm tra sẵn sàng đầu ngày.
 */
export const DEFAULT_READINESS_INPUT: ReadinessInput = {
  sleepHours: 7.5,
  sleepQuality: 4,
  sorenessLevel: 2,
  energyLevel: 4,
  stressLevel: 2,
};

/**
 * Trạng thái sẵn sàng đã áp dụng cho buổi tập trong ngày hôm nay (lưu cục bộ, không ghi đè giáo án gốc).
 */
export const TodayReadinessStateSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày áp dụng phải có dạng YYYY-MM-DD.'),
  planId: z.string().min(1),
  dayId: z.string().min(1),
  input: ReadinessInputSchema,
  readinessScore: z.number().min(0).max(100),
  status: ReadinessStatusSchema,
  appliedAt: IsoDateStringSchema,
});
export type TodayReadinessState = z.infer<typeof TodayReadinessStateSchema>;
