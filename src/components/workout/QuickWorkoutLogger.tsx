import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Disc,
  Dumbbell,
  Flame,
  History,
  Keyboard,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { getExerciseById, searchExercises } from '@/data/exercises';
import { MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import { evaluateExerciseSafety } from '@/domain/engines/injuryFilterEngine';
import {
  formatBilingualExerciseName,
  type EquipmentProfile,
  type Exercise,
  type InjuryRecord,
  type LoggedExerciseEntry,
  type PlannedExercise,
  type SetType,
  type TodayReadinessState,
  type UserProfile,
  type WorkoutDayPlan,
  type WorkoutPlan,
  type WorkoutSessionLog,
} from '@/domain/schemas';
import { formatDateTimeVi, formatDurationSeconds } from '@/domain/utils/dateUtils';
import { estimate1RM } from '@/domain/utils/oneRepMax';
import { formatWeight, toKilograms } from '@/domain/utils/unitConversion';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import type { UseRestTimerReturn } from '@/hooks/useRestTimer';
import type {
  ActiveSessionEntry,
  FinishSessionResult,
  UseWorkoutSessionReturn,
} from '@/hooks/useWorkoutSession';
import { KeyboardShortcutBadge } from '@/components/common/KeyboardShortcutBadge';
import { ModalDialog } from '@/components/common/ModalDialog';
import { ProgressBar } from '@/components/common/ProgressBar';
import { ExerciseSwapModal } from '@/components/planner/ExerciseSwapModal';
import { ExerciseVisualGuideModal } from '@/components/visual/ExerciseVisualGuideModal';
import { PlateMathVisualModal } from '@/components/visual/PlateMathVisualModal';
import { SessionSummaryModal } from './SessionSummaryModal';

export interface TodayPlanLaunchContext {
  plan: WorkoutPlan;
  day: WorkoutDayPlan;
  exercisesToDisplay: readonly PlannedExercise[];
  readinessAdjustment: {
    readinessScore: number;
    statusLabelVi: string;
    summaryNoteVi: string;
  } | null;
}

export interface QuickWorkoutLoggerProps {
  workoutSession: UseWorkoutSessionReturn;
  restTimer: UseRestTimerReturn;
  userProfile: UserProfile;
  equipmentProfile: EquipmentProfile;
  injuryProfile: readonly InjuryRecord[];
  activeWorkoutPlan: WorkoutPlan | null;
  todayPlanSummary?: TodayPlanLaunchContext | null;
  todayReadiness?: TodayReadinessState | null;
  workoutLogs: readonly WorkoutSessionLog[];
  onDeleteWorkoutLog: (logId: string) => Promise<void>;
  onGoToOverview?: () => void;
  onGoToPlan?: () => void;
  onPushToast?: (
    type: 'success' | 'info' | 'warning' | 'error',
    titleVi: string,
    messageVi?: string
  ) => void;
}

const SET_TYPE_LABELS_VI: Record<SetType, string> = {
  warmup: 'Khởi động',
  working: 'Hiệp chính',
  drop: 'Drop set',
  failure: 'Tới ngưỡng',
};

const SHORTCUT_ITEMS: readonly { keys: readonly string[]; descriptionVi: string }[] = [
  { keys: ['Space'], descriptionVi: 'Tạm dừng / Tiếp tục đồng hồ nghỉ' },
  { keys: ['+', '='], descriptionVi: 'Tăng +15 giây thời gian nghỉ' },
  { keys: ['-'], descriptionVi: 'Giảm -15 giây thời gian nghỉ' },
  { keys: ['S'], descriptionVi: 'Bỏ qua đồng hồ nghỉ hiện tại' },
  { keys: ['Ctrl', 'D'], descriptionVi: 'Nhân bản hiệp đang chọn' },
  { keys: ['Enter'], descriptionVi: 'Trong ô Tạ/Rep: Tick hoàn thành & nhảy sang hiệp kế' },
  { keys: ['?'], descriptionVi: 'Mở / Đóng bảng tra cứu phím tắt' },
];

/**
 * Giao diện Ghi nhật ký tập luyện nhanh (Quick Workout Logger):
 * - Cột trái: Danh sách bài tập, bảng nhập hiệp (Loại, Tạ, Rep, RPE, Hoàn thành), Khởi động tự động, Đổi bài, Bánh tạ, Hướng dẫn.
 * - Cột phải (sticky): Tiến độ buổi tập, Thành tích buổi trước để đối chiếu và bảng phím tắt nhanh.
 * - Bên dưới: Lịch sử các buổi tập đã lưu kèm xem chi tiết và xóa.
 */
export const QuickWorkoutLogger: React.FC<QuickWorkoutLoggerProps> = ({
  workoutSession,
  restTimer,
  userProfile,
  equipmentProfile,
  injuryProfile,
  activeWorkoutPlan,
  todayPlanSummary,
  todayReadiness,
  workoutLogs,
  onDeleteWorkoutLog,
  onGoToOverview,
  onGoToPlan,
  onPushToast,
}) => {
  const { activeSession, metrics } = workoutSession;

  const [selectedCell, setSelectedCell] = useState<{
    entryId: string;
    setIndex: number;
  } | null>(null);
  const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);
  const [isAddExerciseModalOpen, setIsAddExerciseModalOpen] = useState(false);
  const [addExerciseQuery, setAddExerciseQuery] = useState('');
  const [swapTargetEntry, setSwapTargetEntry] = useState<ActiveSessionEntry | null>(null);
  const [guideTargetExercise, setGuideTargetExercise] = useState<Exercise | null>(null);
  const [plateMathTarget, setPlateMathTarget] = useState<{
    exercise: Exercise;
    targetWeightKg: number;
    barWeightKg: number;
  } | null>(null);
  const [summaryResult, setSummaryResult] = useState<FinishSessionResult | null>(null);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [freeSessionTitle, setFreeSessionTitle] = useState('Buổi tập tự do');
  const [selectedPlanDayId, setSelectedPlanDayId] = useState<string>(
    todayPlanSummary?.day.id ?? activeWorkoutPlan?.days[0]?.id ?? ''
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [confirmDeleteLogId, setConfirmDeleteLogId] = useState<string | null>(null);
  const [warmupFeedbackByEntry, setWarmupFeedbackByEntry] = useState<Record<string, string>>({});

  const inputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  // Đồng bộ ngày tập mặc định khi giáo án thay đổi
  useEffect(() => {
    if (todayPlanSummary?.day.id) {
      setSelectedPlanDayId(todayPlanSummary.day.id);
    } else if (activeWorkoutPlan?.days[0]?.id) {
      setSelectedPlanDayId(activeWorkoutPlan.days[0].id);
    }
  }, [activeWorkoutPlan, todayPlanSummary?.day.id]);

  // Đồng bộ ô hiệp đang chọn hợp lệ khi danh sách bài tập thay đổi
  const resolvedSelectedCell = useMemo(() => {
    if (!activeSession || activeSession.entries.length === 0) return null;
    if (selectedCell) {
      const matchedEntry = activeSession.entries.find((e) => e.id === selectedCell.entryId);
      if (matchedEntry && matchedEntry.sets.length > 0) {
        const clampedIdx = Math.min(
          Math.max(0, selectedCell.setIndex),
          matchedEntry.sets.length - 1
        );
        return { entryId: matchedEntry.id, setIndex: clampedIdx };
      }
      if (matchedEntry) {
        return { entryId: matchedEntry.id, setIndex: 0 };
      }
    }
    const firstWithSets = activeSession.entries.find((e) => e.sets.length > 0);
    return firstWithSets ? { entryId: firstWithSets.id, setIndex: 0 } : null;
  }, [activeSession, selectedCell]);

  // Đồng hồ đếm thời gian buổi tập đang chạy
  useEffect(() => {
    if (!activeSession) {
      setElapsedSeconds(0);
      return;
    }

    const updateElapsed = () => {
      const startMs = Date.parse(activeSession.startedAt);
      if (Number.isNaN(startMs)) {
        setElapsedSeconds(0);
        return;
      }
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };

    updateElapsed();
    const id = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(id);
  }, [activeSession]);

  // Kết nối phím tắt toàn cục khi đang trong buổi tập và không bị modal khác che
  const hasBlockingModal = Boolean(
    isAddExerciseModalOpen ||
      swapTargetEntry ||
      guideTargetExercise ||
      plateMathTarget ||
      summaryResult
  );

  useKeyboardShortcuts({
    enabled: Boolean(activeSession) && !hasBlockingModal,
    onToggleRestTimerPause: () => {
      if (restTimer.status === 'running') {
        restTimer.pause();
      } else if (restTimer.status === 'paused') {
        restTimer.resume();
      }
    },
    onIncreaseRestTime: () => {
      restTimer.addSeconds(15);
    },
    onDecreaseRestTime: () => {
      restTimer.addSeconds(-15);
    },
    onSkipRestTimer: () => {
      restTimer.skip();
    },
    onDuplicateSelectedSet: () => {
      if (!resolvedSelectedCell) return;
      workoutSession.duplicateSet(
        resolvedSelectedCell.entryId,
        resolvedSelectedCell.setIndex
      );
      onPushToast?.('info', 'Đã nhân bản hiệp tập', 'Phím tắt Ctrl/Cmd + D');
    },
    onToggleShortcutsHelp: () => {
      setIsShortcutsHelpOpen((prev) => !prev);
    },
    onEscape: () => {
      setIsShortcutsHelpOpen(false);
      setConfirmAbandon(false);
    },
  });

  const registerInputRef = (
    entryId: string,
    setIndex: number,
    field: 'weight' | 'reps',
    el: HTMLInputElement | null
  ) => {
    const key = `${entryId}::${setIndex}::${field}`;
    if (el) {
      inputRefs.current.set(key, el);
    } else {
      inputRefs.current.delete(key);
    }
  };

  const focusNextSetInput = (
    entryId: string,
    setIndex: number,
    field: 'weight' | 'reps'
  ) => {
    if (!activeSession) return;
    const entryIdx = activeSession.entries.findIndex((e) => e.id === entryId);
    if (entryIdx < 0) return;

    const currentEntry = activeSession.entries[entryIdx]!;
    let nextTarget: { entryId: string; setIndex: number } | null = null;

    if (setIndex + 1 < currentEntry.sets.length) {
      nextTarget = { entryId: currentEntry.id, setIndex: setIndex + 1 };
    } else {
      for (let idx = entryIdx + 1; idx < activeSession.entries.length; idx += 1) {
        const candidate = activeSession.entries[idx]!;
        if (candidate.sets.length > 0) {
          nextTarget = { entryId: candidate.id, setIndex: 0 };
          break;
        }
      }
    }

    if (!nextTarget) return;
    setSelectedCell(nextTarget);

    const refKey = `${nextTarget.entryId}::${nextTarget.setIndex}::${field}`;
    const nextInput = inputRefs.current.get(refKey);
    if (nextInput) {
      nextInput.focus();
      nextInput.select();
    }
  };

  const handleSetInputKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    entryId: string,
    setIndex: number,
    isCompleted: boolean,
    field: 'weight' | 'reps'
  ) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!isCompleted) {
      workoutSession.toggleSetComplete(entryId, setIndex);
    }
    focusNextSetInput(entryId, setIndex, field);
  };

  const handleInsertWarmup = (entryId: string) => {
    const result = workoutSession.insertWarmupSets(entryId);
    setWarmupFeedbackByEntry((prev) => ({
      ...prev,
      [entryId]: result.noteVi,
    }));
    if (result.insertedCount > 0) {
      onPushToast?.(
        'success',
        `Đã chèn ${result.insertedCount} hiệp khởi động`,
        result.noteVi
      );
    } else {
      onPushToast?.('info', 'Lưu ý khởi động', result.noteVi);
    }
  };

  const handleFinishSession = async () => {
    if (isFinishing) return;
    setIsFinishing(true);
    try {
      const result = await workoutSession.finishSession();
      restTimer.skip();
      setSummaryResult(result);
    } finally {
      setIsFinishing(false);
    }
  };

  const handleStartFromSelectedPlanDay = () => {
    if (!activeWorkoutPlan) return;
    const chosenDay =
      activeWorkoutPlan.days.find((d) => d.id === selectedPlanDayId) ??
      todayPlanSummary?.day ??
      activeWorkoutPlan.days[0];
    if (!chosenDay) return;

    const useReadinessExercises =
      todayPlanSummary && todayPlanSummary.day.id === chosenDay.id
        ? todayPlanSummary.exercisesToDisplay
        : chosenDay.exercises;

    const matchedReadiness =
      todayReadiness &&
      todayReadiness.planId === activeWorkoutPlan.id &&
      todayReadiness.dayId === chosenDay.id
        ? todayReadiness
        : null;

    workoutSession.startSessionFromPlanDay(
      chosenDay,
      useReadinessExercises,
      matchedReadiness,
      activeWorkoutPlan.id
    );
  };

  // Bài tập đang chọn để hiển thị "Thành tích buổi trước" ở cột phải
  const focusedExerciseId = useMemo(() => {
    if (!activeSession || activeSession.entries.length === 0) return null;
    if (resolvedSelectedCell) {
      const entry = activeSession.entries.find((e) => e.id === resolvedSelectedCell.entryId);
      if (entry) return entry.exerciseId;
    }
    return activeSession.entries[0]?.exerciseId ?? null;
  }, [activeSession, resolvedSelectedCell]);

  const focusedExercise = useMemo(
    () => (focusedExerciseId ? getExerciseById(focusedExerciseId) ?? null : null),
    [focusedExerciseId]
  );

  // Tìm thành tích buổi trước gần nhất cho bài tập đang chọn
  const previousPerformance = useMemo(() => {
    if (!focusedExerciseId) return null;

    for (const log of workoutLogs) {
      if (log.status !== 'completed') continue;
      if (activeSession && log.id === activeSession.id) continue;

      const matchedEntry = log.entries.find(
        (entry) =>
          entry.exerciseId === focusedExerciseId &&
          entry.sets.some((s) => s.isCompleted)
      );
      if (matchedEntry) {
        return {
          logTitleVi: log.titleVi,
          startedAt: log.startedAt,
          entry: matchedEntry,
        };
      }
    }
    return null;
  }, [activeSession, focusedExerciseId, workoutLogs]);

  // Danh sách bài tập tìm kiếm để thêm vào buổi tập
  const filteredExercisesToAdd = useMemo(() => {
    const results = searchExercises(addExerciseQuery);
    const existingIds = new Set(activeSession?.entries.map((e) => e.exerciseId) ?? []);
    return results.map((exercise) => ({
      exercise,
      alreadyInSession: existingIds.has(exercise.id),
      safety: evaluateExerciseSafety(exercise, injuryProfile),
    }));
  }, [activeSession?.entries, addExerciseQuery, injuryProfile]);

  const swapSourcePlannedEquivalent = useMemo<PlannedExercise | null>(() => {
    if (!swapTargetEntry) return null;
    return {
      id: swapTargetEntry.id,
      exerciseId: swapTargetEntry.exerciseId,
      order: swapTargetEntry.order,
      targetSets: Math.max(1, swapTargetEntry.sets.length),
      targetRepMin: swapTargetEntry.targetRepMin ?? 8,
      targetRepMax: swapTargetEntry.targetRepMax ?? 12,
      targetRpe: swapTargetEntry.targetRpe,
      restSeconds: swapTargetEntry.restSeconds,
      supersetGroupId: null,
      notesVi: swapTargetEntry.notesVi ?? '',
    };
  }, [swapTargetEntry]);

  const swapExcludedIds = useMemo(
    () => activeSession?.entries.map((e) => e.exerciseId) ?? [],
    [activeSession?.entries]
  );

  const completedWorkoutLogs = useMemo(
    () => workoutLogs.filter((log) => log.status === 'completed'),
    [workoutLogs]
  );

  return (
    <div className="space-y-6">
      {activeSession ? (
        <>
          {/* Thanh điều khiển đầu buổi tập đang chạy */}
          <section className="p-4 rounded-card bg-bg-surface border border-accent-primary/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-status-success/15 text-status-success text-[11px] font-bold">
                  <Sparkles className="w-3.5 h-3.5" />
                  Đang ghi nhật ký • Tự động lưu nháp
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-bg-elevated border border-border-subtle text-xs font-mono tabular-nums text-text-primary">
                  <Clock className="w-3.5 h-3.5 text-status-warning" />
                  {formatDurationSeconds(elapsedSeconds)}
                </span>
                {typeof activeSession.readinessScore === 'number' && (
                  <span className="px-2.5 py-0.5 rounded-full bg-accent-primary/15 text-accent-primary text-[11px] font-bold">
                    Sẵn sàng: {activeSession.readinessScore}%
                  </span>
                )}
              </div>

              <input
                type="text"
                value={activeSession.titleVi}
                onChange={(e) => workoutSession.updateSessionTitle(e.target.value)}
                aria-label="Tên buổi tập đang ghi"
                className="w-full max-w-xl text-lg sm:text-xl font-bold bg-transparent border-b border-transparent focus:border-accent-primary outline-none text-text-primary py-0.5"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsShortcutsHelpOpen((prev) => !prev)}
                aria-label="Mở bảng tra cứu phím tắt"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-semibold text-text-primary tap-target"
              >
                <Keyboard className="w-4 h-4 text-accent-primary" />
                <span>Phím tắt</span>
                <KeyboardShortcutBadge keys={['?']} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setAddExerciseQuery('');
                  setIsAddExerciseModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-bg-elevated hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-bold text-text-primary tap-target"
              >
                <Plus className="w-4 h-4 text-accent-primary" />
                <span>Thêm bài tập</span>
              </button>

              {confirmAbandon ? (
                <div className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      workoutSession.abandonSession();
                      restTimer.skip();
                      setConfirmAbandon(false);
                      onPushToast?.('info', 'Đã hủy buổi tập', 'Bản nháp tạm thời đã được xóa.');
                    }}
                    className="px-3 py-2 rounded-control bg-status-danger text-white text-xs font-bold tap-target"
                  >
                    Xác nhận hủy
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAbandon(false)}
                    className="px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle text-xs text-text-secondary tap-target"
                  >
                    Giữ lại
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAbandon(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-bg-elevated hover:bg-status-danger/15 border border-border-subtle text-xs font-semibold text-text-secondary hover:text-status-danger tap-target"
                >
                  <X className="w-4 h-4" />
                  <span>Hủy buổi tập</span>
                </button>
              )}

              <button
                type="button"
                disabled={isFinishing}
                onClick={() => void handleFinishSession()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-status-success hover:opacity-90 disabled:opacity-60 text-white text-xs sm:text-sm font-bold tap-target"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isFinishing ? 'Đang lưu...' : 'Kết thúc buổi tập'}</span>
              </button>
            </div>
          </section>

          {/* Bố cục 2 cột trên Desktop */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Cột trái: Danh sách bài tập & bảng nhập hiệp */}
            <div className="lg:col-span-8 space-y-4">
              {activeSession.entries.length === 0 ? (
                <div className="p-8 rounded-card bg-bg-surface border border-border-subtle text-center space-y-3">
                  <Dumbbell className="w-10 h-10 text-accent-primary mx-auto" />
                  <h3 className="text-base font-bold text-text-primary">
                    Buổi tập hiện chưa có bài tập nào
                  </h3>
                  <p className="text-xs text-text-secondary max-w-md mx-auto">
                    Hãy bấm <strong>Thêm bài tập</strong> để chọn bài từ thư viện 48 bài chuẩn hóa
                    và bắt đầu ghi nhận từng hiệp.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setAddExerciseQuery('');
                      setIsAddExerciseModalOpen(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs sm:text-sm font-bold tap-target"
                  >
                    <Plus className="w-4 h-4" />
                    Thêm bài tập đầu tiên
                  </button>
                </div>
              ) : (
                activeSession.entries.map((entry) => {
                  const exercise = getExerciseById(entry.exerciseId);
                  const safety = exercise
                    ? evaluateExerciseSafety(exercise, injuryProfile)
                    : null;
                  const isEntrySelected = resolvedSelectedCell?.entryId === entry.id;
                  const supportsPlateMath = Boolean(
                    exercise &&
                      (exercise.barbellSpec?.usesBarbell ||
                        exercise.requiredEquipment.includes('barbell') ||
                        exercise.requiredEquipment.includes('ez_bar'))
                  );
                  const defaultBarWeightKg =
                    exercise?.barbellSpec?.standardBarWeightKg &&
                    exercise.barbellSpec.standardBarWeightKg > 0
                      ? exercise.barbellSpec.standardBarWeightKg
                      : equipmentProfile.barbellWeightKg;

                  const firstWorkingSet = entry.sets.find(
                    (s) => s.setType === 'working' && s.weight > 0
                  );
                  const plateTargetKg = firstWorkingSet
                    ? firstWorkingSet.unit === 'kg'
                      ? firstWorkingSet.weight
                      : toKilograms(firstWorkingSet.weight, 'lb')
                    : defaultBarWeightKg;

                  // Tính 1RM tốt nhất hiện tại trong bài này
                  const bestEntry1RM = entry.sets.reduce((best, s) => {
                    if (!s.isCompleted || s.setType === 'warmup' || s.weight <= 0 || s.reps <= 0) {
                      return best;
                    }
                    const wKg = s.unit === 'kg' ? s.weight : toKilograms(s.weight, 'lb');
                    const est = estimate1RM(wKg, s.reps);
                    return est > best ? est : best;
                  }, 0);

                  return (
                    <article
                      key={entry.id}
                      onClick={() => {
                        if (!isEntrySelected && entry.sets.length > 0) {
                          setSelectedCell({ entryId: entry.id, setIndex: 0 });
                        }
                      }}
                      className={`p-4 sm:p-5 rounded-card bg-bg-surface border space-y-4 transition-colors ${
                        isEntrySelected
                          ? 'border-accent-primary/60 shadow-sm'
                          : 'border-border-subtle'
                      }`}
                    >
                      {/* Tiêu đề bài tập & các nút hỗ trợ nhanh */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="w-7 h-7 rounded-control bg-accent-primary/15 text-accent-primary font-mono font-bold text-xs flex items-center justify-center shrink-0">
                              #{entry.order}
                            </span>
                            <h3 className="text-sm sm:text-base font-bold text-text-primary leading-snug">
                              {exercise ? formatBilingualExerciseName(exercise) : entry.exerciseId}
                            </h3>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] pl-9">
                            {exercise?.primaryMuscles.map((m) => (
                              <span
                                key={m}
                                className="px-2 py-0.5 rounded bg-status-info/15 text-status-info font-medium"
                              >
                                {MUSCLE_METADATA[m].nameVi}
                              </span>
                            ))}
                            {entry.targetRepMin && entry.targetRepMax && (
                              <span className="px-2 py-0.5 rounded bg-bg-elevated border border-border-subtle font-mono text-text-secondary">
                                Mục tiêu: {entry.targetRepMin}–{entry.targetRepMax} rep
                                {entry.targetRpe ? ` • RPE ${entry.targetRpe}` : ''}
                              </span>
                            )}
                            {safety && safety.status !== 'safe' && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold ${
                                  safety.status === 'contraindicated'
                                    ? 'bg-status-danger/15 text-status-danger'
                                    : 'bg-status-warning/15 text-status-warning'
                                }`}
                              >
                                <AlertTriangle className="w-3 h-3" />
                                {safety.status === 'contraindicated'
                                  ? 'Chống chỉ định'
                                  : `Thận trọng (${Math.round(safety.loadModifier * 100)}%)`}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleInsertWarmup(entry.id);
                            }}
                            aria-label={`Khởi động tự động cho ${exercise ? exercise.nameVi : entry.exerciseId}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-status-warning/10 hover:bg-status-warning/20 border border-status-warning/40 text-xs font-semibold text-status-warning tap-target"
                          >
                            <Flame className="w-3.5 h-3.5" />
                            <span>Khởi động tự động</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSwapTargetEntry(entry);
                            }}
                            aria-label={`Đổi bài ${exercise ? exercise.nameVi : entry.exerciseId}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-bg-elevated hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-semibold text-text-primary tap-target"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-accent-primary" />
                            <span>Đổi bài</span>
                          </button>

                          {exercise && supportsPlateMath && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPlateMathTarget({
                                  exercise,
                                  targetWeightKg: plateTargetKg,
                                  barWeightKg: defaultBarWeightKg,
                                });
                              }}
                              aria-label={`Bánh tạ cho ${exercise.nameVi}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-bg-elevated hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-semibold text-text-primary tap-target"
                            >
                              <Disc className="w-3.5 h-3.5 text-status-success" />
                              <span>Bánh tạ</span>
                            </button>
                          )}

                          {exercise && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setGuideTargetExercise(exercise);
                              }}
                              aria-label={`Hướng dẫn ${exercise.nameVi}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-bg-elevated hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-semibold text-text-primary tap-target"
                            >
                              <BookOpen className="w-3.5 h-3.5 text-status-info" />
                              <span>Hướng dẫn</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              workoutSession.removeExerciseFromSession(entry.id);
                            }}
                            aria-label={`Xóa bài ${exercise ? exercise.nameVi : entry.exerciseId}`}
                            title="Xóa bài tập này khỏi buổi tập"
                            className="p-1.5 rounded-control bg-bg-elevated hover:bg-status-danger/15 border border-border-subtle text-text-muted hover:text-status-danger tap-target"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {warmupFeedbackByEntry[entry.id] && (
                        <div className="px-3 py-2 rounded-control bg-status-warning/10 border border-status-warning/30 text-[11px] text-text-secondary">
                          {warmupFeedbackByEntry[entry.id]}
                        </div>
                      )}

                      {/* Bảng nhập hiệp tập */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-border-subtle text-[11px] text-text-muted uppercase">
                              <th className="py-2 pr-2 font-semibold w-12">Set</th>
                              <th className="py-2 px-2 font-semibold min-w-[115px]">Loại</th>
                              <th className="py-2 px-2 font-semibold min-w-[92px]">
                                Tạ ({activeSession.unit})
                              </th>
                              <th className="py-2 px-2 font-semibold min-w-[80px]">Rep</th>
                              <th className="py-2 px-2 font-semibold min-w-[74px]">RPE</th>
                              <th className="py-2 px-2 font-semibold text-center w-24">
                                Hoàn thành
                              </th>
                              <th className="py-2 pl-2 font-semibold text-right w-20">Thao tác</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border-subtle/60">
                            {entry.sets.map((setItem, setIndex) => {
                              const isSelectedRow =
                                resolvedSelectedCell?.entryId === entry.id &&
                                resolvedSelectedCell?.setIndex === setIndex;
                              const isWarmup = setItem.setType === 'warmup';

                              return (
                                <tr
                                  key={setItem.id}
                                  data-selected-set={isSelectedRow ? 'true' : 'false'}
                                  onClick={() =>
                                    setSelectedCell({ entryId: entry.id, setIndex })
                                  }
                                  className={`transition-colors ${
                                    setItem.isCompleted
                                      ? 'bg-status-success/10'
                                      : isSelectedRow
                                        ? 'bg-accent-soft/60'
                                        : isWarmup
                                          ? 'bg-status-warning/5'
                                          : 'hover:bg-bg-elevated/60'
                                  }`}
                                >
                                  <td className="py-2 pr-2 font-mono tabular-nums text-xs font-bold text-text-primary">
                                    #{setItem.setNumber}
                                  </td>

                                  <td className="py-2 px-2">
                                    <select
                                      value={setItem.setType}
                                      aria-label={`Loại hiệp ${setItem.setNumber} bài ${exercise ? exercise.nameVi : entry.exerciseId}`}
                                      onFocus={() =>
                                        setSelectedCell({ entryId: entry.id, setIndex })
                                      }
                                      onChange={(e) =>
                                        workoutSession.updateSetValues(entry.id, setIndex, {
                                          setType: e.target.value as SetType,
                                        })
                                      }
                                      className={`w-full px-2 py-1.5 rounded-control border text-xs font-medium outline-none focus:border-accent-primary ${
                                        isWarmup
                                          ? 'bg-status-warning/15 border-status-warning/40 text-status-warning'
                                          : 'bg-bg-elevated border-border-subtle text-text-primary'
                                      }`}
                                    >
                                      {(Object.keys(SET_TYPE_LABELS_VI) as SetType[]).map((st) => (
                                        <option key={st} value={st}>
                                          {SET_TYPE_LABELS_VI[st]}
                                        </option>
                                      ))}
                                    </select>
                                  </td>

                                  <td className="py-2 px-2">
                                    <input
                                      ref={(el) =>
                                        registerInputRef(entry.id, setIndex, 'weight', el)
                                      }
                                      type="number"
                                      min={0}
                                      max={2000}
                                      step={0.5}
                                      value={setItem.weight}
                                      aria-label={`Tạ hiệp ${setItem.setNumber} bài ${exercise ? exercise.nameVi : entry.exerciseId}`}
                                      onFocus={() =>
                                        setSelectedCell({ entryId: entry.id, setIndex })
                                      }
                                      onChange={(e) => {
                                        const val = e.target.value === '' ? 0 : Number(e.target.value);
                                        workoutSession.updateSetValues(entry.id, setIndex, {
                                          weight: val,
                                        });
                                      }}
                                      onKeyDown={(e) =>
                                        handleSetInputKeyDown(
                                          e,
                                          entry.id,
                                          setIndex,
                                          setItem.isCompleted,
                                          'weight'
                                        )
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none font-mono tabular-nums text-sm font-semibold text-text-primary"
                                    />
                                  </td>

                                  <td className="py-2 px-2">
                                    <input
                                      ref={(el) =>
                                        registerInputRef(entry.id, setIndex, 'reps', el)
                                      }
                                      type="number"
                                      min={0}
                                      max={500}
                                      step={1}
                                      value={setItem.reps}
                                      aria-label={`Rep hiệp ${setItem.setNumber} bài ${exercise ? exercise.nameVi : entry.exerciseId}`}
                                      onFocus={() =>
                                        setSelectedCell({ entryId: entry.id, setIndex })
                                      }
                                      onChange={(e) => {
                                        const val = e.target.value === '' ? 0 : Number(e.target.value);
                                        workoutSession.updateSetValues(entry.id, setIndex, {
                                          reps: val,
                                        });
                                      }}
                                      onKeyDown={(e) =>
                                        handleSetInputKeyDown(
                                          e,
                                          entry.id,
                                          setIndex,
                                          setItem.isCompleted,
                                          'reps'
                                        )
                                      }
                                      className="w-full px-2.5 py-1.5 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none font-mono tabular-nums text-sm font-semibold text-text-primary"
                                    />
                                  </td>

                                  <td className="py-2 px-2">
                                    <input
                                      type="number"
                                      min={5}
                                      max={10}
                                      step={0.5}
                                      placeholder="—"
                                      value={setItem.rpe ?? ''}
                                      aria-label={`RPE hiệp ${setItem.setNumber} bài ${exercise ? exercise.nameVi : entry.exerciseId}`}
                                      onFocus={() =>
                                        setSelectedCell({ entryId: entry.id, setIndex })
                                      }
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        workoutSession.updateSetValues(entry.id, setIndex, {
                                          rpe: raw === '' ? null : Number(raw),
                                        });
                                      }}
                                      className="w-full px-2 py-1.5 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none font-mono tabular-nums text-xs text-text-primary"
                                    />
                                  </td>

                                  <td className="py-2 px-2 text-center">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedCell({ entryId: entry.id, setIndex });
                                        workoutSession.toggleSetComplete(entry.id, setIndex);
                                      }}
                                      aria-pressed={setItem.isCompleted}
                                      aria-label={`Hoàn thành hiệp ${setItem.setNumber} bài ${exercise ? exercise.nameVi : entry.exerciseId}`}
                                      className={`inline-flex items-center justify-center w-10 h-9 rounded-control border transition-colors tap-target ${
                                        setItem.isCompleted
                                          ? 'bg-status-success border-status-success text-white'
                                          : 'bg-bg-elevated hover:bg-accent-soft border-border-subtle hover:border-accent-primary text-text-muted'
                                      }`}
                                    >
                                      <Check className="w-4 h-4" />
                                    </button>
                                  </td>

                                  <td className="py-2 pl-2">
                                    <div className="flex items-center justify-end gap-1">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          workoutSession.duplicateSet(entry.id, setIndex);
                                        }}
                                        aria-label={`Nhân bản hiệp ${setItem.setNumber}`}
                                        title="Nhân bản hiệp (Ctrl+D)"
                                        className="p-1.5 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-text-secondary hover:text-text-primary"
                                      >
                                        <Copy className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          workoutSession.removeSet(entry.id, setIndex);
                                        }}
                                        aria-label={`Xóa hiệp ${setItem.setNumber}`}
                                        title="Xóa hiệp"
                                        className="p-1.5 rounded-control bg-bg-elevated hover:bg-status-danger/15 border border-border-subtle text-text-muted hover:text-status-danger"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Chân thẻ bài tập: + Thêm hiệp & 1RM ước tính */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-subtle/70">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            workoutSession.addSet(entry.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-elevated hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-bold text-text-primary tap-target"
                        >
                          <Plus className="w-3.5 h-3.5 text-accent-primary" />
                          <span>Thêm hiệp</span>
                        </button>

                        {bestEntry1RM > 0 && (
                          <span className="text-xs font-mono tabular-nums text-text-secondary">
                            1RM ước tính tốt nhất buổi này:{' '}
                            <strong className="text-status-success">{bestEntry1RM} kg</strong>
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })
              )}

              {/* Ghi chú buổi tập */}
              <div className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-2">
                <label className="block text-xs font-bold text-text-primary">
                  Ghi chú buổi tập (Tự động lưu)
                  <textarea
                    rows={2}
                    value={activeSession.notesVi}
                    onChange={(e) => workoutSession.updateSessionNotes(e.target.value)}
                    placeholder="Ghi lại cảm giác khớp, mức năng lượng hoặc lưu ý cho buổi sau..."
                    className="mt-1.5 w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-xs text-text-primary font-normal"
                  />
                </label>
              </div>
            </div>

            {/* Cột phải (Sticky): Tiến độ buổi tập, Thành tích buổi trước & Phím tắt */}
            <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-4">
              {/* Tóm tắt tiến độ buổi tập */}
              <section className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-text-primary">Tiến độ buổi tập</h3>
                  <span className="text-xs font-mono tabular-nums font-bold text-accent-primary">
                    {metrics.completedSets}/{metrics.totalSets} hiệp
                  </span>
                </div>

                <ProgressBar
                  value={metrics.progressPercent}
                  labelVi="Hoàn thành các hiệp"
                  tone={metrics.progressPercent === 100 ? 'success' : 'primary'}
                />

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="p-3 rounded-control bg-bg-elevated border border-border-subtle">
                    <div className="text-[11px] text-text-muted">Tổng Volume thực tế</div>
                    <div
                      data-testid="live-volume-kg"
                      className="text-base font-bold font-mono tabular-nums text-status-success mt-0.5"
                    >
                      {formatWeight(metrics.totalVolumeKg, 'kg')}
                    </div>
                  </div>
                  <div className="p-3 rounded-control bg-bg-elevated border border-border-subtle">
                    <div className="text-[11px] text-text-muted">Thời gian đã tập</div>
                    <div className="text-base font-bold font-mono tabular-nums text-text-primary mt-0.5">
                      {formatDurationSeconds(elapsedSeconds)}
                    </div>
                  </div>
                </div>
              </section>

              {/* Thành tích buổi trước của bài tập đang chọn */}
              <section
                aria-label="Thành tích buổi trước"
                className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-text-primary flex items-center gap-1.5">
                    <History className="w-4 h-4 text-status-info shrink-0" />
                    <span>Thành tích buổi trước</span>
                  </h3>
                  {focusedExerciseId && userProfile.estimated1RMs[focusedExerciseId] && (
                    <span className="px-2 py-0.5 rounded-full bg-status-warning/15 text-status-warning text-[11px] font-mono font-bold">
                      1RM: {userProfile.estimated1RMs[focusedExerciseId]} kg
                    </span>
                  )}
                </div>

                {focusedExercise ? (
                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-accent-primary">
                      {formatBilingualExerciseName(focusedExercise)}
                    </div>

                    {previousPerformance ? (
                      <div className="space-y-2">
                        <div className="text-[11px] text-text-muted">
                          {previousPerformance.logTitleVi} •{' '}
                          {formatDateTimeVi(previousPerformance.startedAt)}
                        </div>
                        <div className="space-y-1.5">
                          {previousPerformance.entry.sets
                            .filter((s) => s.isCompleted)
                            .map((s) => (
                              <div
                                key={s.id}
                                className="flex items-center justify-between px-2.5 py-1.5 rounded-control bg-bg-elevated border border-border-subtle text-xs font-mono tabular-nums"
                              >
                                <span className="text-text-muted">
                                  Hiệp #{s.setNumber} ({SET_TYPE_LABELS_VI[s.setType]})
                                </span>
                                <span className="font-bold text-text-primary">
                                  {s.weight} {s.unit} × {s.reps} rep
                                  {s.rpe ? ` • RPE ${s.rpe}` : ''}
                                </span>
                              </div>
                            ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-text-secondary leading-relaxed">
                        Chưa có dữ liệu buổi trước cho bài tập này — hãy hoàn thành hiệp đầu tiên
                        để đặt cột mốc!
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-text-secondary">
                    Chọn một bài tập bên trái để đối chiếu thành tích gần nhất.
                  </p>
                )}
              </section>

              {/* Bảng phím tắt nhanh */}
              <section className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-text-primary flex items-center gap-1.5">
                    <Keyboard className="w-4 h-4 text-accent-primary" />
                    <span>Phím tắt sàn tập</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsShortcutsHelpOpen(true)}
                    className="text-[11px] font-semibold text-accent-primary hover:underline"
                  >
                    Chi tiết (?)
                  </button>
                </div>

                <div className="space-y-1.5">
                  {SHORTCUT_ITEMS.slice(0, 5).map((item, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-2 text-[11px] text-text-secondary"
                    >
                      <span className="truncate">{item.descriptionVi}</span>
                      <KeyboardShortcutBadge keys={item.keys} />
                    </div>
                  ))}
                </div>
              </section>
            </aside>
          </div>
        </>
      ) : (
        /* Màn hình khởi tạo buổi tập khi chưa có phiên đang chạy */
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 p-5 rounded-card bg-bg-surface border border-accent-primary/40 space-y-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-accent-primary">
                <Calendar className="w-4 h-4" />
                <span>Bắt đầu từ giáo án đang kích hoạt</span>
              </div>
              <h2 className="text-lg font-bold text-text-primary">
                {activeWorkoutPlan
                  ? activeWorkoutPlan.nameVi
                  : 'Bạn chưa có giáo án tự động nào đang kích hoạt'}
              </h2>
              <p className="text-xs text-text-secondary leading-relaxed">
                {activeWorkoutPlan
                  ? 'Chọn ngày tập bên dưới để nạp sẵn toàn bộ bài tập, số hiệp, số rep và mức tạ khuyến nghị vào nhật ký.'
                  : 'Bạn có thể sang tab Lịch tập & Giáo án để sinh giáo án tự động, hoặc tạo ngay một buổi tập tự do ở khung bên cạnh.'}
              </p>
            </div>

            {activeWorkoutPlan ? (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <select
                    value={selectedPlanDayId}
                    onChange={(e) => setSelectedPlanDayId(e.target.value)}
                    aria-label="Chọn ngày tập trong giáo án để bắt đầu"
                    className="flex-1 px-3.5 py-2.5 rounded-control bg-bg-elevated border border-border-subtle text-sm font-medium text-text-primary tap-target"
                  >
                    {activeWorkoutPlan.days.map((day) => (
                      <option key={day.id} value={day.id}>
                        {day.dayLabelVi} ({day.exercises.length} bài)
                        {todayPlanSummary?.day.id === day.id ? ' — Gợi ý hôm nay' : ''}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleStartFromSelectedPlanDay}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs sm:text-sm font-bold shrink-0 tap-target"
                  >
                    <Play className="w-4 h-4" />
                    <span>Bắt đầu tập buổi này</span>
                  </button>
                </div>

                {todayPlanSummary?.readinessAdjustment &&
                  selectedPlanDayId === todayPlanSummary.day.id && (
                    <div className="p-3 rounded-control bg-accent-primary/10 border border-accent-primary/30 text-xs text-text-primary">
                      <strong>Đang áp dụng điều chỉnh Sẵn sàng hôm nay:</strong>{' '}
                      {todayPlanSummary.readinessAdjustment.summaryNoteVi}
                    </div>
                  )}
              </div>
            ) : (
              onGoToPlan && (
                <button
                  type="button"
                  onClick={onGoToPlan}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-bg-elevated hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-bold text-text-primary tap-target"
                >
                  Đi tới Lịch tập & Giáo án
                </button>
              )
            )}
          </div>

          <div className="lg:col-span-5 p-5 rounded-card bg-bg-surface border border-border-subtle space-y-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-status-success">
                <Dumbbell className="w-4 h-4" />
                <span>Buổi tập tự do (Quick Empty Session)</span>
              </div>
              <h2 className="text-lg font-bold text-text-primary">Ghi nhanh không cần giáo án</h2>
              <p className="text-xs text-text-secondary">
                Tự chọn bài tập linh hoạt ngay tại phòng gym, tự động lưu nháp liên tục khi thao tác.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={freeSessionTitle}
                onChange={(e) => setFreeSessionTitle(e.target.value)}
                placeholder="Nhập tên buổi tập (vd: Ngực & Tay sau)"
                aria-label="Tên buổi tập tự do"
                className="flex-1 px-3.5 py-2.5 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary"
              />
              <button
                type="button"
                onClick={() => workoutSession.startQuickEmptySession(freeSessionTitle)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-control bg-status-success hover:opacity-90 text-white text-xs sm:text-sm font-bold shrink-0 tap-target"
              >
                <Plus className="w-4 h-4" />
                <span>Tạo buổi tập tự do</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Lịch sử các buổi tập đã lưu */}
      <section
        aria-label="Lịch sử các buổi tập đã lưu"
        className="p-5 rounded-card bg-bg-surface border border-border-subtle space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
              <History className="w-5 h-5 text-accent-primary" />
              <span>Lịch sử các buổi tập đã lưu</span>
            </h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Lưu trữ cục bộ toàn bộ buổi tập, tổng Volume thực tế và các kỷ lục cá nhân (PR).
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-bg-elevated border border-border-subtle text-xs font-mono tabular-nums text-text-secondary">
            {completedWorkoutLogs.length} buổi đã hoàn thành
          </span>
        </div>

        {completedWorkoutLogs.length === 0 ? (
          <div className="p-6 rounded-control bg-bg-elevated/60 border border-border-subtle text-center text-xs text-text-secondary">
            Chưa có buổi tập nào được lưu. Hãy hoàn thành buổi tập đầu tiên để xem thống kê tại đây!
          </div>
        ) : (
          <div className="space-y-3">
            {completedWorkoutLogs.map((log) => {
              const isExpanded = expandedLogId === log.id;
              const isConfirmingDelete = confirmDeleteLogId === log.id;
              const volumeKg =
                typeof log.totalVolumeKg === 'number'
                  ? log.totalVolumeKg
                  : log.entries.reduce((sum, entry) => {
                      return (
                        sum +
                        entry.sets.reduce((sSum, s) => {
                          if (!s.isCompleted || s.setType !== 'working') return sSum;
                          const wKg =
                            s.unit === 'kg' ? s.weight : toKilograms(s.weight, 'lb');
                          return sSum + wKg * s.reps;
                        }, 0)
                      );
                    }, 0);
              const completedSets =
                typeof log.completedSetsCount === 'number'
                  ? log.completedSetsCount
                  : log.entries.reduce(
                      (sum, entry) =>
                        sum + entry.sets.filter((s) => s.isCompleted).length,
                      0
                    );
              const prCount = log.personalRecords?.length ?? 0;

              return (
                <article
                  key={log.id}
                  className="p-4 rounded-card bg-bg-elevated/60 border border-border-subtle space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-text-primary truncate">
                          {log.titleVi}
                        </h3>
                        {prCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-warning/15 text-status-warning text-[11px] font-bold">
                            <Trophy className="w-3 h-3" />
                            {prCount} PR mới
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-text-muted">
                        {formatDateTimeVi(log.startedAt)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 rounded-control bg-bg-surface border border-border-subtle text-xs font-mono tabular-nums text-text-primary">
                        {log.durationMinutes} phút
                      </span>
                      <span className="px-2.5 py-1 rounded-control bg-bg-surface border border-border-subtle text-xs font-mono tabular-nums text-text-primary">
                        {completedSets} hiệp
                      </span>
                      <span className="px-2.5 py-1 rounded-control bg-bg-surface border border-border-subtle text-xs font-mono tabular-nums font-bold text-status-success">
                        {formatWeight(Math.round(volumeKg * 10) / 10, 'kg')}
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogId((prev) => (prev === log.id ? null : log.id))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-bg-surface hover:bg-bg-muted border border-border-subtle text-xs font-semibold text-text-primary"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>Thu gọn</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>Chi tiết</span>
                          </>
                        )}
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteWorkoutLog(log.id);
                              setConfirmDeleteLogId(null);
                            }}
                            className="px-2.5 py-1.5 rounded-control bg-status-danger text-white text-xs font-bold"
                          >
                            Xác nhận xóa
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLogId(null)}
                            className="px-2.5 py-1.5 rounded-control bg-bg-surface border border-border-subtle text-xs text-text-secondary"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteLogId(log.id)}
                          aria-label={`Xóa nhật ký ${log.titleVi}`}
                          className="p-1.5 rounded-control bg-bg-surface hover:bg-status-danger/15 border border-border-subtle text-text-muted hover:text-status-danger"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="pt-3 border-t border-border-subtle space-y-2.5">
                      {log.entries.map((entry: LoggedExerciseEntry) => {
                        const ex = getExerciseById(entry.exerciseId);
                        return (
                          <div
                            key={entry.id}
                            className="p-3 rounded-control bg-bg-surface border border-border-subtle space-y-1.5"
                          >
                            <div className="text-xs font-bold text-text-primary">
                              #{entry.order}{' '}
                              {ex ? formatBilingualExerciseName(ex) : entry.exerciseId}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {entry.sets.map((s) => (
                                <span
                                  key={s.id}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-mono tabular-nums ${
                                    s.isPR
                                      ? 'bg-status-warning/15 border-status-warning/50 text-status-warning font-bold'
                                      : s.isCompleted
                                        ? 'bg-bg-elevated border-border-subtle text-text-primary'
                                        : 'bg-bg-muted border-border-subtle text-text-muted line-through'
                                  }`}
                                >
                                  {s.isPR && <Trophy className="w-3 h-3" />}
                                  #{s.setNumber}: {s.weight}
                                  {s.unit} × {s.reps}
                                  {s.rpe ? ` @${s.rpe}` : ''}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                      {log.notesVi && (
                        <p className="text-xs text-text-secondary">
                          <strong className="text-text-primary">Ghi chú: </strong>
                          {log.notesVi}
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Modal tra cứu phím tắt */}
      <ModalDialog
        isOpen={isShortcutsHelpOpen}
        onClose={() => setIsShortcutsHelpOpen(false)}
        titleVi="Bảng tra cứu phím tắt sàn tập"
        subtitleVi="Thao tác siêu tốc trên bàn phím trong suốt buổi tập"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-2.5">
          {SHORTCUT_ITEMS.map((item, idx) => (
            <div
              key={idx}
              className="p-3 rounded-control bg-bg-elevated border border-border-subtle flex items-center justify-between gap-3"
            >
              <span className="text-xs sm:text-sm text-text-primary">{item.descriptionVi}</span>
              <KeyboardShortcutBadge keys={item.keys} />
            </div>
          ))}
        </div>
      </ModalDialog>

      {/* Modal thêm bài tập vào buổi tập đang chạy */}
      <ModalDialog
        isOpen={isAddExerciseModalOpen}
        onClose={() => setIsAddExerciseModalOpen(false)}
        titleVi="Thêm bài tập vào buổi tập"
        subtitleVi="Chọn từ 48 bài tập chuẩn hóa kèm đánh giá an toàn chấn thương"
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={addExerciseQuery}
              onChange={(e) => setAddExerciseQuery(e.target.value)}
              placeholder="Tìm tên bài tập tiếng Việt hoặc tiếng Anh..."
              aria-label="Tìm bài tập để thêm vào buổi tập"
              className="w-full pl-9 pr-4 py-2.5 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary"
            />
          </div>

          <div className="max-h-[55vh] overflow-y-auto space-y-2 pr-1">
            {filteredExercisesToAdd.map(({ exercise, alreadyInSession, safety }) => (
              <div
                key={exercise.id}
                className="p-3 rounded-control bg-bg-elevated/70 border border-border-subtle flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-sm font-bold text-text-primary truncate">
                    {formatBilingualExerciseName(exercise)}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {exercise.primaryMuscles.map((m) => (
                      <span
                        key={m}
                        className="px-2 py-0.5 rounded bg-accent-primary/15 text-accent-primary font-medium"
                      >
                        {MUSCLE_METADATA[m].nameVi}
                      </span>
                    ))}
                    {safety.status !== 'safe' && (
                      <span
                        className={`px-2 py-0.5 rounded font-semibold ${
                          safety.status === 'contraindicated'
                            ? 'bg-status-danger/15 text-status-danger'
                            : 'bg-status-warning/15 text-status-warning'
                        }`}
                      >
                        {safety.status === 'contraindicated' ? 'Chống chỉ định' : 'Thận trọng'}
                      </span>
                    )}
                    {alreadyInSession && (
                      <span className="px-2 py-0.5 rounded bg-bg-surface text-text-muted">
                        Đã có trong buổi
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const added = workoutSession.addExerciseToSession(exercise);
                    setSelectedCell({ entryId: added.id, setIndex: 0 });
                    setIsAddExerciseModalOpen(false);
                    onPushToast?.(
                      'success',
                      'Đã thêm bài tập',
                      formatBilingualExerciseName(exercise)
                    );
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs font-bold shrink-0 tap-target"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm</span>
                </button>
              </div>
            ))}
            {filteredExercisesToAdd.length === 0 && (
              <div className="p-6 text-center text-xs text-text-secondary">
                Không tìm thấy bài tập phù hợp với từ khóa "{addExerciseQuery}".
              </div>
            )}
          </div>
        </div>
      </ModalDialog>

      {/* Modal đổi bài tập ngay trong buổi tập */}
      <ExerciseSwapModal
        isOpen={Boolean(swapTargetEntry)}
        onClose={() => setSwapTargetEntry(null)}
        plannedExercise={swapSourcePlannedEquivalent}
        excludedExerciseIds={swapExcludedIds}
        userProfile={userProfile}
        equipmentProfile={equipmentProfile}
        injuryProfile={injuryProfile}
        onConfirmSwap={async (targetExerciseId) => {
          if (!swapTargetEntry) return;
          const targetEx = getExerciseById(targetExerciseId);
          if (!targetEx) {
            throw new Error('Không tìm thấy bài tập thay thế trong danh mục.');
          }
          workoutSession.swapExerciseInSession(swapTargetEntry.id, targetEx);
          onPushToast?.(
            'success',
            'Đã đổi bài tập trong buổi',
            formatBilingualExerciseName(targetEx)
          );
        }}
      />

      {/* Modal hướng dẫn kỹ thuật */}
      <ExerciseVisualGuideModal
        isOpen={Boolean(guideTargetExercise)}
        onClose={() => setGuideTargetExercise(null)}
        exercise={guideTargetExercise}
        injuryProfile={injuryProfile}
      />

      {/* Modal máy tính bánh tạ */}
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

      {/* Modal tổng kết buổi tập khi bấm Kết thúc */}
      <SessionSummaryModal
        isOpen={Boolean(summaryResult)}
        onClose={() => setSummaryResult(null)}
        summary={summaryResult}
        preferredUnit={userProfile.preferredUnit}
        equipmentProfile={equipmentProfile}
        recentLogs={workoutLogs}
        activeWorkoutPlan={activeWorkoutPlan}
        onGoToOverview={onGoToOverview}
      />
    </div>
  );
};
