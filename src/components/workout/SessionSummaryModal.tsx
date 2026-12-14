import React, { useMemo } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Dumbbell,
  Layers,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { getExerciseById } from '@/data/exercises';
import { createEquipmentPresetProfile } from '@/data/presets/equipmentPresets';
import {
  evaluateProgressiveOverload,
  type ProgressiveOverloadSuggestion,
} from '@/domain/engines/progressiveOverloadEngine';
import type {
  EquipmentProfile,
  PlannedExercise,
  WeightUnit,
  WorkoutPlan,
  WorkoutSessionLog,
} from '@/domain/schemas';
import { formatDateTimeVi } from '@/domain/utils/dateUtils';
import { convertWeight, formatWeight } from '@/domain/utils/unitConversion';
import type { FinishSessionResult } from '@/hooks/useWorkoutSession';
import { ModalDialog } from '@/components/common/ModalDialog';

export interface SessionSummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  summary: FinishSessionResult | null;
  preferredUnit: WeightUnit;
  equipmentProfile?: EquipmentProfile;
  recentLogs?: readonly WorkoutSessionLog[];
  activeWorkoutPlan?: WorkoutPlan | null;
  onGoToOverview?: () => void;
}

/**
 * Hộp thoại tổng kết sau khi kết thúc buổi tập:
 * - Hiển thị tổng thời gian, tổng Volume (chỉ tính hiệp chính đã hoàn thành) và số hiệp đã xong.
 * - Tôn vinh danh sách Kỷ lục cá nhân (PR mới) nếu người tập vượt mốc 1RM ước tính cũ.
 */
