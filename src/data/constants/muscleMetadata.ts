import type { BodyRegion, EquipmentId, MuscleGroupId } from '@/domain/schemas';

/**
 * Thông tin khoa học phục hồi và đối kháng cho từng nhóm cơ.
 */
export interface MuscleMetadataItem {
  id: MuscleGroupId;
  nameVi: string;
  nameEn: string;
  regionCategory: 'upper_push' | 'upper_pull' | 'lower' | 'core';
  standardRecoveryHours: number;
  antagonistMuscles: readonly MuscleGroupId[];
  recommendedWeeklySetsMin: number;
  recommendedWeeklySetsMax: number;
  colorHex: string;
}

/**
 * Metadata đầy đủ cho 14 nhóm cơ chuẩn của Tool Gym.
 */
export const MUSCLE_METADATA: Record<MuscleGroupId, MuscleMetadataItem> = {
  chest: {
    id: 'chest',
    nameVi: 'Cơ ngực',
    nameEn: 'Chest / Pectorals',
    regionCategory: 'upper_push',
    standardRecoveryHours: 48,
    antagonistMuscles: ['lats', 'upper_back', 'rear_delts'],
    recommendedWeeklySetsMin: 10,
    recommendedWeeklySetsMax: 20,
    colorHex: '#EF4444',
  },
  lats: {
    id: 'lats',
    nameVi: 'Cơ xô',
    nameEn: 'Latissimus Dorsi',
    regionCategory: 'upper_pull',
    standardRecoveryHours: 48,
    antagonistMuscles: ['chest', 'front_delts'],
    recommendedWeeklySetsMin: 10,
    recommendedWeeklySetsMax: 20,
    colorHex: '#3B82F6',
  },
  upper_back: {
    id: 'upper_back',
    nameVi: 'Lưng trên & Cầu vai',
    nameEn: 'Upper Back & Traps',
    regionCategory: 'upper_pull',
    standardRecoveryHours: 48,
    antagonistMuscles: ['chest', 'front_delts'],
    recommendedWeeklySetsMin: 8,
    recommendedWeeklySetsMax: 18,
    colorHex: '#2563EB',
  },
  lower_back: {
    id: 'lower_back',
    nameVi: 'Lưng dưới (Dựng sống)',
    nameEn: 'Lower Back / Erectors',
    regionCategory: 'core',
    standardRecoveryHours: 72,
    antagonistMuscles: ['core'],
    recommendedWeeklySetsMin: 4,
    recommendedWeeklySetsMax: 10,
    colorHex: '#6366F1',
  },
  front_delts: {
    id: 'front_delts',
    nameVi: 'Vai trước',
    nameEn: 'Anterior Deltoids',
    regionCategory: 'upper_push',
    standardRecoveryHours: 48,
    antagonistMuscles: ['rear_delts', 'lats'],
    recommendedWeeklySetsMin: 6,
    recommendedWeeklySetsMax: 14,
    colorHex: '#F97316',
  },
  side_delts: {
    id: 'side_delts',
    nameVi: 'Vai giữa',
    nameEn: 'Lateral Deltoids',
    regionCategory: 'upper_push',
    standardRecoveryHours: 36,
    antagonistMuscles: ['lats'],
    recommendedWeeklySetsMin: 10,
    recommendedWeeklySetsMax: 22,
    colorHex: '#F59E0B',
  },
  rear_delts: {
    id: 'rear_delts',
    nameVi: 'Vai sau',
    nameEn: 'Posterior Deltoids',
    regionCategory: 'upper_pull',
    standardRecoveryHours: 36,
    antagonistMuscles: ['front_delts', 'chest'],
    recommendedWeeklySetsMin: 8,
    recommendedWeeklySetsMax: 18,
    colorHex: '#0EA5E9',
  },
  biceps: {
    id: 'biceps',
    nameVi: 'Tay trước',
    nameEn: 'Biceps',
    regionCategory: 'upper_pull',
    standardRecoveryHours: 36,
    antagonistMuscles: ['triceps'],
    recommendedWeeklySetsMin: 8,
    recommendedWeeklySetsMax: 18,
    colorHex: '#06B6D4',
  },
  triceps: {
    id: 'triceps',
    nameVi: 'Tay sau',
    nameEn: 'Triceps',
    regionCategory: 'upper_push',
    standardRecoveryHours: 36,
    antagonistMuscles: ['biceps'],
    recommendedWeeklySetsMin: 8,
    recommendedWeeklySetsMax: 18,
    colorHex: '#FB7185',
  },
  quads: {
    id: 'quads',
    nameVi: 'Đùi trước',
    nameEn: 'Quadriceps',
    regionCategory: 'lower',
    standardRecoveryHours: 72,
    antagonistMuscles: ['hamstrings', 'glutes'],
    recommendedWeeklySetsMin: 10,
    recommendedWeeklySetsMax: 20,
    colorHex: '#22C55E',
  },
  hamstrings: {
    id: 'hamstrings',
    nameVi: 'Đùi sau',
    nameEn: 'Hamstrings',
    regionCategory: 'lower',
    standardRecoveryHours: 72,
    antagonistMuscles: ['quads'],
    recommendedWeeklySetsMin: 8,
    recommendedWeeklySetsMax: 16,
    colorHex: '#10B981',
  },
  glutes: {
    id: 'glutes',
    nameVi: 'Cơ mông',
    nameEn: 'Glutes',
    regionCategory: 'lower',
    standardRecoveryHours: 60,
    antagonistMuscles: ['quads'],
    recommendedWeeklySetsMin: 8,
    recommendedWeeklySetsMax: 18,
    colorHex: '#14B8A6',
  },
  calves: {
    id: 'calves',
    nameVi: 'Bắp chân',
    nameEn: 'Calves',
    regionCategory: 'lower',
    standardRecoveryHours: 36,
    antagonistMuscles: [],
    recommendedWeeklySetsMin: 8,
    recommendedWeeklySetsMax: 18,
    colorHex: '#84CC16',
  },
  core: {
    id: 'core',
    nameVi: 'Cơ bụng & Lõi (Core)',
    nameEn: 'Core & Abdominals',
    regionCategory: 'core',
    standardRecoveryHours: 36,
    antagonistMuscles: ['lower_back'],
    recommendedWeeklySetsMin: 6,
    recommendedWeeklySetsMax: 16,
    colorHex: '#A855F7',
  },
};

