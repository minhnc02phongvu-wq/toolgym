import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock,
  Dumbbell,
  Flame,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { ALL_EXERCISES, getExerciseById } from '@/data/exercises';
import { MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import { evaluateExerciseSafety } from '@/domain/engines/injuryFilterEngine';
import {
  calculateSessionVolumeSummary,
  calculateVolumeAndLoad,
  type VolumeCalculatorGoal,
} from '@/domain/engines/volumeLoadCalculator';
import {
  formatBilingualExerciseName,
  type DifficultyLevel,
  type EquipmentProfile,
  type Exercise,
  type InjuryRecord,
  type TrainingGoal,
  type UserProfile,
} from '@/domain/schemas';
import { convertWeight, formatWeight, toKilograms } from '@/domain/utils/unitConversion';

interface VolumeLoadPreviewPanelProps {
  userProfile: UserProfile;
  equipmentProfile: EquipmentProfile;
  injuryProfile: readonly InjuryRecord[];
  onSaveUserProfile: (updates: Partial<UserProfile>) => Promise<void>;
  /** Nếu truyền bài tập cố định từ bên ngoài (ví dụ Thư viện bài tập), bảng sẽ tự tính theo bài đó. */
  selectedExercise?: Exercise | null;
  /** Chế độ hiển thị gọn dùng bên trong khung chi tiết bài tập. */
  compact?: boolean;
}

const GOAL_OPTIONS: readonly { value: VolumeCalculatorGoal; labelVi: string }[] = [
  { value: 'hypertrophy', labelVi: 'Tăng cơ bắp (8–12 rep • 3–4 hiệp)' },
  { value: 'strength', labelVi: 'Tăng sức mạnh tối đa (3–6 rep • 4–5 hiệp)' },
  { value: 'fat_loss', labelVi: 'Giảm mỡ & Giữ cơ (12–18 rep • 3 hiệp)' },
  { value: 'endurance', labelVi: 'Sức bền cơ bắp (12–18 rep • 3 hiệp)' },
  { value: 'general_fitness', labelVi: 'Thể lực tổng quát (8–12 rep • 3 hiệp)' },
];

const LEVEL_OPTIONS: readonly { value: DifficultyLevel; labelVi: string }[] = [
  { value: 'beginner', labelVi: 'Mới bắt đầu' },
  { value: 'intermediate', labelVi: 'Trung cấp' },
  { value: 'advanced', labelVi: 'Nâng cao' },
];

const DEFAULT_SESSION_EXERCISE_IDS = [
  'barbell_bench_press',
  'barbell_bent_over_row',
  'barbell_back_squat',
];

function formatRestVi(seconds: number): string {
  if (seconds <= 0) return '0 giây';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs} giây`;
  if (secs === 0) return `${mins} phút`;
  return `${mins}p ${secs}s`;
}

/**
 * Bảng tính Set, Rep và Mức tạ thông minh (Dynamic Volume & Load Calculator).
 * Cho phép chọn bài tập, thử mục tiêu/trình độ, nhập thử 1RM hoặc lưu trực tiếp vào hồ sơ.
 */
export const VolumeLoadPreviewPanel: React.FC<VolumeLoadPreviewPanelProps> = ({
  userProfile,
  equipmentProfile,
  injuryProfile,
  onSaveUserProfile,
  selectedExercise: externalExercise,
  compact = false,
}) => {
  const [internalExerciseId, setInternalExerciseId] = useState<string>(
    externalExercise?.id ?? ALL_EXERCISES[0]?.id ?? 'barbell_bench_press'
  );
  const [previewGoal, setPreviewGoal] = useState<VolumeCalculatorGoal>(userProfile.goal);
  const [previewLevel, setPreviewLevel] = useState<DifficultyLevel>(userProfile.experienceLevel);
  const [trial1RMInput, setTrial1RMInput] = useState<string>('');
  const [sessionExerciseIds, setSessionExerciseIds] = useState<string[]>(
    DEFAULT_SESSION_EXERCISE_IDS
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorVi, setErrorVi] = useState<string | null>(null);

  const unit = userProfile.preferredUnit;

  // Đồng bộ khi người dùng cập nhật mục tiêu/trình độ trong Cài đặt
  useEffect(() => {
    setPreviewGoal(userProfile.goal);
    setPreviewLevel(userProfile.experienceLevel);
  }, [userProfile.goal, userProfile.experienceLevel]);

  const activeExercise = useMemo(() => {
    if (externalExercise) return externalExercise;
    return getExerciseById(internalExerciseId) ?? ALL_EXERCISES[0]!;
  }, [externalExercise, internalExerciseId]);

  const saved1RMKg = userProfile.estimated1RMs?.[activeExercise.id];

  // Khi đổi bài tập hoặc đổi đơn vị kg/lb, đồng bộ lại ô nhập 1RM hiển thị theo 1RM đã lưu (nếu có)
  useEffect(() => {
    setErrorVi(null);
    if (typeof saved1RMKg === 'number' && saved1RMKg > 0) {
      const displayVal = unit === 'kg' ? saved1RMKg : convertWeight(saved1RMKg, 'kg', 'lb', 1);
      setTrial1RMInput(String(displayVal));
    } else {
      setTrial1RMInput('');
    }
  }, [activeExercise.id, saved1RMKg, unit]);

  // Xây dựng hồ sơ mô phỏng tức thì kết hợp 1RM nhập thử (nếu hợp lệ)
  const effectiveProfileInput = useMemo(() => {
    const parsedInput = Number(trial1RMInput.trim());
    const next1RMs = { ...(userProfile.estimated1RMs ?? {}) };

    if (trial1RMInput.trim() !== '' && Number.isFinite(parsedInput) && parsedInput > 0) {
      next1RMs[activeExercise.id] = toKilograms(parsedInput, unit);
    } else if (trial1RMInput.trim() === '') {
      // Nếu người dùng xóa trắng ô nhập thử thì tạm thời xem kết quả ước lượng tự động
      delete next1RMs[activeExercise.id];
    }

    return {
      bodyWeightKg: userProfile.bodyWeightKg,
      experienceLevel: previewLevel,
      goal: previewGoal,
      preferredUnit: unit,
      gender: userProfile.gender,
      estimated1RMs: next1RMs,
    };
  }, [
    activeExercise.id,
    previewGoal,
    previewLevel,
    trial1RMInput,
    unit,
    userProfile.bodyWeightKg,
    userProfile.estimated1RMs,
    userProfile.gender,
  ]);

  const safetyEvaluation = useMemo(
    () => evaluateExerciseSafety(activeExercise, injuryProfile),
    [activeExercise, injuryProfile]
  );

  const recommendation = useMemo(
    () =>
      calculateVolumeAndLoad(
        activeExercise,
        effectiveProfileInput,
        equipmentProfile,
        safetyEvaluation
      ),
    [activeExercise, effectiveProfileInput, equipmentProfile, safetyEvaluation]
  );

  // Tổng hợp khối lượng buổi tập mô phỏng (chế độ đầy đủ)
  const sessionItems = useMemo(() => {
    return sessionExerciseIds
      .map((id) => getExerciseById(id))
      .filter((ex): ex is Exercise => Boolean(ex))
      .map((ex) => {
        const safety = evaluateExerciseSafety(ex, injuryProfile);
        const rec = calculateVolumeAndLoad(
          ex,
          effectiveProfileInput,
          equipmentProfile,
          safety
        );
        return { exercise: ex, safety, recommendation: rec };
      });
  }, [sessionExerciseIds, injuryProfile, effectiveProfileInput, equipmentProfile]);

  const sessionSummary = useMemo(
    () => calculateSessionVolumeSummary(sessionItems.map((item) => item.recommendation)),
    [sessionItems]
  );

  const hasUnsavedGoalOrLevel =
    (previewGoal !== 'endurance' && previewGoal !== userProfile.goal) ||
    previewLevel !== userProfile.experienceLevel;

  const parsedTrialValue = Number(trial1RMInput.trim());
  const isValidTrialInput =
    trial1RMInput.trim() !== '' && Number.isFinite(parsedTrialValue) && parsedTrialValue > 0;

  const handleSave1RM = async () => {
    setErrorVi(null);
    if (!isValidTrialInput) {
      setErrorVi('Vui lòng nhập mức 1RM lớn hơn 0 trước khi lưu vào hồ sơ.');
      return;
    }

    const valueKg = toKilograms(parsedTrialValue, unit);
    if (valueKg > 2000) {
      setErrorVi('Mức 1RM không được vượt quá 2000 kg.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveUserProfile({
        estimated1RMs: {
          ...(userProfile.estimated1RMs ?? {}),
          [activeExercise.id]: Number(valueKg.toFixed(1)),
        },
      });
    } catch (error) {
      setErrorVi(
        error instanceof Error ? error.message : 'Không thể lưu mức 1RM vào hồ sơ.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearSaved1RM = async () => {
    setErrorVi(null);
    setTrial1RMInput('');
    if (!saved1RMKg) return;

    const nextMap = { ...(userProfile.estimated1RMs ?? {}) };
    delete nextMap[activeExercise.id];

    setIsSaving(true);
    try {
      await onSaveUserProfile({ estimated1RMs: nextMap });
    } catch (error) {
      setErrorVi(
        error instanceof Error ? error.message : 'Không thể xóa mức 1RM đã lưu.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleApplyGoalAndLevel = async () => {
    setErrorVi(null);
    const normalizedGoal: TrainingGoal =
      previewGoal === 'endurance' ? 'fat_loss' : previewGoal;
    setIsSaving(true);
    try {
      await onSaveUserProfile({
        goal: normalizedGoal,
        experienceLevel: previewLevel,
      });
    } catch (error) {
      setErrorVi(
        error instanceof Error ? error.message : 'Không thể cập nhật mục tiêu vào hồ sơ.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddToSessionPreview = () => {
    if (!sessionExerciseIds.includes(activeExercise.id)) {
      setSessionExerciseIds((prev) => [...prev, activeExercise.id]);
    }
  };

  const handleRemoveFromSessionPreview = (exerciseId: string) => {
    setSessionExerciseIds((prev) => prev.filter((id) => id !== exerciseId));
  };

  const displaySessionVolume =
    unit === 'kg'
      ? sessionSummary.totalVolumeKg
      : convertWeight(sessionSummary.totalVolumeKg, 'kg', 'lb', 1);

  const estimated1RMDisplay =
    unit === 'kg'
      ? recommendation.estimated1RMKg
      : convertWeight(recommendation.estimated1RMKg, 'kg', 'lb', 1);

  return (
    <section
      className={`${
        compact
          ? 'p-4 rounded-control bg-bg-elevated/80 border border-border-subtle space-y-3.5'
          : 'p-5 rounded-card bg-bg-surface border border-border-subtle space-y-5'
      }`}
      aria-label="Bộ tính Set, Rep và Mức tạ thông minh"
    >
      {/* Tiêu đề & hành động áp dụng hồ sơ */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className={`${compact ? 'text-sm' : 'text-lg'} font-bold flex items-center gap-2`}>
            <Calculator className="w-4 h-4 text-accent-primary shrink-0" />
            {compact
              ? 'Gợi ý Set / Rep & Mức tạ thông minh'
              : 'Tính toán Set, Rep & Mức tạ thông minh (Dynamic Volume & Load)'}
          </h3>
          {!compact && (
            <p className="text-xs text-text-secondary mt-1">
              Tự động tính số hiệp, dải rep, RPE, thời gian nghỉ và làm tròn mức tạ theo dụng cụ
              ({equipmentProfile.nameVi}) cùng bộ lọc an toàn chấn thương.
            </p>
          )}
        </div>

        {hasUnsavedGoalOrLevel && (
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleApplyGoalAndLevel()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-accent-primary hover:bg-accent-hover disabled:opacity-60 text-white text-xs font-semibold shrink-0 tap-target"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Lưu mục tiêu vào hồ sơ
          </button>
        )}
      </div>

      {/* Bộ điều khiển chọn bài tập, mục tiêu, trình độ và nhập thử 1RM */}
      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-4'} gap-3`}>
        {!externalExercise && (
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-text-secondary block">Chọn bài tập</span>
            <select
              value={activeExercise.id}
              onChange={(e) => setInternalExerciseId(e.target.value)}
              aria-label="Chọn bài tập để tính Set Rep và Mức tạ"
              className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-xs text-text-primary tap-target"
            >
              {ALL_EXERCISES.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {formatBilingualExerciseName(ex)}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="space-y-1 text-xs">
          <span className="font-semibold text-text-secondary block">Mục tiêu tập luyện</span>
          <select
            value={previewGoal}
            onChange={(e) => setPreviewGoal(e.target.value as VolumeCalculatorGoal)}
            aria-label="Chọn mục tiêu tập luyện"
            className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-xs text-text-primary tap-target"
          >
            {GOAL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.labelVi}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1 text-xs">
          <span className="font-semibold text-text-secondary block">Trình độ người tập</span>
          <select
            value={previewLevel}
            onChange={(e) => setPreviewLevel(e.target.value as DifficultyLevel)}
            aria-label="Chọn trình độ người tập"
            className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-xs text-text-primary tap-target"
          >
            {LEVEL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.labelVi}
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-1 text-xs">
          <label className="block">
            <span className="font-semibold text-text-secondary block">
              Nhập thử / Cập nhật 1RM ({unit})
            </span>
            <div className="mt-1 flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={2000}
                step="0.5"
                value={trial1RMInput}
                onChange={(e) => {
                  setErrorVi(null);
                  setTrial1RMInput(e.target.value);
                }}
                placeholder={
                  recommendation.isBodyweightOnly
                    ? 'Tạ đeo thêm (tùy chọn)'
                    : 'Để trống = ước lượng'
                }
                aria-label={`Nhập thử 1RM (${unit})`}
                className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-xs font-mono tabular-nums text-text-primary tap-target"
              />
              <button
                type="button"
                disabled={isSaving || !isValidTrialInput}
                onClick={() => void handleSave1RM()}
                title="Lưu mức 1RM này vào hồ sơ"
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-control bg-accent-primary hover:bg-accent-hover disabled:opacity-50 text-white text-xs font-semibold shrink-0 tap-target"
              >
                <Save className="w-3.5 h-3.5" />
                Lưu
              </button>
              {(trial1RMInput !== '' || saved1RMKg) && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleClearSaved1RM()}
                  title="Xóa 1RM để quay về ước lượng tự động"
                  aria-label="Đặt lại 1RM về ước lượng tự động"
                  className="p-2 rounded-control bg-bg-surface border border-border-subtle hover:border-status-warning text-text-secondary hover:text-status-warning shrink-0 tap-target"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </label>
        </div>
      </div>

      {errorVi && (
        <div className="p-2.5 rounded-control bg-status-danger/15 border border-status-danger/40 text-xs text-status-danger">
          {errorVi}
        </div>
      )}

      {/* Bảng 5 chỉ số gợi ý theo thời gian thực */}
      {recommendation.isContraindicated ? (
        <div
          role="alert"
          className="p-3.5 rounded-control bg-status-danger/15 border border-status-danger/50 space-y-1.5 text-xs"
        >
          <div className="font-bold text-status-danger flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            Bài tập chống chỉ định với hồ sơ chấn thương hiện tại (Mức tạ: 0 {unit})
          </div>
          <p className="text-text-primary leading-relaxed">{recommendation.rationaleVi}</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className={`grid ${
              compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-5'
            } gap-2.5`}
          >
            <div className="p-3 rounded-control bg-bg-surface border border-border-subtle">
              <div className="text-[11px] text-text-muted">Số hiệp (Sets)</div>
              <div className="text-base font-bold font-mono tabular-nums text-text-primary mt-0.5">
                {recommendation.sets} hiệp
              </div>
            </div>

            <div className="p-3 rounded-control bg-bg-surface border border-border-subtle">
              <div className="text-[11px] text-text-muted">Dải lần lặp (Reps)</div>
              <div className="text-base font-bold font-mono tabular-nums text-text-primary mt-0.5">
                {recommendation.repsMin}–{recommendation.repsMax} lần
              </div>
            </div>

            <div className="p-3 rounded-control bg-accent-soft border border-accent-primary/40">
              <div className="text-[11px] text-accent-primary font-semibold">
                Mức tạ mục tiêu
              </div>
              <div
                data-testid="recommended-weight-value"
                className="text-base font-bold font-mono tabular-nums text-accent-primary mt-0.5"
              >
                {recommendation.weightKg === 0 && recommendation.isBodyweightOnly
                  ? 'Trọng lượng cơ thể'
                  : recommendation.formattedWeightVi}
              </div>
            </div>

            <div className="p-3 rounded-control bg-bg-surface border border-border-subtle">
              <div className="text-[11px] text-text-muted">Cường độ (RPE)</div>
              <div className="text-base font-bold font-mono tabular-nums text-text-primary mt-0.5 flex items-center gap-1">
                <Flame className="w-3.5 h-3.5 text-status-warning" />
                RPE {recommendation.targetRpe}
              </div>
            </div>

            <div className="p-3 rounded-control bg-bg-surface border border-border-subtle">
              <div className="text-[11px] text-text-muted">Thời gian nghỉ</div>
              <div className="text-base font-bold font-mono tabular-nums text-text-primary mt-0.5 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-status-info" />
                {formatRestVi(recommendation.restSeconds)}
              </div>
            </div>
          </div>

          {/* Thông tin 1RM tham chiếu, giảm tải chấn thương & giải thích */}
          <div className="p-3 rounded-control bg-bg-surface border border-border-subtle space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-text-primary flex items-center gap-1.5">
                <Dumbbell className="w-3.5 h-3.5 text-accent-primary" />
                {recommendation.oneRepMaxSource === 'user_1rm'
                  ? `Đang dùng 1RM cá nhân: ${formatWeight(estimated1RMDisplay, unit)}`
                  : recommendation.oneRepMaxSource === 'bodyweight_only'
                    ? 'Bài tập trọng lượng cơ thể (Bodyweight)'
                    : `1RM ước lượng khởi điểm: ${formatWeight(estimated1RMDisplay, unit)}`}
              </span>
              {safetyEvaluation.status === 'caution' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-warning/15 text-status-warning font-bold text-[11px]">
                  <AlertTriangle className="w-3 h-3" />
                  Thận trọng • Tải {Math.round(recommendation.appliedLoadModifier * 100)}%
                </span>
              )}
            </div>
            <p className="text-text-secondary leading-relaxed">{recommendation.rationaleVi}</p>
          </div>
        </div>
      )}

      {/* Bảng tổng hợp Volume cả buổi tập (hiển thị trong Lịch tập & Giáo án) */}
      {!compact && (
        <div className="pt-2 border-t border-border-subtle space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-text-primary">
                Tổng hợp Volume buổi tập dự kiến
              </h4>
              <p className="text-xs text-text-secondary">
                Cộng dồn tự động tổng số hiệp và tổng khối lượng tạ theo cấu hình thiết bị và chấn
                thương hiện tại.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddToSessionPreview}
              disabled={sessionExerciseIds.includes(activeExercise.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-elevated border border-border-subtle hover:border-accent-primary disabled:opacity-50 text-xs font-semibold shrink-0 tap-target"
            >
              <Plus className="w-3.5 h-3.5 text-accent-primary" />
              {sessionExerciseIds.includes(activeExercise.id)
                ? 'Đã có trong buổi mô phỏng'
                : 'Thêm bài đang chọn vào buổi'}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-control bg-bg-elevated/70 border border-border-subtle">
              <div className="text-[11px] text-text-muted">Số bài hợp lệ</div>
              <div className="text-base font-bold font-mono tabular-nums">
                {sessionSummary.exerciseCount} bài
                {sessionSummary.excludedCount > 0 && (
                  <span className="text-xs text-status-danger ml-1">
                    (-{sessionSummary.excludedCount} bị chặn)
                  </span>
                )}
              </div>
            </div>

            <div className="p-3 rounded-control bg-bg-elevated/70 border border-border-subtle">
              <div className="text-[11px] text-text-muted">Tổng số hiệp</div>
              <div
                data-testid="session-total-sets"
                className="text-base font-bold font-mono tabular-nums"
              >
                {sessionSummary.totalSets} hiệp
              </div>
            </div>

            <div className="p-3 rounded-control bg-bg-elevated/70 border border-border-subtle">
              <div className="text-[11px] text-text-muted">Tổng Volume dự kiến</div>
              <div
                data-testid="session-total-volume"
                className="text-base font-bold font-mono tabular-nums text-accent-primary"
              >
                {formatWeight(displaySessionVolume, unit)}
              </div>
            </div>

            <div className="p-3 rounded-control bg-bg-elevated/70 border border-border-subtle">
              <div className="text-[11px] text-text-muted">Thời lượng ước tính</div>
              <div className="text-base font-bold font-mono tabular-nums">
                ~{sessionSummary.estimatedDurationMinutes} phút
              </div>
            </div>
          </div>

          {sessionItems.length > 0 && (
            <div className="space-y-1.5">
              {sessionItems.map(({ exercise, recommendation: rec }) => (
                <div
                  key={exercise.id}
                  className="p-2.5 rounded-control bg-bg-elevated/50 border border-border-subtle flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-text-primary truncate">
                      {formatBilingualExerciseName(exercise)}
                    </div>
                    <div className="text-[11px] text-text-muted flex flex-wrap gap-1.5 mt-0.5">
                      <span>{exercise.mechanic === 'compound' ? 'Đa khớp' : 'Đơn khớp'}</span>
                      <span>•</span>
                      <span>
                        {exercise.primaryMuscles
                          .map((m) => MUSCLE_METADATA[m].nameVi)
                          .join(', ')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                    {rec.isContraindicated ? (
                      <span className="text-status-danger font-bold">Chống chỉ định</span>
                    ) : (
                      <>
                        <span className="text-text-secondary">
                          {rec.sets}×{rec.repsMin}–{rec.repsMax}
                        </span>
                        <span className="font-bold text-accent-primary">
                          {rec.weightKg === 0 && rec.isBodyweightOnly
                            ? 'Bodyweight'
                            : rec.formattedWeightVi}
                        </span>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveFromSessionPreview(exercise.id)}
                      aria-label={`Xóa ${exercise.nameVi} khỏi buổi mô phỏng`}
                      className="p-1 rounded hover:bg-status-danger/15 text-text-muted hover:text-status-danger"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
