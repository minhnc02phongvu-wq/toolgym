import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  SkipForward,
  Timer,
  X,
} from 'lucide-react';
import { getExerciseById } from '@/data/exercises';
import { formatBilingualExerciseName } from '@/domain/schemas';
import { useFullscreen } from '@/hooks/useFullscreen';
import { formatRestTimeMmSs, type UseRestTimerReturn } from '@/hooks/useRestTimer';
import { isTextEditingElement } from '@/hooks/useKeyboardShortcuts';
import type { UseWorkoutSessionReturn } from '@/hooks/useWorkoutSession';
import { QuickFormCuesCard } from '@/components/visual/QuickFormCuesCard';

export interface GymFloorModeViewProps {
  workoutSession: UseWorkoutSessionReturn;
  restTimer: UseRestTimerReturn;
  todayPlanTitleVi?: string | null;
  onStartTodaySession: () => void;
  onExit: () => void;
}

/**
 * Định dạng thời gian đã tập kể từ `startedAt` thành MM:SS hoặc HH:MM:SS.
 */
function formatElapsedDuration(startedAtIso: string, nowMs: number): string {
  const startMs = Date.parse(startedAtIso);
  if (!Number.isFinite(startMs)) {
    return '00:00';
  }
  const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(elapsedSec / 3600);
  const mins = Math.floor((elapsedSec % 3600) / 60);
  const secs = elapsedSec % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Chế độ hiển thị phòng tập (Gym Floor / Big-Screen Mode - Tính năng #14):
 * - Gắn `data-mode="gym-floor"` lên container gốc để kích hoạt CSS Variables cỡ đại.
 * - Bố cục 2 khối toàn màn hình (55% Trái: Bài tập & Điều chỉnh nhanh / 45% Phải: Rest Timer cỡ đại).
 * - Tương phản cao, nhìn rõ từ khoảng cách 2–3 mét, đồng bộ real-time với buổi tập & đồng hồ nghỉ.
 */
export const GymFloorModeView: React.FC<GymFloorModeViewProps> = ({
  workoutSession,
  restTimer,
  todayPlanTitleVi,
  onStartTodaySession,
  onExit,
}) => {
  const { activeSession } = workoutSession;
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreen();

  const [selectedEntryIndex, setSelectedEntryIndex] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Cập nhật đồng hồ thời gian đã tập mỗi giây khi có buổi tập đang chạy
  useEffect(() => {
    if (!activeSession) return;
    setNowMs(Date.now());
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [activeSession]);

  const entries = activeSession?.entries ?? [];
  const safeEntryIndex =
    entries.length > 0 ? Math.min(selectedEntryIndex, entries.length - 1) : 0;
  const currentEntry = entries[safeEntryIndex] ?? null;

  const currentExercise = useMemo(
    () => (currentEntry ? getExerciseById(currentEntry.exerciseId) : undefined),
    [currentEntry]
  );

  // Tìm hiệp chưa hoàn thành đầu tiên của bài hiện tại
  const currentSetIndex = useMemo(() => {
    if (!currentEntry || currentEntry.sets.length === 0) return -1;
    const firstIncomplete = currentEntry.sets.findIndex((s) => !s.isCompleted);
    return firstIncomplete === -1 ? currentEntry.sets.length - 1 : firstIncomplete;
  }, [currentEntry]);

  const allSetsInEntryCompleted = useMemo(() => {
    if (!currentEntry || currentEntry.sets.length === 0) return false;
    return currentEntry.sets.every((s) => s.isCompleted);
  }, [currentEntry]);

  const currentSet =
    currentEntry && currentSetIndex >= 0 ? currentEntry.sets[currentSetIndex] ?? null : null;

  const hasPreviousEntry = safeEntryIndex > 0;
  const hasNextEntry = safeEntryIndex < entries.length - 1;

  const handleExitGymFloor = () => {
    if (isFullscreen) {
      void exitFullscreen();
    }
    onExit();
  };

  const handlePreviousExercise = () => {
    if (hasPreviousEntry) {
      setSelectedEntryIndex((prev) => Math.max(0, prev - 1));
    }
  };

  const handleNextExercise = () => {
    if (hasNextEntry) {
      setSelectedEntryIndex((prev) => Math.min(entries.length - 1, prev + 1));
    }
  };

  const handleAdjustWeight = (delta: number) => {
    if (!currentEntry || currentSetIndex < 0 || !currentSet) return;
    const nextWeight = Math.max(0, Number((currentSet.weight + delta).toFixed(1)));
    workoutSession.updateSetValues(currentEntry.id, currentSetIndex, { weight: nextWeight });
  };

  const handleAdjustReps = (delta: number) => {
    if (!currentEntry || currentSetIndex < 0 || !currentSet) return;
    const nextReps = Math.max(0, currentSet.reps + delta);
    workoutSession.updateSetValues(currentEntry.id, currentSetIndex, { reps: nextReps });
  };

  const handlePrimaryAction = () => {
    if (!currentEntry) return;

    if (currentEntry.sets.length === 0) {
      workoutSession.addSet(currentEntry.id);
      return;
    }

    if (!allSetsInEntryCompleted && currentSetIndex >= 0) {
      workoutSession.toggleSetComplete(currentEntry.id, currentSetIndex);
      return;
    }

    if (hasNextEntry) {
      handleNextExercise();
      return;
    }

    handleExitGymFloor();
  };

  // Phím Enter kích hoạt nhanh "Hoàn thành hiệp & Nghỉ" khi không focus vào ô nhập liệu hoặc nút bấm khác
  useEffect(() => {
    if (!activeSession || !currentEntry) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (isTextEditingElement(event.target)) return;

      if (
        event.target instanceof HTMLElement &&
        event.target.closest('button, a, [role="button"]')
      ) {
        return;
      }

      event.preventDefault();
      handlePrimaryAction();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  });

  // Tính toán trạng thái màu sắc của Rest Timer: Xanh dương -> Vàng (15s cuối) -> Xanh lá (hết giờ)
  const isTimerActive = restTimer.status === 'running' || restTimer.status === 'paused';
  const isTimerCompleted = restTimer.status === 'completed';
  const isWarningWindow =
    isTimerActive && restTimer.remainingSeconds > 0 && restTimer.remainingSeconds <= 15;

  const timerColorStage: 'idle' | 'blue' | 'yellow' | 'green' = isTimerCompleted
    ? 'green'
    : isWarningWindow
      ? 'yellow'
      : isTimerActive
        ? 'blue'
        : 'idle';

  const timerTextColorClass =
    timerColorStage === 'green'
      ? 'text-status-success'
      : timerColorStage === 'yellow'
        ? 'text-status-warning'
        : timerColorStage === 'blue'
          ? 'text-accent-primary'
          : 'text-text-primary';

  const timerBarColorClass =
    timerColorStage === 'green'
      ? 'bg-status-success'
      : timerColorStage === 'yellow'
        ? 'bg-status-warning'
        : timerColorStage === 'blue'
          ? 'bg-accent-primary'
          : 'bg-bg-muted';

  const timerRingStrokeColor =
    timerColorStage === 'green'
      ? 'var(--status-success)'
      : timerColorStage === 'yellow'
        ? 'var(--status-warning)'
        : timerColorStage === 'blue'
          ? 'var(--accent-primary)'
          : 'var(--border-strong)';

  const timerCardBorderClass =
    timerColorStage === 'green'
      ? 'border-status-success bg-status-success/10'
      : timerColorStage === 'yellow'
        ? 'border-status-warning bg-status-warning/10'
        : timerColorStage === 'blue'
          ? 'border-accent-primary bg-bg-surface'
          : 'border-border-strong bg-bg-surface';

  const displayedClockText =
    restTimer.status === 'idle'
      ? formatRestTimeMmSs(currentEntry?.restSeconds ?? restTimer.totalSeconds)
      : restTimer.status === 'completed'
        ? '00:00'
        : formatRestTimeMmSs(restTimer.remainingSeconds);

  const timerStatusLabelVi =
    restTimer.status === 'running'
      ? 'Đang đếm ngược thời gian nghỉ'
      : restTimer.status === 'paused'
        ? 'Đang tạm dừng đồng hồ nghỉ'
        : restTimer.status === 'completed'
          ? 'Hết giờ nghỉ — Vào hiệp tiếp theo!'
          : 'Đồng hồ nghỉ sẵn sàng';

  const progressRatio =
    restTimer.status === 'completed'
      ? 100
      : restTimer.status === 'idle'
        ? 0
        : Math.max(0, Math.min(100, restTimer.progressPercent));

  const ringRadius = 74;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - progressRatio / 100);

  return (
    <div
      data-mode="gym-floor"
      data-testid="gym-floor-mode-view"
      role="region"
      aria-label="Chế độ hiển thị phòng tập"
      className="fixed inset-0 z-50 flex flex-col bg-bg-primary text-text-primary overflow-y-auto lg:overflow-hidden"
    >
      {/* Thanh trên mỏng 44px */}
      <header className="h-11 min-h-[44px] px-3 sm:px-5 border-b-2 border-border-strong bg-bg-surface flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-status-warning/20 border border-status-warning text-status-warning text-xs font-extrabold uppercase tracking-wider shrink-0">
            <Dumbbell className="w-3.5 h-3.5" aria-hidden="true" />
            Sàn tập
          </span>

          {activeSession ? (
            <>
              <span className="font-bold text-sm sm:text-base text-text-primary truncate">
                {activeSession.titleVi}
              </span>
              <span
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-control bg-bg-elevated border border-border-subtle text-xs font-mono font-bold tabular-nums text-accent-primary shrink-0"
                aria-label="Thời gian đã tập"
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {formatElapsedDuration(activeSession.startedAt, nowMs)}
              </span>
            </>
          ) : (
            <span className="font-semibold text-sm text-text-secondary truncate">
              Chưa có buổi tập nào đang chạy
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {activeSession && entries.length > 0 && (
            <div className="flex items-center gap-1 mr-1">
              <button
                type="button"
                onClick={handlePreviousExercise}
                disabled={!hasPreviousEntry}
                aria-label="Chuyển sang bài trước"
                className="inline-flex items-center gap-1 px-2.5 h-8 rounded-control bg-bg-elevated hover:bg-bg-muted disabled:opacity-40 border border-border-subtle text-xs font-bold text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span className="hidden md:inline">Trước</span>
              </button>
              <span className="px-2 text-xs font-mono font-bold tabular-nums text-text-secondary">
                Bài {safeEntryIndex + 1}/{entries.length}
              </span>
              <button
                type="button"
                onClick={handleNextExercise}
                disabled={!hasNextEntry}
                aria-label="Chuyển sang bài tiếp theo"
                className="inline-flex items-center gap-1 px-2.5 h-8 rounded-control bg-bg-elevated hover:bg-bg-muted disabled:opacity-40 border border-border-subtle text-xs font-bold text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
              >
                <span className="hidden md:inline">Tiếp</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Thoát toàn màn hình trình duyệt' : 'Mở toàn màn hình trình duyệt'}
            className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-semibold text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen ? 'Thu gọn' : 'Toàn màn hình'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleExitGymFloor}
            aria-label="Thoát chế độ phòng tập"
            className="inline-flex items-center gap-1.5 px-3 h-8 rounded-control bg-status-danger/15 hover:bg-status-danger/25 border border-status-danger/60 text-xs font-bold text-status-danger transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-danger"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Thoát (Esc / F)</span>
          </button>
        </div>
      </header>

      {/* Nội dung chính */}
      {!activeSession || !currentEntry ? (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-2xl w-full p-8 rounded-card bg-bg-surface border-2 border-border-strong text-center space-y-6 shadow-xl">
            <div className="w-16 h-16 rounded-full bg-accent-primary/15 border-2 border-accent-primary text-accent-primary flex items-center justify-center mx-auto">
              <Dumbbell className="w-8 h-8" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <h1
                className="font-extrabold text-text-primary leading-tight"
                style={{ fontSize: 'var(--fs-h1)' }}
              >
                Chưa có buổi tập nào đang chạy
              </h1>
              <p className="text-base sm:text-lg text-text-secondary leading-relaxed">
                {todayPlanTitleVi
                  ? `Buổi tập gợi ý hôm nay: "${todayPlanTitleVi}". Bấm nút bên dưới để vào màn hình tập luyện cỡ đại ngay.`
                  : 'Hãy bắt đầu buổi tập hôm nay để hiển thị thông số tạ, mẹo kỹ thuật và đồng hồ nghỉ cỡ đại.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onStartTodaySession}
                className="inline-flex items-center justify-center gap-2.5 px-6 py-4 rounded-card bg-status-success hover:opacity-95 text-white text-lg font-extrabold transition-opacity tap-target focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-status-success/40"
              >
                <Play className="w-5 h-5" aria-hidden="true" />
                <span>Bắt đầu buổi tập hôm nay ngay</span>
              </button>

              <button
                type="button"
                onClick={handleExitGymFloor}
                className="inline-flex items-center justify-center gap-2 px-6 py-4 rounded-card bg-bg-elevated hover:bg-bg-muted border-2 border-border-strong text-text-primary text-lg font-bold transition-colors tap-target focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent-primary/40"
              >
                <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                <span>Thoát về giao diện chuẩn</span>
              </button>
            </div>
          </div>
        </main>
      ) : (
        <main className="flex-1 grid grid-cols-1 lg:grid-cols-[55fr_45fr] gap-4 p-4 sm:p-6 min-h-0">
          {/* KHỐI TRÁI (55%): Bài tập hiện tại, hiệp, nút điều chỉnh nhanh, nút hoàn thành khổng lồ & QuickFormCues */}
          <section
            aria-label="Bài tập và thao tác hiệp hiện tại"
            className="flex flex-col justify-between gap-4 p-5 sm:p-6 rounded-card bg-bg-surface border-2 border-border-strong overflow-y-auto"
          >
            <div className="space-y-4">
              {/* Tiêu đề bài tập cỡ đại & chỉ số hiệp */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-accent-primary/20 border border-accent-primary/50 text-accent-primary text-sm font-extrabold font-mono tabular-nums">
                      {allSetsInEntryCompleted
                        ? `Hiệp ${currentEntry.sets.length} / ${currentEntry.sets.length} • Xong bài`
                        : `Hiệp ${currentSetIndex + 1} / ${currentEntry.sets.length}`}
                    </span>
                    <span className="text-xs sm:text-sm font-semibold text-text-secondary">
                      Nghỉ chuẩn: {currentEntry.restSeconds}s
                    </span>
                  </div>

                  <h1
                    className="font-extrabold text-text-primary leading-tight break-words"
                    style={{ fontSize: 'var(--fs-h1)' }}
                  >
                    {currentExercise
                      ? formatBilingualExerciseName(currentExercise)
                      : currentEntry.exerciseId}
                  </h1>
                </div>
              </div>

              {/* Thanh trạng thái từng hiệp */}
              {currentEntry.sets.length > 0 && (
                <div className="flex flex-wrap items-center gap-2" aria-label="Tiến độ các hiệp">
                  {currentEntry.sets.map((setItem, idx) => {
                    const isCurrent = idx === currentSetIndex && !allSetsInEntryCompleted;
                    return (
                      <span
                        key={setItem.setNumber}
                        className={`px-3 py-1 rounded-control text-xs sm:text-sm font-mono font-bold tabular-nums border ${
                          setItem.isCompleted
                            ? 'bg-status-success/20 border-status-success text-status-success'
                            : isCurrent
                              ? 'bg-accent-primary text-white border-accent-primary'
                              : 'bg-bg-elevated border-border-subtle text-text-secondary'
                        }`}
                      >
                        H{setItem.setNumber}: {setItem.weight}
                        {setItem.unit}×{setItem.reps}
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Thông số mục tiêu to rõ + Nút điều chỉnh nhanh Tạ (-2.5 / +2.5) và Rep (-1 / +1) */}
              {currentSet ? (
                <div className="p-4 sm:p-5 rounded-card bg-bg-elevated border-2 border-border-strong space-y-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div
                      data-testid="gym-floor-target-kpi"
                      className="font-extrabold font-mono tabular-nums text-text-primary leading-none"
                      style={{ fontSize: 'var(--fs-kpi)' }}
                    >
                      {currentSet.weight} {currentSet.unit} × {currentSet.reps} rep
                      {currentSet.rpe !== null && currentSet.rpe !== undefined
                        ? ` • RPE ${currentSet.rpe}`
                        : ''}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleAdjustWeight(-2.5)}
                      aria-label={`Giảm 2.5 ${currentSet.unit} cho hiệp hiện tại`}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-control bg-bg-surface hover:bg-bg-muted border-2 border-border-strong text-base sm:text-lg font-extrabold font-mono tabular-nums text-text-primary transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
                    >
                      <Minus className="w-4 h-4" aria-hidden="true" />
                      <span>2.5 {currentSet.unit}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAdjustWeight(2.5)}
                      aria-label={`Tăng 2.5 ${currentSet.unit} cho hiệp hiện tại`}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-control bg-bg-surface hover:bg-bg-muted border-2 border-border-strong text-base sm:text-lg font-extrabold font-mono tabular-nums text-text-primary transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>2.5 {currentSet.unit}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAdjustReps(-1)}
                      aria-label="Giảm 1 rep cho hiệp hiện tại"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-control bg-bg-surface hover:bg-bg-muted border-2 border-border-strong text-base sm:text-lg font-extrabold font-mono tabular-nums text-text-primary transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
                    >
                      <Minus className="w-4 h-4" aria-hidden="true" />
                      <span>1 rep</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAdjustReps(1)}
                      aria-label="Tăng 1 rep cho hiệp hiện tại"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-control bg-bg-surface hover:bg-bg-muted border-2 border-border-strong text-base sm:text-lg font-extrabold font-mono tabular-nums text-text-primary transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>1 rep</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-card bg-bg-elevated border-2 border-border-strong text-base text-text-secondary">
                  Bài tập này chưa có hiệp nào. Bấm nút bên dưới để thêm hiệp mới.
                </div>
              )}

              {/* Nút bấm khổng lồ Hoàn thành hiệp & Nghỉ */}
              <button
                type="button"
                onClick={handlePrimaryAction}
                className={`w-full py-5 px-6 rounded-card text-xl sm:text-2xl font-extrabold text-white shadow-lg flex items-center justify-center gap-3 transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent-primary/50 ${
                  allSetsInEntryCompleted
                    ? hasNextEntry
                      ? 'bg-accent-primary hover:bg-accent-hover'
                      : 'bg-status-success hover:opacity-95'
                    : 'bg-status-success hover:opacity-95'
                }`}
              >
                {allSetsInEntryCompleted ? (
                  hasNextEntry ? (
                    <>
                      <span>Chuyển sang bài tiếp theo (Enter)</span>
                      <ArrowRight className="w-7 h-7 shrink-0" aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-7 h-7 shrink-0" aria-hidden="true" />
                      <span>Hoàn thành tất cả hiệp • Quay lại lưu buổi tập</span>
                    </>
                  )
                ) : (
                  <>
                    <CheckCircle2 className="w-7 h-7 shrink-0" aria-hidden="true" />
                    <span>Hoàn thành hiệp &amp; Nghỉ (Enter)</span>
                  </>
                )}
              </button>
            </div>

            {/* Mẹo kỹ thuật nhanh biến thể gym-floor */}
            {currentExercise && (
              <QuickFormCuesCard
                key={currentExercise.id}
                exercise={currentExercise}
                variant="gym-floor"
              />
            )}
          </section>

          {/* KHỐI PHẢI (45%): Đồng hồ Rest Timer cực đại, thanh/vòng tròn tiến trình dày 14px & nút nhanh */}
          <section
            aria-label="Đồng hồ nghỉ cỡ đại"
            className={`flex flex-col justify-between gap-6 p-5 sm:p-7 rounded-card border-2 transition-colors ${timerCardBorderClass}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-base sm:text-lg font-extrabold text-text-primary">
                <Timer className={`w-6 h-6 shrink-0 ${timerTextColorClass}`} aria-hidden="true" />
                <span>{timerStatusLabelVi}</span>
              </div>
              {restTimer.labelVi && (
                <span className="px-3 py-1 rounded-full bg-bg-elevated border border-border-subtle text-xs sm:text-sm font-semibold text-text-secondary truncate max-w-[220px]">
                  {restTimer.labelVi}
                </span>
              )}
            </div>

            {/* Vòng tròn tiến trình dày 14px + Đồng hồ MM:SS cực đại */}
            <div className="flex-1 flex flex-col items-center justify-center gap-6 py-2">
              <div className="relative flex items-center justify-center">
                <svg
                  className="w-48 h-48 sm:w-56 sm:h-56 -rotate-90"
                  viewBox="0 0 180 180"
                  aria-hidden="true"
                >
                  <circle
                    cx="90"
                    cy="90"
                    r={ringRadius}
                    fill="none"
                    stroke="var(--bg-muted)"
                    strokeWidth="14"
                  />
                  <circle
                    cx="90"
                    cy="90"
                    r={ringRadius}
                    fill="none"
                    stroke={timerRingStrokeColor}
                    strokeWidth="14"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                    className="transition-all duration-300"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-xs sm:text-sm font-bold uppercase tracking-widest text-text-secondary">
                    {restTimer.status === 'idle' ? 'Mặc định' : 'Còn lại'}
                  </span>
                </div>
              </div>

              <div
                data-testid="gym-floor-rest-clock"
                className={`font-extrabold font-mono tabular-nums leading-none tracking-tight ${timerTextColorClass}`}
                style={{ fontSize: 'var(--fs-timer)' }}
              >
                {displayedClockText}
              </div>

              {/* Thanh tiến trình ngang dày đúng 14px đổi màu (Xanh dương -> Vàng 15s cuối -> Xanh lá hết giờ) */}
              <div
                role="progressbar"
                aria-label="Tiến trình thời gian nghỉ"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progressRatio)}
                data-testid="gym-floor-timer-progress"
                data-stage={timerColorStage}
                className="w-full h-[14px] rounded-full bg-bg-muted overflow-hidden border border-border-subtle"
              >
                <div
                  className={`h-full transition-all duration-300 ${timerBarColorClass}`}
                  style={{ width: `${progressRatio}%` }}
                />
              </div>
            </div>

            {/* Nút điều khiển nhanh Rest Timer cỡ lớn */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => restTimer.addSeconds(-15)}
                aria-label="Giảm 15 giây nghỉ"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-4 rounded-card bg-bg-elevated hover:bg-bg-muted border-2 border-border-strong text-lg font-extrabold font-mono tabular-nums text-text-primary transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
              >
                -15s
              </button>

              <button
                type="button"
                onClick={() => restTimer.addSeconds(15)}
                aria-label="Tăng 15 giây nghỉ"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-4 rounded-card bg-bg-elevated hover:bg-bg-muted border-2 border-border-strong text-lg font-extrabold font-mono tabular-nums text-text-primary transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
              >
                +15s
              </button>

              {restTimer.status === 'running' ? (
                <button
                  type="button"
                  onClick={restTimer.pause}
                  aria-label="Tạm dừng đồng hồ nghỉ"
                  className="inline-flex items-center justify-center gap-2 px-3 py-4 rounded-card bg-status-warning hover:opacity-95 text-slate-950 text-base sm:text-lg font-extrabold transition-opacity tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-status-warning"
                >
                  <Pause className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>Tạm dừng</span>
                </button>
              ) : restTimer.status === 'paused' ? (
                <button
                  type="button"
                  onClick={restTimer.resume}
                  aria-label="Tiếp tục đồng hồ nghỉ"
                  className="inline-flex items-center justify-center gap-2 px-3 py-4 rounded-card bg-accent-primary hover:bg-accent-hover text-white text-base sm:text-lg font-extrabold transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
                >
                  <Play className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>Tiếp tục</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    restTimer.start(
                      currentEntry.restSeconds,
                      currentExercise?.nameVi ?? currentEntry.exerciseId
                    )
                  }
                  aria-label="Bắt đầu đồng hồ nghỉ"
                  className="inline-flex items-center justify-center gap-2 px-3 py-4 rounded-card bg-accent-primary hover:bg-accent-hover text-white text-base sm:text-lg font-extrabold transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
                >
                  <Play className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <span>Bắt đầu nghỉ</span>
                </button>
              )}

              <button
                type="button"
                onClick={restTimer.skip}
                aria-label="Bỏ qua thời gian nghỉ"
                className="inline-flex items-center justify-center gap-2 px-3 py-4 rounded-card bg-bg-elevated hover:bg-bg-muted border-2 border-border-strong text-base sm:text-lg font-bold text-text-primary transition-colors tap-target focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
              >
                <SkipForward className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>Bỏ qua</span>
              </button>
            </div>
          </section>
        </main>
      )}
    </div>
  );
};
