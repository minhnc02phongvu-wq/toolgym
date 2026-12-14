import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  Clock,
  Disc,
  Dumbbell,
  Flame,
  Info,
  Layers,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { getExerciseById } from '@/data/exercises';
import { EQUIPMENT_LABELS_VI, MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import { isBodyweightOnlyExercise } from '@/domain/engines/equipmentFilterEngine';
import { evaluateExerciseSafety } from '@/domain/engines/injuryFilterEngine';
import { evaluateProgressiveOverload } from '@/domain/engines/progressiveOverloadEngine';
import { shouldSuggestAutoWarmup } from '@/domain/engines/warmupGeneratorEngine';
import { calculateVolumeAndLoad } from '@/domain/engines/volumeLoadCalculator';
import {
  formatBilingualExerciseName,
  type EquipmentProfile,
  type Exercise,
  type InjuryRecord,
  type PlannedExercise,
  type TrainingGoal,
  type UserProfile,
  type WorkoutSessionLog,
} from '@/domain/schemas';
import { convertWeight, formatWeight } from '@/domain/utils/unitConversion';
import { WarmupCalculatorDrawer } from '@/components/calculators/WarmupCalculatorDrawer';
import { ExerciseVisualGuideModal } from '@/components/visual/ExerciseVisualGuideModal';
import { PlateMathVisualModal } from '@/components/visual/PlateMathVisualModal';
import { QuickFormCuesCard } from '@/components/visual/QuickFormCuesCard';

export interface PlateMathLaunchPayload {
  exercise: Exercise;
  targetWeightKg: number;
  barWeightKg: number;
}

export interface WarmupLaunchPayload {
  exercise: Exercise;
  workingWeightKg: number;
  barWeightKg: number;
  isRecommended: boolean;
}

interface PlannedExerciseCardProps {
  plannedExercise: PlannedExercise;
  exercise: Exercise | undefined;
  indexInDay?: number;
  userProfile: UserProfile;
  equipmentProfile: EquipmentProfile;
  injuryProfile: readonly InjuryRecord[];
  planGoal?: TrainingGoal;
  recentLogs?: readonly WorkoutSessionLog[];
  onApplyOverload?: (plannedExercise: PlannedExercise) => void | Promise<void>;
  onRequestSwap?: (plannedExercise: PlannedExercise) => void;
  onOpenVisualGuide?: (exercise: Exercise) => void;
  onOpenPlateMath?: (payload: PlateMathLaunchPayload) => void;
  onOpenWarmup?: (payload: WarmupLaunchPayload) => void;
}

/**
 * Định dạng thời gian nghỉ giữa các hiệp sang tiếng Việt dễ đọc.
 */
function formatRestDurationVi(seconds: number): string {
  if (seconds <= 0) return '0 giây';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins === 0) return `${secs} giây`;
  if (secs === 0) return `${mins} phút`;
  return `${mins}p ${secs}s`;
}

/**
 * Thẻ hiển thị một bài tập trong giáo án thông minh:
 * - Tên bài tập song ngữ, loại đa khớp/đơn khớp, nhóm cơ chính & phụ.
 * - Set × Rep, Mức tạ khuyến nghị (kg/lb), RPE và Thời gian nghỉ.
 * - Cảnh báo thận trọng chấn thương theo thời gian thực nếu có.
 */
