import type {
  MovementPattern,
  MuscleGroupId,
  SplitDayConfig,
  SplitPresetId,
  WorkoutSplit,
} from '@/domain/schemas';

const PRESET_DEFAULT_TIMESTAMP = '2026-12-01T00:00:00.000Z';

/**
 * Nhãn tiếng Việt cho thứ tự ngày tập trong tuần (0 = Thứ 2 .. 6 = Chủ nhật).
 */
export const WEEKDAY_LABELS_VI: readonly string[] = [
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
  'Chủ nhật',
];

/**
 * Nhãn tiếng Việt cho các mẫu chuyển động sinh cơ học.
 */
export const MOVEMENT_PATTERN_LABELS_VI: Record<MovementPattern, string> = {
  horizontal_push: 'Đẩy ngang',
  vertical_push: 'Đẩy dọc',
  horizontal_pull: 'Kéo ngang',
  vertical_pull: 'Kéo dọc',
  squat: 'Gánh đùi (Squat)',
  hinge: 'Gập hông (Hinge)',
  lunge: 'Bước chùng (Lunge)',
  carry: 'Mang vác (Carry)',
  isolation_push: 'Cô lập nhóm Đẩy',
  isolation_pull: 'Cô lập nhóm Kéo',
  isolation_legs: 'Cô lập nhóm Chân',
  core_anti_extension: 'Kháng duỗi cột sống',
  core_flexion: 'Gập bụng',
  core_rotation: 'Xoay thân (Core)',
};

/**
 * Gợi ý mẫu chuyển động tương ứng theo từng nhóm cơ khi người dùng tạo/chỉnh buổi tập.
 */
export const MUSCLE_TO_DEFAULT_PATTERNS: Record<MuscleGroupId, readonly MovementPattern[]> = {
  chest: ['horizontal_push', 'isolation_push'],
  front_delts: ['vertical_push', 'horizontal_push'],
  side_delts: ['isolation_push'],
  triceps: ['isolation_push', 'horizontal_push'],
  lats: ['vertical_pull', 'horizontal_pull'],
  upper_back: ['horizontal_pull', 'vertical_pull'],
  rear_delts: ['isolation_pull', 'horizontal_pull'],
  biceps: ['isolation_pull'],
  quads: ['squat', 'lunge', 'isolation_legs'],
  hamstrings: ['hinge', 'isolation_legs'],
  glutes: ['hinge', 'squat', 'lunge'],
  calves: ['isolation_legs'],
  lower_back: ['hinge', 'core_anti_extension'],
  core: ['core_anti_extension', 'core_flexion', 'core_rotation'],
};

/**
 * Tự động suy luận danh sách mẫu chuyển động phù hợp từ các nhóm cơ mục tiêu.
 */
export function inferPatternsFromMuscles(muscles: readonly MuscleGroupId[]): MovementPattern[] {
  const result = new Set<MovementPattern>();
  for (const muscle of muscles) {
    const mapped = MUSCLE_TO_DEFAULT_PATTERNS[muscle];
    if (mapped && mapped.length > 0) {
      result.add(mapped[0]!);
    }
  }
  return Array.from(result);
}

/**
 * 5 bộ lịch chia nhóm cơ mẫu (Preset) phổ biến và cân bằng khoa học.
 */