export const SessionSummaryModal: React.FC<SessionSummaryModalProps> = ({
  isOpen,
  onClose,
  summary,
  preferredUnit,
  equipmentProfile,
  recentLogs,
  activeWorkoutPlan,
  onGoToOverview,
}) => {
  const nextSessionSuggestions = useMemo(() => {
    if (!summary) return [];

    const { log } = summary;
    const resolvedEquipment = equipmentProfile ?? createEquipmentPresetProfile('full-gym');
    const combinedLogs: WorkoutSessionLog[] = recentLogs
      ? recentLogs.some((item) => item.id === log.id)
        ? [...recentLogs]
        : [log, ...recentLogs]
      : [log];

    const results: Array<{
      entryId: string;
      exerciseId: string;
      exerciseNameVi: string;
      suggestion: ProgressiveOverloadSuggestion;
    }> = [];

    for (const entry of log.entries) {
      const exercise = getExerciseById(entry.exerciseId);
      if (!exercise) continue;

      const workingSets = entry.sets.filter((s) => s.isCompleted && s.setType === 'working');
      if (workingSets.length === 0) continue;

      let matchedPlanned: PlannedExercise | undefined;
      if (activeWorkoutPlan) {
        for (const day of activeWorkoutPlan.days) {
          if (log.planDayId && day.id !== log.planDayId) continue;
          matchedPlanned = day.exercises.find((pe) => pe.exerciseId === entry.exerciseId);
          if (matchedPlanned) break;
        }
      }

      const fallbackPlanned: PlannedExercise = matchedPlanned ?? {
        id: `tmp_${entry.id}`,
        exerciseId: entry.exerciseId,
        order: entry.order,
        targetSets: workingSets.length,
        targetRepMin: entry.targetRepMin ?? 8,
        targetRepMax: entry.targetRepMax ?? 12,
        targetRpe: entry.targetRpe,
        restSeconds: entry.restSeconds ?? 90,
        supersetGroupId: null,
        notesVi: '',
      };

      const suggestion = evaluateProgressiveOverload(
        exercise,
        fallbackPlanned,
        combinedLogs,
        resolvedEquipment
      );

      results.push({
        entryId: entry.id,
        exerciseId: entry.exerciseId,
        exerciseNameVi: exercise.nameVi,
        suggestion,
      });
    }

    return results;
  }, [summary, equipmentProfile, recentLogs, activeWorkoutPlan]);

  if (!summary) {
    return null;
  }

  const { log, totalSetsCount, completedSetsCount, totalVolumeKg, personalRecords } = summary;
  const volumeInPreferredUnit =
    preferredUnit === 'kg'
      ? totalVolumeKg
      : convertWeight(totalVolumeKg, 'kg', 'lb', 1);

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      titleVi="Hoàn thành buổi tập!"
      subtitleVi={`${log.titleVi} • ${formatDateTimeVi(log.endedAt ?? log.startedAt)}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        {/* Biểu ngữ chúc mừng */}
        <div className="p-4 rounded-card bg-status-success/10 border border-status-success/40 flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-status-success/20 text-status-success flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm font-bold text-text-primary">
              Nhật ký buổi tập đã được lưu an toàn!
            </div>
            <p className="text-xs text-text-secondary mt-0.5">
              Dữ liệu đã được đồng bộ vào cơ sở dữ liệu cục bộ và cập nhật chỉ số sức mạnh cá nhân.
            </p>
          </div>
        </div>

        {/* 3 chỉ số tổng kết chính */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-card bg-bg-elevated border border-border-subtle space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-text-muted">
              <Clock className="w-4 h-4 text-status-warning" />
              <span>Tổng thời gian</span>
            </div>
            <div
              data-testid="summary-duration"
              className="text-2xl font-bold font-mono tabular-nums text-text-primary"
            >
              {log.durationMinutes} phút
            </div>
          </div>

          <div className="p-4 rounded-card bg-bg-elevated border border-border-subtle space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-text-muted">
              <Dumbbell className="w-4 h-4 text-status-success" />
              <span>Tổng Volume (Hiệp chính)</span>
            </div>
            <div
              data-testid="summary-volume-kg"
              className="text-2xl font-bold font-mono tabular-nums text-status-success"
            >
              {formatWeight(totalVolumeKg, 'kg')}
            </div>
            {preferredUnit === 'lb' && (
              <div className="text-[11px] font-mono text-text-muted">
                ≈ {formatWeight(volumeInPreferredUnit, 'lb')}
              </div>
            )}
          </div>

          <div className="p-4 rounded-card bg-bg-elevated border border-border-subtle space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-text-muted">
              <Layers className="w-4 h-4 text-accent-primary" />
              <span>Số hiệp hoàn thành</span>
            </div>
            <div
              data-testid="summary-completed-sets"
              className="text-2xl font-bold font-mono tabular-nums text-text-primary"
            >
              {completedSetsCount} / {totalSetsCount}
            </div>
          </div>
        </div>

        {/* Kỷ lục cá nhân mới (PR) */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-text-primary">
            <Trophy className="w-4 h-4 text-status-warning" />
            <span>Kỷ lục cá nhân mới (PR)</span>
          </div>

          {personalRecords.length > 0 ? (
            <div className="space-y-2.5">
              <div className="p-3 rounded-control bg-status-warning/10 border border-status-warning/40 text-xs font-semibold text-status-warning flex items-center gap-2">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  Xuất sắc! Bạn đã phá {personalRecords.length} kỷ lục 1RM ước tính trong buổi tập
                  này.
                </span>
              </div>

              <div className="space-y-2">
                {personalRecords.map((pr) => {
                  const deltaKg = Number((pr.newBest1RMKg - pr.previousBest1RMKg).toFixed(1));
                  return (
                    <div
                      key={pr.exerciseId}
                      data-testid={`pr-item-${pr.exerciseId}`}
                      className="p-3.5 rounded-card bg-bg-elevated/80 border border-status-warning/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 font-bold text-sm text-text-primary">
                          <Award className="w-4 h-4 text-status-warning shrink-0" />
                          <span className="truncate">{pr.exerciseNameVi}</span>
                        </div>
                        <div className="text-xs text-text-secondary font-mono tabular-nums">
                          Thành tích: {pr.achievedWeightKg} kg × {pr.achievedReps} rep
                        </div>
                      </div>

                      <div className="flex items-center gap-2 font-mono tabular-nums text-xs shrink-0">
                        <span className="text-text-muted">
                          {pr.previousBest1RMKg > 0 ? `${pr.previousBest1RMKg} kg` : 'Mốc mới'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-status-warning" />
                        <span className="px-2 py-0.5 rounded bg-status-warning/15 text-status-warning font-bold">
                          1RM ~{pr.newBest1RMKg} kg
                        </span>
                        {pr.previousBest1RMKg > 0 && deltaKg > 0 && (
                          <span className="text-status-success font-bold">+{deltaKg} kg</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-control bg-bg-elevated/60 border border-border-subtle text-xs text-text-secondary leading-relaxed">
              Chưa có kỷ lục 1RM mới trong buổi này. Tiếp tục duy trì tiến trình đều đặn để chinh
              phục mốc tạ tiếp theo!
            </div>
          )}
        </section>

        {/* Đề xuất cho buổi tập kế tiếp (Progressive Overload) */}
        {nextSessionSuggestions.length > 0 && (
          <section className="space-y-3" data-testid="next-session-overload-section">
            <div className="flex items-center gap-2 text-sm font-bold text-text-primary">
              <TrendingUp className="w-4 h-4 text-accent-primary" />
              <span>Đề xuất cho buổi tập kế tiếp</span>
            </div>
            <div className="space-y-2">
              {nextSessionSuggestions.map((item) => (
                <div
                  key={item.entryId}
                  className="p-3 rounded-card bg-bg-elevated/80 border border-border-subtle space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-text-primary">
                      {item.exerciseNameVi}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        item.suggestion.action === 'increase_weight'
                          ? 'bg-status-success/20 text-status-success'
                          : item.suggestion.action === 'increase_reps'
                            ? 'bg-status-info/20 text-status-info'
                            : item.suggestion.action === 'deload'
                              ? 'bg-status-warning/20 text-status-warning'
                              : 'bg-bg-muted text-text-secondary'
                      }`}
                    >
                      {item.suggestion.action === 'deload' ? (
                        <TrendingDown className="w-3 h-3 shrink-0" />
                      ) : (
                        <TrendingUp className="w-3 h-3 shrink-0" />
                      )}
                      {item.suggestion.shortBadgeVi}
                    </span>
                  </div>
                  <p className="text-xs text-text-secondary leading-relaxed">
                    {item.suggestion.reasonVi}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {log.notesVi && (
          <div className="p-3 rounded-control bg-bg-elevated/60 border border-border-subtle text-xs text-text-secondary">
            <strong className="text-text-primary">Ghi chú buổi tập: </strong>
            {log.notesVi}
          </div>
        )}

        {/* Thanh hành động chân hộp thoại */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-border-subtle">
          {onGoToOverview && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onGoToOverview();
              }}
              className="px-4 py-2.5 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-semibold text-text-primary tap-target"
            >
              Về Tổng quan
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs sm:text-sm font-bold tap-target"
          >
            Đóng & Xem lịch sử
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
