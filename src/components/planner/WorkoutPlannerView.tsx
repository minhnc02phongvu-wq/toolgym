import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Dumbbell,
  Flame,
  Layers,
  Play,
  Printer,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingUp,
  Wand2,
} from 'lucide-react';
import { EXERCISE_BY_ID, getExerciseById } from '@/data/exercises';
import { adjustSessionForReadiness } from '@/domain/engines/readinessAdjusterEngine';
import { suggestTodayPlanDay } from '@/domain/engines/workoutGeneratorEngine';
import {
  formatBilingualExerciseName,
  type EquipmentProfile,
  type Exercise,
  type InjuryRecord,
  type PlannedExercise,
  type TodayReadinessState,
  type TrainingGoal,
  type UserProfile,
  type WorkoutDayPlan,
  type WorkoutPlan,
  type WorkoutSessionLog,
  type WorkoutSplit,
} from '@/domain/schemas';
import { WarmupCalculatorDrawer } from '@/components/calculators/WarmupCalculatorDrawer';
import { ExportSheetModal } from '@/components/export/ExportSheetModal';
import { ExerciseVisualGuideModal } from '@/components/visual/ExerciseVisualGuideModal';
import { PlateMathVisualModal } from '@/components/visual/PlateMathVisualModal';
import { ExerciseSwapModal } from './ExerciseSwapModal';
import {
  PlannedExerciseCard,
  type PlateMathLaunchPayload,
  type WarmupLaunchPayload,
} from './PlannedExerciseCard';

interface WorkoutPlannerViewProps {
  workoutPlans: readonly WorkoutPlan[];
  activePlan: WorkoutPlan | null;
  selectedTodayDayId: string | null;
  userProfile: UserProfile;
  equipmentProfile: EquipmentProfile;
  injuryProfile: readonly InjuryRecord[];
  activeSplit: WorkoutSplit;
  recentLogs: readonly WorkoutSessionLog[];
  todayReadiness?: TodayReadinessState | null;
  onOpenGeneratorWizard: () => void;
  onOpenReadinessModal?: (dayId?: string) => void;
  onRestoreOriginalReadiness?: () => void;
  onSelectActivePlan: (planId: string) => Promise<void>;
  onDeletePlan: (planId: string) => Promise<void>;
  onSelectTodayDay: (planId: string, dayId: string) => void;
  onSwapExercise?: (
    planId: string,
    dayId: string,
    plannedExerciseId: string,
    targetExerciseId: string
  ) => Promise<void>;
  onApplyOverloadToPlan?: (planId: string) => Promise<number>;
  onApplyOverloadToExercise?: (
    planId: string,
    dayId: string,
    plannedExerciseId: string
  ) => Promise<void>;
  onOpenPlateMath?: (payload: PlateMathLaunchPayload) => void;
  onStartWorkoutDay?: (
    day: WorkoutDayPlan,
    exercises: readonly PlannedExercise[],
    readiness?: TodayReadinessState | null
  ) => void;
}

const GOAL_BADGE_VI: Record<TrainingGoal, string> = {
  hypertrophy: 'Tăng cơ bắp',
  strength: 'Sức mạnh tối đa',
  fat_loss: 'Giảm mỡ & Giữ cơ',
  general_fitness: 'Thể lực tổng quát',
};

/**
 * Khu vực hiển thị & quản lý Giáo án tập luyện thông minh:
 * - Tabs ngày tập theo giáo án đang kích hoạt.
 * - Tổng hợp số bài, tổng số hiệp và thời lượng ước tính của từng buổi.
 * - Nút mở Wizard sinh/sinh lại giáo án và nút chọn buổi tập hôm nay.
 */