export const SPLIT_PRESETS: readonly WorkoutSplit[] = [
  {
    id: 'full-body-3',
    nameVi: 'Toàn thân 3 buổi/tuần (Full Body 3d)',
    descriptionVi:
      'Phù hợp người bận rộn hoặc mới làm quen: kích thích toàn thân 3 lần/tuần với tần suất phục hồi tối ưu.',
    isPreset: true,
    presetId: 'full-body-3',
    days: [
      {
        dayIndex: 0,
        labelVi: 'Toàn thân A — Squat & Đẩy/Kéo ngang',
        targetMuscles: ['quads', 'chest', 'lats', 'side_delts', 'core'],
        targetPatterns: ['squat', 'horizontal_push', 'horizontal_pull', 'isolation_push', 'core_anti_extension'],
        maxExercises: 6,
      },
      {
        dayIndex: 2,
        labelVi: 'Toàn thân B — Hinge & Đẩy/Kéo dọc',
        targetMuscles: ['hamstrings', 'glutes', 'front_delts', 'upper_back', 'biceps', 'triceps'],
        targetPatterns: ['hinge', 'vertical_push', 'vertical_pull', 'isolation_pull', 'isolation_push'],
        maxExercises: 6,
      },
      {
        dayIndex: 4,
        labelVi: 'Toàn thân C — Lunge & Bổ trợ toàn diện',
        targetMuscles: ['quads', 'glutes', 'chest', 'rear_delts', 'calves', 'lower_back', 'core'],
        targetPatterns: ['lunge', 'horizontal_push', 'isolation_pull', 'isolation_legs', 'core_flexion'],
        maxExercises: 6,
      },
    ],
    updatedAt: PRESET_DEFAULT_TIMESTAMP,
  },
  {
    id: 'upper-lower-4',
    nameVi: 'Thân trên / Thân dưới 4 buổi/tuần (Upper/Lower 4d)',
    descriptionVi:
      'Cấu trúc kinh điển cân bằng sức mạnh và phì đại: mỗi nhóm cơ được kích thích 2 lần/tuần với đủ thời gian hồi phục.',
    isPreset: true,
    presetId: 'upper-lower-4',
    days: [
      {
        dayIndex: 0,
        labelVi: 'Thân trên A — Sức mạnh Đẩy & Kéo',
        targetMuscles: ['chest', 'lats', 'upper_back', 'front_delts', 'biceps', 'triceps'],
        targetPatterns: ['horizontal_push', 'horizontal_pull', 'vertical_push', 'vertical_pull', 'isolation_pull', 'isolation_push'],
        maxExercises: 6,
      },
      {
        dayIndex: 1,
        labelVi: 'Thân dưới A — Ưu tiên Đùi trước & Bụng',
        targetMuscles: ['quads', 'hamstrings', 'glutes', 'calves', 'core'],
        targetPatterns: ['squat', 'hinge', 'lunge', 'isolation_legs', 'core_anti_extension'],
        maxExercises: 6,
      },
      {
        dayIndex: 3,
        labelVi: 'Thân trên B — Phì đại Vai, Lưng & Tay',
        targetMuscles: ['chest', 'lats', 'side_delts', 'rear_delts', 'biceps', 'triceps'],
        targetPatterns: ['horizontal_push', 'vertical_pull', 'isolation_push', 'isolation_pull'],
        maxExercises: 6,
      },
      {
        dayIndex: 4,
        labelVi: 'Thân dưới B — Ưu tiên Chuỗi sau & Mông',
        targetMuscles: ['hamstrings', 'glutes', 'quads', 'lower_back', 'calves', 'core'],
        targetPatterns: ['hinge', 'squat', 'lunge', 'isolation_legs', 'core_flexion'],
        maxExercises: 6,
      },
    ],
    updatedAt: PRESET_DEFAULT_TIMESTAMP,
  },
  {
    id: 'ppl-3',
    nameVi: 'Đẩy / Kéo / Chân 3 buổi/tuần (PPL 3d)',
    descriptionVi:
      'Chia rạch ròi theo mẫu chuyển động Đẩy, Kéo và Chân/Lõi — lý tưởng khi tập 3 buổi cố định mỗi tuần.',
    isPreset: true,
    presetId: 'ppl-3',
    days: [
      {
        dayIndex: 0,
        labelVi: 'Buổi Đẩy (Push — Ngực, Vai, Tay sau)',
        targetMuscles: ['chest', 'front_delts', 'side_delts', 'triceps'],
        targetPatterns: ['horizontal_push', 'vertical_push', 'isolation_push'],
        maxExercises: 6,
      },
      {
        dayIndex: 2,
        labelVi: 'Buổi Kéo (Pull — Xô, Lưng, Vai sau, Tay trước)',
        targetMuscles: ['lats', 'upper_back', 'rear_delts', 'biceps', 'lower_back'],
        targetPatterns: ['vertical_pull', 'horizontal_pull', 'isolation_pull', 'hinge'],
        maxExercises: 6,
      },
      {
        dayIndex: 4,
        labelVi: 'Buổi Chân & Bụng (Legs & Core)',
        targetMuscles: ['quads', 'hamstrings', 'glutes', 'calves', 'core'],
        targetPatterns: ['squat', 'hinge', 'lunge', 'isolation_legs', 'core_anti_extension'],
        maxExercises: 6,
      },
    ],
    updatedAt: PRESET_DEFAULT_TIMESTAMP,
  },
  {
    id: 'ppl-6',
    nameVi: 'Đẩy / Kéo / Chân 6 buổi/tuần (PPL 6d)',
    descriptionVi:
      'Tần suất cao 2 vòng Đẩy/Kéo/Chân mỗi tuần giúp tối đa hóa khối lượng tập (volume) cho người tập trung cấp và nâng cao.',
    isPreset: true,
    presetId: 'ppl-6',
    days: [
      {
        dayIndex: 0,
        labelVi: 'Đẩy A — Ngực & Vai nặng',
        targetMuscles: ['chest', 'front_delts', 'side_delts', 'triceps'],
        targetPatterns: ['horizontal_push', 'vertical_push', 'isolation_push'],
        maxExercises: 6,
      },
      {
        dayIndex: 1,
        labelVi: 'Kéo A — Lưng dày & Tay trước',
        targetMuscles: ['lats', 'upper_back', 'rear_delts', 'biceps'],
        targetPatterns: ['horizontal_pull', 'vertical_pull', 'isolation_pull'],
        maxExercises: 6,
      },
      {
        dayIndex: 2,
        labelVi: 'Chân A — Đùi trước & Bụng',
        targetMuscles: ['quads', 'hamstrings', 'glutes', 'calves', 'core'],
        targetPatterns: ['squat', 'lunge', 'isolation_legs', 'core_anti_extension'],
        maxExercises: 6,
      },
      {
        dayIndex: 3,
        labelVi: 'Đẩy B — Ngực trên & Vai giữa',
        targetMuscles: ['chest', 'front_delts', 'side_delts', 'triceps'],
        targetPatterns: ['horizontal_push', 'vertical_push', 'isolation_push'],
        maxExercises: 6,
      },
      {
        dayIndex: 4,
        labelVi: 'Kéo B — Xô rộng, Lưng dưới & Vai sau',
        targetMuscles: ['lats', 'upper_back', 'rear_delts', 'biceps', 'lower_back'],
        targetPatterns: ['vertical_pull', 'horizontal_pull', 'isolation_pull', 'hinge'],
        maxExercises: 6,
      },
      {
        dayIndex: 5,
        labelVi: 'Chân B — Đùi sau, Mông & Bụng',
        targetMuscles: ['hamstrings', 'glutes', 'quads', 'calves', 'core'],
        targetPatterns: ['hinge', 'squat', 'isolation_legs', 'core_flexion'],
        maxExercises: 6,
      },
    ],
    updatedAt: PRESET_DEFAULT_TIMESTAMP,
  },
  {
    id: 'bro-split-5',
    nameVi: 'Chia từng nhóm cơ 5 buổi/tuần (Bro Split 5d)',
    descriptionVi:
      'Mỗi buổi tập trung sâu 1-2 nhóm cơ lớn để dồn áp lực cô lập tối đa, phù hợp mục tiêu thể hình thẩm mỹ.',
    isPreset: true,
    presetId: 'bro-split-5',
    days: [
      {
        dayIndex: 0,
        labelVi: 'Buổi 1 — Ngực & Bụng',
        targetMuscles: ['chest', 'front_delts', 'core'],
        targetPatterns: ['horizontal_push', 'isolation_push', 'core_flexion'],
        maxExercises: 6,
      },
      {
        dayIndex: 1,
        labelVi: 'Buổi 2 — Lưng toàn diện',
        targetMuscles: ['lats', 'upper_back', 'lower_back', 'rear_delts'],
        targetPatterns: ['vertical_pull', 'horizontal_pull', 'hinge', 'isolation_pull'],
        maxExercises: 6,
      },
      {
        dayIndex: 2,
        labelVi: 'Buổi 3 — Vai 3 đầu & Lõi',
        targetMuscles: ['front_delts', 'side_delts', 'rear_delts', 'core'],
        targetPatterns: ['vertical_push', 'isolation_push', 'isolation_pull', 'core_anti_extension'],
        maxExercises: 6,
      },
      {
        dayIndex: 3,
        labelVi: 'Buổi 4 — Chân toàn diện',
        targetMuscles: ['quads', 'hamstrings', 'glutes', 'calves'],
        targetPatterns: ['squat', 'hinge', 'lunge', 'isolation_legs'],
        maxExercises: 6,
      },
      {
        dayIndex: 4,
        labelVi: 'Buổi 5 — Tay trước & Tay sau',
        targetMuscles: ['biceps', 'triceps'],
        targetPatterns: ['isolation_pull', 'isolation_push'],
        maxExercises: 6,
      },
    ],
    updatedAt: PRESET_DEFAULT_TIMESTAMP,
  },
];