export const ALL_MUSCLE_IDS = Object.keys(MUSCLE_METADATA) as MuscleGroupId[];

/**
 * Nhãn tiếng Việt cho từng thiết bị tập luyện.
 */
export const EQUIPMENT_LABELS_VI: Record<EquipmentId, string> = {
  barbell: 'Thanh đòn (Barbell)',
  dumbbell: 'Tạ đơn (Dumbbell)',
  kettlebell: 'Tạ ấm (Kettlebell)',
  cable: 'Máy kéo cáp (Cable)',
  machine: 'Máy tập chuyên dụng',
  smith_machine: 'Khung Smith',
  pull_up_bar: 'Xà đơn',
  dip_bars: 'Xà kép',
  bench: 'Ghế phẳng',
  incline_bench: 'Ghế dốc',
  squat_rack: 'Khung gánh tạ (Squat Rack)',
  ez_bar: 'Thanh đòn cong (EZ-Bar)',
  resistance_band: 'Dây kháng lực',
  ab_wheel: 'Con lăn tập bụng',
  bodyweight: 'Trọng lượng cơ thể',
};

/**
 * Nhãn tiếng Việt cho các vùng khớp/cơ thể liên quan đến chấn thương.
 */
export const BODY_REGION_LABELS_VI: Record<BodyRegion, string> = {
  shoulder: 'Khớp vai',
  elbow: 'Khuỷu tay',
  wrist: 'Cổ tay',
  lower_back: 'Lưng dưới / Thắt lưng',
  neck: 'Cổ / Đốt sống cổ',
  hip: 'Khớp hông',
  knee: 'Đầu gối',
  ankle: 'Cổ chân',
};
