import { useCallback, useEffect, useState } from 'react';
import { getExerciseById, EXERCISE_BY_ID } from '@/data/exercises';
import {
  applyExerciseSwapToPlan,
  swapPlannedExercise,
} from '@/domain/engines/exerciseSwapperEngine';
import {
  applyOverloadSuggestionsToPlan,
  evaluateProgressiveOverload,
} from '@/domain/engines/progressiveOverloadEngine';
import {
  formatBilingualExerciseName,
  TodayReadinessStateSchema,
  WorkoutSessionLogSchema,
  type AppDatabaseState,
  type AudioSettings,
  type EquipmentProfile,
  type InjuryRecord,
  type NavTabId,
  type ReadinessInput,
  type ReadinessStatus,
  type ThemeMode,
  type TodayReadinessState,
  type UserProfile,
  type WorkoutPlan,
  type WorkoutSessionLog,
  type WorkoutSplit,
} from '@/domain/schemas';
import { nowIso, toLocalDateKey } from '@/domain/utils/dateUtils';
import { estimate1RM } from '@/domain/utils/oneRepMax';
import { toKilograms } from '@/domain/utils/unitConversion';
import { loggerService } from '@/services/loggerService';
import {
  exportDatabaseToJson,
  importDatabaseFromJson,
  type BackupExportResult,
  type ProgressCallback,
} from '@/storage/jsonBackupService';
import { localStorageAdapter } from '@/storage/localStorageAdapter';
import { storageRepository } from '@/storage/storageRepository';

const TODAY_PLAN_DAY_KEY = 'tool_gym_today_plan_day_v1';
const TODAY_READINESS_KEY = 'tool_gym_today_readiness_v1';

export type ToastType = 'success' | 'info' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  type: ToastType;
  titleVi: string;
  messageVi?: string;
}

export interface UseAppDatabaseReturn {
  database: AppDatabaseState | null;
  isLoading: boolean;
  loadError: string | null;
  isUsingFallbackStorage: boolean;
  activeTab: NavTabId;
  setActiveTab: (tab: NavTabId) => void;
  theme: ThemeMode;
  gymFloorMode: boolean;
  toasts: readonly ToastItem[];
  pushToast: (type: ToastType, titleVi: string, messageVi?: string) => void;
  dismissToast: (id: string) => void;
  toggleTheme: () => Promise<void>;
  toggleGymFloorMode: () => Promise<void>;
  updateUserProfile: (updates: Partial<UserProfile>) => Promise<void>;
  updateAudioSettings: (updates: Partial<AudioSettings>) => Promise<void>;
  updateEquipmentState: (
    nextProfiles: readonly EquipmentProfile[],
    activeProfileId: string,
    toastTitleVi?: string
  ) => Promise<void>;
  selectEquipmentProfile: (profileId: string) => Promise<void>;
  injuryProfile: readonly InjuryRecord[];
  updateInjuryProfile: (
    nextInjuries: readonly InjuryRecord[],
    toastTitleVi?: string
  ) => Promise<void>;
  customSplits: readonly WorkoutSplit[];
  activeSplitId: string;
  updateSplitsState: (
    nextSplits: readonly WorkoutSplit[],
    activeSplitId: string,
    toastTitleVi?: string
  ) => Promise<void>;
  selectActiveSplit: (splitId: string) => Promise<void>;
  workoutPlans: readonly WorkoutPlan[];
  activeWorkoutPlan: WorkoutPlan | null;
  selectedTodayDayId: string | null;
  selectTodayPlanDay: (planId: string, dayId: string | null) => void;
  todayReadiness: TodayReadinessState | null;
  applyTodayReadiness: (
    planId: string,
    dayId: string,
    input: ReadinessInput,
    readinessScore: number,
    status: ReadinessStatus
  ) => void;
  clearTodayReadiness: () => void;
  saveGeneratedWorkoutPlan: (plan: WorkoutPlan, activate?: boolean) => Promise<void>;
  selectActiveWorkoutPlan: (planId: string) => Promise<void>;
  deleteWorkoutPlan: (planId: string) => Promise<void>;
  swapExerciseInWorkoutPlan: (
    planId: string,
    dayId: string,
    plannedExerciseId: string,
    targetExerciseId: string
  ) => Promise<void>;
  applyProgressiveOverloadToPlan: (planId: string) => Promise<number>;
  applyOverloadToPlannedExercise: (
    planId: string,
    dayId: string,
    plannedExerciseId: string
  ) => Promise<void>;
  saveWorkoutLog: (
    log: WorkoutSessionLog,
    updated1RMs?: Readonly<Record<string, number>>
  ) => Promise<WorkoutSessionLog>;
  deleteWorkoutLog: (logId: string) => Promise<void>;
  exportBackup: (onProgress?: ProgressCallback) => Promise<BackupExportResult>;
  importBackup: (jsonText: string, onProgress?: ProgressCallback) => Promise<void>;
  resetDatabase: () => Promise<void>;
}

