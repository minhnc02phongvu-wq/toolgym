import {
  DEFAULT_PLATE_WEIGHTS_KG,
  DEFAULT_PLATE_WEIGHTS_LB,
} from '@/data/constants/plateConfigs';
import {
  DEFAULT_DUMBBELL_WEIGHTS_KG,
  type EquipmentId,
  type EquipmentPresetId,
  type EquipmentProfile,
} from '@/domain/schemas';

const PRESET_DEFAULT_TIMESTAMP = '2026-12-01T00:00:00.000Z';

/**
 * Danh sách 12 loại thiết bị cốt lõi xuất hiện trực tiếp trong kho 48 bài tập chuẩn.
 */
export const CORE_EQUIPMENT_IDS: readonly EquipmentId[] = [
  'barbell',
  'dumbbell',
  'bench',
  'incline_bench',
  'squat_rack',
  'ez_bar',
  'cable',
  'machine',
  'pull_up_bar',
  'dip_bars',
  'ab_wheel',
  'bodyweight',
];

/**
 * Các thiết bị bổ trợ tùy chọn thêm trong cấu hình phòng tập / tập tại nhà.
 */
export const OPTIONAL_EQUIPMENT_IDS: readonly EquipmentId[] = [
  'resistance_band',
  'kettlebell',
  'smith_machine',
];

/**
 * Toàn bộ 15 mã thiết bị hợp lệ theo thứ tự hiển thị trực quan.
 */
export const ALL_SELECTABLE_EQUIPMENT_IDS: readonly EquipmentId[] = [
  ...CORE_EQUIPMENT_IDS,
  ...OPTIONAL_EQUIPMENT_IDS,
];

/**
 * 4 bộ cấu hình thiết bị mẫu (Preset) chuẩn hóa cho các bối cảnh tập luyện phổ biến.
 */
export const EQUIPMENT_PRESETS: readonly EquipmentProfile[] = [
  {
    id: 'full-gym',
    nameVi: 'Phòng gym đầy đủ máy móc',
    descriptionVi:
      'Đầy đủ tạ đòn, tạ đơn, khung gánh, máy kéo cáp, máy chuyên dụng và phụ kiện tập bổ trợ.',
    isPreset: true,
    presetId: 'full-gym',
    environmentType: 'commercial_gym',
    availableEquipment: [...ALL_SELECTABLE_EQUIPMENT_IDS],
    dumbbellWeightsKg: [...DEFAULT_DUMBBELL_WEIGHTS_KG, 45, 50],
    barbellIncrementKg: 2.5,
    barbellWeightKg: 20,
    dumbbellStepKg: 2,
    preferredPlateUnit: 'kg',
    availablePlatesKg: [...DEFAULT_PLATE_WEIGHTS_KG],
    availablePlatesLb: [...DEFAULT_PLATE_WEIGHTS_LB],
    updatedAt: PRESET_DEFAULT_TIMESTAMP,
  },
  {
    id: 'home-barbell',
    nameVi: 'Home Gym Tạ đòn & Ghế',
    descriptionVi:
      'Phòng tập tại nhà với tạ đòn, khung rack, ghế tập, tạ đơn, xà đơn, dây kháng lực và bodyweight.',
    isPreset: true,
    presetId: 'home-barbell',
    environmentType: 'home_gym',
    availableEquipment: [
      'barbell',
      'dumbbell',
      'bench',
      'incline_bench',
      'squat_rack',
      'pull_up_bar',
      'resistance_band',
      'bodyweight',
    ],
    dumbbellWeightsKg: [2, 4, 6, 8, 10, 12.5, 15, 17.5, 20, 22.5, 25, 30],
    barbellIncrementKg: 2.5,
    barbellWeightKg: 20,
    dumbbellStepKg: 2.5,
    preferredPlateUnit: 'kg',
    availablePlatesKg: [...DEFAULT_PLATE_WEIGHTS_KG],
    availablePlatesLb: [...DEFAULT_PLATE_WEIGHTS_LB],
    updatedAt: PRESET_DEFAULT_TIMESTAMP,
  },
  {
    id: 'dumbbell-only',
    nameVi: 'Chỉ Tạ đơn & Ghế',
    descriptionVi:
      'Tối giản chỉ với cặp tạ đơn điều chỉnh hoặc bộ tạ đơn cố định kèm ghế tập phẳng/dốc và bodyweight.',
    isPreset: true,
    presetId: 'dumbbell-only',
    environmentType: 'minimal_dumbbell',
    availableEquipment: ['dumbbell', 'bench', 'incline_bench', 'bodyweight'],
    dumbbellWeightsKg: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22.5, 25],
    barbellIncrementKg: 2.5,
    barbellWeightKg: 20,
    dumbbellStepKg: 2,
    preferredPlateUnit: 'kg',
    availablePlatesKg: [...DEFAULT_PLATE_WEIGHTS_KG],
    availablePlatesLb: [...DEFAULT_PLATE_WEIGHTS_LB],
    updatedAt: PRESET_DEFAULT_TIMESTAMP,
  },
  {
    id: 'bodyweight-only',
    nameVi: 'Tập tay không / Bodyweight',
    descriptionVi:
      'Tập luyện bằng trọng lượng cơ thể không cần tạ; có thể bật thêm xà đơn hoặc dây kháng lực tùy chọn.',
    isPreset: true,
    presetId: 'bodyweight-only',
    environmentType: 'bodyweight_only',
    availableEquipment: ['bodyweight'],
    dumbbellWeightsKg: [],
    barbellIncrementKg: 2.5,
    barbellWeightKg: 20,
    dumbbellStepKg: 2,
    preferredPlateUnit: 'kg',
    availablePlatesKg: [...DEFAULT_PLATE_WEIGHTS_KG],
    availablePlatesLb: [...DEFAULT_PLATE_WEIGHTS_LB],
    updatedAt: PRESET_DEFAULT_TIMESTAMP,
  },
];

