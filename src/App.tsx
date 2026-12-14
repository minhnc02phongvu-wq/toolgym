import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Database,
  Disc,
  Dumbbell,
  Layers,
  Maximize2,
  Play,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  ALL_MUSCLE_IDS,
  BODY_REGION_LABELS_VI,
  EQUIPMENT_LABELS_VI,
  MUSCLE_METADATA,
} from '@/data/constants/muscleMetadata';
import { ALL_EXERCISES, EXERCISE_BY_ID, getExerciseById, searchExercises } from '@/data/exercises';
import { EXERCISE_VISUAL_MAP } from '@/data/exercises/exerciseVisualMap';
import { INJURY_GUIDELINES } from '@/data/presets/injuryGuidelines';
import { filterExercisesByEquipment } from '@/domain/engines/equipmentFilterEngine';
import {
  evaluateExerciseSafety,
  filterSafeExercises,
} from '@/domain/engines/injuryFilterEngine';
import { adjustSessionForReadiness } from '@/domain/engines/readinessAdjusterEngine';
import { suggestTodayPlanDay } from '@/domain/engines/workoutGeneratorEngine';
import {
  DEFAULT_AUDIO_SETTINGS,
  formatBilingualExerciseName,
  type Exercise,
  type MuscleGroupId,
  type PlannedExercise,
  type TodayReadinessState,
  type WorkoutDayPlan,
} from '@/domain/schemas';
import { convertWeight, formatWeight } from '@/domain/utils/unitConversion';
import { useAppDatabase } from '@/hooks/useAppDatabase';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useRestTimer } from '@/hooks/useRestTimer';
import { useWorkoutSession } from '@/hooks/useWorkoutSession';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { ProgressBar } from '@/components/common/ProgressBar';
import { ToastNotification } from '@/components/common/ToastNotification';
import { AppShell } from '@/components/layout/AppShell';
import { SettingsBackupModal } from '@/components/layout/SettingsBackupModal';
import { GymFloorModeView } from '@/components/workout/GymFloorModeView';
import { QuickWorkoutLogger } from '@/components/workout/QuickWorkoutLogger';
import { RestTimerBar } from '@/components/workout/RestTimerBar';
import { AnalyticsDashboard } from '@/components/analytics/AnalyticsDashboard';
import { MuscleRecoveryView } from '@/components/analytics/MuscleRecoveryView';
import { VolumeLoadPreviewPanel } from '@/components/calculators/VolumeLoadPreviewPanel';
import { ExerciseMotionSvg } from '@/components/visual/ExerciseMotionSvg';
import { ExerciseVisualGuideModal } from '@/components/visual/ExerciseVisualGuideModal';
import { MuscleBodyMapSvg } from '@/components/visual/MuscleBodyMapSvg';
import { PlateMathVisualModal } from '@/components/visual/PlateMathVisualModal';
import { QuickFormCuesCard } from '@/components/visual/QuickFormCuesCard';
import { EquipmentProfilePanel } from '@/components/planner/EquipmentProfilePanel';
import { GeneratorWizardModal } from '@/components/planner/GeneratorWizardModal';
import { InjuryManagerPanel } from '@/components/planner/InjuryManagerPanel';
import type { PlateMathLaunchPayload } from '@/components/planner/PlannedExerciseCard';
import { ReadinessCheckModal } from '@/components/planner/ReadinessCheckModal';
import { SplitCustomizerPanel } from '@/components/planner/SplitCustomizerPanel';
import { WorkoutPlannerView } from '@/components/planner/WorkoutPlannerView';

const DIFFICULTY_VI: Record<Exercise['difficulty'], string> = {
  beginner: 'Cơ bản',
  intermediate: 'Trung cấp',
  advanced: 'Nâng cao',
};

/**
 * Thẻ hiển thị nhanh hình minh họa vector SVG của bài tập.
 */
const ExerciseMiniSvg: React.FC<{ svgVisualId: string }> = ({ svgVisualId }) => {
  const visual = EXERCISE_VISUAL_MAP[svgVisualId];
  if (!visual) {
    return null;
  }

  return (
    <svg
      viewBox={visual.viewBox}
      className="w-24 h-16 rounded-control bg-bg-primary border border-border-subtle shrink-0"
      role="img"
      aria-label={visual.titleVi}
    >
      {visual.basePaths.map((d, idx) => (
        <path
          key={`base-${idx}`}
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="text-text-muted"
          strokeLinecap="round"
        />
      ))}
      {visual.motionPaths.map((d, idx) => (
        <path
          key={`motion-${idx}`}
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          className="text-accent-primary"
          strokeLinecap="round"
        />
      ))}
      <circle
        cx={visual.focalPoint.x}
        cy={visual.focalPoint.y}
        r="3.5"
        className="fill-status-warning"
      />
    </svg>
  );
};

/**
 * Nội dung chính của ứng dụng sau khi vượt qua ErrorBoundary.
 */
