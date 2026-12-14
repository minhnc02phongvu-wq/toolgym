import type { AppDatabaseState, NavTabId, ThemeMode } from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';
import { loggerService } from '@/services/loggerService';
import { indexedDbAdapter } from './indexedDbAdapter';
import { localStorageAdapter } from './localStorageAdapter';
import { createDefaultDatabaseState, migrateDatabaseState } from './migrations';
import { normalizeDatabaseState } from './normalizers';
import { validateDatabaseState } from './validators';

const MAIN_DB_KEY = 'tool_gym_state_v1';
const PREF_THEME_KEY = 'tool_gym_theme';
const PREF_GYM_FLOOR_KEY = 'tool_gym_gym_floor';
const PREF_ACTIVE_TAB_KEY = 'tool_gym_active_tab';

export interface StorageHealthReport {
  isUsingMemoryFallback: boolean;
  lastSavedAt: string | null;
}

export interface QuickUiPreferences {
  theme: ThemeMode;
  gymFloorMode: boolean;
  activeTab: NavTabId;
}

/**
 * Kho lưu trữ trung tâm điều phối IndexedDB, LocalStorage, Migration và Validation.
 */
class StorageRepository {
  private lastSavedAt: string | null = null;

  public async loadState(): Promise<AppDatabaseState> {
    const raw = await indexedDbAdapter.get<unknown>(MAIN_DB_KEY);
    const { state, migrated } = migrateDatabaseState(raw);

    if (migrated) {
      await indexedDbAdapter.set(MAIN_DB_KEY, state);
      this.lastSavedAt = state.lastModifiedAt;
    } else {
      this.lastSavedAt = state.lastModifiedAt;
    }

    this.syncQuickPreferencesFromState(state);
    loggerService.info('StorageRepository', 'Đã tải dữ liệu ứng dụng thành công.');
    return state;
  }

  public async saveState(state: AppDatabaseState): Promise<AppDatabaseState> {
    const normalized = normalizeDatabaseState({
      ...state,
      lastModifiedAt: nowIso(),
    });

    const validation = validateDatabaseState(normalized);
    if (!validation.success || !validation.data) {
      const errorMsg = `Dữ liệu lưu trữ không hợp lệ: ${validation.errors.join('; ')}`;
      loggerService.error('StorageRepository', errorMsg);
      throw new Error(errorMsg);
    }

    await indexedDbAdapter.set(MAIN_DB_KEY, validation.data);
    this.lastSavedAt = validation.data.lastModifiedAt;
    this.syncQuickPreferencesFromState(validation.data);
    return validation.data;
  }

  public async resetState(): Promise<AppDatabaseState> {
    const fresh = createDefaultDatabaseState();
    await indexedDbAdapter.set(MAIN_DB_KEY, fresh);
    this.lastSavedAt = fresh.lastModifiedAt;
    this.syncQuickPreferencesFromState(fresh);
    loggerService.warn('StorageRepository', 'Đã đặt lại toàn bộ cơ sở dữ liệu về trạng thái mặc định.');
    return fresh;
  }

  public getStorageHealth(): StorageHealthReport {
    return {
      isUsingMemoryFallback: indexedDbAdapter.isUsingFallback(),
      lastSavedAt: this.lastSavedAt,
    };
  }

  public getQuickPreferences(): QuickUiPreferences {
    const rawTheme = localStorageAdapter.getItem(PREF_THEME_KEY);
    const rawGymFloor = localStorageAdapter.getItem(PREF_GYM_FLOOR_KEY);
    const rawTab = localStorageAdapter.getItem(PREF_ACTIVE_TAB_KEY);

    const theme: ThemeMode = rawTheme === 'light' ? 'light' : 'dark';
    const gymFloorMode = rawGymFloor === 'true';
    const validTabs: readonly NavTabId[] = [
      'overview',
      'workout-log',
      'workout-plan',
      'exercise-library',
      'analytics',
      'settings',
    ];
    const activeTab: NavTabId = validTabs.includes(rawTab as NavTabId)
      ? (rawTab as NavTabId)
      : 'overview';

    return { theme, gymFloorMode, activeTab };
  }

  public saveQuickPreferences(prefs: Partial<QuickUiPreferences>): void {
    if (prefs.theme) {
      localStorageAdapter.setItem(PREF_THEME_KEY, prefs.theme);
    }
    if (prefs.gymFloorMode !== undefined) {
      localStorageAdapter.setItem(PREF_GYM_FLOOR_KEY, String(prefs.gymFloorMode));
    }
    if (prefs.activeTab) {
      localStorageAdapter.setItem(PREF_ACTIVE_TAB_KEY, prefs.activeTab);
    }
  }

  private syncQuickPreferencesFromState(state: AppDatabaseState): void {
    this.saveQuickPreferences({
      theme: state.userProfile.preferences.theme,
      gymFloorMode: state.userProfile.preferences.gymFloorMode,
    });
  }
}

export const storageRepository = new StorageRepository();
