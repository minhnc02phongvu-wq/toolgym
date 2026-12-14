import { z } from 'zod';
import { EquipmentIdSchema, IsoDateStringSchema, WeightUnitSchema } from './common.types';

/**
 * Môi trường tập luyện giúp gợi ý nhanh bộ thiết bị mặc định.
 */
export const GymEnvironmentTypeSchema = z.enum([
  'commercial_gym',
  'home_gym',
  'minimal_dumbbell',
  'bodyweight_only',
]);
export type GymEnvironmentType = z.infer<typeof GymEnvironmentTypeSchema>;

/**
 * Mã định danh của 4 bộ thiết bị mẫu (Preset) chuẩn trong Tool Gym.
 */
export const EquipmentPresetIdSchema = z.enum([
  'full-gym',
  'home-barbell',
  'dumbbell-only',
  'bodyweight-only',
]);
export type EquipmentPresetId = z.infer<typeof EquipmentPresetIdSchema>;

/**
 * Dải tạ đơn chuẩn mặc định (kg).
 */
export const DEFAULT_DUMBBELL_WEIGHTS_KG: readonly number[] = [
  2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40,
];

/**
 * Cấu hình thiết bị hiện có của người dùng để lọc bài tập, làm tròn tạ và thay thế bài tự động.
 */
export const EquipmentProfileSchema = z.object({
  id: z.string().trim().min(1, 'Mã cấu hình thiết bị không được để trống.').default('full-gym'),
  nameVi: z
    .string()
    .trim()
    .min(1, 'Tên bộ dụng cụ không được để trống.')
    .max(80, 'Tên bộ dụng cụ tối đa 80 ký tự.')
    .default('Phòng gym đầy đủ máy móc'),
  descriptionVi: z.string().trim().max(240).default(''),
  isPreset: z.boolean().default(false),
  presetId: EquipmentPresetIdSchema.nullable().default(null),
  environmentType: GymEnvironmentTypeSchema.default('commercial_gym'),
  availableEquipment: z
    .array(EquipmentIdSchema)
    .min(1, 'Cần chọn ít nhất một thiết bị hoặc trọng lượng cơ thể.'),
  dumbbellWeightsKg: z
    .array(z.number().positive('Mức tạ đơn phải lớn hơn 0 kg.'))
    .default([...DEFAULT_DUMBBELL_WEIGHTS_KG]),
  barbellIncrementKg: z.number().min(0.5).max(10).default(2.5),
  barbellWeightKg: z.number().min(5).max(30).default(20),
  dumbbellStepKg: z.number().min(0.5).max(5).default(2),
  preferredPlateUnit: WeightUnitSchema.default('kg'),
  availablePlatesKg: z.array(z.number().positive()).min(1),
  availablePlatesLb: z.array(z.number().positive()).min(1),
  updatedAt: IsoDateStringSchema,
});

export type EquipmentProfile = z.infer<typeof EquipmentProfileSchema>;