export const PlannedExerciseCard: React.FC<PlannedExerciseCardProps> = ({
  plannedExercise,
  exercise,
  indexInDay,
  userProfile,
  equipmentProfile,
  injuryProfile,
  planGoal,
  recentLogs,
  onApplyOverload,
  onRequestSwap,
  onOpenVisualGuide,
  onOpenPlateMath,
  onOpenWarmup,
}) => {
  const [isLocalGuideOpen, setIsLocalGuideOpen] = useState(false);
  const [isLocalPlateMathOpen, setIsLocalPlateMathOpen] = useState(false);
  const [isLocalWarmupOpen, setIsLocalWarmupOpen] = useState(false);
  const unit = userProfile.preferredUnit;

  const handleOpenGuide = () => {
    if (!exercise) return;
    if (onOpenVisualGuide) {
      onOpenVisualGuide(exercise);
      return;
    }
    setIsLocalGuideOpen(true);
  };

  const liveEvaluation = useMemo(() => {
    if (!exercise) return null;
    return evaluateExerciseSafety(exercise, injuryProfile);
  }, [exercise, injuryProfile]);

  const overloadSuggestion = useMemo(() => {
    if (!exercise || !recentLogs || recentLogs.length === 0) return null;
    return evaluateProgressiveOverload(exercise, plannedExercise, recentLogs, equipmentProfile);
  }, [exercise, plannedExercise, recentLogs, equipmentProfile]);

  const resolvedWeightKg = useMemo(() => {
    if (typeof plannedExercise.recommendedWeightKg === 'number') {
      return plannedExercise.recommendedWeightKg;
    }
    if (!exercise) return 0;
    const calc = calculateVolumeAndLoad(
      exercise,
      {
        bodyWeightKg: userProfile.bodyWeightKg,
        experienceLevel: userProfile.experienceLevel,
        preferredUnit: userProfile.preferredUnit,
        goal: planGoal ?? userProfile.goal,
        gender: userProfile.gender,
        estimated1RMs: userProfile.estimated1RMs,
      },
      equipmentProfile,
      liveEvaluation ?? undefined
    );
    return calc.weightKg;
  }, [
    plannedExercise.recommendedWeightKg,
    exercise,
    userProfile,
    planGoal,
    equipmentProfile,
    liveEvaluation,
  ]);

  const isBwOnly = exercise ? isBodyweightOnlyExercise(exercise) : false;
  const supportsPlateMath = Boolean(
    exercise &&
      (exercise.barbellSpec?.usesBarbell ||
        exercise.requiredEquipment.includes('barbell') ||
        exercise.requiredEquipment.includes('ez_bar'))
  );
  const defaultBarWeightKg =
    exercise?.barbellSpec?.standardBarWeightKg && exercise.barbellSpec.standardBarWeightKg > 0
      ? exercise.barbellSpec.standardBarWeightKg
      : equipmentProfile.barbellWeightKg;

  const resolvedIndexInDay =
    typeof indexInDay === 'number' ? indexInDay : Math.max(0, plannedExercise.order - 1);

  const isWarmupRecommended = useMemo(
    () =>
      shouldSuggestAutoWarmup(
        plannedExercise,
        resolvedIndexInDay,
        exercise,
        resolvedWeightKg
      ),
    [plannedExercise, resolvedIndexInDay, exercise, resolvedWeightKg]
  );

  const handleOpenWarmup = () => {
    if (!exercise) return;
    const payload: WarmupLaunchPayload = {
      exercise,
      workingWeightKg: resolvedWeightKg,
      barWeightKg: supportsPlateMath ? defaultBarWeightKg : 0,
      isRecommended: isWarmupRecommended,
    };
    if (onOpenWarmup) {
      onOpenWarmup(payload);
      return;
    }
    setIsLocalWarmupOpen(true);
  };

  const handleOpenPlateMath = () => {
    if (!exercise || !supportsPlateMath) return;
    const payload: PlateMathLaunchPayload = {
      exercise,
      targetWeightKg: resolvedWeightKg > 0 ? resolvedWeightKg : defaultBarWeightKg,
      barWeightKg: defaultBarWeightKg,
    };
    if (onOpenPlateMath) {
      onOpenPlateMath(payload);
      return;
    }
    setIsLocalPlateMathOpen(true);
  };

  const displayWeight =
    unit === 'kg' ? resolvedWeightKg : convertWeight(resolvedWeightKg, 'kg', 'lb', 1);
  const weightTextVi =
    isBwOnly && resolvedWeightKg === 0
      ? 'Trọng lượng cơ thể'
      : formatWeight(displayWeight, unit);

  const repRangeVi =
    plannedExercise.targetRepMin === plannedExercise.targetRepMax
      ? `${plannedExercise.targetRepMin} rep`
      : `${plannedExercise.targetRepMin}–${plannedExercise.targetRepMax} rep`;

  const activeCautionWarnings = useMemo(() => {
    if (liveEvaluation && liveEvaluation.status !== 'safe') {
      return liveEvaluation.warningsVi;
    }
    return plannedExercise.cautionWarningsVi ?? [];
  }, [liveEvaluation, plannedExercise.cautionWarningsVi]);

  const safetyStatus =
    liveEvaluation?.status ??
    (plannedExercise.safetyStatus === 'caution' ? 'caution' : 'safe');

  const swappedFromExercise = useMemo(() => {
    if (!plannedExercise.swappedFromExerciseId) return null;
    return getExerciseById(plannedExercise.swappedFromExerciseId) ?? null;
  }, [plannedExercise.swappedFromExerciseId]);

  const swappedFromLabel = swappedFromExercise
    ? formatBilingualExerciseName(swappedFromExercise)
    : plannedExercise.swappedFromExerciseId;

  return (
    <article
      className={`p-4 rounded-card border transition-colors space-y-3 ${
        safetyStatus === 'contraindicated'
          ? 'bg-status-danger/5 border-status-danger/50'
          : safetyStatus === 'caution'
            ? 'bg-bg-elevated/70 border-status-warning/50'
            : 'bg-bg-elevated/60 border-border-subtle'
      }`}
    >
      {/* Hàng tiêu đề: Thứ tự + Tên song ngữ + Loại bài */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-7 h-7 rounded-control bg-accent-primary/15 text-accent-primary font-mono font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
            #{plannedExercise.order}
          </span>
          <div className="min-w-0 space-y-1">
            <h4 className="text-sm sm:text-base font-bold text-text-primary leading-snug">
              {exercise ? formatBilingualExerciseName(exercise) : plannedExercise.exerciseId}
            </h4>
            {plannedExercise.swappedFromExerciseId && (
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-primary/10 border border-accent-primary/30 text-[11px] font-medium text-accent-primary">
                <ArrowLeftRight className="w-3 h-3 shrink-0" />
                <span>Đã đổi từ: {swappedFromLabel}</span>
              </div>
            )}
            {exercise && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span
                  className={`px-2 py-0.5 rounded font-semibold ${
                    exercise.mechanic === 'compound'
                      ? 'bg-accent-primary/15 text-accent-primary'
                      : 'bg-bg-muted text-text-secondary'
                  }`}
                >
                  {exercise.mechanic === 'compound' ? 'Đa khớp (Compound)' : 'Đơn khớp (Isolation)'}
                </span>
                {exercise.primaryMuscles.map((muscleId) => (
                  <span
                    key={`p-${muscleId}`}
                    className="px-2 py-0.5 rounded bg-status-info/15 text-status-info font-medium"
                  >
                    Chính: {MUSCLE_METADATA[muscleId].nameVi}
                  </span>
                ))}
                {exercise.secondaryMuscles.map((muscleId) => (
                  <span
                    key={`s-${muscleId}`}
                    className="px-2 py-0.5 rounded bg-bg-muted text-text-muted"
                  >
                    Phụ: {MUSCLE_METADATA[muscleId].nameVi}
                  </span>
                ))}
                {isWarmupRecommended && (
                  <span
                    title="Khởi động tự động được khuyến nghị cho bài tập này"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-warning/15 border border-status-warning/40 text-status-warning font-semibold"
                  >
                    <Flame className="w-3 h-3 shrink-0" />
                    <span>Nên khởi động • Khởi động tự động</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
          {safetyStatus === 'caution' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-status-warning/15 text-status-warning text-[11px] font-bold">
              <AlertTriangle className="w-3.5 h-3.5" />
              Thận trọng{liveEvaluation ? ` • ${Math.round(liveEvaluation.loadModifier * 100)}% tải` : ''}
            </span>
          )}
          {safetyStatus === 'contraindicated' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-status-danger/15 text-status-danger text-[11px] font-bold">
              <ShieldAlert className="w-3.5 h-3.5" />
              Mới phát sinh chống chỉ định — nên đổi bài hoặc sinh lại giáo án
            </span>
          )}
          {exercise && (
            <button
              type="button"
              onClick={handleOpenWarmup}
              aria-label={`Tính hiệp khởi động cho ${exercise.nameVi}`}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control border text-xs font-semibold transition-colors tap-target ${
                isWarmupRecommended
                  ? 'bg-status-warning/10 hover:bg-status-warning/20 border-status-warning/40 text-status-warning'
                  : 'bg-bg-surface hover:bg-accent-soft border-border-subtle hover:border-accent-primary text-text-primary'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-status-warning" />
              <span>Khởi động</span>
            </button>
          )}
          {exercise && supportsPlateMath && (
            <button
              type="button"
              onClick={handleOpenPlateMath}
              aria-label={`Tính lắp bánh tạ cho ${exercise.nameVi}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-surface hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-semibold text-text-primary transition-colors tap-target"
            >
              <Disc className="w-3.5 h-3.5 text-status-success" />
              <span>Bánh tạ</span>
            </button>
          )}
          {exercise && (
            <button
              type="button"
              onClick={handleOpenGuide}
              aria-label={`Hướng dẫn kỹ thuật ${exercise.nameVi}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-surface hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-semibold text-text-primary transition-colors tap-target"
            >
              <BookOpen className="w-3.5 h-3.5 text-status-info" />
              <span>Hướng dẫn</span>
            </button>
          )}
          {onRequestSwap && (
            <button
              type="button"
              onClick={() => onRequestSwap(plannedExercise)}
              aria-label={`Đổi bài tập ${exercise ? exercise.nameVi : plannedExercise.exerciseId}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-surface hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-semibold text-text-primary transition-colors tap-target"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-accent-primary" />
              <span>Đổi bài</span>
            </button>
          )}
        </div>
      </div>

      {/* Bảng 4 thông số tập luyện trọng tâm */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle">
          <div className="text-[11px] text-text-muted flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-accent-primary" />
            <span>Hiệp × Lần (Set × Rep)</span>
          </div>
          <div className="text-sm font-bold font-mono tabular-nums text-text-primary mt-1">
            {plannedExercise.targetSets} hiệp × {repRangeVi}
          </div>
        </div>

        <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle">
          <div className="text-[11px] text-text-muted flex items-center gap-1">
            <Dumbbell className="w-3.5 h-3.5 text-status-success" />
            <span>Mức tạ khuyến nghị ({unit})</span>
          </div>
          <div className="text-sm font-bold font-mono tabular-nums text-status-success mt-1">
            {weightTextVi}
          </div>
        </div>

        <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle">
          <div className="text-[11px] text-text-muted flex items-center gap-1">
            <Flame className="w-3.5 h-3.5 text-status-warning" />
            <span>Cường độ (RPE)</span>
          </div>
          <div className="text-sm font-bold font-mono tabular-nums text-text-primary mt-1">
            {plannedExercise.targetRpe ? `RPE ${plannedExercise.targetRpe}` : 'Tự điều chỉnh'}
          </div>
        </div>

        <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle">
          <div className="text-[11px] text-text-muted flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-status-info" />
            <span>Thời gian nghỉ</span>
          </div>
          <div className="text-sm font-bold font-mono tabular-nums text-text-primary mt-1">
            {formatRestDurationVi(plannedExercise.restSeconds)}
          </div>
        </div>
      </div>

      {/* Thiết bị yêu cầu & ghi chú */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
        {exercise && (
          <span>
            <strong className="text-text-primary">Dụng cụ:</strong>{' '}
            {exercise.requiredEquipment.map((eq) => EQUIPMENT_LABELS_VI[eq]).join(', ')}
          </span>
        )}
        {plannedExercise.notesVi && (
          <span className="inline-flex items-center gap-1 text-text-secondary">
            <Info className="w-3.5 h-3.5 text-status-info shrink-0" />
            {plannedExercise.notesVi}
          </span>
        )}
      </div>

      {/* Mẹo kỹ thuật nhanh đọc tại chỗ không cần rời giáo án */}
      {exercise && <QuickFormCuesCard exercise={exercise} variant="compact" />}

      {/* Gợi ý lũy tiến quá tải (Progressive Overload) từ nhật ký */}
      {overloadSuggestion && overloadSuggestion.hasHistory && (
        <div
          data-testid={`overload-suggestion-${plannedExercise.id}`}
          className={`p-3 rounded-control border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
            overloadSuggestion.action === 'increase_weight'
              ? 'bg-status-success/10 border-status-success/40'
              : overloadSuggestion.action === 'increase_reps'
                ? 'bg-status-info/10 border-status-info/40'
                : overloadSuggestion.action === 'deload'
                  ? 'bg-status-warning/10 border-status-warning/40'
                  : 'bg-bg-surface border-border-subtle'
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[11px] ${
                  overloadSuggestion.action === 'increase_weight'
                    ? 'bg-status-success/20 text-status-success'
                    : overloadSuggestion.action === 'increase_reps'
                      ? 'bg-status-info/20 text-status-info'
                      : overloadSuggestion.action === 'deload'
                        ? 'bg-status-warning/20 text-status-warning'
                        : 'bg-bg-muted text-text-secondary'
                }`}
              >
                {overloadSuggestion.action === 'deload' ? (
                  <TrendingDown className="w-3 h-3 shrink-0" />
                ) : (
                  <TrendingUp className="w-3 h-3 shrink-0" />
                )}
                <span>{overloadSuggestion.shortBadgeVi}</span>
              </span>
              <span className="text-[11px] text-text-muted">
                (Phân tích {overloadSuggestion.analyzedSessionsCount} buổi gần nhất)
              </span>
            </div>
            <p className="text-text-secondary leading-relaxed">{overloadSuggestion.reasonVi}</p>
          </div>

          {onApplyOverload &&
            (overloadSuggestion.action === 'increase_weight' ||
              overloadSuggestion.action === 'deload' ||
              Math.abs(overloadSuggestion.nextWeightKg - resolvedWeightKg) > 1e-6) && (
              <button
                type="button"
                onClick={() => void onApplyOverload(plannedExercise)}
                className="px-3 py-1.5 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs font-bold shrink-0 tap-target"
              >
                Áp dụng nhanh
              </button>
            )}
        </div>
      )}

      {/* Cảnh báo thận trọng nếu có */}
      {activeCautionWarnings.length > 0 && (
        <div
          className={`p-3 rounded-control border text-xs space-y-1 ${
            safetyStatus === 'contraindicated'
              ? 'bg-status-danger/10 border-status-danger/40 text-text-primary'
              : 'bg-status-warning/10 border-status-warning/40 text-text-primary'
          }`}
        >
          <div
            className={`font-bold flex items-center gap-1.5 ${
              safetyStatus === 'contraindicated' ? 'text-status-danger' : 'text-status-warning'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {safetyStatus === 'contraindicated'
                ? 'Cảnh báo chống chỉ định do hồ sơ chấn thương mới cập nhật'
                : 'Lưu ý thận trọng khi thực hiện'}
            </span>
          </div>
          <ul className="space-y-0.5 text-text-secondary leading-relaxed">
            {activeCautionWarnings.map((warning, idx) => (
              <li key={idx}>• {warning}</li>
            ))}
          </ul>
        </div>
      )}

      {!onOpenVisualGuide && exercise && (
        <ExerciseVisualGuideModal
          isOpen={isLocalGuideOpen}
          onClose={() => setIsLocalGuideOpen(false)}
          exercise={exercise}
          injuryProfile={injuryProfile}
        />
      )}

      {!onOpenPlateMath && exercise && supportsPlateMath && (
        <PlateMathVisualModal
          isOpen={isLocalPlateMathOpen}
          onClose={() => setIsLocalPlateMathOpen(false)}
          initialTargetWeightKg={resolvedWeightKg > 0 ? resolvedWeightKg : defaultBarWeightKg}
          initialBarWeightKg={defaultBarWeightKg}
          exerciseNameVi={formatBilingualExerciseName(exercise)}
          preferredUnit={userProfile.preferredUnit}
          availablePlatesKg={equipmentProfile.availablePlatesKg}
          availablePlatesLb={equipmentProfile.availablePlatesLb}
        />
      )}

      {!onOpenWarmup && exercise && (
        <WarmupCalculatorDrawer
          isOpen={isLocalWarmupOpen}
          onClose={() => setIsLocalWarmupOpen(false)}
          exercise={exercise}
          initialWorkingWeightKg={resolvedWeightKg}
          initialBarWeightKg={supportsPlateMath ? defaultBarWeightKg : 0}
          equipmentProfile={equipmentProfile}
          preferredUnit={userProfile.preferredUnit}
          isRecommended={isWarmupRecommended}
          onOpenPlateMath={onOpenPlateMath}
        />
      )}
    </article>
  );
};
