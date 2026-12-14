import { createDefaultEquipmentProfiles } from '@/data/presets/equipmentPresets';
import { createDefaultSplitPresets } from '@/data/presets/splitPresets';
import {
  CURRENT_SCHEMA_VERSION,
  DEFAULT_AUDIO_SETTINGS,
  type AppDatabaseState,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';
import { loggerService } from '@/services/loggerService';
import { normalizeDatabaseState } from './normalizers';
import { assertSafeJsonStructure, validateDatabaseState } from './validators';

/**
 * Khởi tạo trạng thái cơ sở dữ liệu mặc định chuẩn v1 cho người dùng mới.
 */
export function createDefaultDatabaseState(timestamp: string = nowIso()): AppDatabaseState {
  const defaultProfiles = createDefaultEquipmentProfiles(timestamp);
  const fullGymProfile = defaultProfiles[0]!;
  const defaultSplits = createDefaultSplitPresets(timestamp);

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    userProfile: {
      id: 'default_user',
      displayName: 'Người tập Tool Gym',
      gender: 'male',
      bodyWeightKg: 70,
      heightCm: 172,
      preferredUnit: 'kg',
      goal: 'hypertrophy',
      experienceLevel: 'intermediate',
      weeklyTargetSessions: 4,
      defaultSessionMinutes: 60,
      activeEquipmentProfileId: fullGymProfile.id,
      activeSplitId: 'upper-lower-4',
      estimated1RMs: {},
      preferences: {
        theme: 'dark',
        gymFloorMode: false,
        defaultRestSeconds: 90,
        soundAlertsEnabled: true,
        autoStartRestTimer: true,
      },
      audioSettings: { ...DEFAULT_AUDIO_SETTINGS },
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    equipmentProfile: { ...fullGymProfile },
    equipmentProfiles: defaultProfiles,
    injuries: [],
    customSplits: defaultSplits,
    workoutPlans: [],
    workoutLogs: [],
    recovery: {
      updatedAt: timestamp,
      muscleStates: {},
      checkIns: [],
    },
    lastModifiedAt: timestamp,
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Nâng cấp dữ liệu từ phiên bản cũ hoặc dữ liệu khuyết trường lên CURRENT_SCHEMA_VERSION.
 */
export function migrateDatabaseState(rawInput: unknown): {
  state: AppDatabaseState;
  migrated: boolean;
  fromVersion: number;
} {
  const defaults = createDefaultDatabaseState();

  if (!isPlainRecord(rawInput)) {
    loggerService.info('Migrations', 'Không tìm thấy dữ liệu cũ, khởi tạo cơ sở dữ liệu mặc định v1.');
    return {
      state: defaults,
      migrated: true,
      fromVersion: 0,
    };
  }

  // Bảo vệ chống prototype pollution trước khi đọc bất kỳ trường nào
  assertSafeJsonStructure(rawInput);

  const rawVersion =
    typeof rawInput['schemaVersion'] === 'number' && Number.isInteger(rawInput['schemaVersion'])
      ? rawInput['schemaVersion']
      : 0;

  // Nếu dữ liệu đã đạt phiên bản hiện tại và hợp lệ hoàn toàn thì chỉ chuẩn hóa lại
  if (rawVersion === CURRENT_SCHEMA_VERSION) {
    const directCheck = validateDatabaseState(rawInput);
    if (directCheck.success && directCheck.data) {
      return {
        state: normalizeDatabaseState(directCheck.data),
        migrated: false,
        fromVersion: rawVersion,
      };
    }
  }

  // Bước nâng cấp v0 -> v1: hợp nhất an toàn từng phân hệ với giá trị mặc định
  const rawUser = isPlainRecord(rawInput['userProfile']) ? rawInput['userProfile'] : {};
  const rawUserPrefs = isPlainRecord(rawUser['preferences']) ? rawUser['preferences'] : {};
  const rawUserAudio = isPlainRecord(rawUser['audioSettings']) ? rawUser['audioSettings'] : {};
  const rawEquipment = isPlainRecord(rawInput['equipmentProfile'])
    ? rawInput['equipmentProfile']
    : {};
  const rawRecovery = isPlainRecord(rawInput['recovery']) ? rawInput['recovery'] : {};

  const mergedCandidate: Record<string, unknown> = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    userProfile: {
      ...defaults.userProfile,
      ...rawUser,
      preferences: {
        ...defaults.userProfile.preferences,
        ...rawUserPrefs,
      },
      audioSettings: {
        ...defaults.userProfile.audioSettings,
        ...rawUserAudio,
      },
    },
    equipmentProfile: {
      ...defaults.equipmentProfile,
      ...rawEquipment,
    },
    equipmentProfiles: Array.isArray(rawInput['equipmentProfiles'])
      ? rawInput['equipmentProfiles']
      : defaults.equipmentProfiles,
    injuries: Array.isArray(rawInput['injuries']) ? rawInput['injuries'] : defaults.injuries,
    customSplits: Array.isArray(rawInput['customSplits'])
      ? rawInput['customSplits']
      : defaults.customSplits,
    workoutPlans: Array.isArray(rawInput['workoutPlans'])
      ? rawInput['workoutPlans']
      : defaults.workoutPlans,
    workoutLogs: Array.isArray(rawInput['workoutLogs'])
      ? rawInput['workoutLogs']
      : defaults.workoutLogs,
    recovery: {
      ...defaults.recovery,
      ...rawRecovery,
    },
    lastModifiedAt:
      typeof rawInput['lastModifiedAt'] === 'string' ? rawInput['lastModifiedAt'] : nowIso(),
  };

  const validation = validateDatabaseState(mergedCandidate);
  if (validation.success && validation.data) {
    loggerService.info(
      'Migrations',
      `Đã nâng cấp dữ liệu thành công từ phiên bản v${rawVersion} lên v${CURRENT_SCHEMA_VERSION}.`
    );
    return {
      state: normalizeDatabaseState(validation.data),
      migrated: true,
      fromVersion: rawVersion,
    };
  }

  // Nếu bản ghi con bị hỏng nặng, khôi phục về mặc định nhưng ghi cảnh báo rõ ràng
  loggerService.warn(
    'Migrations',
    'Dữ liệu cũ không vượt qua kiểm tra hợp lệ sau migration, hệ thống đã khôi phục cấu trúc an toàn mặc định.',
    validation.errors
  );
  return {
    state: defaults,
    migrated: true,
    fromVersion: rawVersion,
  };
}