/**
 * Bản đồ tra cứu nhanh bộ thiết bị mẫu theo mã ID.
 */
export const EQUIPMENT_PRESET_MAP: Record<EquipmentPresetId, EquipmentProfile> = {
  'full-gym': EQUIPMENT_PRESETS[0]!,
  'home-barbell': EQUIPMENT_PRESETS[1]!,
  'dumbbell-only': EQUIPMENT_PRESETS[2]!,
  'bodyweight-only': EQUIPMENT_PRESETS[3]!,
};

/**
 * Tạo bản sao độc lập của một bộ thiết bị mẫu với dấu thời gian mới.
 */
export function createEquipmentPresetProfile(
  presetId: EquipmentPresetId,
  timestamp: string = new Date().toISOString()
): EquipmentProfile {
  const source = EQUIPMENT_PRESET_MAP[presetId];
  return {
    ...source,
    availableEquipment: [...source.availableEquipment],
    dumbbellWeightsKg: [...source.dumbbellWeightsKg],
    availablePlatesKg: [...source.availablePlatesKg],
    availablePlatesLb: [...source.availablePlatesLb],
    updatedAt: timestamp,
  };
}

/**
 * Tạo biến thể Bodyweight có tùy chọn xà đơn và/hoặc dây kháng lực.
 */
export function createBodyweightProfileWithOptions(options?: {
  includePullUpBar?: boolean;
  includeResistanceBand?: boolean;
  timestamp?: string;
}): EquipmentProfile {
  const base = createEquipmentPresetProfile('bodyweight-only', options?.timestamp);
  const equipment: EquipmentId[] = ['bodyweight'];
  if (options?.includePullUpBar) {
    equipment.push('pull_up_bar');
  }
  if (options?.includeResistanceBand) {
    equipment.push('resistance_band');
  }
  return {
    ...base,
    availableEquipment: equipment,
  };
}

/**
 * Khởi tạo danh sách 4 bộ thiết bị mẫu mặc định khi tạo mới cơ sở dữ liệu.
 */
export function createDefaultEquipmentProfiles(
  timestamp: string = new Date().toISOString()
): EquipmentProfile[] {
  return EQUIPMENT_PRESETS.map((preset) =>
    createEquipmentPresetProfile(preset.presetId ?? 'full-gym', timestamp)
  );
}

/**
 * Nhân bản một cấu hình thiết bị hiện có thành cấu hình tùy chỉnh mới của người dùng.
 */
export function cloneEquipmentProfileAsCustom(
  source: EquipmentProfile,
  customNameVi: string,
  timestamp: string = new Date().toISOString()
): EquipmentProfile {
  const uniqueId = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanedName = customNameVi.trim() || `${source.nameVi} (Bản sao)`;

  return {
    ...source,
    id: uniqueId,
    nameVi: cleanedName.slice(0, 80),
    isPreset: false,
    presetId: null,
    availableEquipment: [...source.availableEquipment],
    dumbbellWeightsKg: [...source.dumbbellWeightsKg],
    availablePlatesKg: [...source.availablePlatesKg],
    availablePlatesLb: [...source.availablePlatesLb],
    updatedAt: timestamp,
  };
}