const ToolGymContent: React.FC = () => {
  const {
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
    injuryProfile,
    updateInjuryProfile,
    customSplits,
    activeSplitId,
    updateSplitsState,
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
  } = useAppDatabase();

  const restTimer = useRestTimer({
    audioSettings: database?.userProfile.audioSettings ?? DEFAULT_AUDIO_SETTINGS,
    defaultRestSeconds: database?.userProfile.preferences.defaultRestSeconds ?? 90,
  });

  const workoutSession = useWorkoutSession({
    userProfile: database?.userProfile ?? null,
    equipmentProfile: database?.equipmentProfile ?? null,
    injuries: injuryProfile,
    workoutLogs: database?.workoutLogs ?? [],
    activePlanId: activeWorkoutPlan?.id ?? null,
    onSetCompleted: (restSeconds, exerciseNameVi) => {
      const autoStart = database?.userProfile.preferences.autoStartRestTimer ?? true;
      if (autoStart) {
        restTimer.start(restSeconds, exerciseNameVi);
      }
    },
    onSaveWorkoutLog: saveWorkoutLog,
  });

  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isGeneratorWizardOpen, setIsGeneratorWizardOpen] = useState(false);
  const [isReadinessModalOpen, setIsReadinessModalOpen] = useState(false);
  const [readinessTargetDayId, setReadinessTargetDayId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMuscleFilter, setSelectedMuscleFilter] = useState<MuscleGroupId | 'all'>('all');
  const [onlyAvailableEquipment, setOnlyAvailableEquipment] = useState<boolean>(false);
  const [injuryFilterMode, setInjuryFilterMode] = useState<
    'all' | 'exclude_contraindicated' | 'safe_only'
  >('all');
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(
    ALL_EXERCISES[0] ?? null
  );
  const [recoveryOverrides, setRecoveryOverrides] = useState<Partial<Record<MuscleGroupId, number>>>(() => {
    try {
      const raw = window.localStorage.getItem('tool_gym_recovery_overrides_v1');
      if (!raw) return {};
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Partial<Record<MuscleGroupId, number>>;
      }
    } catch {
      // Bỏ qua lỗi đọc localStorage
    }
    return {};
  });

  const handleChangeRecoveryOverride = (muscleId: MuscleGroupId, deltaPercent: number | null) => {
    setRecoveryOverrides((prev) => {
      const next = { ...prev };
      if (deltaPercent === null || deltaPercent === 0) {
        delete next[muscleId];
      } else {
        next[muscleId] = deltaPercent;
      }
      try {
        window.localStorage.setItem('tool_gym_recovery_overrides_v1', JSON.stringify(next));
      } catch {
        // Bỏ qua lỗi ghi localStorage
      }
      return next;
    });
  };

  const handleResetAllRecoveryOverrides = () => {
    setRecoveryOverrides({});
    try {
      window.localStorage.removeItem('tool_gym_recovery_overrides_v1');
    } catch {
      // Bỏ qua lỗi xóa localStorage
    }
  };

  const [isLibraryGuideModalOpen, setIsLibraryGuideModalOpen] = useState(false);
  const [plateMathModalState, setPlateMathModalState] = useState<{
    isOpen: boolean;
    targetWeightKg?: number;
    barWeightKg?: number;
    exerciseNameVi?: string;
  }>({ isOpen: false });

  const openGlobalPlateMath = () => {
    setPlateMathModalState({
      isOpen: true,
      targetWeightKg: 60,
      barWeightKg: database?.equipmentProfile.barbellWeightKg ?? 20,
      exerciseNameVi: undefined,
    });
  };

  const openExercisePlateMath = (payload: PlateMathLaunchPayload) => {
    setPlateMathModalState({
      isOpen: true,
      targetWeightKg: payload.targetWeightKg,
      barWeightKg: payload.barWeightKg,
      exerciseNameVi: formatBilingualExerciseName(payload.exercise),
    });
  };

  const activeInjuryCount = useMemo(
    () => injuryProfile.filter((item) => item.isActive).length,
    [injuryProfile]
  );

  const filteredExercises = useMemo(() => {
    const byText = searchExercises(searchQuery);
    const byMuscle =
      selectedMuscleFilter === 'all'
        ? byText
        : byText.filter(
            (ex) =>
              ex.primaryMuscles.includes(selectedMuscleFilter) ||
              ex.secondaryMuscles.includes(selectedMuscleFilter)
          );
    const byEquipment =
      !onlyAvailableEquipment || !database
        ? byMuscle
        : filterExercisesByEquipment(byMuscle, database.equipmentProfile);

    if (injuryFilterMode === 'exclude_contraindicated') {
      return filterSafeExercises(byEquipment, injuryProfile, { includeCaution: true });
    }
    if (injuryFilterMode === 'safe_only') {
      return filterSafeExercises(byEquipment, injuryProfile, { includeCaution: false });
    }
    return byEquipment;
  }, [
    searchQuery,
    selectedMuscleFilter,
    onlyAvailableEquipment,
    injuryFilterMode,
    injuryProfile,
    database,
  ]);

  const selectedExerciseSafety = useMemo(
    () => (selectedExercise ? evaluateExerciseSafety(selectedExercise, injuryProfile) : null),
    [selectedExercise, injuryProfile]
  );

  const activeSplit = useMemo(
    () => customSplits.find((item) => item.id === activeSplitId) ?? customSplits[0] ?? null,
    [customSplits, activeSplitId]
  );

  const todayPlanSummary = useMemo(() => {
    if (!activeWorkoutPlan || !database) return null;
    const autoSuggestion = suggestTodayPlanDay(activeWorkoutPlan, database.workoutLogs);
    const chosenDay =
      (selectedTodayDayId
        ? activeWorkoutPlan.days.find((day) => day.id === selectedTodayDayId)
        : null) ??
      autoSuggestion?.suggestedDay ??
      activeWorkoutPlan.days[0] ??
      null;

    if (!chosenDay) return null;
    const isManualOverride =
      Boolean(selectedTodayDayId) && chosenDay.id !== autoSuggestion?.suggestedDay.id;

    const isReadinessActiveForToday =
      Boolean(todayReadiness) &&
      todayReadiness?.planId === activeWorkoutPlan.id &&
      todayReadiness?.dayId === chosenDay.id;

    const readinessAdjustment =
      isReadinessActiveForToday && todayReadiness
        ? adjustSessionForReadiness(
            chosenDay.exercises,
            todayReadiness.input,
            EXERCISE_BY_ID,
            database.equipmentProfile,
            { boostPeakRpe: true }
          )
        : null;

    const exercisesToDisplay = readinessAdjustment
      ? readinessAdjustment.adjustedExercises
      : chosenDay.exercises;

    const totalSets = readinessAdjustment
      ? readinessAdjustment.adjustedTotalSets
      : chosenDay.totalSets && chosenDay.totalSets > 0
        ? chosenDay.totalSets
        : chosenDay.exercises.reduce((sum, ex) => sum + ex.targetSets, 0);

    const estimatedMinutes = readinessAdjustment
      ? readinessAdjustment.estimatedMinutes
      : chosenDay.estimatedMinutes;

    return {
      plan: activeWorkoutPlan,
      day: chosenDay,
      exercisesToDisplay,
      totalSets,
      estimatedMinutes,
      readinessAdjustment,
      reasonVi: isManualOverride
        ? 'Buổi tập bạn đã chủ động chọn cho hôm nay.'
        : autoSuggestion?.reasonVi ?? 'Buổi tập được gợi ý cho hôm nay.',
    };
  }, [activeWorkoutPlan, database, selectedTodayDayId, todayReadiness]);

  const readinessModalTargetDay = useMemo(() => {
    if (!activeWorkoutPlan) return null;
    if (readinessTargetDayId) {
      const matched = activeWorkoutPlan.days.find((day) => day.id === readinessTargetDayId);
      if (matched) return matched;
    }
    return todayPlanSummary?.day ?? activeWorkoutPlan.days[0] ?? null;
  }, [activeWorkoutPlan, readinessTargetDayId, todayPlanSummary]);

  const openReadinessModal = (dayId?: string) => {
    setReadinessTargetDayId(dayId ?? todayPlanSummary?.day.id ?? null);
    setIsReadinessModalOpen(true);
  };

  const handleStartWorkoutDay = (
    day: WorkoutDayPlan,
    exercises: readonly PlannedExercise[],
    readiness?: TodayReadinessState | null
  ) => {
    if (workoutSession.activeSession?.planDayId === day.id) {
      setActiveTab('workout-log');
      pushToast(
        'info',
        'Tiếp tục buổi tập đang diễn ra',
        `Bạn đang ghi nhật ký cho "${workoutSession.activeSession.titleVi}".`
      );
      return;
    }

    workoutSession.startSessionFromPlanDay(
      day,
      exercises,
      readiness ?? null,
      activeWorkoutPlan?.id ?? null
    );
    setActiveTab('workout-log');
    pushToast(
      'success',
      'Đã bắt đầu buổi tập',
      `Đang ghi nhật ký cho "${day.dayLabelVi}". Nhấn Enter trong ô Rep để hoàn thành hiệp nhanh!`
    );
  };

  const handleStartTodayFromGymFloor = () => {
    if (todayPlanSummary && todayPlanSummary.exercisesToDisplay.length > 0) {
      workoutSession.startSessionFromPlanDay(
        todayPlanSummary.day,
        todayPlanSummary.exercisesToDisplay,
        todayPlanSummary.readinessAdjustment ? todayReadiness : null,
        activeWorkoutPlan?.id ?? null
      );
      pushToast(
        'success',
        'Đã bắt đầu buổi tập trên Sàn tập',
        `Đang hiển thị "${todayPlanSummary.day.dayLabelVi}" ở chế độ chữ lớn.`
      );
      return;
    }

    workoutSession.startQuickEmptySession('Buổi tập tự do');
    pushToast('success', 'Đã tạo buổi tập tự do trên Sàn tập');
  };

  useKeyboardShortcuts({
    enabled: !isLoading && !loadError && Boolean(database),
    onToggleGymFloorMode: () => {
      void toggleGymFloorMode();
    },
    onEscape: () => {
      if (gymFloorMode) {
        void toggleGymFloorMode();
      }
    },
    // Khi đang ở tab workout-log (không ở Gym Floor Mode), QuickWorkoutLogger đã tự đăng ký phím tắt Rest Timer
    onToggleRestTimerPause:
      gymFloorMode || activeTab !== 'workout-log'
        ? () => {
            if (restTimer.status === 'running') {
              restTimer.pause();
            } else if (restTimer.status === 'paused') {
              restTimer.resume();
            }
          }
        : undefined,
    onIncreaseRestTime:
      gymFloorMode || activeTab !== 'workout-log' ? () => restTimer.addSeconds(15) : undefined,
    onDecreaseRestTime:
      gymFloorMode || activeTab !== 'workout-log' ? () => restTimer.addSeconds(-15) : undefined,
    onSkipRestTimer:
      gymFloorMode || activeTab !== 'workout-log' ? () => restTimer.skip() : undefined,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex items-center justify-center p-6">
        <div className="max-w-sm w-full space-y-4 text-center">
          <Dumbbell className="w-10 h-10 text-accent-primary mx-auto animate-pulse" />
          <p className="text-sm font-medium text-text-secondary">
            Đang nạp cơ sở dữ liệu cục bộ Tool Gym...
          </p>
          <ProgressBar value={65} labelVi="Đang đồng bộ bộ nhớ trình duyệt" />
        </div>
      </div>
    );
  }

  if (loadError || !database) {
    return (
      <div className="min-h-screen bg-bg-primary text-text-primary flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-bg-surface border border-status-danger/50 rounded-card p-6 space-y-3">
          <h1 className="text-lg font-bold text-status-danger">Không thể khởi động dữ liệu</h1>
          <p className="text-sm text-text-secondary">
            {loadError ?? 'Dữ liệu cục bộ không khả dụng.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {gymFloorMode ? (
        <GymFloorModeView
          workoutSession={workoutSession}
          restTimer={restTimer}
          todayPlanTitleVi={todayPlanSummary?.day.dayLabelVi ?? null}
          onStartTodaySession={handleStartTodayFromGymFloor}
          onExit={() => void toggleGymFloorMode()}
        />
      ) : (
        <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        theme={theme}
        onToggleTheme={toggleTheme}
        gymFloorMode={gymFloorMode}
        onToggleGymFloorMode={toggleGymFloorMode}
        userProfile={database.userProfile}
        isUsingFallbackStorage={isUsingFallbackStorage}
        onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
        restTimerSlot={
          <RestTimerBar
            timer={restTimer}
            audioSettings={database.userProfile.audioSettings}
            onUpdateAudioSettings={updateAudioSettings}
          />
        }
      >
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-1.5">
                <div className="flex items-center justify-between text-xs text-text-secondary">
                  <span>Hồ sơ vận động viên</span>
                  <CheckCircle2 className="w-4 h-4 text-status-success" />
                </div>
                <div className="text-lg font-bold truncate">
                  {database.userProfile.displayName}
                </div>
                <div className="text-xs text-text-muted font-mono tabular-nums">
                  {database.userProfile.bodyWeightKg} kg • {database.userProfile.heightCm} cm •{' '}
                  {database.userProfile.weeklyTargetSessions} buổi/tuần
                </div>
              </div>

              <div className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-1.5">
                <div className="flex items-center justify-between text-xs text-text-secondary">
                  <span>Kho bài tập chuẩn hóa</span>
                  <Layers className="w-4 h-4 text-accent-primary" />
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums">
                  {ALL_EXERCISES.length} bài tập
                </div>
                <div className="text-xs text-text-muted">
                  Bao phủ đầy đủ 14 nhóm cơ & SVG hướng dẫn
                </div>
              </div>

              <div className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-1.5">
                <div className="flex items-center justify-between text-xs text-text-secondary">
                  <span>Tình trạng lưu trữ</span>
                  <Database className="w-4 h-4 text-status-info" />
                </div>
                <div className="text-lg font-bold">
                  {isUsingFallbackStorage ? 'Bộ nhớ tạm (RAM)' : 'IndexedDB Cục bộ'}
                </div>
                <div className="text-xs text-text-muted">
                  Phiên bản lược đồ v{database.schemaVersion} • Hoạt động ngoại tuyến
                </div>
              </div>

              <div className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-1.5">
                <div className="flex items-center justify-between text-xs text-text-secondary">
                  <span>An toàn & Bảo mật</span>
                  <ShieldCheck className="w-4 h-4 text-status-success" />
                </div>
                <div className="text-lg font-bold">100% Riêng tư</div>
                <div className="text-xs text-text-muted">
                  {activeInjuryCount} vùng hạn chế đang bật lọc ({injuryProfile.length} bản ghi)
                </div>
              </div>
            </section>

            {/* Thẻ tóm tắt "Giáo án hôm nay" */}
            <section className="p-5 rounded-card bg-bg-surface border border-accent-primary/40 space-y-4">
              {todayPlanSummary ? (
                <>
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-primary">
                          <CalendarCheck className="w-4 h-4" />
                          <span>Giáo án hôm nay</span>
                          <span className="text-text-muted font-normal">
                            • {todayPlanSummary.plan.nameVi}
                          </span>
                        </div>
                        {todayPlanSummary.readinessAdjustment && (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                              todayPlanSummary.readinessAdjustment.visualColor === 'green'
                                ? 'bg-status-success/15 border-status-success/40 text-status-success'
                                : todayPlanSummary.readinessAdjustment.visualColor === 'yellow'
                                  ? 'bg-status-warning/15 border-status-warning/40 text-status-warning'
                                  : 'bg-status-danger/15 border-status-danger/40 text-status-danger'
                            }`}
                          >
                            <Activity className="w-3 h-3" />
                            Sẵn sàng: {todayPlanSummary.readinessAdjustment.readinessScore}% •{' '}
                            {todayPlanSummary.readinessAdjustment.statusLabelVi}
                          </span>
                        )}
                      </div>
                      <h2 className="text-lg font-bold text-text-primary">
                        {todayPlanSummary.day.dayLabelVi}
                      </h2>
                      <p className="text-xs text-text-secondary">
                        {todayPlanSummary.readinessAdjustment
                          ? todayPlanSummary.readinessAdjustment.summaryNoteVi
                          : todayPlanSummary.reasonVi}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <span className="px-3 py-1.5 rounded-control bg-bg-elevated border border-border-subtle text-xs font-mono tabular-nums">
                        {todayPlanSummary.exercisesToDisplay.length} bài • {todayPlanSummary.totalSets} hiệp
                      </span>
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-control bg-bg-elevated border border-border-subtle text-xs font-mono tabular-nums">
                        <Clock className="w-3.5 h-3.5 text-status-warning" />
                        ~{todayPlanSummary.estimatedMinutes} phút
                      </span>
                      <button
                        type="button"
                        onClick={() => openReadinessModal(todayPlanSummary.day.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-accent-primary/15 hover:bg-accent-primary/25 border border-accent-primary/40 text-xs font-bold text-accent-primary tap-target"
                      >
                        <Activity className="w-3.5 h-3.5" />
                        Kiểm tra sẵn sàng đầu ngày
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsGeneratorWizardOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-semibold text-text-primary tap-target"
                      >
                        <Wand2 className="w-3.5 h-3.5 text-accent-primary" />
                        Sinh lại
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('workout-plan')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs font-bold tap-target"
                      >
                        Xem chi tiết lịch tập
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleStartWorkoutDay(
                            todayPlanSummary.day,
                            todayPlanSummary.exercisesToDisplay,
                            todayPlanSummary.readinessAdjustment ? todayReadiness : null
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-status-success hover:opacity-90 text-white text-xs font-bold tap-target"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Bắt đầu tập buổi này
                      </button>
                    </div>
                  </div>

                  {todayPlanSummary.exercisesToDisplay.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                      {todayPlanSummary.exercisesToDisplay.slice(0, 6).map((item) => {
                        const ex = getExerciseById(item.exerciseId);
                        const unit = database.userProfile.preferredUnit;
                        const weightVal =
                          typeof item.recommendedWeightKg === 'number'
                            ? unit === 'kg'
                              ? item.recommendedWeightKg
                              : convertWeight(item.recommendedWeightKg, 'kg', 'lb', 1)
                            : 0;
                        return (
                          <div
                            key={item.id}
                            className="p-3 rounded-control bg-bg-elevated/70 border border-border-subtle flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-text-primary truncate">
                                #{item.order} {ex ? formatBilingualExerciseName(ex) : item.exerciseId}
                              </div>
                              <div className="text-[11px] text-text-secondary font-mono tabular-nums mt-0.5">
                                {item.targetSets} hiệp × {item.targetRepMin}–{item.targetRepMax} rep
                                {item.targetRpe ? ` • RPE ${item.targetRpe}` : ''}
                              </div>
                            </div>
                            <span className="text-xs font-bold font-mono tabular-nums text-status-success shrink-0">
                              {weightVal > 0 ? formatWeight(weightVal, unit) : 'Bodyweight'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-3 rounded-control bg-status-warning/10 border border-status-warning/40 text-xs text-text-primary">
                      Buổi tập hôm nay chưa có bài khả dụng do hạn chế thiết bị hoặc chấn thương.
                      Hãy kiểm tra lại cấu hình ở tab Lịch tập & Giáo án.
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-primary">
                      <Sparkles className="w-4 h-4" />
                      Giáo án hôm nay
                    </div>
                    <h2 className="text-base font-bold text-text-primary">
                      Bạn chưa có giáo án tự động nào đang kích hoạt
                    </h2>
                    <p className="text-xs text-text-secondary">
                      Chọn mục tiêu và thời gian rảnh (30–90 phút) để hệ thống sinh ngay giáo án phù
                      hợp thiết bị và an toàn chấn thương.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsGeneratorWizardOpen(true)}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs sm:text-sm font-bold shrink-0 tap-target"
                  >
                    <Wand2 className="w-4 h-4" />
                    Sinh giáo án tự động ngay
                  </button>
                </div>
              )}
            </section>

            {/* Bản đồ nhiệt phục hồi cơ bắp (Tính năng #16) */}
            <MuscleRecoveryView
              workoutLogs={database.workoutLogs}
              todayTargetMuscles={todayPlanSummary?.day.targetMuscles ?? []}
              manualOverrides={recoveryOverrides}
              onChangeManualOverride={handleChangeRecoveryOverride}
              onResetAllOverrides={handleResetAllRecoveryOverrides}
            />

            {/* Bảng tham chiếu 14 nhóm cơ & thời gian phục hồi tiêu chuẩn */}
            <section className="p-5 rounded-card bg-bg-surface border border-border-subtle space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2">
                    <Activity className="w-5 h-5 text-accent-primary" />
                    Hệ thống 14 nhóm cơ & Chu kỳ phục hồi tiêu chuẩn
                  </h2>
                  <p className="text-xs text-text-secondary mt-0.5">
                    Dữ liệu nền tảng phục vụ tính toán mệt mỏi (Readiness) và cân bằng Push/Pull.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {ALL_MUSCLE_IDS.map((muscleId) => {
                  const meta = MUSCLE_METADATA[muscleId];
                  return (
                    <div
                      key={muscleId}
                      className="p-3 rounded-control bg-bg-elevated/70 border border-border-subtle space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: meta.colorHex }}
                          />
                          {meta.nameVi}
                        </span>
                        <span className="font-mono tabular-nums text-xs px-2 py-0.5 rounded bg-bg-muted text-text-secondary">
                          {meta.standardRecoveryHours}h
                        </span>
                      </div>
                      <div className="text-[11px] text-text-muted">
                        Khuyến nghị: {meta.recommendedWeeklySetsMin}–{meta.recommendedWeeklySetsMax}{' '}
                        hiệp/tuần
                      </div>
                      <ProgressBar value={100} showPercentage={false} tone="success" size="sm" />
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'exercise-library' && (
          <div className="space-y-5">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm bài tập theo tên tiếng Việt hoặc tiếng Anh (vd: Bench Press, Gánh tạ...)"
                  className="w-full pl-9 pr-4 py-2.5 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-sm tap-target"
                />
              </div>
              <select
                value={selectedMuscleFilter}
                onChange={(e) =>
                  setSelectedMuscleFilter(e.target.value as MuscleGroupId | 'all')
                }
                aria-label="Lọc theo nhóm cơ"
                className="px-3.5 py-2.5 rounded-control bg-bg-surface border border-border-subtle text-sm tap-target"
              >
                <option value="all">Tất cả 14 nhóm cơ ({ALL_EXERCISES.length})</option>
                {ALL_MUSCLE_IDS.map((id) => (
                  <option key={id} value={id}>
                    {MUSCLE_METADATA[id].nameVi}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-control bg-bg-surface border border-border-subtle text-xs font-medium cursor-pointer tap-target shrink-0">
                <input
                  type="checkbox"
                  checked={onlyAvailableEquipment}
                  onChange={(e) => setOnlyAvailableEquipment(e.target.checked)}
                  className="w-4 h-4 accent-accent-primary rounded"
                />
                <span>Chỉ bài hợp thiết bị ({database.equipmentProfile.nameVi})</span>
              </label>
              <select
                value={injuryFilterMode}
                onChange={(e) =>
                  setInjuryFilterMode(
                    e.target.value as 'all' | 'exclude_contraindicated' | 'safe_only'
                  )
                }
                aria-label="Lọc theo an toàn chấn thương"
                className="px-3.5 py-2.5 rounded-control bg-bg-surface border border-border-subtle text-xs font-medium tap-target shrink-0"
              >
                <option value="all">
                  Chấn thương: Hiện tất cả ({activeInjuryCount} vùng đang bật)
                </option>
                <option value="exclude_contraindicated">
                  Ẩn bài chống chỉ định
                </option>
                <option value="safe_only">Chỉ hiện bài an toàn tuyệt đối</option>
              </select>
            </div>

            {activeInjuryCount > 0 && (
              <div className="p-3 rounded-control bg-status-warning/10 border border-status-warning/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-text-primary">
                  <ShieldAlert className="w-4 h-4 text-status-warning shrink-0" />
                  <span>
                    Đang áp dụng cảnh báo an toàn cho <strong>{activeInjuryCount}</strong> vùng chấn
                    thương. Các bài ảnh hưởng được gắn nhãn Thận trọng hoặc Chống chỉ định.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('workout-plan')}
                  className="text-xs font-semibold text-accent-primary hover:underline"
                >
                  Chỉnh vùng chấn thương →
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 space-y-2.5 max-h-[75vh] overflow-y-auto pr-1">
                {filteredExercises.map((exercise) => {
                  const isSelected = selectedExercise?.id === exercise.id;
                  const safety = evaluateExerciseSafety(exercise, injuryProfile);
                  return (
                    <button
                      key={exercise.id}
                      type="button"
                      onClick={() => setSelectedExercise(exercise)}
                      className={`w-full text-left p-3.5 rounded-card border transition-colors flex items-center gap-3 ${
                        isSelected
                          ? 'bg-accent-soft border-accent-primary/50'
                          : safety.status === 'contraindicated'
                            ? 'bg-bg-surface border-status-danger/40 hover:bg-bg-elevated'
                            : safety.status === 'caution'
                              ? 'bg-bg-surface border-status-warning/40 hover:bg-bg-elevated'
                              : 'bg-bg-surface border-border-subtle hover:bg-bg-elevated'
                      }`}
                    >
                      <ExerciseMiniSvg svgVisualId={exercise.svgVisualId} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-text-primary truncate">
                            {formatBilingualExerciseName(exercise)}
                          </span>
                          {activeInjuryCount > 0 && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                safety.status === 'contraindicated'
                                  ? 'bg-status-danger/15 text-status-danger'
                                  : safety.status === 'caution'
                                    ? 'bg-status-warning/15 text-status-warning'
                                    : 'bg-status-success/15 text-status-success'
                              }`}
                            >
                              {safety.status === 'contraindicated'
                                ? 'Chống chỉ định • 0%'
                                : safety.status === 'caution'
                                  ? `Thận trọng • ${Math.round(safety.loadModifier * 100)}%`
                                  : 'An toàn'}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-text-secondary mt-1 flex flex-wrap gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-bg-muted">
                            {DIFFICULTY_VI[exercise.difficulty]}
                          </span>
                          {exercise.primaryMuscles.map((m) => (
                            <span
                              key={m}
                              className="px-2 py-0.5 rounded bg-accent-primary/15 text-accent-primary"
                            >
                              {MUSCLE_METADATA[m].nameVi}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>
                  );
                })}
                {filteredExercises.length === 0 && (
                  <div className="p-6 text-center rounded-card bg-bg-surface border border-border-subtle text-sm text-text-secondary">
                    Không tìm thấy bài tập phù hợp với bộ lọc hiện tại.
                  </div>
                )}
              </div>

              <div className="lg:col-span-7">
                {selectedExercise ? (
                  <div className="p-5 rounded-card bg-bg-surface border border-border-subtle space-y-4 sticky top-20">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <ExerciseMiniSvg svgVisualId={selectedExercise.svgVisualId} />
                        <div className="min-w-0">
                          <h3 className="text-base font-bold leading-snug">
                            {formatBilingualExerciseName(selectedExercise)}
                          </h3>
                          <p className="text-xs text-text-secondary mt-1">
                            Thiết bị:{' '}
                            {selectedExercise.requiredEquipment
                              .map((eq) => EQUIPMENT_LABELS_VI[eq])
                              .join(', ')}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px]">
                            <span className="px-2 py-0.5 rounded bg-bg-muted text-text-secondary font-medium">
                              {DIFFICULTY_VI[selectedExercise.difficulty]}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-accent-primary/15 text-accent-primary font-semibold">
                              {selectedExercise.mechanic === 'compound'
                                ? 'Đa khớp (Compound)'
                                : 'Đơn khớp (Isolation)'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsLibraryGuideModalOpen(true)}
                        aria-label={`Mở hướng dẫn trực quan đầy đủ bài ${selectedExercise.nameVi}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-elevated hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-semibold text-text-primary transition-colors tap-target shrink-0 self-start"
                      >
                        <Maximize2 className="w-3.5 h-3.5 text-accent-primary" />
                        <span>Phóng to</span>
                      </button>
                    </div>

                    {/* Minh họa chuyển động & Bản đồ giải phẫu 14 nhóm cơ trực tiếp */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 items-start">
                      <div className="space-y-3.5">
                        <ExerciseMotionSvg exercise={selectedExercise} />
                        <MuscleBodyMapSvg
                          mode="exercise"
                          primaryMuscles={selectedExercise.primaryMuscles}
                          secondaryMuscles={selectedExercise.secondaryMuscles}
                        />
                      </div>

                      <QuickFormCuesCard
                        key={selectedExercise.id}
                        exercise={selectedExercise}
                        variant="detailed"
                      />
                    </div>

                    {selectedExerciseSafety && selectedExerciseSafety.status !== 'safe' && (
                      <div
                        className={`p-3 rounded-control border space-y-2 text-xs ${
                          selectedExerciseSafety.status === 'contraindicated'
                            ? 'bg-status-danger/15 border-status-danger/50'
                            : 'bg-status-warning/15 border-status-warning/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-bold">
                          <span
                            className={`flex items-center gap-1.5 ${
                              selectedExerciseSafety.status === 'contraindicated'
                                ? 'text-status-danger'
                                : 'text-status-warning'
                            }`}
                          >
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            {selectedExerciseSafety.status === 'contraindicated'
                              ? 'Bài tập chống chỉ định với chấn thương hiện tại'
                              : 'Bài tập cần thận trọng & giảm tải'}
                          </span>
                          <span className="font-mono text-[11px]">
                            Tải khuyến nghị: {Math.round(selectedExerciseSafety.loadModifier * 100)}%
                          </span>
                        </div>
                        <ul className="space-y-1 text-text-primary leading-relaxed">
                          {selectedExerciseSafety.warningsVi.map((warning, idx) => (
                            <li key={idx}>• {warning}</li>
                          ))}
                        </ul>
                        {selectedExerciseSafety.matchedRegions.length > 0 && (
                          <div className="pt-1 border-t border-border-subtle/60 text-[11px] text-text-secondary">
                            <span className="font-semibold text-text-primary">
                              Gợi ý khởi động bảo vệ khớp:{' '}
                            </span>
                            {
                              INJURY_GUIDELINES[selectedExerciseSafety.matchedRegions[0]!]
                                .warmupSuggestionsVi[0]
                            }
                          </div>
                        )}
                      </div>
                    )}

                    {selectedExercise.contraindicatedRegions.length > 0 && (
                      <div className="text-xs text-text-muted">
                        <span className="font-semibold text-status-danger">Lưu ý chấn thương: </span>
                        {selectedExercise.contraindicatedRegions
                          .map((r) => BODY_REGION_LABELS_VI[r])
                          .join(', ')}
                      </div>
                    )}

                    <VolumeLoadPreviewPanel
                      userProfile={database.userProfile}
                      equipmentProfile={database.equipmentProfile}
                      injuryProfile={injuryProfile}
                      onSaveUserProfile={updateUserProfile}
                      selectedExercise={selectedExercise}
                      compact
                    />
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'workout-plan' && (
          <div className="space-y-6">
            <div className="p-4 rounded-card bg-bg-surface border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-sm font-bold text-text-primary flex items-center gap-2">
                  <Disc className="w-4 h-4 text-status-success shrink-0" />
                  <span>Công cụ hỗ trợ tại phòng tập</span>
                </div>
                <p className="text-xs text-text-secondary">
                  Tra cứu nhanh cách lắp bánh tạ đối xứng hai bên thanh đòn theo cỡ bánh thực tế.
                </p>
              </div>
              <button
                type="button"
                onClick={openGlobalPlateMath}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-control bg-bg-elevated hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs sm:text-sm font-bold text-text-primary transition-colors shrink-0 tap-target"
              >
                <Disc className="w-4 h-4 text-status-success" />
                Máy tính bánh tạ
              </button>
            </div>

            {activeSplit && (
              <WorkoutPlannerView
                workoutPlans={workoutPlans}
                activePlan={activeWorkoutPlan}
                selectedTodayDayId={selectedTodayDayId}
                userProfile={database.userProfile}
                equipmentProfile={database.equipmentProfile}
                injuryProfile={injuryProfile}
                activeSplit={activeSplit}
                recentLogs={database.workoutLogs}
                todayReadiness={todayReadiness}
                onOpenGeneratorWizard={() => setIsGeneratorWizardOpen(true)}
                onOpenReadinessModal={(dayId) => openReadinessModal(dayId)}
                onRestoreOriginalReadiness={clearTodayReadiness}
                onSelectActivePlan={selectActiveWorkoutPlan}
                onDeletePlan={deleteWorkoutPlan}
                onSelectTodayDay={selectTodayPlanDay}
                onSwapExercise={swapExerciseInWorkoutPlan}
                onApplyOverloadToPlan={applyProgressiveOverloadToPlan}
                onApplyOverloadToExercise={applyOverloadToPlannedExercise}
                onOpenPlateMath={openExercisePlateMath}
                onStartWorkoutDay={handleStartWorkoutDay}
              />
            )}
            <VolumeLoadPreviewPanel
              userProfile={database.userProfile}
              equipmentProfile={database.equipmentProfile}
              injuryProfile={injuryProfile}
              onSaveUserProfile={updateUserProfile}
            />
            <SplitCustomizerPanel
              splits={customSplits}
              activeSplitId={activeSplitId}
              onSaveSplitsState={updateSplitsState}
            />
            <EquipmentProfilePanel
              profiles={database.equipmentProfiles}
              activeProfileId={database.userProfile.activeEquipmentProfileId}
              onSaveEquipmentState={updateEquipmentState}
            />
            <InjuryManagerPanel
              injuryProfile={injuryProfile}
              equipmentProfile={database.equipmentProfile}
              onSaveInjuryProfile={updateInjuryProfile}
            />
          </div>
        )}

        {activeTab === 'workout-log' && (
          <QuickWorkoutLogger
            workoutSession={workoutSession}
            restTimer={restTimer}
            userProfile={database.userProfile}
            equipmentProfile={database.equipmentProfile}
            injuryProfile={injuryProfile}
            activeWorkoutPlan={activeWorkoutPlan}
            todayPlanSummary={todayPlanSummary}
            todayReadiness={todayReadiness}
            workoutLogs={database.workoutLogs}
            onDeleteWorkoutLog={deleteWorkoutLog}
            onGoToOverview={() => setActiveTab('overview')}
            onGoToPlan={() => setActiveTab('workout-plan')}
            onPushToast={pushToast}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsDashboard
            workoutLogs={database.workoutLogs}
            preferredUnit={database.userProfile.preferredUnit}
          />
        )}

        {activeTab === 'settings' && (
          <div className="p-6 rounded-card bg-bg-surface border border-border-subtle space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold">Quản lý hồ sơ, giao diện & sao lưu</h2>
                <p className="text-sm text-text-secondary mt-1">
                  Tùy chỉnh hồ sơ thể chất, đơn vị tạ (kg/lb), xuất hoặc nhập tệp sao lưu JSON và
                  kiểm tra nhật ký hệ thống.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSettingsModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-sm font-semibold shrink-0 tap-target"
              >
                <Sliders className="w-4 h-4" />
                Mở bảng Cài đặt & Sao lưu
              </button>
            </div>
          </div>
        )}
        </AppShell>
      )}

      <SettingsBackupModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        userProfile={database.userProfile}
        onSaveProfile={updateUserProfile}
        onExportBackup={exportBackup}
        onImportBackup={importBackup}
        onResetDatabase={resetDatabase}
      />

      {activeSplit && (
        <GeneratorWizardModal
          isOpen={isGeneratorWizardOpen}
          onClose={() => setIsGeneratorWizardOpen(false)}
          userProfile={database.userProfile}
          equipmentProfile={database.equipmentProfile}
          injuryProfile={injuryProfile}
          activeSplit={activeSplit}
          recentLogs={database.workoutLogs}
          onPlanGenerated={(plan) => saveGeneratedWorkoutPlan(plan, true)}
        />
      )}

      {activeWorkoutPlan && readinessModalTargetDay && (
        <ReadinessCheckModal
          isOpen={isReadinessModalOpen}
          onClose={() => setIsReadinessModalOpen(false)}
          todayDay={readinessModalTargetDay}
          userProfile={database.userProfile}
          equipmentProfile={database.equipmentProfile}
          currentReadiness={
            todayReadiness &&
            todayReadiness.planId === activeWorkoutPlan.id &&
            todayReadiness.dayId === readinessModalTargetDay.id
              ? todayReadiness
              : null
          }
          onApplyForToday={(input, score, status) => {
            if (readinessModalTargetDay.id !== todayPlanSummary?.day.id) {
              selectTodayPlanDay(activeWorkoutPlan.id, readinessModalTargetDay.id);
            }
            applyTodayReadiness(
              activeWorkoutPlan.id,
              readinessModalTargetDay.id,
              input,
              score,
              status
            );
          }}
          onRestoreOriginal={clearTodayReadiness}
        />
      )}

      <ExerciseVisualGuideModal
        isOpen={isLibraryGuideModalOpen}
        onClose={() => setIsLibraryGuideModalOpen(false)}
        exercise={selectedExercise}
        injuryProfile={injuryProfile}
      />

      <PlateMathVisualModal
        isOpen={plateMathModalState.isOpen}
        onClose={() => setPlateMathModalState((prev) => ({ ...prev, isOpen: false }))}
        initialTargetWeightKg={plateMathModalState.targetWeightKg}
        initialBarWeightKg={plateMathModalState.barWeightKg}
        exerciseNameVi={plateMathModalState.exerciseNameVi}
        preferredUnit={database.userProfile.preferredUnit}
        availablePlatesKg={database.equipmentProfile.availablePlatesKg}
        availablePlatesLb={database.equipmentProfile.availablePlatesLb}
      />

      <ToastNotification toasts={toasts} onDismiss={dismissToast} />
    </>
  );
};

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <ToolGymContent />
    </ErrorBoundary>
  );
};

export default App;
