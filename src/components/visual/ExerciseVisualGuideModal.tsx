import React, { useMemo } from 'react';
import { AlertTriangle, Dumbbell, Gauge, Layers, ShieldAlert } from 'lucide-react';
import {
  BODY_REGION_LABELS_VI,
  EQUIPMENT_LABELS_VI,
  MUSCLE_METADATA,
} from '@/data/constants/muscleMetadata';
import { evaluateExerciseSafety } from '@/domain/engines/injuryFilterEngine';
import {
  formatBilingualExerciseName,
  type Exercise,
  type InjuryRecord,
} from '@/domain/schemas';
import { ModalDialog } from '@/components/common/ModalDialog';
import { ExerciseMotionSvg } from '@/components/visual/ExerciseMotionSvg';
import { MuscleBodyMapSvg } from '@/components/visual/MuscleBodyMapSvg';
import { QuickFormCuesCard } from '@/components/visual/QuickFormCuesCard';

export interface ExerciseVisualGuideModalProps {
  /** Trạng thái đóng/mở modal */
  isOpen: boolean;
  /** Hàm đóng modal */
  onClose: () => void;
  /** Bài tập cần hiển thị hướng dẫn trực quan */
  exercise: Exercise | null;
  /** Hồ sơ chấn thương hiện tại để đối chiếu cảnh báo an toàn (tùy chọn) */
  injuryProfile?: readonly InjuryRecord[];
}

const DIFFICULTY_VI: Record<Exercise['difficulty'], string> = {
  beginner: 'Cơ bản',
  intermediate: 'Trung cấp',
  advanced: 'Nâng cao',
};

/**
 * Hộp thoại hướng dẫn kỹ thuật trực quan đầy đủ cho một bài tập:
 * - Cột trái: Hoạt ảnh chuyển động SVG (`ExerciseMotionSvg`) + Bản đồ cơ 2 mặt (`MuscleBodyMapSvg`).
 * - Cột phải: Thông tin thiết bị, độ khó, phân loại khớp, nhóm cơ chính/phụ và `QuickFormCuesCard` (`detailed`).
 */
export const ExerciseVisualGuideModal: React.FC<ExerciseVisualGuideModalProps> = ({
  isOpen,
  onClose,
  exercise,
  injuryProfile = [],
}) => {
  const safety = useMemo(() => {
    if (!exercise || injuryProfile.length === 0) return null;
    return evaluateExerciseSafety(exercise, injuryProfile);
  }, [exercise, injuryProfile]);

  if (!isOpen || !exercise) {
    return null;
  }

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      titleVi={formatBilingualExerciseName(exercise)}
      subtitleVi="Hướng dẫn kỹ thuật trực quan, quỹ đạo chuyển động & bản đồ nhóm cơ tác động"
      maxWidthClass="max-w-5xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Cột trái: Mô phỏng chuyển động + Bản đồ giải phẫu 2 mặt */}
        <div className="lg:col-span-6 space-y-4">
          <ExerciseMotionSvg exercise={exercise} />
          <MuscleBodyMapSvg
            mode="exercise"
            primaryMuscles={exercise.primaryMuscles}
            secondaryMuscles={exercise.secondaryMuscles}
          />
        </div>

        {/* Cột phải: Thông số bài tập, nhóm cơ chính/phụ & Mẹo kỹ thuật chi tiết */}
        <div className="lg:col-span-6 space-y-4">
          <section
            aria-label="Thông tin kỹ thuật bài tập"
            className="p-4 rounded-card bg-bg-elevated/55 border border-border-subtle space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle space-y-1">
                <div className="text-text-muted flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-accent-primary shrink-0" />
                  <span>Độ khó & Cơ học</span>
                </div>
                <div className="font-bold text-text-primary">
                  {DIFFICULTY_VI[exercise.difficulty]} •{' '}
                  {exercise.mechanic === 'compound' ? 'Đa khớp (Compound)' : 'Đơn khớp (Isolation)'}
                  {exercise.isUnilateral ? ' • Đơn bên' : ''}
                </div>
              </div>

              <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle space-y-1">
                <div className="text-text-muted flex items-center gap-1.5">
                  <Dumbbell className="w-3.5 h-3.5 text-status-success shrink-0" />
                  <span>Thiết bị yêu cầu</span>
                </div>
                <div className="font-semibold text-text-primary leading-snug">
                  {exercise.requiredEquipment.map((eq) => EQUIPMENT_LABELS_VI[eq]).join(', ')}
                </div>
              </div>
            </div>

            {/* Nhóm cơ chính & nhóm cơ phụ */}
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="inline-flex items-center gap-1 font-semibold text-text-secondary mr-1">
                  <Layers className="w-3.5 h-3.5 text-status-danger shrink-0" />
                  Nhóm cơ chính:
                </span>
                {exercise.primaryMuscles.map((muscleId) => (
                  <span
                    key={`modal-p-${muscleId}`}
                    className="px-2.5 py-0.5 rounded-full bg-status-danger/15 border border-status-danger/35 text-status-danger font-semibold text-[11px]"
                  >
                    {MUSCLE_METADATA[muscleId].nameVi}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-text-secondary mr-1">Nhóm cơ phụ:</span>
                {exercise.secondaryMuscles.length > 0 ? (
                  exercise.secondaryMuscles.map((muscleId) => (
                    <span
                      key={`modal-s-${muscleId}`}
                      className="px-2.5 py-0.5 rounded-full bg-status-warning/15 border border-status-warning/35 text-status-warning font-medium text-[11px]"
                    >
                      {MUSCLE_METADATA[muscleId].nameVi}
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-text-muted">Không có nhóm cơ phụ đáng kể</span>
                )}
              </div>
            </div>

            {exercise.contraindicatedRegions.length > 0 && (
              <div className="pt-2 border-t border-border-subtle/70 text-xs text-text-secondary flex items-start gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-status-warning shrink-0 mt-0.5" />
                <span>
                  <strong className="text-text-primary">Vùng khớp cần lưu ý:</strong>{' '}
                  {exercise.contraindicatedRegions
                    .map((region) => BODY_REGION_LABELS_VI[region])
                    .join(', ')}
                </span>
              </div>
            )}
          </section>

          {/* Cảnh báo an toàn cá nhân hóa nếu người dùng có khai báo chấn thương liên quan */}
          {safety && safety.status !== 'safe' && (
            <div
              className={`p-3 rounded-control border text-xs space-y-1.5 ${
                safety.status === 'contraindicated'
                  ? 'bg-status-danger/10 border-status-danger/45'
                  : 'bg-status-warning/10 border-status-warning/45'
              }`}
            >
              <div
                className={`font-bold flex items-center gap-1.5 ${
                  safety.status === 'contraindicated' ? 'text-status-danger' : 'text-status-warning'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {safety.status === 'contraindicated'
                    ? 'Chống chỉ định với hồ sơ chấn thương hiện tại'
                    : `Cần thận trọng • Khuyến nghị ${Math.round(safety.loadModifier * 100)}% tải`}
                </span>
              </div>
              <ul className="space-y-0.5 text-text-primary leading-relaxed">
                {safety.warningsVi.map((warning, idx) => (
                  <li key={idx}>• {warning}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Thẻ mẹo kỹ thuật nhanh phiên bản đầy đủ */}
          <QuickFormCuesCard exercise={exercise} variant="detailed" />
        </div>
      </div>
    </ModalDialog>
  );
};
