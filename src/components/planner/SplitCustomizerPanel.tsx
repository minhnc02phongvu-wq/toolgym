import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Copy,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ALL_MUSCLE_IDS, MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import {
  MOVEMENT_PATTERN_LABELS_VI,
  SPLIT_PRESET_MAP,
  WEEKDAY_LABELS_VI,
  cloneSplitAsCustom,
  cloneSplitDay,
  createSplitPreset,
  inferPatternsFromMuscles,
} from '@/data/presets/splitPresets';
import {
  evaluateSplitBalance,
  formatSplitDayWeekdayVi,
  rescheduleMissedWorkout,
  validateCustomSplit,
  type MissedWorkoutRescheduleResult,
  type MissedWorkoutStrategy,
} from '@/domain/engines/splitEngine';
import type {
  MovementPattern,
  MuscleGroupId,
  SplitDayConfig,
  WorkoutSplit,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';
import { ProgressBar } from '@/components/common/ProgressBar';

interface SplitCustomizerPanelProps {
  splits: readonly WorkoutSplit[];
  activeSplitId: string;
  onSaveSplitsState: (
    nextSplits: readonly WorkoutSplit[],
    activeSplitId: string,
    toastTitleVi?: string
  ) => Promise<void>;
}

const MUSCLE_GROUPS_BY_CATEGORY: {
  titleVi: string;
  badgeClass: string;
  muscles: MuscleGroupId[];
}[] = [
  {
    titleVi: 'Nhóm Đẩy (Thân trên)',
    badgeClass: 'text-rose-400',
    muscles: ['chest', 'front_delts', 'side_delts', 'triceps'],
  },
  {
    titleVi: 'Nhóm Kéo (Thân trên)',
    badgeClass: 'text-sky-400',
    muscles: ['lats', 'upper_back', 'rear_delts', 'biceps'],
  },
  {
    titleVi: 'Nhóm Thân dưới (Chân & Mông)',
    badgeClass: 'text-emerald-400',
    muscles: ['quads', 'hamstrings', 'glutes', 'calves'],
  },
  {
    titleVi: 'Nhóm Lõi & Lưng dưới',
    badgeClass: 'text-violet-400',
    muscles: ['core', 'lower_back'],
  },
];

const ALL_MOVEMENT_PATTERNS = Object.keys(MOVEMENT_PATTERN_LABELS_VI) as MovementPattern[];

/**
 * Bảng tùy chỉnh Lịch chia nhóm cơ (Workout Split Customizer):
 * - Chọn nhanh 5 Preset phổ biến (Full Body 3d, Upper/Lower 4d, PPL 3d, PPL 6d, Bro Split 5d).
 * - Nhân bản, tạo mới, chỉnh sửa từng ngày tập, nhóm cơ mục tiêu và maxExercises (2–10).
 * - Phân tích trực quan cân bằng Push/Pull & Thân trên/Dưới kèm cảnh báo lệch > 1.5x.
 * - Mô phỏng & áp dụng xử lý khi "Bỏ lỡ buổi tập trong tuần" (shift_forward / merge_priority).
 */
export const SplitCustomizerPanel: React.FC<SplitCustomizerPanelProps> = ({
  splits,
  activeSplitId,
  onSaveSplitsState,
}) => {
  const activeFromDb = useMemo(
    () => splits.find((item) => item.id === activeSplitId) ?? splits[0]!,
    [splits, activeSplitId]
  );

  const [selectedId, setSelectedId] = useState<string>(activeFromDb.id);
  const [draftSplit, setDraftSplit] = useState<WorkoutSplit>(() => ({
    ...activeFromDb,
    days: activeFromDb.days.map(cloneSplitDay),
  }));
  const [expandedPatternDayIdx, setExpandedPatternDayIdx] = useState<number | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveErrorVi, setSaveErrorVi] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Trạng thái mô phỏng "Bỏ lỡ buổi tập trong tuần"
  const [isMissedSimulatorOpen, setIsMissedSimulatorOpen] = useState<boolean>(false);
  const [missedDayIndex, setMissedDayIndex] = useState<number>(
    activeFromDb.days[0]?.dayIndex ?? 0
  );
  const [missedStrategy, setMissedStrategy] =
    useState<MissedWorkoutStrategy>('shift_forward');
  const [missedPreview, setMissedPreview] =
    useState<MissedWorkoutRescheduleResult | null>(null);
  const [missedErrorVi, setMissedErrorVi] = useState<string | null>(null);

  // Đồng bộ khi dữ liệu DB thay đổi từ bên ngoài (Import / Reset)
  useEffect(() => {
    const matched = splits.find((item) => item.id === activeSplitId) ?? splits[0];
    if (matched) {
      setSelectedId(matched.id);
      setDraftSplit({
        ...matched,
        days: matched.days.map(cloneSplitDay),
      });
      setMissedDayIndex(matched.days[0]?.dayIndex ?? 0);
      setMissedPreview(null);
      setMissedErrorVi(null);
      setSaveErrorVi(null);
    }
  }, [activeSplitId, splits]);

  const selectedSourceSplit = useMemo(
    () => splits.find((item) => item.id === selectedId) ?? activeFromDb,
    [splits, selectedId, activeFromDb]
  );

  const hasUnsavedChanges = useMemo(() => {
    return (
      draftSplit.id !== activeSplitId ||
      draftSplit.nameVi !== selectedSourceSplit.nameVi ||
      draftSplit.descriptionVi !== selectedSourceSplit.descriptionVi ||
      JSON.stringify(draftSplit.days) !== JSON.stringify(selectedSourceSplit.days)
    );
  }, [draftSplit, selectedSourceSplit, activeSplitId]);

  const validation = useMemo(() => validateCustomSplit(draftSplit), [draftSplit]);
  const balanceReport = useMemo(() => evaluateSplitBalance(draftSplit), [draftSplit]);

  const totalPushPull = balanceReport.pushCount + balanceReport.pullCount;
  const pushPct =
    totalPushPull > 0 ? Math.round((balanceReport.pushCount / totalPushPull) * 100) : 50;
  const pullPct = totalPushPull > 0 ? 100 - pushPct : 50;

  const totalUpperLower = balanceReport.upperCount + balanceReport.lowerCount;
  const upperPct =
    totalUpperLower > 0
      ? Math.round((balanceReport.upperCount / totalUpperLower) * 100)
      : 50;
  const lowerPct = totalUpperLower > 0 ? 100 - upperPct : 50;

  const handleSelectSplitCard = async (split: WorkoutSplit) => {
    setSaveErrorVi(null);
    setConfirmDeleteId(null);
    setMissedPreview(null);
    setMissedErrorVi(null);
    setSelectedId(split.id);
    setDraftSplit({
      ...split,
      days: split.days.map(cloneSplitDay),
    });
    setMissedDayIndex(split.days[0]?.dayIndex ?? 0);

    if (split.id !== activeSplitId) {
      setIsSaving(true);
      try {
        await onSaveSplitsState(splits, split.id, 'Đã chuyển lịch chia nhóm cơ');
      } finally {
        setIsSaving(false);
      }
    }
  };

  const handleCloneAsCustom = async () => {
    setSaveErrorVi(null);
    setIsSaving(true);
    try {
      const cloned = cloneSplitAsCustom(
        draftSplit,
        `${draftSplit.nameVi} (Tùy chỉnh)`,
        nowIso()
      );
      const nextSplits = [...splits, cloned];
      await onSaveSplitsState(
        nextSplits,
        cloned.id,
        'Đã nhân bản lịch chia nhóm cơ tùy chỉnh'
      );
      setSelectedId(cloned.id);
      setDraftSplit({
        ...cloned,
        days: cloned.days.map(cloneSplitDay),
      });
    } catch (error) {
      setSaveErrorVi(
        error instanceof Error ? error.message : 'Không thể nhân bản lịch chia nhóm cơ.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateBlankCustom = async () => {
    setSaveErrorVi(null);
    setIsSaving(true);
    try {
      const timestamp = nowIso();
      const customCount = splits.filter((s) => !s.isPreset).length + 1;
      const newSplit: WorkoutSplit = {
        id: `split_custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        nameVi: `Lịch tùy chỉnh #${customCount}`,
        descriptionVi: 'Lịch chia nhóm cơ tự thiết kế theo nhu cầu cá nhân.',
        isPreset: false,
        presetId: null,
        days: [
          {
            dayIndex: 0,
            labelVi: 'Buổi 1 — Thân trên',
            targetMuscles: ['chest', 'lats', 'front_delts', 'biceps', 'triceps'],
            targetPatterns: ['horizontal_push', 'vertical_pull', 'vertical_push'],
            maxExercises: 6,
          },
          {
            dayIndex: 3,
            labelVi: 'Buổi 2 — Thân dưới & Bụng',
            targetMuscles: ['quads', 'hamstrings', 'glutes', 'calves', 'core'],
            targetPatterns: ['squat', 'hinge', 'isolation_legs', 'core_anti_extension'],
            maxExercises: 6,
          },
        ],
        updatedAt: timestamp,
      };
      const nextSplits = [...splits, newSplit];
      await onSaveSplitsState(nextSplits, newSplit.id, 'Đã tạo lịch tùy chỉnh mới');
      setSelectedId(newSplit.id);
      setDraftSplit({
        ...newSplit,
        days: newSplit.days.map(cloneSplitDay),
      });
    } catch (error) {
      setSaveErrorVi(
        error instanceof Error ? error.message : 'Không thể tạo lịch tùy chỉnh mới.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetPresetToOriginal = () => {
    if (!draftSplit.presetId || !SPLIT_PRESET_MAP[draftSplit.presetId]) return;
    setSaveErrorVi(null);
    const original = createSplitPreset(draftSplit.presetId, nowIso());
    setDraftSplit({
      ...original,
      days: original.days.map(cloneSplitDay),
    });
    setMissedPreview(null);
  };

  const handleDeleteCustomSplit = async (splitToDelete: WorkoutSplit) => {
    if (splitToDelete.isPreset) return;
    if (confirmDeleteId !== splitToDelete.id) {
      setConfirmDeleteId(splitToDelete.id);
      return;
    }

    setSaveErrorVi(null);
    setIsSaving(true);
    try {
      const remaining = splits.filter((s) => s.id !== splitToDelete.id);
      const nextActiveId =
        activeSplitId === splitToDelete.id
          ? (remaining[0]?.id ?? 'upper-lower-4')
          : activeSplitId;
      await onSaveSplitsState(
        remaining,
        nextActiveId,
        `Đã xóa lịch "${splitToDelete.nameVi}"`
      );
      setConfirmDeleteId(null);
    } catch (error) {
      setSaveErrorVi(
        error instanceof Error ? error.message : 'Không thể xóa lịch tùy chỉnh.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddDay = () => {
    setSaveErrorVi(null);
    if (draftSplit.days.length >= 7) {
      setSaveErrorVi('Một tuần tối đa chỉ có 7 ngày tập.');
      return;
    }

    const usedIndices = new Set(draftSplit.days.map((d) => d.dayIndex));
    let nextDayIndex = 0;
    for (let i = 0; i <= 6; i += 1) {
      if (!usedIndices.has(i)) {
        nextDayIndex = i;
        break;
      }
    }

    const nextDay: SplitDayConfig = {
      dayIndex: nextDayIndex,
      labelVi: `Buổi ${draftSplit.days.length + 1} — Bổ trợ`,
      targetMuscles: ['core'],
      targetPatterns: ['core_anti_extension'],
      maxExercises: 5,
    };

    setDraftSplit((prev) => ({
      ...prev,
      days: [...prev.days, nextDay].sort((a, b) => a.dayIndex - b.dayIndex),
    }));
    setMissedPreview(null);
  };

  const handleRemoveDay = (dayIndexToRemove: number) => {
    setSaveErrorVi(null);
    if (draftSplit.days.length <= 2) {
      setSaveErrorVi('Lịch tập phải giữ tối thiểu 2 buổi tập mỗi tuần.');
      return;
    }
    setDraftSplit((prev) => {
      const nextDays = prev.days.filter((d) => d.dayIndex !== dayIndexToRemove);
      return {
        ...prev,
        days: nextDays,
      };
    });
    if (missedDayIndex === dayIndexToRemove) {
      const fallbackDay = draftSplit.days.find((d) => d.dayIndex !== dayIndexToRemove);
      if (fallbackDay) {
        setMissedDayIndex(fallbackDay.dayIndex);
      }
    }
    setMissedPreview(null);
  };

  const handleUpdateDay = (
    targetDayIndex: number,
    updater: (day: SplitDayConfig) => SplitDayConfig
  ) => {
    setSaveErrorVi(null);
    setMissedPreview(null);
    setDraftSplit((prev) => ({
      ...prev,
      days: prev.days.map((day) =>
        day.dayIndex === targetDayIndex ? updater(day) : day
      ),
    }));
  };

  const handleToggleDayMuscle = (dayIndex: number, muscleId: MuscleGroupId) => {
    handleUpdateDay(dayIndex, (day) => {
      const exists = day.targetMuscles.includes(muscleId);
      const nextMuscles = exists
        ? day.targetMuscles.filter((m) => m !== muscleId)
        : [...day.targetMuscles, muscleId];
      const inferredPatterns = inferPatternsFromMuscles(nextMuscles);
      return {
        ...day,
        targetMuscles: nextMuscles,
        targetPatterns:
          inferredPatterns.length > 0 ? inferredPatterns : day.targetPatterns,
      };
    });
  };

  const handleToggleDayPattern = (dayIndex: number, pattern: MovementPattern) => {
    handleUpdateDay(dayIndex, (day) => {
      const exists = day.targetPatterns.includes(pattern);
      const nextPatterns = exists
        ? day.targetPatterns.filter((p) => p !== pattern)
        : [...day.targetPatterns, pattern];
      return {
        ...day,
        targetPatterns: nextPatterns,
      };
    });
  };

  const handleSaveDraft = async () => {
    const check = validateCustomSplit(draftSplit);
    if (!check.isValid) {
      setSaveErrorVi(check.errorsVi[0] ?? 'Lịch chia nhóm cơ chưa hợp lệ.');
      return;
    }

    setSaveErrorVi(null);
    setIsSaving(true);
    try {
      const updatedSplit: WorkoutSplit = {
        ...draftSplit,
        nameVi: draftSplit.nameVi.trim(),
        descriptionVi: draftSplit.descriptionVi.trim(),
        days: [...draftSplit.days].sort((a, b) => a.dayIndex - b.dayIndex),
        updatedAt: nowIso(),
      };
      const existsInList = splits.some((s) => s.id === updatedSplit.id);
      const nextSplits = existsInList
        ? splits.map((s) => (s.id === updatedSplit.id ? updatedSplit : s))
        : [...splits, updatedSplit];

      await onSaveSplitsState(
        nextSplits,
        updatedSplit.id,
        `Đã lưu lịch "${updatedSplit.nameVi}"`
      );
    } catch (error) {
      setSaveErrorVi(
        error instanceof Error ? error.message : 'Không thể lưu lịch chia nhóm cơ.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handlePreviewMissedWorkout = () => {
    setMissedErrorVi(null);
    try {
      const check = validateCustomSplit(draftSplit);
      if (!check.isValid) {
        setMissedErrorVi(
          check.errorsVi[0] ?? 'Vui lòng hoàn thiện lịch hợp lệ trước khi mô phỏng.'
        );
        return;
      }
      const result = rescheduleMissedWorkout(
        draftSplit,
        missedDayIndex,
        missedStrategy
      );
      setMissedPreview(result);
    } catch (error) {
      setMissedErrorVi(
        error instanceof Error
          ? error.message
          : 'Không thể mô phỏng điều chỉnh lịch khi bỏ lỡ buổi tập.'
      );
    }
  };

  const handleApplyMissedReschedule = async () => {
    if (!missedPreview) return;
    setMissedErrorVi(null);
    setSaveErrorVi(null);
    setIsSaving(true);
    try {
      const timestamp = nowIso();
      let targetSplit: WorkoutSplit;
      let nextSplits: WorkoutSplit[];

      if (draftSplit.isPreset) {
        // Bảo toàn Preset gốc: tạo hoặc cập nhật bản điều chỉnh tuần riêng
        targetSplit = {
          ...missedPreview.updatedSplit,
          id: `split_rescheduled_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          nameVi: `${draftSplit.nameVi.slice(0, 56)} (Điều chỉnh tuần)`,
          isPreset: false,
          presetId: null,
          updatedAt: timestamp,
        };
        nextSplits = [...splits, targetSplit];
      } else {
        targetSplit = {
          ...missedPreview.updatedSplit,
          updatedAt: timestamp,
        };
        const exists = splits.some((s) => s.id === targetSplit.id);
        nextSplits = exists
          ? splits.map((s) => (s.id === targetSplit.id ? targetSplit : s))
          : [...splits, targetSplit];
      }

      const check = validateCustomSplit(targetSplit);
      if (!check.isValid) {
        setMissedErrorVi(
          check.errorsVi[0] ??
            'Lịch sau điều chỉnh chưa đạt chuẩn tối thiểu 2 buổi/tuần.'
        );
        return;
      }

      await onSaveSplitsState(
        nextSplits,
        targetSplit.id,
        'Đã áp dụng lịch điều chỉnh sau khi bỏ lỡ buổi tập'
      );
      setSelectedId(targetSplit.id);
      setDraftSplit({
        ...targetSplit,
        days: targetSplit.days.map(cloneSplitDay),
      });
      setMissedPreview(null);
    } catch (error) {
      setMissedErrorVi(
        error instanceof Error ? error.message : 'Không thể áp dụng lịch điều chỉnh.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      className="p-5 rounded-card bg-bg-surface border border-border-subtle space-y-6"
      aria-label="Tùy chỉnh Lịch chia nhóm cơ"
    >
      {/* Tiêu đề & hành động nhanh */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Layers className="w-5 h-5 text-accent-primary" />
            Tùy chỉnh Lịch chia nhóm cơ (Workout Split Customizer)
          </h2>
          <p className="text-xs text-text-secondary mt-1">
            Chọn nhanh 5 giáo án mẫu chuẩn hóa hoặc tự thiết kế lịch tuần, theo dõi cân bằng
            Đẩy/Kéo và tự động dồn/gộp lịch khi bận bỏ lỡ 1 buổi tập.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => setIsMissedSimulatorOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-control border text-xs font-semibold tap-target transition-colors ${
              isMissedSimulatorOpen
                ? 'bg-status-warning/15 border-status-warning/50 text-status-warning'
                : 'bg-bg-elevated border-border-subtle text-text-primary hover:border-accent-primary'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            Bỏ lỡ buổi tập trong tuần
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleCloneAsCustom}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle hover:border-accent-primary text-xs font-semibold tap-target"
          >
            <Copy className="w-3.5 h-3.5 text-accent-primary" />
            Nhân bản thành lịch tùy chỉnh
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleCreateBlankCustom}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle hover:border-accent-primary text-xs font-semibold tap-target"
          >
            <Plus className="w-3.5 h-3.5 text-status-success" />
            Tạo lịch mới
          </button>
        </div>
      </div>

      {/* Bộ chọn nhanh 5 Preset + Các lịch tùy chỉnh */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-xs text-text-secondary">
          <span className="font-semibold uppercase tracking-wider">
            Danh sách Lịch chia nhóm cơ ({splits.length})
          </span>
          <span>
            Đang kích hoạt:{' '}
            <strong className="text-accent-primary">{activeFromDb.nameVi}</strong> (
            {activeFromDb.days.length} buổi/tuần)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {splits.map((split) => {
            const isSelected = split.id === selectedId;
            const isActive = split.id === activeSplitId;
            return (
              <div
                key={split.id}
                onClick={() => void handleSelectSplitCard(split)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void handleSelectSplitCard(split);
                  }
                }}
                className={`p-3.5 rounded-control border transition-colors cursor-pointer space-y-2 ${
                  isSelected
                    ? 'bg-accent-soft border-accent-primary'
                    : 'bg-bg-elevated/60 border-border-subtle hover:border-border-strong'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-text-primary truncate">
                      {split.nameVi}
                    </div>
                    <div className="text-[11px] text-text-muted mt-0.5 line-clamp-2">
                      {split.descriptionVi || 'Lịch chia nhóm cơ tùy chỉnh.'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {isActive && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-success/15 text-status-success text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        Đang dùng
                      </span>
                    )}
                    {!split.isPreset && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteCustomSplit(split);
                        }}
                        aria-label={`Xóa lịch ${split.nameVi}`}
                        className="p-1 rounded hover:bg-status-danger/15 text-text-muted hover:text-status-danger"
                        title={
                          confirmDeleteId === split.id
                            ? 'Nhấn lần nữa để xác nhận xóa'
                            : 'Xóa lịch tùy chỉnh'
                        }
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {confirmDeleteId === split.id && (
                  <div className="text-[11px] text-status-danger font-medium">
                    Nhấn biểu tượng thùng rác thêm lần nữa để xác nhận xóa lịch này.
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] text-text-secondary pt-1 border-t border-border-subtle/50">
                  <span className="font-mono font-semibold">
                    {split.days.length} buổi/tuần
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-bg-muted text-text-muted">
                    {split.isPreset ? 'Mẫu chuẩn' : 'Tùy chỉnh'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bảng mô phỏng / xử lý "Bỏ lỡ buổi tập trong tuần" */}
      {isMissedSimulatorOpen && (
        <div
          className="p-4 rounded-control bg-status-warning/10 border border-status-warning/40 space-y-4"
          aria-label="Mô phỏng bỏ lỡ buổi tập trong tuần"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2 text-text-primary">
                <CalendarClock className="w-4 h-4 text-status-warning" />
                Xử lý tự động khi bỏ lỡ 1 buổi tập trong tuần
              </h3>
              <p className="text-xs text-text-secondary mt-0.5">
                Chọn buổi tập bị lỡ và chiến lược bù lịch phù hợp để xem trước thay đổi trước
                khi áp dụng.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setIsMissedSimulatorOpen(false);
                setMissedPreview(null);
              }}
              className="text-xs text-text-secondary hover:text-text-primary self-start sm:self-center"
            >
              Đóng bảng mô phỏng
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className="font-semibold text-text-primary block">
                Buổi tập bị bỏ lỡ
              </span>
              <select
                value={missedDayIndex}
                onChange={(e) => {
                  setMissedDayIndex(Number(e.target.value));
                  setMissedPreview(null);
                }}
                aria-label="Chọn buổi tập bị bỏ lỡ"
                className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle text-xs tap-target"
              >
                {draftSplit.days.map((day) => (
                  <option key={day.dayIndex} value={day.dayIndex}>
                    {formatSplitDayWeekdayVi(day.dayIndex)} — {day.labelVi}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-semibold text-text-primary block">
                Chiến lược điều chỉnh
              </span>
              <select
                value={missedStrategy}
                onChange={(e) => {
                  setMissedStrategy(e.target.value as MissedWorkoutStrategy);
                  setMissedPreview(null);
                }}
                aria-label="Chọn chiến lược xử lý bỏ lỡ"
                className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle text-xs tap-target"
              >
                <option value="shift_forward">
                  Dồn lịch sang ngày kế tiếp (Shift Forward)
                </option>
                <option value="merge_priority">
                  Gộp nhóm cơ chính vào buổi còn lại (Merge Priority)
                </option>
              </select>
            </label>

            <div className="flex items-end">
              <button
                type="button"
                onClick={handlePreviewMissedWorkout}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-control bg-status-warning text-slate-950 font-bold text-xs hover:opacity-90 tap-target"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Xem trước lịch điều chỉnh
              </button>
            </div>
          </div>

          {missedErrorVi && (
            <div className="p-2.5 rounded-control bg-status-danger/15 border border-status-danger/40 text-xs text-status-danger">
              {missedErrorVi}
            </div>
          )}

          {missedPreview && (
            <div className="p-3.5 rounded-control bg-bg-surface border border-border-subtle space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-bold text-text-primary">
                  {missedPreview.summaryVi}
                </div>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleApplyMissedReschedule}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs font-semibold shrink-0 tap-target"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Áp dụng lịch điều chỉnh
                </button>
              </div>

              <ul className="space-y-1 text-xs text-text-secondary">
                {missedPreview.changesVi.map((line, idx) => (
                  <li key={idx}>• {line}</li>
                ))}
              </ul>

              {missedPreview.warningsVi.length > 0 && (
                <div className="p-2 rounded bg-status-warning/15 text-[11px] text-status-warning">
                  {missedPreview.warningsVi.map((w, idx) => (
                    <div key={idx}>⚠ {w}</div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                {missedPreview.updatedSplit.days.map((day) => (
                  <div
                    key={`${day.dayIndex}-${day.labelVi}`}
                    className="p-2.5 rounded bg-bg-elevated border border-border-subtle text-xs space-y-1"
                  >
                    <div className="font-semibold text-accent-primary">
                      {formatSplitDayWeekdayVi(day.dayIndex)} • Tối đa {day.maxExercises} bài
                    </div>
                    <div className="font-medium text-text-primary">{day.labelVi}</div>
                    <div className="flex flex-wrap gap-1">
                      {day.targetMuscles.map((m) => (
                        <span
                          key={m}
                          className="px-1.5 py-0.5 rounded bg-bg-muted text-[10px] text-text-secondary"
                        >
                          {MUSCLE_METADATA[m].nameVi}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Khu vực chính: Trình chỉnh sửa các ngày (trái) + Phân tích cân bằng (phải) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Cột trái: Chỉnh sửa cấu trúc lịch */}
        <div className="xl:col-span-7 space-y-4">
          <div className="p-4 rounded-control bg-bg-elevated/60 border border-border-subtle space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="font-semibold text-text-secondary block">
                  Tên lịch chia nhóm cơ
                </span>
                <input
                  type="text"
                  value={draftSplit.nameVi}
                  maxLength={80}
                  onChange={(e) => {
                    setSaveErrorVi(null);
                    setDraftSplit((prev) => ({ ...prev, nameVi: e.target.value }));
                  }}
                  placeholder="Ví dụ: Upper/Lower ưu tiên Lưng & Vai"
                  className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-sm tap-target"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-semibold text-text-secondary block">
                  Mô tả ngắn
                </span>
                <input
                  type="text"
                  value={draftSplit.descriptionVi}
                  maxLength={300}
                  onChange={(e) => {
                    setSaveErrorVi(null);
                    setDraftSplit((prev) => ({
                      ...prev,
                      descriptionVi: e.target.value,
                    }));
                  }}
                  placeholder="Ghi chú mục tiêu chính của lịch tuần..."
                  className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-sm tap-target"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-xs text-text-secondary">
                Số buổi trong tuần:{' '}
                <strong className="font-mono text-text-primary">
                  {draftSplit.days.length} / 7 buổi
                </strong>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {draftSplit.isPreset && draftSplit.presetId && (
                  <button
                    type="button"
                    onClick={handleResetPresetToOriginal}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-bg-surface border border-border-subtle text-xs hover:border-accent-primary"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Khôi phục mẫu gốc
                  </button>
                )}
                <button
                  type="button"
                  disabled={draftSplit.days.length >= 7}
                  onClick={handleAddDay}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-accent-primary/15 text-accent-primary border border-accent-primary/30 text-xs font-semibold disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm buổi tập
                </button>
              </div>
            </div>
          </div>

          {/* Danh sách từng buổi tập để chỉnh sửa */}
          <div className="space-y-3">
            {draftSplit.days.map((day, idx) => {
              const showPatterns = expandedPatternDayIdx === day.dayIndex;
              return (
                <div
                  key={`${day.dayIndex}-${idx}`}
                  className="p-4 rounded-control bg-bg-elevated/50 border border-border-subtle space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <select
                      value={day.dayIndex}
                      onChange={(e) => {
                        const nextIdx = Number(e.target.value);
                        handleUpdateDay(day.dayIndex, (d) => ({
                          ...d,
                          dayIndex: nextIdx,
                        }));
                      }}
                      aria-label={`Chọn ngày trong tuần cho buổi ${idx + 1}`}
                      className="px-2.5 py-1.5 rounded-control bg-bg-surface border border-border-subtle text-xs font-semibold shrink-0"
                    >
                      {WEEKDAY_LABELS_VI.map((weekdayVi, wIdx) => (
                        <option key={wIdx} value={wIdx}>
                          {weekdayVi}
                        </option>
                      ))}
                    </select>

                    <input
                      type="text"
                      value={day.labelVi}
                      maxLength={80}
                      onChange={(e) =>
                        handleUpdateDay(day.dayIndex, (d) => ({
                          ...d,
                          labelVi: e.target.value,
                        }))
                      }
                      aria-label={`Tên buổi tập ${idx + 1}`}
                      placeholder="Nhập tên buổi tập..."
                      className="flex-1 px-3 py-1.5 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-sm font-medium"
                    />

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
                        <span>Tối đa</span>
                        <input
                          type="number"
                          min={2}
                          max={10}
                          value={day.maxExercises}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            handleUpdateDay(day.dayIndex, (d) => ({
                              ...d,
                              maxExercises: Number.isFinite(val) ? val : 6,
                            }));
                          }}
                          aria-label={`Số bài tối đa buổi ${idx + 1}`}
                          className="w-14 px-2 py-1 rounded-control bg-bg-surface border border-border-subtle text-center font-mono text-xs"
                        />
                        <span>bài</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => handleRemoveDay(day.dayIndex)}
                        disabled={draftSplit.days.length <= 2}
                        aria-label={`Xóa buổi ${day.labelVi}`}
                        className="p-1.5 rounded-control border border-border-subtle text-text-muted hover:text-status-danger hover:border-status-danger/50 disabled:opacity-40"
                        title="Xóa buổi tập này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Chọn 14 nhóm cơ mục tiêu cho ngày này */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-text-secondary">
                      <span>
                        Nhóm cơ mục tiêu ({day.targetMuscles.length} đã chọn)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPatternDayIdx(showPatterns ? null : day.dayIndex)
                        }
                        className="text-accent-primary hover:underline font-medium"
                      >
                        {showPatterns
                          ? 'Ẩn mẫu chuyển động'
                          : `Mẫu chuyển động (${day.targetPatterns.length})`}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {MUSCLE_GROUPS_BY_CATEGORY.map((group) => (
                        <div
                          key={group.titleVi}
                          className="p-2 rounded bg-bg-surface/80 border border-border-subtle/70 space-y-1.5"
                        >
                          <div className={`text-[10px] font-bold uppercase ${group.badgeClass}`}>
                            {group.titleVi}
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {group.muscles.map((muscleId) => {
                              const active = day.targetMuscles.includes(muscleId);
                              const meta = MUSCLE_METADATA[muscleId];
                              return (
                                <button
                                  key={muscleId}
                                  type="button"
                                  onClick={() =>
                                    handleToggleDayMuscle(day.dayIndex, muscleId)
                                  }
                                  className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                                    active
                                      ? 'bg-accent-primary/20 border-accent-primary text-text-primary'
                                      : 'bg-bg-elevated border-border-subtle text-text-muted hover:text-text-primary'
                                  }`}
                                >
                                  {meta.nameVi}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>

                    {showPatterns && (
                      <div className="p-2.5 rounded bg-bg-surface border border-border-subtle space-y-1.5">
                        <div className="text-[11px] font-semibold text-text-secondary">
                          Mẫu chuyển động mục tiêu (tùy chọn bổ sung)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {ALL_MOVEMENT_PATTERNS.map((pattern) => {
                            const selected = day.targetPatterns.includes(pattern);
                            return (
                              <button
                                key={pattern}
                                type="button"
                                onClick={() =>
                                  handleToggleDayPattern(day.dayIndex, pattern)
                                }
                                className={`px-2 py-0.5 rounded text-[11px] border ${
                                  selected
                                    ? 'bg-status-info/20 border-status-info text-status-info font-semibold'
                                    : 'bg-bg-elevated border-border-subtle text-text-muted'
                                }`}
                              >
                                {MOVEMENT_PATTERN_LABELS_VI[pattern]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Thông báo lỗi & nút Lưu */}
          {(!validation.isValid || saveErrorVi) && (
            <div className="p-3 rounded-control bg-status-danger/15 border border-status-danger/40 text-xs text-status-danger space-y-1">
              {saveErrorVi && <div className="font-semibold">{saveErrorVi}</div>}
              {validation.errorsVi.map((err, idx) => (
                <div key={idx}>• {err}</div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-text-muted">
              {hasUnsavedChanges
                ? 'Bạn có thay đổi chưa lưu trong lịch chia nhóm cơ.'
                : 'Lịch chia nhóm cơ hiện tại đã được đồng bộ.'}
            </div>
            <button
              type="button"
              disabled={isSaving || !validation.isValid}
              onClick={handleSaveDraft}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-bold tap-target"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Đang lưu...' : 'Lưu & Áp dụng lịch chia nhóm cơ'}
            </button>
          </div>
        </div>

        {/* Cột phải: Bảng phân tích cân bằng Push/Pull & Thân trên/Dưới */}
        <div className="xl:col-span-5 space-y-4">
          <div className="p-4 rounded-control bg-bg-elevated/60 border border-border-subtle space-y-4 sticky top-20">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Scale className="w-4 h-4 text-accent-primary" />
                Phân tích cân bằng nhóm cơ tuần
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  balanceReport.status === 'balanced'
                    ? 'bg-status-success/15 text-status-success'
                    : balanceReport.status === 'warning'
                      ? 'bg-status-warning/15 text-status-warning'
                      : 'bg-status-danger/15 text-status-danger'
                }`}
              >
                {balanceReport.status === 'balanced'
                  ? 'Cân bằng tốt'
                  : balanceReport.status === 'warning'
                    ? 'Cần lưu ý nhẹ'
                    : 'Mất cân bằng'}
              </span>
            </div>

            <ProgressBar
              value={balanceReport.balanceScore}
              labelVi="Điểm cân bằng tổng thể"
              tone={
                balanceReport.status === 'balanced'
                  ? 'success'
                  : balanceReport.status === 'warning'
                    ? 'warning'
                    : 'danger'
              }
            />

            {/* Thanh cân bằng Đẩy vs Kéo */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-text-primary">
                  Tỷ lệ Đẩy (Push) vs Kéo (Pull)
                </span>
                <span className="font-mono text-[11px] text-text-secondary">
                  {balanceReport.pushCount} Đẩy : {balanceReport.pullCount} Kéo (
                  {Number.isFinite(balanceReport.pushPullRatio)
                    ? `${balanceReport.pushPullRatio}x`
                    : '∞'}
                  )
                </span>
              </div>
              <div
                className="h-3 w-full rounded-full overflow-hidden flex bg-bg-muted border border-border-subtle"
                role="img"
                aria-label={`Tỷ lệ Đẩy ${pushPct}% và Kéo ${pullPct}%`}
              >
                <div
                  className="h-full bg-rose-500 transition-all"
                  style={{ width: `${pushPct}%` }}
                  title={`Nhóm Đẩy: ${pushPct}%`}
                />
                <div
                  className="h-full bg-sky-500 transition-all"
                  style={{ width: `${pullPct}%` }}
                  title={`Nhóm Kéo: ${pullPct}%`}
                />
              </div>
              <div className="flex justify-between text-[11px] text-text-muted">
                <span>Đẩy: {pushPct}%</span>
                <span>
                  Ngưỡng an toàn: ≤ 1.5x{' '}
                  {balanceReport.isPushPullBalanced ? '(Đạt)' : '(Vượt ngưỡng)'}
                </span>
                <span>Kéo: {pullPct}%</span>
              </div>
            </div>

            {/* Thanh cân bằng Thân trên vs Thân dưới */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-text-primary">
                  Tỷ lệ Thân trên vs Thân dưới
                </span>
                <span className="font-mono text-[11px] text-text-secondary">
                  {balanceReport.upperCount} Trên : {balanceReport.lowerCount} Dưới
                </span>
              </div>
              <div
                className="h-3 w-full rounded-full overflow-hidden flex bg-bg-muted border border-border-subtle"
                role="img"
                aria-label={`Tỷ lệ Thân trên ${upperPct}% và Thân dưới ${lowerPct}%`}
              >
                <div
                  className="h-full bg-amber-500 transition-all"
                  style={{ width: `${upperPct}%` }}
                  title={`Thân trên: ${upperPct}%`}
                />
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${lowerPct}%` }}
                  title={`Thân dưới: ${lowerPct}%`}
                />
              </div>
              <div className="flex justify-between text-[11px] text-text-muted">
                <span>Thân trên: {upperPct}%</span>
                <span>Lõi & Lưng dưới: {balanceReport.coreCount} lượt</span>
                <span>Thân dưới: {lowerPct}%</span>
              </div>
            </div>

            {/* Cảnh báo cân bằng hoặc xác nhận ổn định */}
            {balanceReport.warningsVi.length > 0 ? (
              <div className="p-3 rounded-control bg-status-warning/10 border border-status-warning/40 space-y-1.5 text-xs">
                <div className="font-bold text-status-warning flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  Cảnh báo cân bằng lịch tập
                </div>
                <ul className="space-y-1 text-text-primary leading-relaxed">
                  {balanceReport.warningsVi.map((warning, idx) => (
                    <li key={idx}>• {warning}</li>
                  ))}
                </ul>
                {balanceReport.recommendationsVi.length > 0 && (
                  <div className="pt-1.5 border-t border-border-subtle/50 text-[11px] text-text-secondary">
                    <span className="font-semibold text-text-primary">Gợi ý: </span>
                    {balanceReport.recommendationsVi[0]}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-control bg-status-success/10 border border-status-success/40 text-xs text-status-success flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Lịch tập cân bằng tốt giữa Đẩy/Kéo, Thân trên/Dưới và bao phủ đủ các
                  nhóm cơ chính.
                </span>
              </div>
            )}

            {/* Tần suất kích thích 14 nhóm cơ mỗi tuần */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-text-secondary">
                Tần suất 14 nhóm cơ trong tuần (buổi/tuần)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_MUSCLE_IDS.map((muscleId) => {
                  const freq = balanceReport.muscleFrequency[muscleId];
                  const meta = MUSCLE_METADATA[muscleId];
                  return (
                    <div
                      key={muscleId}
                      className="flex items-center justify-between px-2.5 py-1.5 rounded bg-bg-surface border border-border-subtle/70 text-[11px]"
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: meta.colorHex }}
                        />
                        <span className="truncate">{meta.nameVi}</span>
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          freq === 0 ? 'text-status-danger' : 'text-accent-primary'
                        }`}
                      >
                        {freq}x
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