/**
 * Hook trung tâm quản lý vòng đời cơ sở dữ liệu cục bộ, giao diện Dark/Light,
 * chế độ Sàn tập (Gym Floor) và thông báo toàn ứng dụng.
 */
export function useAppDatabase(): UseAppDatabaseReturn {
  const initialPrefs = storageRepository.getQuickPreferences();

  const [database, setDatabase] = useState<AppDatabaseState | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUsingFallbackStorage, setIsUsingFallbackStorage] = useState<boolean>(false);
  const [activeTab, setActiveTabState] = useState<NavTabId>(initialPrefs.activeTab);
  const [theme, setTheme] = useState<ThemeMode>(initialPrefs.theme);
  const [gymFloorMode, setGymFloorMode] = useState<boolean>(initialPrefs.gymFloorMode);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [todayDaySelection, setTodayDaySelection] = useState<{
    planId: string;
    dayId: string;
  } | null>(() => {
    try {
      const raw = localStorageAdapter.getItem(TODAY_PLAN_DAY_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { planId?: unknown; dayId?: unknown };
      if (typeof parsed.planId === 'string' && typeof parsed.dayId === 'string') {
        return { planId: parsed.planId, dayId: parsed.dayId };
      }
    } catch {
      // Bỏ qua nếu dữ liệu cục bộ bị hỏng
    }
    return null;
  });

  const [todayReadinessState, setTodayReadinessState] = useState<TodayReadinessState | null>(
    () => {
      try {
        const raw = localStorageAdapter.getItem(TODAY_READINESS_KEY);
        if (!raw) return null;
        const parsed = TodayReadinessStateSchema.safeParse(JSON.parse(raw));
        if (!parsed.success) {
          localStorageAdapter.removeItem(TODAY_READINESS_KEY);
          return null;
        }
        // Chỉ áp dụng cho đúng ngày hôm nay; tự dọn nếu là dữ liệu của ngày cũ
        if (parsed.data.dateKey !== toLocalDateKey()) {
          localStorageAdapter.removeItem(TODAY_READINESS_KEY);
          return null;
        }
        return parsed.data;
      } catch {
        localStorageAdapter.removeItem(TODAY_READINESS_KEY);
        return null;
      }
    }
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (type: ToastType, titleVi: string, messageVi?: string) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, titleVi, messageVi }]);
      setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast]
  );

  // Đồng bộ thuộc tính CSS theme và chế độ Sàn tập lên thẻ <html>
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
      document.documentElement.setAttribute('data-mode', gymFloorMode ? 'gym-floor' : 'standard');
    }
  }, [theme, gymFloorMode]);

  // Tải dữ liệu lần đầu khi khởi động ứng dụng
  useEffect(() => {
    let mounted = true;

    async function init() {
      try {
        setIsLoading(true);
        const loaded = await storageRepository.loadState();
        if (!mounted) return;

        setDatabase(loaded);
        setTheme(loaded.userProfile.preferences.theme);
        setGymFloorMode(loaded.userProfile.preferences.gymFloorMode);
        setIsUsingFallbackStorage(storageRepository.getStorageHealth().isUsingMemoryFallback);
        setLoadError(null);
      } catch (error) {
        if (!mounted) return;
        const message =
          error instanceof Error ? error.message : 'Không thể khởi tạo cơ sở dữ liệu cục bộ.';
        loggerService.error('useAppDatabase', message, error);
        setLoadError(message);
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    void init();
    return () => {
      mounted = false;
    };
  }, []);

  const setActiveTab = useCallback((tab: NavTabId) => {
    setActiveTabState(tab);
    storageRepository.saveQuickPreferences({ activeTab: tab });
  }, []);

  const persistState = useCallback(async (nextState: AppDatabaseState) => {
    const saved = await storageRepository.saveState(nextState);
    setDatabase(saved);
    setIsUsingFallbackStorage(storageRepository.getStorageHealth().isUsingMemoryFallback);
    return saved;
  }, []);

  const toggleTheme = useCallback(async () => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    storageRepository.saveQuickPreferences({ theme: nextTheme });

    if (database) {
      await persistState({
        ...database,
        userProfile: {
          ...database.userProfile,
          preferences: {
            ...database.userProfile.preferences,
            theme: nextTheme,
          },
          updatedAt: nowIso(),
        },
      });
    }
  }, [database, persistState, theme]);

  const toggleGymFloorMode = useCallback(async () => {
    const nextMode = !gymFloorMode;
    setGymFloorMode(nextMode);
    storageRepository.saveQuickPreferences({ gymFloorMode: nextMode });

    if (database) {
      await persistState({
        ...database,
        userProfile: {
          ...database.userProfile,
          preferences: {
            ...database.userProfile.preferences,
            gymFloorMode: nextMode,
          },
          updatedAt: nowIso(),
        },
      });
    }

    pushToast(
      'info',
      nextMode ? 'Đã bật Chế độ Sàn tập' : 'Đã tắt Chế độ Sàn tập',
      nextMode
        ? 'Nút bấm và cỡ chữ được phóng to giúp thao tác dễ dàng khi đang tập.'
        : 'Giao diện trở về mật độ thông tin tiêu chuẩn.'
    );
  }, [database, gymFloorMode, persistState, pushToast]);

  const updateUserProfile = useCallback(
    async (updates: Partial<UserProfile>) => {
      if (!database) return;
      const mergedProfile: UserProfile = {
        ...database.userProfile,
        ...updates,
        preferences: {
          ...database.userProfile.preferences,
          ...(updates.preferences ?? {}),
        },
        audioSettings: {
          ...database.userProfile.audioSettings,
          ...(updates.audioSettings ?? {}),
        },
        updatedAt: nowIso(),
      };
      const saved = await persistState({
        ...database,
        userProfile: mergedProfile,
      });
      setTheme(saved.userProfile.preferences.theme);
      setGymFloorMode(saved.userProfile.preferences.gymFloorMode);
      pushToast('success', 'Đã lưu hồ sơ người tập', 'Thông tin cá nhân hóa đã được cập nhật.');
    },
    [database, persistState, pushToast]
  );

  const updateAudioSettings = useCallback(
    async (updates: Partial<AudioSettings>) => {
      if (!database) return;
      try {
        const nextAudioSettings: AudioSettings = {
          ...database.userProfile.audioSettings,
          ...updates,
        };
        const timestamp = nowIso();
        await persistState({
          ...database,
          userProfile: {
            ...database.userProfile,
            preferences: {
              ...database.userProfile.preferences,
              soundAlertsEnabled: nextAudioSettings.enabled,
            },
            audioSettings: nextAudioSettings,
            updatedAt: timestamp,
          },
        });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể lưu tùy chọn âm thanh.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Lưu tùy chọn âm thanh thất bại', message);
      }
    },
    [database, persistState, pushToast]
  );

  const updateEquipmentState = useCallback(
    async (
      nextProfiles: readonly EquipmentProfile[],
      activeProfileId: string,
      toastTitleVi = 'Đã lưu cấu hình thiết bị'
    ) => {
      if (!database) return;
      try {
        const timestamp = nowIso();
        const resolvedList = nextProfiles.map((profile) =>
          profile.id === activeProfileId ? { ...profile, updatedAt: timestamp } : profile
        );
        const activeProfile =
          resolvedList.find((profile) => profile.id === activeProfileId) ??
          resolvedList[0] ??
          database.equipmentProfile;

        await persistState({
          ...database,
          equipmentProfile: activeProfile,
          equipmentProfiles: resolvedList,
          userProfile: {
            ...database.userProfile,
            activeEquipmentProfileId: activeProfile.id,
            updatedAt: timestamp,
          },
        });

        pushToast(
          'success',
          toastTitleVi,
          `Đang áp dụng bộ dụng cụ "${activeProfile.nameVi}".`
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể lưu cấu hình thiết bị.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Lưu thiết bị thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast]
  );

  const selectEquipmentProfile = useCallback(
    async (profileId: string) => {
      if (!database) return;
      const target = database.equipmentProfiles.find((item) => item.id === profileId);
      if (!target) {
        pushToast('warning', 'Không tìm thấy cấu hình thiết bị', 'Vui lòng chọn lại bộ dụng cụ khác.');
        return;
      }
      await updateEquipmentState(
        database.equipmentProfiles,
        target.id,
        'Đã chuyển bộ dụng cụ tập luyện'
      );
    },
    [database, pushToast, updateEquipmentState]
  );

  const updateInjuryProfile = useCallback(
    async (
      nextInjuries: readonly InjuryRecord[],
      toastTitleVi = 'Đã cập nhật hồ sơ chấn thương'
    ) => {
      if (!database) return;
      try {
        const timestamp = nowIso();
        const normalizedInjuries: InjuryRecord[] = nextInjuries.map((record) => ({
          ...record,
          notesVi: record.notesVi.trim().slice(0, 300),
          resolvedAt: record.isActive ? null : (record.resolvedAt ?? timestamp),
        }));

        await persistState({
          ...database,
          injuries: normalizedInjuries,
        });

        const activeCount = normalizedInjuries.filter((item) => item.isActive).length;
        pushToast(
          activeCount > 0 ? 'info' : 'success',
          toastTitleVi,
          activeCount > 0
            ? `Đang kích hoạt bảo vệ cho ${activeCount} vùng chấn thương / hạn chế.`
            : 'Hiện không còn vùng hạn chế nào đang bật.'
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể lưu hồ sơ chấn thương.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Lưu hồ sơ chấn thương thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast]
  );

  const updateSplitsState = useCallback(
    async (
      nextSplits: readonly WorkoutSplit[],
      nextActiveSplitId: string,
      toastTitleVi = 'Đã lưu lịch chia nhóm cơ'
    ) => {
      if (!database) return;
      try {
        const timestamp = nowIso();
        const resolvedList = nextSplits.map((split) =>
          split.id === nextActiveSplitId ? { ...split, updatedAt: timestamp } : split
        );
        const activeSplit =
          resolvedList.find((split) => split.id === nextActiveSplitId) ??
          resolvedList[0];

        if (!activeSplit) {
          throw new Error('Danh sách lịch chia nhóm cơ không được để trống.');
        }

        await persistState({
          ...database,
          customSplits: resolvedList,
          userProfile: {
            ...database.userProfile,
            activeSplitId: activeSplit.id,
            weeklyTargetSessions: activeSplit.days.length,
            updatedAt: timestamp,
          },
        });

        pushToast(
          'success',
          toastTitleVi,
          `Đang áp dụng lịch "${activeSplit.nameVi}" (${activeSplit.days.length} buổi/tuần).`
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể lưu lịch chia nhóm cơ.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Lưu lịch chia nhóm cơ thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast]
  );

  const selectActiveSplit = useCallback(
    async (splitId: string) => {
      if (!database) return;
      const target = database.customSplits.find((item) => item.id === splitId);
      if (!target) {
        pushToast('warning', 'Không tìm thấy lịch tập', 'Vui lòng chọn lại lịch chia nhóm cơ khác.');
        return;
      }
      await updateSplitsState(
        database.customSplits,
        target.id,
        'Đã chuyển lịch chia nhóm cơ'
      );
    },
    [database, pushToast, updateSplitsState]
  );

  const selectTodayPlanDay = useCallback((planId: string, dayId: string | null) => {
    if (!dayId) {
      setTodayDaySelection(null);
      localStorageAdapter.removeItem(TODAY_PLAN_DAY_KEY);
      return;
    }
    const nextSelection = { planId, dayId };
    setTodayDaySelection(nextSelection);
    localStorageAdapter.setItem(TODAY_PLAN_DAY_KEY, JSON.stringify(nextSelection));
  }, []);

  const saveGeneratedWorkoutPlan = useCallback(
    async (plan: WorkoutPlan, activate = true) => {
      if (!database) return;
      try {
        const timestamp = nowIso();
        const planToSave: WorkoutPlan = {
          ...plan,
          isActive: activate,
          updatedAt: timestamp,
        };

        const existingOthers = database.workoutPlans
          .filter((item) => item.id !== plan.id)
          .map((item) => (activate ? { ...item, isActive: false } : item));

        // Đưa giáo án mới lên đầu và giữ tối đa 15 giáo án gần nhất
        const nextPlans = [planToSave, ...existingOthers].slice(0, 15);

        await persistState({
          ...database,
          workoutPlans: nextPlans,
          userProfile: {
            ...database.userProfile,
            goal: plan.goal,
            defaultSessionMinutes:
              plan.sessionDurationMinutes ?? database.userProfile.defaultSessionMinutes,
            updatedAt: timestamp,
          },
        });

        // Đặt buổi đầu tiên làm gợi ý mặc định nếu chuyển sang giáo án mới
        if (activate && planToSave.days[0]) {
          selectTodayPlanDay(planToSave.id, planToSave.days[0].id);
        }

        if (planToSave.warningsVi && planToSave.warningsVi.length > 0) {
          pushToast(
            'warning',
            'Đã sinh giáo án kèm lưu ý an toàn',
            planToSave.warningsVi[0]
          );
        } else {
          pushToast(
            'success',
            'Đã sinh & kích hoạt giáo án mới',
            `Giáo án "${planToSave.nameVi}" đã sẵn sàng (${planToSave.days.length} buổi/tuần).`
          );
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể lưu giáo án tập luyện.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Lưu giáo án thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast, selectTodayPlanDay]
  );

  const selectActiveWorkoutPlan = useCallback(
    async (planId: string) => {
      if (!database) return;
      try {
        const target = database.workoutPlans.find((item) => item.id === planId);
        if (!target) {
          pushToast('warning', 'Không tìm thấy giáo án', 'Vui lòng chọn một giáo án khác.');
          return;
        }
        const timestamp = nowIso();
        const nextPlans = database.workoutPlans.map((item) => ({
          ...item,
          isActive: item.id === planId,
          updatedAt: item.id === planId ? timestamp : item.updatedAt,
        }));
        await persistState({
          ...database,
          workoutPlans: nextPlans,
        });
        pushToast('success', 'Đã kích hoạt giáo án', `Đang áp dụng "${target.nameVi}".`);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể chuyển giáo án đang dùng.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Chuyển giáo án thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast]
  );

  const deleteWorkoutPlan = useCallback(
    async (planId: string) => {
      if (!database) return;
      try {
        const remaining = database.workoutPlans.filter((item) => item.id !== planId);
        const hasActive = remaining.some((item) => item.isActive);
        const normalizedRemaining =
          !hasActive && remaining.length > 0
            ? remaining.map((item, idx) => ({ ...item, isActive: idx === 0 }))
            : remaining;

        await persistState({
          ...database,
          workoutPlans: normalizedRemaining,
        });
        if (todayDaySelection?.planId === planId) {
          selectTodayPlanDay(planId, null);
        }
        pushToast('info', 'Đã xóa giáo án', 'Danh sách giáo án đã được cập nhật.');
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể xóa giáo án tập luyện.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Xóa giáo án thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast, selectTodayPlanDay, todayDaySelection]
  );

  const swapExerciseInWorkoutPlan = useCallback(
    async (
      planId: string,
      dayId: string,
      plannedExerciseId: string,
      targetExerciseId: string
    ) => {
      if (!database) return;
      try {
        const targetPlan = database.workoutPlans.find((item) => item.id === planId);
        if (!targetPlan) {
          throw new Error('Không tìm thấy giáo án cần đổi bài tập.');
        }

        const targetDay = targetPlan.days.find((day) => day.id === dayId);
        if (!targetDay) {
          throw new Error('Không tìm thấy ngày tập trong giáo án.');
        }

        const sourcePlanned = targetDay.exercises.find((ex) => ex.id === plannedExerciseId);
        if (!sourcePlanned) {
          throw new Error('Không tìm thấy bài tập gốc cần đổi.');
        }

        const targetExercise = getExerciseById(targetExerciseId);
        if (!targetExercise) {
          throw new Error('Không tìm thấy bài tập thay thế trong danh mục.');
        }

        const swapped = swapPlannedExercise(
          sourcePlanned,
          targetExercise,
          database.userProfile,
          database.equipmentProfile,
          database.injuries,
          { planGoal: targetPlan.goal }
        );

        const updatedPlan = applyExerciseSwapToPlan(
          targetPlan,
          dayId,
          plannedExerciseId,
          swapped
        );

        const nextPlans = database.workoutPlans.map((plan) =>
          plan.id === planId ? updatedPlan : plan
        );

        await persistState({
          ...database,
          workoutPlans: nextPlans,
        });

        pushToast(
          'success',
          'Đã đổi bài tập thành công',
          `Đã thay thế sang "${formatBilingualExerciseName(targetExercise)}" và cập nhật tải trọng.`
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể đổi bài tập trong giáo án.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Đổi bài tập thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast]
  );

  const applyProgressiveOverloadToPlan = useCallback(
    async (planId: string): Promise<number> => {
      if (!database) return 0;
      try {
        const targetPlan = database.workoutPlans.find((item) => item.id === planId);
        if (!targetPlan) {
          throw new Error('Không tìm thấy giáo án cần cập nhật lũy tiến.');
        }

        const result = applyOverloadSuggestionsToPlan(
          targetPlan,
          database.workoutLogs,
          EXERCISE_BY_ID,
          database.equipmentProfile
        );

        const nextPlans = database.workoutPlans.map((plan) =>
          plan.id === planId ? result.updatedPlan : plan
        );

        await persistState({
          ...database,
          workoutPlans: nextPlans,
        });

        pushToast(
          result.changes.length > 0 ? 'success' : 'info',
          'Đã cập nhật lũy tiến từ nhật ký',
          result.summaryVi
        );

        return result.changes.length;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể cập nhật lũy tiến cho giáo án.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Cập nhật lũy tiến thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast]
  );

  const applyOverloadToPlannedExercise = useCallback(
    async (planId: string, dayId: string, plannedExerciseId: string) => {
      if (!database) return;
      try {
        const targetPlan = database.workoutPlans.find((item) => item.id === planId);
        if (!targetPlan) {
          throw new Error('Không tìm thấy giáo án.');
        }
        const targetDay = targetPlan.days.find((day) => day.id === dayId);
        if (!targetDay) {
          throw new Error('Không tìm thấy ngày tập trong giáo án.');
        }
        const planned = targetDay.exercises.find((ex) => ex.id === plannedExerciseId);
        if (!planned) {
          throw new Error('Không tìm thấy bài tập cần áp dụng lũy tiến.');
        }
        const exercise = getExerciseById(planned.exerciseId);
        if (!exercise) {
          throw new Error('Không tìm thấy thông tin bài tập trong danh mục.');
        }

        const suggestion = evaluateProgressiveOverload(
          exercise,
          planned,
          database.workoutLogs,
          database.equipmentProfile
        );

        const updatedPlan: WorkoutPlan = {
          ...targetPlan,
          updatedAt: nowIso(),
          days: targetPlan.days.map((day) =>
            day.id !== dayId
              ? day
              : {
                  ...day,
                  exercises: day.exercises.map((item) =>
                    item.id !== plannedExerciseId
                      ? item
                      : {
                          ...item,
                          recommendedWeightKg: suggestion.nextWeightKg,
                          targetRepMin: suggestion.nextRepMin,
                          targetRepMax: suggestion.nextRepMax,
                        }
                  ),
                }
          ),
        };

        await persistState({
          ...database,
          workoutPlans: database.workoutPlans.map((plan) =>
            plan.id === planId ? updatedPlan : plan
          ),
        });

        pushToast(
          'success',
          `Đã áp dụng lũy tiến cho ${exercise.nameVi}`,
          suggestion.reasonVi
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể áp dụng gợi ý lũy tiến.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Áp dụng lũy tiến thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast]
  );

  const exportBackup = useCallback(
    async (onProgress?: ProgressCallback): Promise<BackupExportResult> => {
      if (!database) {
        throw new Error('Cơ sở dữ liệu chưa sẵn sàng để xuất sao lưu.');
      }
      const result = await exportDatabaseToJson(database, onProgress);
      pushToast('success', 'Xuất sao lưu thành công', `Đã tạo tệp ${result.fileName}`);
      return result;
    },
    [database, pushToast]
  );

  const importBackup = useCallback(
    async (jsonText: string, onProgress?: ProgressCallback) => {
      const imported = await importDatabaseFromJson(jsonText, onProgress);
      const saved = await persistState(imported);
      setTheme(saved.userProfile.preferences.theme);
      setGymFloorMode(saved.userProfile.preferences.gymFloorMode);
      pushToast(
        'success',
        'Khôi phục dữ liệu thành công',
        'Toàn bộ hồ sơ và nhật ký tập luyện đã được nạp lại an toàn.'
      );
    },
    [persistState, pushToast]
  );

  const resetDatabase = useCallback(async () => {
    const fresh = await storageRepository.resetState();
    setDatabase(fresh);
    setTheme(fresh.userProfile.preferences.theme);
    setGymFloorMode(fresh.userProfile.preferences.gymFloorMode);
    setTodayReadinessState(null);
    localStorageAdapter.removeItem(TODAY_READINESS_KEY);
    pushToast('warning', 'Đã đặt lại dữ liệu', 'Ứng dụng đã trở về trạng thái mặc định ban đầu.');
  }, [pushToast]);

  const applyTodayReadiness = useCallback(
    (
      planId: string,
      dayId: string,
      input: ReadinessInput,
      readinessScore: number,
      status: ReadinessStatus
    ) => {
      const nextRecord: TodayReadinessState = {
        dateKey: toLocalDateKey(),
        planId,
        dayId,
        input: { ...input },
        readinessScore: Math.round(Math.min(100, Math.max(0, readinessScore))),
        status,
        appliedAt: nowIso(),
      };
      setTodayReadinessState(nextRecord);
      localStorageAdapter.setItem(TODAY_READINESS_KEY, JSON.stringify(nextRecord));
      pushToast(
        status === 'high_fatigue' ? 'warning' : 'success',
        'Đã áp dụng điều chỉnh cho buổi tập hôm nay',
        `Điểm sẵn sàng ${nextRecord.readinessScore}% — Giáo án gốc vẫn được giữ nguyên.`
      );
    },
    [pushToast]
  );

  const clearTodayReadiness = useCallback(() => {
    setTodayReadinessState(null);
    localStorageAdapter.removeItem(TODAY_READINESS_KEY);
    pushToast(
      'info',
      'Đã khôi phục giáo án gốc',
      'Buổi tập hôm nay đã quay về thông số nguyên bản chưa điều chỉnh.'
    );
  }, [pushToast]);

  const saveWorkoutLog = useCallback(
    async (
      log: WorkoutSessionLog,
      updated1RMs?: Readonly<Record<string, number>>
    ): Promise<WorkoutSessionLog> => {
      if (!database) {
        throw new Error('Cơ sở dữ liệu chưa sẵn sàng để lưu nhật ký buổi tập.');
      }
      try {
        const parsed = WorkoutSessionLogSchema.safeParse(log);
        if (!parsed.success) {
          throw new Error(
            parsed.error.issues[0]?.message ?? 'Dữ liệu nhật ký buổi tập không hợp lệ.'
          );
        }
        const validLog = parsed.data;
        const timestamp = nowIso();

        const nextEstimated1RMs: Record<string, number> = {
          ...database.userProfile.estimated1RMs,
        };

        if (updated1RMs) {
          for (const [exerciseId, value] of Object.entries(updated1RMs)) {
            if (Number.isFinite(value) && value > (nextEstimated1RMs[exerciseId] ?? 0)) {
              nextEstimated1RMs[exerciseId] = Number(value.toFixed(1));
            }
          }
        }

        if (validLog.status === 'completed') {
          for (const entry of validLog.entries) {
            for (const setItem of entry.sets) {
              if (!setItem.isCompleted || setItem.setType === 'warmup') continue;
              if (setItem.weight <= 0 || setItem.reps <= 0) continue;
              const weightKg =
                setItem.unit === 'kg' ? setItem.weight : toKilograms(setItem.weight, 'lb');
              const est1RM =
                typeof setItem.estimated1RM === 'number' && setItem.estimated1RM > 0
                  ? setItem.estimated1RM
                  : estimate1RM(weightKg, setItem.reps);
              if (est1RM > (nextEstimated1RMs[entry.exerciseId] ?? 0)) {
                nextEstimated1RMs[entry.exerciseId] = Number(est1RM.toFixed(1));
              }
            }
          }
        }

        const existingIndex = database.workoutLogs.findIndex((item) => item.id === validLog.id);
        const nextLogs =
          existingIndex >= 0
            ? database.workoutLogs.map((item) => (item.id === validLog.id ? validLog : item))
            : [validLog, ...database.workoutLogs];

        const saved = await persistState({
          ...database,
          workoutLogs: nextLogs,
          userProfile: {
            ...database.userProfile,
            estimated1RMs: nextEstimated1RMs,
            updatedAt: timestamp,
          },
        });

        const prCount = validLog.personalRecords?.length ?? 0;
        pushToast(
          'success',
          prCount > 0
            ? `Hoàn thành buổi tập • ${prCount} kỷ lục cá nhân mới!`
            : 'Đã lưu nhật ký buổi tập',
          prCount > 0
            ? `Buổi "${validLog.titleVi}" đã được lưu kèm ${prCount} PR mới.`
            : `Buổi "${validLog.titleVi}" đã được lưu an toàn vào lịch sử.`
        );

        return saved.workoutLogs.find((item) => item.id === validLog.id) ?? validLog;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể lưu nhật ký buổi tập.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Lưu nhật ký buổi tập thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast]
  );

  const deleteWorkoutLog = useCallback(
    async (logId: string) => {
      if (!database) return;
      try {
        const nextLogs = database.workoutLogs.filter((item) => item.id !== logId);
        await persistState({
          ...database,
          workoutLogs: nextLogs,
        });
        pushToast('info', 'Đã xóa nhật ký buổi tập', 'Lịch sử tập luyện đã được cập nhật.');
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Không thể xóa nhật ký buổi tập.';
        loggerService.error('useAppDatabase', message, error);
        pushToast('error', 'Xóa nhật ký buổi tập thất bại', message);
        throw error;
      }
    },
    [database, persistState, pushToast]
  );

  const workoutPlans = database?.workoutPlans ?? [];
  const activeWorkoutPlan =
    workoutPlans.find((plan) => plan.isActive) ?? workoutPlans[0] ?? null;
  const selectedTodayDayId =
    activeWorkoutPlan &&
    todayDaySelection?.planId === activeWorkoutPlan.id &&
    activeWorkoutPlan.days.some((day) => day.id === todayDaySelection.dayId)
      ? todayDaySelection.dayId
      : null;

  const todayReadiness =
    todayReadinessState &&
    todayReadinessState.dateKey === toLocalDateKey() &&
    activeWorkoutPlan &&
    todayReadinessState.planId === activeWorkoutPlan.id &&
    activeWorkoutPlan.days.some((day) => day.id === todayReadinessState.dayId)
      ? todayReadinessState
      : null;

  return {
    database,
    isLoading,
    loadError,
    isUsingFallbackStorage,
    activeTab,
    setActiveTab,
    theme,
    gymFloorMode,
    toasts,
    pushToast,
    dismissToast,
    toggleTheme,
    toggleGymFloorMode,
    updateUserProfile,
    updateAudioSettings,
    updateEquipmentState,
    selectEquipmentProfile,
    injuryProfile: database?.injuries ?? [],
    updateInjuryProfile,
    customSplits: database?.customSplits ?? [],
    activeSplitId: database?.userProfile.activeSplitId ?? 'upper-lower-4',
    updateSplitsState,
    selectActiveSplit,
    workoutPlans,
    activeWorkoutPlan,
    selectedTodayDayId,
    selectTodayPlanDay,
    todayReadiness,
    applyTodayReadiness,
    clearTodayReadiness,
    saveGeneratedWorkoutPlan,
    selectActiveWorkoutPlan,
    deleteWorkoutPlan,
    swapExerciseInWorkoutPlan,
    applyProgressiveOverloadToPlan,
    applyOverloadToPlannedExercise,
    saveWorkoutLog,
    deleteWorkoutLog,
    exportBackup,
    importBackup,
    resetDatabase,
  };
}
