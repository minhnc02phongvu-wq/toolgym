import { createDefaultEquipmentProfiles } from '@/data/presets/equipmentPresets';
import { createDefaultSplitPresets } from '@/data/presets/splitPresets';
import type {
  AppDatabaseState,
  EquipmentProfile,
  SplitDayConfig,
  UserProfile,
  WorkoutSplit,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';

/**
 * Loại bỏ phần tử trùng lặp trong mảng nguyên thủy nhưng giữ nguyên thứ tự đầu tiên.
 */
function deduplicateArray<T>(items: readonly T[]): T[] {
  return Array.from(new Set(items));
}

/**
 * Giới hạn một giá trị số trong khoảng [min, max].
 */
function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * Chuẩn hóa bảng 1RM ước tính cá nhân, giữ lại các giá trị hợp lệ lớn hơn 0.
 */
function normalizeEstimated1RMs(
  rawMap: Readonly<Record<string, number>> | undefined
): Record<string, number> {
  const result: Record<string, number> = {};
  if (!rawMap) return result;
  for (const [exerciseId, value] of Object.entries(rawMap)) {
    const cleanId = exerciseId.trim();
    if (cleanId && Number.isFinite(value) && value > 0) {
      result[cleanId] = Number(clampNumber(value, 0.5, 2000, 0).toFixed(1));
    }
  }
  return result;
}

/**
 * Chuẩn hóa hồ sơ người dùng trước khi lưu trữ.
 */
export function normalizeUserProfile(profile: UserProfile): UserProfile {
  const trimmedName = profile.displayName.trim() || 'Vận động viên';
  return {
    ...profile,
    displayName: trimmedName.slice(0, 60),
    bodyWeightKg: Number(clampNumber(profile.bodyWeightKg, 25, 300, 70).toFixed(1)),
    heightCm: Math.round(clampNumber(profile.heightCm, 100, 250, 170)),
    weeklyTargetSessions: Math.round(clampNumber(profile.weeklyTargetSessions, 1, 7, 4)),
    defaultSessionMinutes: Math.round(clampNumber(profile.defaultSessionMinutes, 15, 180, 60)),
    estimated1RMs: normalizeEstimated1RMs(profile.estimated1RMs),
    preferences: {
      ...profile.preferences,
      defaultRestSeconds: Math.round(clampNumber(profile.preferences.defaultRestSeconds, 15, 600, 90)),
    },
    audioSettings: {
      enabled: Boolean(profile.audioSettings?.enabled ?? true),
      tone:
        profile.audioSettings?.tone === 'beep_single' ||
        profile.audioSettings?.tone === 'beep_triple' ||
        profile.audioSettings?.tone === 'chime'
          ? profile.audioSettings.tone
          : 'beep_triple',
      volume: Number(clampNumber(profile.audioSettings?.volume ?? 0.7, 0, 1, 0.7).toFixed(2)),
      countdownTickEnabled: Boolean(profile.audioSettings?.countdownTickEnabled ?? true),
    },
    updatedAt: profile.updatedAt || nowIso(),
  };
}

/**
 * Chuẩn hóa cấu hình thiết bị và danh sách bánh tạ theo thứ tự giảm dần.
 */
export function normalizeEquipmentProfile(equipment: EquipmentProfile): EquipmentProfile {
  const sortDescUnique = (plates: readonly number[]) =>
    deduplicateArray(plates.filter((p) => Number.isFinite(p) && p > 0)).sort((a, b) => b - a);
  const sortAscUnique = (weights: readonly number[]) =>
    deduplicateArray(weights.filter((w) => Number.isFinite(w) && w > 0)).sort((a, b) => a - b);

  const normalizedEquipments = deduplicateArray(equipment.availableEquipment);
  if (!normalizedEquipments.includes('bodyweight') && normalizedEquipments.length === 0) {
    normalizedEquipments.push('bodyweight');
  }

  return {
    ...equipment,
    id: equipment.id.trim() || 'full-gym',
    nameVi: (equipment.nameVi.trim() || 'Bộ dụng cụ tùy chỉnh').slice(0, 80),
    descriptionVi: equipment.descriptionVi.trim().slice(0, 240),
    availableEquipment: normalizedEquipments,
    dumbbellWeightsKg: sortAscUnique(equipment.dumbbellWeightsKg),
    barbellIncrementKg: clampNumber(equipment.barbellIncrementKg, 0.5, 10, 2.5),
    barbellWeightKg: clampNumber(equipment.barbellWeightKg, 5, 30, 20),
    dumbbellStepKg: clampNumber(equipment.dumbbellStepKg, 0.5, 5, 2),
    availablePlatesKg: sortDescUnique(equipment.availablePlatesKg),
    availablePlatesLb: sortDescUnique(equipment.availablePlatesLb),
    updatedAt: equipment.updatedAt || nowIso(),
  };
}

/**
 * Chuẩn hóa một cấu hình lịch chia nhóm cơ tuần trước khi lưu.
 */
export function normalizeWorkoutSplit(split: WorkoutSplit): WorkoutSplit {
  const usedDayIndices = new Set<number>();
  const normalizedDays: SplitDayConfig[] = split.days.slice(0, 7).map((day, index) => {
    let dayIndex = Math.round(clampNumber(day.dayIndex, 0, 6, index % 7));
    if (usedDayIndices.has(dayIndex)) {
      for (let candidate = 0; candidate <= 6; candidate += 1) {
        if (!usedDayIndices.has(candidate)) {
          dayIndex = candidate;
          break;
        }
      }
    }
    usedDayIndices.add(dayIndex);

    return {
      dayIndex,
      labelVi: (day.labelVi.trim() || `Buổi ${index + 1}`).slice(0, 80),
      targetMuscles: deduplicateArray(day.targetMuscles),
      targetPatterns: deduplicateArray(day.targetPatterns),
      maxExercises: Math.round(clampNumber(day.maxExercises, 2, 10, 6)),
    };
  });

  normalizedDays.sort((a, b) => a.dayIndex - b.dayIndex);

  return {
    ...split,
    id: split.id.trim() || 'upper-lower-4',
    nameVi: (split.nameVi.trim() || 'Lịch chia nhóm cơ tùy chỉnh').slice(0, 80),
    descriptionVi: split.descriptionVi.trim().slice(0, 300),
    days: normalizedDays,
    updatedAt: split.updatedAt || nowIso(),
  };
}

/**
 * Chuẩn hóa toàn bộ trạng thái cơ sở dữ liệu trước khi ghi đĩa hoặc sau khi nhập JSON.
 */
export function normalizeDatabaseState(state: AppDatabaseState): AppDatabaseState {
  // Sắp xếp nhật ký buổi tập theo thời gian bắt đầu mới nhất lên đầu
  const sortedLogs = [...state.workoutLogs].sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt)
  );

  // Đảm bảo danh sách check-in phục hồi không trùng ngày và sắp xếp mới nhất trước
  const checkInByDate = new Map(state.recovery.checkIns.map((item) => [item.date, item]));
  const sortedCheckIns = Array.from(checkInByDate.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  // Chuẩn hóa danh sách cấu hình thiết bị và đồng bộ cấu hình đang kích hoạt
  const rawProfiles =
    state.equipmentProfiles.length > 0
      ? state.equipmentProfiles
      : createDefaultEquipmentProfiles(state.lastModifiedAt || nowIso());

  const profileMap = new Map<string, EquipmentProfile>();
  for (const item of rawProfiles) {
    const normalizedItem = normalizeEquipmentProfile(item);
    profileMap.set(normalizedItem.id, normalizedItem);
  }

  const normalizedEquipment = normalizeEquipmentProfile(state.equipmentProfile);
  if (!profileMap.has(normalizedEquipment.id)) {
    profileMap.set(normalizedEquipment.id, normalizedEquipment);
  }

  const normalizedProfiles = Array.from(profileMap.values());
  const activeProfile =
    profileMap.get(state.userProfile.activeEquipmentProfileId) ??
    profileMap.get(normalizedEquipment.id) ??
    normalizedProfiles[0]!;

  // Chuẩn hóa danh sách lịch chia nhóm cơ và đồng bộ lịch đang kích hoạt
  const rawSplits =
    state.customSplits.length > 0
      ? state.customSplits
      : createDefaultSplitPresets(state.lastModifiedAt || nowIso());

  const splitMap = new Map<string, WorkoutSplit>();
  for (const item of rawSplits) {
    const normalizedSplit = normalizeWorkoutSplit(item);
    splitMap.set(normalizedSplit.id, normalizedSplit);
  }
  const normalizedSplits = Array.from(splitMap.values());
  const activeSplit =
    splitMap.get(state.userProfile.activeSplitId) ?? normalizedSplits[0]!;

  const normalizedUser = normalizeUserProfile({
    ...state.userProfile,
    activeEquipmentProfileId: activeProfile.id,
    activeSplitId: activeSplit.id,
  });

  return {
    ...state,
    userProfile: normalizedUser,
    equipmentProfile: activeProfile,
    equipmentProfiles: normalizedProfiles,
    customSplits: normalizedSplits,
    workoutLogs: sortedLogs,
    recovery: {
      ...state.recovery,
      checkIns: sortedCheckIns,
    },
    lastModifiedAt: state.lastModifiedAt || nowIso(),
  };
}
