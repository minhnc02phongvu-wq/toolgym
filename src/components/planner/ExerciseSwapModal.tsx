import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Dumbbell,
  Layers,
  Search,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { ALL_EXERCISES, getExerciseById } from '@/data/exercises';
import { EQUIPMENT_LABELS_VI, MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import { isBodyweightOnlyExercise } from '@/domain/engines/equipmentFilterEngine';
import {
  findAllSafeSwappableExercises,
  findExerciseSwaps,
  type ExerciseSwapCandidate,
} from '@/domain/engines/exerciseSwapperEngine';
import { calculateVolumeAndLoad } from '@/domain/engines/volumeLoadCalculator';
import {
  formatBilingualExerciseName,
  type EquipmentProfile,
  type InjuryRecord,
  type PlannedExercise,
  type TrainingGoal,
  type UserProfile,
} from '@/domain/schemas';
import { convertWeight, formatWeight } from '@/domain/utils/unitConversion';
import { ModalDialog } from '@/components/common/ModalDialog';

interface ExerciseSwapModalProps {
  isOpen: boolean;
  onClose: () => void;
  plannedExercise: PlannedExercise | null;
  excludedExerciseIds: readonly string[];
  userProfile: UserProfile;
  equipmentProfile: EquipmentProfile;
  injuryProfile: readonly InjuryRecord[];
  planGoal?: TrainingGoal;
  onConfirmSwap: (targetExerciseId: string) => Promise<void>;
}

/**
 * Định dạng mức tạ khuyến nghị theo đơn vị ưa thích (kg/lb) hoặc Trọng lượng cơ thể.
 */
function formatRecommendedWeightVi(
  weightKg: number,
  isBwOnly: boolean,
  unit: UserProfile['preferredUnit']
): string {
  if (isBwOnly && weightKg === 0) {
    return 'Trọng lượng cơ thể';
  }
  const converted = unit === 'kg' ? weightKg : convertWeight(weightKg, 'kg', 'lb', 1);
  return formatWeight(converted, unit);
}

/**
 * Hộp thoại đổi bài tập tương đương (Instant Exercise Swapper):
 * - Hiển thị bài tập gốc ở trên cùng các thông số hiện tại.
 * - Gợi ý 3–5 bài tập thay thế tốt nhất kèm điểm tương thích %, nhóm cơ, thiết bị, mức tạ/set/rep dự kiến và lý do.
 * - Hỗ trợ tìm kiếm nhanh trong toàn bộ danh sách bài tập an toàn & đủ thiết bị.
 */
export const ExerciseSwapModal: React.FC<ExerciseSwapModalProps> = ({
  isOpen,
  onClose,
  plannedExercise,
  excludedExerciseIds,
  userProfile,
  equipmentProfile,
  injuryProfile,
  planGoal,
  onConfirmSwap,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showAllSafeList, setShowAllSafeList] = useState<boolean>(false);
  const [submittingExerciseId, setSubmittingExerciseId] = useState<string | null>(null);
  const [errorVi, setErrorVi] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setShowAllSafeList(false);
      setSubmittingExerciseId(null);
      setErrorVi(null);
    }
  }, [isOpen, plannedExercise?.id]);

  const sourceExercise = useMemo(() => {
    if (!plannedExercise) return undefined;
    return getExerciseById(plannedExercise.exerciseId);
  }, [plannedExercise]);

  const effectiveGoal = planGoal ?? userProfile.goal;
  const activeInjuryCount = useMemo(
    () => injuryProfile.filter((item) => item.isActive).length,
    [injuryProfile]
  );

  // Top 5 gợi ý tương đương tốt nhất
  const topRecommendations = useMemo<ExerciseSwapCandidate[]>(() => {
    if (!sourceExercise) return [];
    return findExerciseSwaps(sourceExercise, ALL_EXERCISES, equipmentProfile, injuryProfile, {
      excludedExerciseIds,
      limit: 5,
    });
  }, [sourceExercise, equipmentProfile, injuryProfile, excludedExerciseIds]);

  // Toàn bộ danh sách an toàn & đủ thiết bị phục vụ tìm kiếm nhanh
  const allSafeCandidates = useMemo<ExerciseSwapCandidate[]>(() => {
    if (!sourceExercise) return [];
    return findAllSafeSwappableExercises(
      sourceExercise,
      ALL_EXERCISES,
      equipmentProfile,
      injuryProfile,
      excludedExerciseIds
    );
  }, [sourceExercise, equipmentProfile, injuryProfile, excludedExerciseIds]);

  const displayedCandidates = useMemo<ExerciseSwapCandidate[]>(() => {
    const normalized = searchQuery.trim().toLowerCase();
    if (normalized) {
      return allSafeCandidates.filter((item) => {
        const bilingual = formatBilingualExerciseName(item.exercise).toLowerCase();
        const muscleText = item.exercise.primaryMuscles
          .map((m) => MUSCLE_METADATA[m].nameVi.toLowerCase())
          .join(' ');
        const equipText = item.exercise.requiredEquipment
          .map((eq) => EQUIPMENT_LABELS_VI[eq].toLowerCase())
          .join(' ');
        return (
          bilingual.includes(normalized) ||
          muscleText.includes(normalized) ||
          equipText.includes(normalized) ||
          item.reasonVi.toLowerCase().includes(normalized)
        );
      });
    }

    if (showAllSafeList) {
      return allSafeCandidates;
    }

    return topRecommendations;
  }, [searchQuery, showAllSafeList, allSafeCandidates, topRecommendations]);

  // Tính sẵn dự kiến Set / Rep / Mức tạ cho từng ứng viên hiển thị
  const candidatePreviews = useMemo(() => {
    const calcUser = {
      bodyWeightKg: userProfile.bodyWeightKg,
      experienceLevel: userProfile.experienceLevel,
      preferredUnit: userProfile.preferredUnit,
      goal: effectiveGoal,
      gender: userProfile.gender,
      estimated1RMs: userProfile.estimated1RMs,
    };

    return displayedCandidates.map((candidate) => {
      const volume = calculateVolumeAndLoad(
        candidate.exercise,
        calcUser,
        equipmentProfile,
        candidate.safetyEvaluation
      );
      const isBwOnly = isBodyweightOnlyExercise(candidate.exercise);
      return {
        candidate,
        volume,
        weightTextVi: formatRecommendedWeightVi(
          volume.weightKg,
          isBwOnly,
          userProfile.preferredUnit
        ),
      };
    });
  }, [displayedCandidates, userProfile, effectiveGoal, equipmentProfile]);

  const handleSelectCandidate = async (targetExerciseId: string) => {
    if (submittingExerciseId) return;
    setErrorVi(null);
    setSubmittingExerciseId(targetExerciseId);
    try {
      await onConfirmSwap(targetExerciseId);
      onClose();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Không thể hoàn tất đổi bài tập. Vui lòng thử lại.';
      setErrorVi(message);
    } finally {
      setSubmittingExerciseId(null);
    }
  };

  const sourceWeightTextVi = useMemo(() => {
    if (!plannedExercise || !sourceExercise) return '—';
    const isBwOnly = isBodyweightOnlyExercise(sourceExercise);
    const weightKg = plannedExercise.recommendedWeightKg ?? 0;
    return formatRecommendedWeightVi(weightKg, isBwOnly, userProfile.preferredUnit);
  }, [plannedExercise, sourceExercise, userProfile.preferredUnit]);

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      titleVi="Đổi bài tập tương đương"
      subtitleVi="Chọn bài tập thay thế phù hợp với bộ dụng cụ và hồ sơ chấn thương hiện tại"
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Thông tin bài tập gốc ở phần trên */}
        {plannedExercise && sourceExercise ? (
          <div className="p-4 rounded-card bg-bg-elevated/80 border border-accent-primary/35 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent-primary/15 text-accent-primary text-[11px] font-bold">
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Bài tập gốc (#{plannedExercise.order})
              </span>
              <span className="text-xs font-mono text-text-secondary">
                {plannedExercise.targetSets} hiệp ×{' '}
                {plannedExercise.targetRepMin === plannedExercise.targetRepMax
                  ? `${plannedExercise.targetRepMin}`
                  : `${plannedExercise.targetRepMin}–${plannedExercise.targetRepMax}`}{' '}
                rep • <strong className="text-text-primary">{sourceWeightTextVi}</strong>
              </span>
            </div>

            <div>
              <h3 className="text-sm sm:text-base font-bold text-text-primary">
                {formatBilingualExerciseName(sourceExercise)}
              </h3>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-bg-surface border border-border-subtle text-text-secondary font-medium">
                  {sourceExercise.mechanic === 'compound' ? 'Đa khớp' : 'Đơn khớp'}
                </span>
                {sourceExercise.primaryMuscles.map((muscleId) => (
                  <span
                    key={muscleId}
                    className="px-2 py-0.5 rounded bg-status-info/15 text-status-info font-medium"
                  >
                    {MUSCLE_METADATA[muscleId].nameVi}
                  </span>
                ))}
                <span className="text-text-muted">
                  • Dụng cụ:{' '}
                  {sourceExercise.requiredEquipment
                    .map((eq) => EQUIPMENT_LABELS_VI[eq])
                    .join(', ')}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-control bg-status-warning/10 border border-status-warning/40 text-xs text-text-primary">
            Không tìm thấy thông tin bài tập gốc trong danh mục chuẩn.
          </div>
        )}

        {/* Thanh điều kiện lọc & tìm kiếm nhanh */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-secondary">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-bg-elevated border border-border-subtle">
                <Wrench className="w-3 h-3 text-accent-primary" />
                Thiết bị: <strong className="text-text-primary">{equipmentProfile.nameVi}</strong>
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-bg-elevated border border-border-subtle">
                <ShieldAlert className="w-3 h-3 text-status-info" />
                {activeInjuryCount > 0
                  ? `Đang lọc an toàn cho ${activeInjuryCount} vùng chấn thương`
                  : 'Không có chấn thương đang bật'}
              </span>
            </div>

            {allSafeCandidates.length > topRecommendations.length && !searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setShowAllSafeList((prev) => !prev)}
                className="text-xs font-semibold text-accent-primary hover:underline"
              >
                {showAllSafeList
                  ? `Thu gọn về ${topRecommendations.length} gợi ý tốt nhất`
                  : `Xem toàn bộ ${allSafeCandidates.length} bài an toàn`}
              </button>
            )}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm nhanh bài thay thế an toàn theo tên, nhóm cơ hoặc dụng cụ..."
              aria-label="Tìm kiếm bài tập thay thế an toàn"
              className="w-full pl-9 pr-9 py-2.5 rounded-control bg-bg-elevated border border-border-subtle text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-primary"
            />
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa từ khóa tìm kiếm"
                className="p-1 rounded text-text-muted hover:text-text-primary absolute right-2 top-1/2 -translate-y-1/2"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Thông báo lỗi nếu có */}
        {errorVi && (
          <div className="p-3 rounded-control bg-status-danger/15 border border-status-danger/40 text-xs text-status-danger flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorVi}</span>
          </div>
        )}

        {/* Danh sách gợi ý hoặc thông báo không có bài khả thi */}
        {candidatePreviews.length === 0 ? (
          <div className="p-6 rounded-card bg-bg-elevated/60 border border-border-subtle text-center space-y-2.5">
            <ShieldAlert className="w-8 h-8 text-status-warning mx-auto" />
            {searchQuery.trim() ? (
              <>
                <h4 className="text-sm font-bold text-text-primary">
                  Không tìm thấy bài tập an toàn khớp với từ khóa "{searchQuery.trim()}"
                </h4>
                <p className="text-xs text-text-secondary max-w-md mx-auto leading-relaxed">
                  Thử tìm bằng từ khóa khác hoặc quay lại danh sách gợi ý tương đương tự động.
                </p>
                {topRecommendations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-accent-primary text-white text-xs font-bold tap-target"
                  >
                    Quay lại {topRecommendations.length} gợi ý tốt nhất
                  </button>
                )}
              </>
            ) : allSafeCandidates.length > 0 ? (
              <>
                <h4 className="text-sm font-bold text-text-primary">
                  Không còn bài tập tương đương cùng nhóm cơ khả thi
                </h4>
                <p className="text-xs text-text-secondary max-w-lg mx-auto leading-relaxed">
                  Do hạn chế của bộ thiết bị <strong>{equipmentProfile.nameVi}</strong> kết hợp
                  với hồ sơ chấn thương và các bài đã có trong ngày tập, hiện không còn bài
                  tương đương nào khác. Bạn vẫn có thể xem toàn bộ{' '}
                  <strong>{allSafeCandidates.length}</strong> bài tập an toàn khác nếu muốn tự
                  chọn.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAllSafeList(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-bg-surface border border-accent-primary text-accent-primary text-xs font-bold tap-target"
                >
                  Hiển thị {allSafeCandidates.length} bài tập an toàn khác
                </button>
              </>
            ) : (
              <>
                <h4 className="text-sm font-bold text-text-primary">
                  Không còn bài tập thay thế khả thi
                </h4>
                <p className="text-xs text-text-secondary max-w-lg mx-auto leading-relaxed">
                  Tất cả bài tập khả dụng với bộ dụng cụ <strong>{equipmentProfile.nameVi}</strong>{' '}
                  đã được sử dụng trong ngày tập này hoặc đang bị chặn bởi hồ sơ chấn thương hiện
                  tại. Hãy bổ sung thêm thiết bị hoặc kiểm tra lại mức độ chấn thương để mở rộng
                  lựa chọn.
                </p>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs text-text-secondary">
              <span className="inline-flex items-center gap-1.5 font-semibold text-text-primary">
                <Sparkles className="w-3.5 h-3.5 text-accent-primary" />
                {searchQuery.trim()
                  ? `Kết quả tìm kiếm an toàn (${candidatePreviews.length} bài)`
                  : showAllSafeList
                    ? `Toàn bộ bài tập an toàn & đủ thiết bị (${candidatePreviews.length} bài)`
                    : `Gợi ý thay thế tương đương tốt nhất (${candidatePreviews.length} bài)`}
              </span>
              <span className="text-[11px] text-text-muted">
                Tự động tính lại Set / Rep / Mức tạ khi đổi
              </span>
            </div>

            {candidatePreviews.map(({ candidate, volume, weightTextVi }) => {
              const { exercise, compatibilityScore, safetyEvaluation, reasonVi } = candidate;
              const isSubmitting = submittingExerciseId === exercise.id;
              const isCaution = safetyEvaluation.status === 'caution';
              const scoreColorClass =
                compatibilityScore >= 80
                  ? 'bg-status-success/15 text-status-success border-status-success/40'
                  : compatibilityScore >= 50
                    ? 'bg-accent-primary/15 text-accent-primary border-accent-primary/40'
                    : 'bg-bg-surface text-text-secondary border-border-subtle';

              const repRangeVi =
                volume.repsMin === volume.repsMax
                  ? `${volume.repsMin} rep`
                  : `${volume.repsMin}–${volume.repsMax} rep`;

              return (
                <div
                  key={exercise.id}
                  className="p-3.5 rounded-card bg-bg-elevated/60 hover:bg-bg-elevated border border-border-subtle transition-colors space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-full border text-[11px] font-bold font-mono ${scoreColorClass}`}
                        >
                          Phù hợp {compatibilityScore}%
                        </span>
                        {isCaution ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-warning/15 text-status-warning text-[11px] font-semibold">
                            <AlertTriangle className="w-3 h-3" />
                            Thận trọng • {Math.round(safetyEvaluation.loadModifier * 100)}% tải
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-success/15 text-status-success text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            An toàn
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-bold text-text-primary leading-snug">
                        {formatBilingualExerciseName(exercise)}
                      </h4>
                      <p className="text-xs text-accent-primary font-medium">{reasonVi}</p>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(submittingExerciseId)}
                      onClick={() => void handleSelectCandidate(exercise.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-control bg-accent-primary hover:bg-accent-hover disabled:opacity-60 text-white text-xs font-bold shrink-0 tap-target"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      {isSubmitting ? 'Đang đổi...' : 'Chọn bài này'}
                    </button>
                  </div>

                  {/* Nhóm cơ, thiết bị và thông số tập dự kiến */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-subtle text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5 text-text-secondary">
                      <span className="px-2 py-0.5 rounded bg-bg-surface border border-border-subtle font-medium text-text-primary">
                        {exercise.mechanic === 'compound' ? 'Đa khớp' : 'Đơn khớp'}
                      </span>
                      {exercise.primaryMuscles.map((muscleId) => (
                        <span
                          key={muscleId}
                          className="px-2 py-0.5 rounded bg-status-info/15 text-status-info font-medium"
                        >
                          {MUSCLE_METADATA[muscleId].nameVi}
                        </span>
                      ))}
                      <span className="text-text-muted">
                        •{' '}
                        {exercise.requiredEquipment
                          .map((eq) => EQUIPMENT_LABELS_VI[eq])
                          .join(', ')}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 font-mono text-text-primary">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-bg-surface border border-border-subtle">
                        <Layers className="w-3 h-3 text-accent-primary" />
                        {volume.sets} hiệp × {repRangeVi}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-bg-surface border border-border-subtle text-status-success font-bold">
                        <Dumbbell className="w-3 h-3" />
                        {weightTextVi}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalDialog>
  );
};
