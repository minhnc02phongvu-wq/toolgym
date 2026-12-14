import { z } from 'zod';

/**
 * Đơn vị khối lượng chuẩn dùng trong toàn bộ ứng dụng.
 */
export const WeightUnitSchema = z.enum(['kg', 'lb']);
export type WeightUnit = z.infer<typeof WeightUnitSchema>;

/**
 * Chế độ giao diện sáng / tối.
 */
export const ThemeModeSchema = z.enum(['dark', 'light']);
export type ThemeMode = z.infer<typeof ThemeModeSchema>;

/**
 * 14 nhóm cơ chính được quản lý đồng nhất giữa danh mục bài tập và bản đồ phục hồi.
 */
export const MuscleGroupIdSchema = z.enum([
  'chest',
  'lats',
  'upper_back',
  'lower_back',
  'front_delts',
  'side_delts',
  'rear_delts',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
]);
export type MuscleGroupId = z.infer<typeof MuscleGroupIdSchema>;

/**
 * Danh sách các thiết bị tập luyện chuẩn tại phòng gym hoặc tại nhà.
 */
export const EquipmentIdSchema = z.enum([
  'barbell',
  'dumbbell',
  'kettlebell',
  'cable',
  'machine',
  'smith_machine',
  'pull_up_bar',
  'dip_bars',
  'bench',
  'incline_bench',
  'squat_rack',
  'ez_bar',
  'resistance_band',
  'ab_wheel',
  'bodyweight',
]);
export type EquipmentId = z.infer<typeof EquipmentIdSchema>;

/**
 * Mẫu chuyển động sinh cơ học của bài tập.
 */
export const MovementPatternSchema = z.enum([
  'horizontal_push',
  'vertical_push',
  'horizontal_pull',
  'vertical_pull',
  'squat',
  'hinge',
  'lunge',
  'carry',
  'isolation_push',
  'isolation_pull',
  'isolation_legs',
  'core_anti_extension',
  'core_flexion',
  'core_rotation',
]);
export type MovementPattern = z.infer<typeof MovementPatternSchema>;

/**
 * Phân loại bài tập đa khớp (compound) hoặc đơn khớp (isolation).
 */
export const MechanicTypeSchema = z.enum(['compound', 'isolation']);
export type MechanicType = z.infer<typeof MechanicTypeSchema>;

/**
 * Mức độ kỹ thuật yêu cầu của bài tập hoặc trình độ người tập.
 */
export const DifficultyLevelSchema = z.enum(['beginner', 'intermediate', 'advanced']);
export type DifficultyLevel = z.infer<typeof DifficultyLevelSchema>;

/**
 * Vùng cơ thể / khớp dùng để khai báo chấn thương và lọc bài tập chống chỉ định.
 */
export const BodyRegionSchema = z.enum([
  'shoulder',
  'elbow',
  'wrist',
  'lower_back',
  'neck',
  'hip',
  'knee',
  'ankle',
]);
export type BodyRegion = z.infer<typeof BodyRegionSchema>;

/**
 * Nhãn tải trọng khớp đặc thù để cảnh báo an toàn khi có tiền sử đau khớp.
 */
export const JointStressTagSchema = z.enum([
  'shoulder_impingement',
  'elbow_tendon',
  'wrist_extension',
  'lumbar_shear',
  'lumbar_flexion',
  'knee_shear',
  'hip_flexion',
  'cervical_load',
]);
export type JointStressTag = z.infer<typeof JointStressTagSchema>;

/**
 * Kiểu chuyển động minh họa SVG cho bài tập.
 */
export const AnimationTypeSchema = z.enum([
  'press',
  'row',
  'pulldown',
  'squat',
  'hinge',
  'lunge',
  'curl',
  'extension',
  'fly',
  'raise',
  'calf',
  'core_hold',
  'core_dynamic',
  'carry',
]);
export type AnimationType = z.infer<typeof AnimationTypeSchema>;

/**
 * Mục tiêu tập luyện chính của người dùng.
 */
export const TrainingGoalSchema = z.enum([
  'hypertrophy',
  'strength',
  'fat_loss',
  'general_fitness',
]);
export type TrainingGoal = z.infer<typeof TrainingGoalSchema>;

/**
 * Giới tính dùng cho tham chiếu tỷ lệ cơ bản và ước tính tiêu chuẩn sức mạnh.
 */
export const GenderSchema = z.enum(['male', 'female', 'other']);
export type Gender = z.infer<typeof GenderSchema>;

/**
 * Chuỗi ngày chuẩn YYYY-MM-DD hoặc ISO 8601.
 */
export const IsoDateStringSchema = z
  .string()
  .min(10, 'Chuỗi ngày phải theo định dạng chuẩn ISO.')
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: 'Ngày giờ không hợp lệ theo chuẩn ISO 8601.',
  });
export type IsoDateString = z.infer<typeof IsoDateStringSchema>;

/**
 * Trạng thái đồng bộ và phân trang dùng chung cho UI.
 */
export type NavTabId =
  | 'overview'
  | 'workout-log'
  | 'workout-plan'
  | 'exercise-library'
  | 'analytics'
  | 'settings';