export const WorkoutPlannerView: React.FC<WorkoutPlannerViewProps> = ({
  workoutPlans,
  activePlan,
  selectedTodayDayId,
  userProfile,
  equipmentProfile,
  injuryProfile,
  activeSplit,
  recentLogs,
  todayReadiness = null,
  onOpenGeneratorWizard,
  onOpenReadinessModal,
  onRestoreOriginalReadiness,
  onSelectActivePlan,
  onDeletePlan,
  onSelectTodayDay,
  onSwapExercise,
  onApplyOverloadToPlan,
  onApplyOverloadToExercise,
  onOpenPlateMath,
  onStartWorkoutDay,
}) => {
  const autoTodaySuggestion = useMemo(
    () => (activePlan ? suggestTodayPlanDay(activePlan, recentLogs) : null),
    [activePlan, recentLogs]
  );

  const effectiveTodayDayId = useMemo(() => {
    if (!activePlan) return null;
    if (
      selectedTodayDayId &&
      activePlan.days.some((day) => day.id === selectedTodayDayId)
    ) {
      return selectedTodayDayId;
    }
    return autoTodaySuggestion?.suggestedDay.id ?? activePlan.days[0]?.id ?? null;
  }, [activePlan, selectedTodayDayId, autoTodaySuggestion]);

  const [activeDayId, setActiveDayId] = useState<string | null>(effectiveTodayDayId);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState<boolean>(false);
  const [swapTargetExercise, setSwapTargetExercise] = useState<PlannedExercise | null>(null);
  const [guideTargetExercise, setGuideTargetExercise] = useState<Exercise | null>(null);
  const [plateMathTarget, setPlateMathTarget] = useState<PlateMathLaunchPayload | null>(null);
  const [warmupTarget, setWarmupTarget] = useState<WarmupLaunchPayload | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  // Đồng bộ tab ngày tập khi chuyển giáo án hoặc mới sinh giáo án
  useEffect(() => {
    setSwapTargetExercise(null);
    setGuideTargetExercise(null);
    setPlateMathTarget(null);
    setWarmupTarget(null);
    if (!activePlan) {
      setActiveDayId(null);
      return;
    }
    const stillExists = activeDayId && activePlan.days.some((d) => d.id === activeDayId);
    if (!stillExists) {
      setActiveDayId(effectiveTodayDayId ?? activePlan.days[0]?.id ?? null);
    }
  }, [activePlan, activeDayId, effectiveTodayDayId]);

  const currentDay = useMemo(() => {
    if (!activePlan || activePlan.days.length === 0) return null;
    return (
      activePlan.days.find((day) => day.id === activeDayId) ??
      activePlan.days[0] ??
      null
    );
  }, [activePlan, activeDayId]);

  const isReadinessAppliedToCurrentDay = Boolean(
    activePlan &&
      currentDay &&
      todayReadiness &&
      todayReadiness.planId === activePlan.id &&
      todayReadiness.dayId === currentDay.id
  );

  const currentDayReadinessAdjustment = useMemo(() => {
    if (!currentDay || !isReadinessAppliedToCurrentDay || !todayReadiness) {
      return null;
    }
    return adjustSessionForReadiness(
      currentDay.exercises,
      todayReadiness.input,
      EXERCISE_BY_ID,
      equipmentProfile,
      { boostPeakRpe: true }
    );
  }, [currentDay, isReadinessAppliedToCurrentDay, todayReadiness, equipmentProfile]);

  const displayedExercises = useMemo(
    () =>
      currentDayReadinessAdjustment
        ? currentDayReadinessAdjustment.adjustedExercises
        : (currentDay?.exercises ?? []),
    [currentDayReadinessAdjustment, currentDay]
  );

  const currentDayStats = useMemo(() => {
    if (!currentDay) {
      return { exerciseCount: 0, totalSets: 0, estimatedMinutes: 0 };
    }
    if (currentDayReadinessAdjustment) {
      return {
        exerciseCount: displayedExercises.length,
        totalSets: currentDayReadinessAdjustment.adjustedTotalSets,
        estimatedMinutes: currentDayReadinessAdjustment.estimatedMinutes,
      };
    }
    const totalSets =
      currentDay.totalSets && currentDay.totalSets > 0
        ? currentDay.totalSets
        : currentDay.exercises.reduce((sum, ex) => sum + ex.targetSets, 0);
    return {
      exerciseCount: currentDay.exercises.length,
      totalSets,
      estimatedMinutes: currentDay.estimatedMinutes,
    };
  }, [currentDay, currentDayReadinessAdjustment, displayedExercises.length]);

  const handlePlanChange = async (planId: string) => {
    setIsMutating(true);
    try {
      await onSelectActivePlan(planId);
      setConfirmDeletePlanId(null);
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    setIsMutating(true);
    try {
      await onDeletePlan(planId);
      setConfirmDeletePlanId(null);
    } finally {
      setIsMutating(false);
    }
  };

  const currentDayExcludedExerciseIds = useMemo(() => {
    if (!currentDay) return [];
    return currentDay.exercises.map((item) => item.exerciseId);
  }, [currentDay]);

  const handleConfirmSwap = async (targetExerciseId: string) => {
    if (!activePlan || !currentDay || !swapTargetExercise || !onSwapExercise) {
      return;
    }
    await onSwapExercise(activePlan.id, currentDay.id, swapTargetExercise.id, targetExerciseId);
  };

  const handleApplyOverloadToPlan = async () => {
    if (!activePlan || !onApplyOverloadToPlan) return;
    setIsMutating(true);
    try {
      await onApplyOverloadToPlan(activePlan.id);
    } finally {
      setIsMutating(false);
    }
  };

  // Trạng thái chưa có giáo án nào được sinh
  if (!activePlan) {
    return (
      <section className="p-6 rounded-card bg-bg-surface border border-accent-primary/40 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-primary/15 text-accent-primary text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              Bộ sinh giáo án tự động (Smart Workout Generator)
            </div>
            <h2 className="text-xl font-bold text-text-primary">
              Chưa có giáo án tập luyện nào được kích hoạt
            </h2>
            <p className="text-sm text-text-secondary max-w-2xl leading-relaxed">
              Hệ thống sẽ tự động kết hợp lịch chia nhóm cơ{' '}
              <strong className="text-text-primary">{activeSplit.nameVi}</strong>, bộ thiết bị{' '}
              <strong className="text-text-primary">{equipmentProfile.nameVi}</strong> và hồ sơ
              chấn thương của bạn để tạo giáo án chi tiết từng ngày với Set, Rep, RPE và mức tạ
              khuyến nghị.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenGeneratorWizard}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-sm font-bold shrink-0 tap-target"
          >
            <Wand2 className="w-4 h-4" />
            Sinh giáo án tự động
          </button>
        </div>
      </section>
    );
  }

  const isCurrentDaySelectedAsToday = currentDay?.id === effectiveTodayDayId;

  return (
    <section className="p-5 rounded-card bg-bg-surface border border-border-subtle space-y-5">
      {/* Đầu mục: Tên giáo án đang kích hoạt, bộ chọn giáo án và nút sinh lại */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-status-success/15 text-status-success text-[11px] font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Giáo án đang kích hoạt
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-accent-primary/15 text-accent-primary text-[11px] font-semibold">
              {GOAL_BADGE_VI[activePlan.goal]}
            </span>
            {activePlan.sessionDurationMinutes && (
              <span className="px-2.5 py-0.5 rounded-full bg-bg-elevated border border-border-subtle text-text-secondary text-[11px] font-mono">
                {activePlan.sessionDurationMinutes} phút/buổi
              </span>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-text-primary truncate">
            {activePlan.nameVi}
          </h2>
          {activePlan.descriptionVi && (
            <p className="text-xs text-text-secondary">{activePlan.descriptionVi}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {workoutPlans.length > 1 && (
            <select
              value={activePlan.id}
              disabled={isMutating}
              onChange={(e) => void handlePlanChange(e.target.value)}
              aria-label="Chọn giáo án đã lưu"
              className="px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle text-xs font-medium text-text-primary max-w-[240px] tap-target"
            >
              {workoutPlans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.nameVi}
                </option>
              ))}
            </select>
          )}

          {confirmDeletePlanId === activePlan.id ? (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void handleDeletePlan(activePlan.id)}
                className="px-3 py-2 rounded-control bg-status-danger text-white text-xs font-bold tap-target"
              >
                Xác nhận xóa
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => setConfirmDeletePlanId(null)}
                className="px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle text-xs text-text-secondary tap-target"
              >
                Hủy
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isMutating}
              onClick={() => setConfirmDeletePlanId(activePlan.id)}
              title="Xóa giáo án này"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-bg-elevated hover:bg-status-danger/15 border border-border-subtle text-xs font-medium text-text-secondary hover:text-status-danger tap-target"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Xóa
            </button>
          )}

          {onApplyOverloadToPlan && (
            <button
              type="button"
              disabled={isMutating}
              onClick={() => void handleApplyOverloadToPlan()}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-control bg-status-success/15 hover:bg-status-success/25 border border-status-success/40 text-status-success text-xs sm:text-sm font-bold transition-colors tap-target"
            >
              <TrendingUp className="w-4 h-4" />
              Cập nhật lũy tiến từ nhật ký
            </button>
          )}

          <button
            type="button"
            onClick={onOpenGeneratorWizard}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs sm:text-sm font-bold tap-target"
          >
            <Wand2 className="w-4 h-4" />
            Sinh lại giáo án
          </button>
        </div>
      </div>

      {/* Cảnh báo toàn giáo án (nếu thiếu bài do thiết bị hoặc chấn thương) */}
      {activePlan.warningsVi && activePlan.warningsVi.length > 0 && (
        <div className="p-3.5 rounded-control bg-status-warning/10 border border-status-warning/40 space-y-1.5 text-xs">
          <div className="font-bold text-status-warning flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Lưu ý từ bộ lọc an toàn & thiết bị</span>
          </div>
          <ul className="space-y-1 text-text-primary leading-relaxed">
            {activePlan.warningsVi.map((warning, idx) => (
              <li key={idx}>• {warning}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Tabs ngày tập trong giáo án */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Danh sách ngày tập trong giáo án">
        {activePlan.days.map((day) => {
          const isSelectedTab = day.id === currentDay?.id;
          const isToday = day.id === effectiveTodayDayId;
          return (
            <button
              key={day.id}
              type="button"
              role="tab"
              aria-selected={isSelectedTab}
              onClick={() => setActiveDayId(day.id)}
              className={`px-3.5 py-2.5 rounded-control border text-left transition-colors tap-target flex items-center gap-2 ${
                isSelectedTab
                  ? 'bg-accent-soft border-accent-primary text-text-primary'
                  : 'bg-bg-elevated/60 border-border-subtle text-text-secondary hover:bg-bg-elevated'
              }`}
            >
              <span className="text-xs sm:text-sm font-semibold">{day.dayLabelVi}</span>
              <span className="px-1.5 py-0.5 rounded bg-bg-surface text-[10px] font-mono text-text-muted">
                {day.exercises.length} bài
              </span>
              {isToday && (
                <span className="px-2 py-0.5 rounded-full bg-status-success/20 text-status-success text-[10px] font-bold">
                  Hôm nay
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Chi tiết ngày tập đang chọn */}
      {currentDay && (
        <div className="space-y-4">
          {/* Thanh tổng hợp số bài / tổng hiệp / thời lượng ước tính & nút chọn làm hôm nay */}
          <div className="p-4 rounded-control bg-bg-elevated/70 border border-border-subtle flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-base font-bold text-text-primary">
                {currentDay.dayLabelVi}
              </div>
              {currentDay.focusVi && (
                <div className="text-xs text-text-secondary">
                  Trọng tâm: <span className="text-text-primary font-medium">{currentDay.focusVi}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-surface border border-border-subtle text-xs">
                <Dumbbell className="w-3.5 h-3.5 text-accent-primary" />
                <span className="text-text-muted">Số bài:</span>
                <strong className="font-mono tabular-nums text-text-primary">
                  {currentDayStats.exerciseCount} bài
                </strong>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-surface border border-border-subtle text-xs">
                <Layers className="w-3.5 h-3.5 text-status-info" />
                <span className="text-text-muted">Tổng hiệp:</span>
                <strong className="font-mono tabular-nums text-text-primary">
                  {currentDayStats.totalSets} hiệp
                </strong>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-surface border border-border-subtle text-xs">
                <Clock className="w-3.5 h-3.5 text-status-warning" />
                <span className="text-text-muted">Ước tính:</span>
                <strong className="font-mono tabular-nums text-text-primary">
                  ~{currentDayStats.estimatedMinutes} phút
                </strong>
              </div>

              <button
                type="button"
                onClick={() => onSelectTodayDay(activePlan.id, currentDay.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control text-xs font-bold border transition-colors tap-target ${
                  isCurrentDaySelectedAsToday
                    ? 'bg-status-success/15 border-status-success/50 text-status-success'
                    : 'bg-bg-surface hover:bg-accent-soft border-border-subtle hover:border-accent-primary text-text-primary'
                }`}
              >
                <CalendarCheck className="w-4 h-4" />
                {isCurrentDaySelectedAsToday
                  ? 'Đang chọn cho buổi tập hôm nay'
                  : 'Chọn làm buổi tập hôm nay'}
              </button>

              {onOpenReadinessModal && (
                <button
                  type="button"
                  onClick={() => onOpenReadinessModal(currentDay.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-accent-primary/15 hover:bg-accent-primary/25 border border-accent-primary/40 text-xs font-bold text-accent-primary transition-colors tap-target"
                >
                  <Activity className="w-4 h-4" />
                  Kiểm tra sẵn sàng đầu ngày
                </button>
              )}

              {onStartWorkoutDay && (
                <button
                  type="button"
                  onClick={() =>
                    onStartWorkoutDay(
                      currentDay,
                      displayedExercises,
                      isReadinessAppliedToCurrentDay ? todayReadiness : null
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-status-success hover:opacity-90 text-white text-xs font-bold transition-colors tap-target"
                >
                  <Play className="w-4 h-4" />
                  Bắt đầu tập buổi này
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsExportModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-semibold text-text-primary transition-colors tap-target"
              >
                <Printer className="w-4 h-4 text-accent-primary" />
                Xuất / In giáo án
              </button>

              {isReadinessAppliedToCurrentDay && currentDayReadinessAdjustment && (
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold ${
                    currentDayReadinessAdjustment.visualColor === 'green'
                      ? 'bg-status-success/15 border-status-success/40 text-status-success'
                      : currentDayReadinessAdjustment.visualColor === 'yellow'
                        ? 'bg-status-warning/15 border-status-warning/40 text-status-warning'
                        : 'bg-status-danger/15 border-status-danger/40 text-status-danger'
                  }`}
                >
                  Sẵn sàng: {currentDayReadinessAdjustment.readinessScore}% •{' '}
                  {currentDayReadinessAdjustment.statusLabelVi}
                </span>
              )}
            </div>
          </div>

          {/* Thông báo điều chỉnh theo mức độ sẵn sàng hôm nay */}
          {isReadinessAppliedToCurrentDay && currentDayReadinessAdjustment && (
            <div
              className={`p-3.5 rounded-control border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                currentDayReadinessAdjustment.visualColor === 'green'
                  ? 'bg-status-success/10 border-status-success/40'
                  : currentDayReadinessAdjustment.visualColor === 'yellow'
                    ? 'bg-status-warning/10 border-status-warning/40'
                    : 'bg-status-danger/10 border-status-danger/40'
              }`}
            >
              <div className="space-y-1 text-text-primary">
                <div className="font-bold flex items-center gap-1.5">
                  <Activity className="w-4 h-4 shrink-0" />
                  <span>
                    Đã áp dụng điều chỉnh cho buổi tập hôm nay (Giáo án gốc vẫn được giữ nguyên)
                  </span>
                </div>
                <p className="text-text-secondary leading-relaxed">
                  {currentDayReadinessAdjustment.summaryNoteVi}
                </p>
              </div>
              {onRestoreOriginalReadiness && (
                <button
                  type="button"
                  onClick={onRestoreOriginalReadiness}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-surface hover:bg-bg-elevated border border-border-subtle text-xs font-semibold text-text-primary shrink-0 tap-target"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Khôi phục giáo án gốc
                </button>
              )}
            </div>
          )}

          {/* Cảnh báo riêng của ngày tập */}
          {currentDay.dayWarningsVi && currentDay.dayWarningsVi.length > 0 && (
            <div className="p-3 rounded-control bg-status-warning/10 border border-status-warning/40 text-xs text-text-primary flex items-start gap-2">
              <Flame className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                {currentDay.dayWarningsVi.map((msg, idx) => (
                  <div key={idx}>{msg}</div>
                ))}
              </div>
            </div>
          )}

          {/* Danh sách thẻ bài tập */}
          {displayedExercises.length === 0 ? (
            <div className="p-6 rounded-card bg-bg-elevated/40 border border-border-subtle text-center space-y-2">
              <p className="text-sm font-semibold text-text-primary">
                Buổi tập này hiện không có bài tập khả dụng.
              </p>
              <p className="text-xs text-text-secondary">
                Nguyên nhân có thể do bộ thiết bị hiện tại quá ít hoặc hồ sơ chấn thương đang
                chặn toàn bộ bài tập liên quan. Bạn có thể cập nhật thiết bị/chấn thương bên dưới
                rồi bấm <strong>Sinh lại giáo án</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {displayedExercises.map((plannedExercise, index) => (
                <PlannedExerciseCard
                  key={plannedExercise.id}
                  plannedExercise={plannedExercise}
                  exercise={getExerciseById(plannedExercise.exerciseId)}
                  indexInDay={index}
                  userProfile={userProfile}
                  equipmentProfile={equipmentProfile}
                  injuryProfile={injuryProfile}
                  planGoal={activePlan.goal}
                  recentLogs={recentLogs}
                  onApplyOverload={
                    onApplyOverloadToExercise
                      ? (pe) => onApplyOverloadToExercise(activePlan.id, currentDay.id, pe.id)
                      : undefined
                  }
                  onRequestSwap={
                    onSwapExercise ? (pe) => setSwapTargetExercise(pe) : undefined
                  }
                  onOpenVisualGuide={(ex) => setGuideTargetExercise(ex)}
                  onOpenPlateMath={(payload) => {
                    if (onOpenPlateMath) {
                      onOpenPlateMath(payload);
                      return;
                    }
                    setPlateMathTarget(payload);
                  }}
                  onOpenWarmup={(payload) => setWarmupTarget(payload)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <ExerciseSwapModal
        isOpen={Boolean(swapTargetExercise)}
        onClose={() => setSwapTargetExercise(null)}
        plannedExercise={swapTargetExercise}
        excludedExerciseIds={currentDayExcludedExerciseIds}
        userProfile={userProfile}
        equipmentProfile={equipmentProfile}
        injuryProfile={injuryProfile}
        planGoal={activePlan.goal}
        onConfirmSwap={handleConfirmSwap}
      />

      <ExerciseVisualGuideModal
        isOpen={Boolean(guideTargetExercise)}
        onClose={() => setGuideTargetExercise(null)}
        exercise={guideTargetExercise}
        injuryProfile={injuryProfile}
      />

      {!onOpenPlateMath && (
        <PlateMathVisualModal
          isOpen={Boolean(plateMathTarget)}
          onClose={() => setPlateMathTarget(null)}
          initialTargetWeightKg={plateMathTarget?.targetWeightKg}
          initialBarWeightKg={plateMathTarget?.barWeightKg}
          exerciseNameVi={
            plateMathTarget ? formatBilingualExerciseName(plateMathTarget.exercise) : undefined
          }
          preferredUnit={userProfile.preferredUnit}
          availablePlatesKg={equipmentProfile.availablePlatesKg}
          availablePlatesLb={equipmentProfile.availablePlatesLb}
        />
      )}

      <WarmupCalculatorDrawer
        isOpen={Boolean(warmupTarget)}
        onClose={() => setWarmupTarget(null)}
        exercise={warmupTarget?.exercise ?? null}
        initialWorkingWeightKg={warmupTarget?.workingWeightKg ?? 0}
        initialBarWeightKg={warmupTarget?.barWeightKg}
        equipmentProfile={equipmentProfile}
        preferredUnit={userProfile.preferredUnit}
        isRecommended={warmupTarget?.isRecommended ?? false}
        onOpenPlateMath={(payload) => {
          if (onOpenPlateMath) {
            onOpenPlateMath(payload);
            return;
          }
          setPlateMathTarget(payload);
        }}
      />
      {/* Hộp thoại Xuất / In giáo án (Tính năng #18) */}
      <ExportSheetModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        day={currentDay}
        planNameVi={activePlan.nameVi}
        unit={userProfile.preferredUnit}
      />
    </section>
  );
};