/**
 * Bản đồ tra cứu nhanh 5 bộ lịch chia nhóm cơ mẫu theo mã Preset.
 */
export const SPLIT_PRESET_MAP: Record<SplitPresetId, WorkoutSplit> = {
  'full-body-3': SPLIT_PRESETS[0]!,
  'upper-lower-4': SPLIT_PRESETS[1]!,
  'ppl-3': SPLIT_PRESETS[2]!,
  'ppl-6': SPLIT_PRESETS[3]!,
  'bro-split-5': SPLIT_PRESETS[4]!,
};

/**
 * Tạo bản sao độc lập cho một ngày tập trong lịch chia nhóm cơ.
 */
export function cloneSplitDay(day: SplitDayConfig): SplitDayConfig {
  return {
    ...day,
    targetMuscles: [...day.targetMuscles],
    targetPatterns: [...day.targetPatterns],
  };
}

/**
 * Tạo bản sao độc lập của một lịch chia nhóm cơ mẫu với dấu thời gian mới.
 */
export function createSplitPreset(
  presetId: SplitPresetId,
  timestamp: string = new Date().toISOString()
): WorkoutSplit {
  const source = SPLIT_PRESET_MAP[presetId];
  return {
    ...source,
    days: source.days.map(cloneSplitDay),
    updatedAt: timestamp,
  };
}

/**
 * Khởi tạo danh sách 5 bộ lịch mẫu mặc định khi tạo mới cơ sở dữ liệu.
 */
export function createDefaultSplitPresets(
  timestamp: string = new Date().toISOString()
): WorkoutSplit[] {
  return SPLIT_PRESETS.map((preset) =>
    createSplitPreset(preset.presetId ?? 'upper-lower-4', timestamp)
  );
}

/**
 * Nhân bản một lịch chia nhóm cơ hiện có thành lịch tùy chỉnh mới của người dùng.
 */
export function cloneSplitAsCustom(
  source: WorkoutSplit,
  customNameVi: string,
  timestamp: string = new Date().toISOString()
): WorkoutSplit {
  const uniqueId = `split_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const cleanedName = customNameVi.trim() || `${source.nameVi} (Tùy chỉnh)`;

  return {
    ...source,
    id: uniqueId,
    nameVi: cleanedName.slice(0, 80),
    isPreset: false,
    presetId: null,
    days: source.days.map(cloneSplitDay),
    updatedAt: timestamp,
  };
}
