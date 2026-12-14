import React, { useMemo, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Clock,
  Info,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { ALL_MUSCLE_IDS } from '@/data/constants/muscleMetadata';
import { EXERCISE_BY_ID } from '@/data/exercises';
import {
  buildHeatmapMuscleColors,
  computeRecoveryState,
  explainTodayRecommendationVi,
  type MuscleRecoveryDetail,
} from '@/domain/engines/recoveryHeatmapEngine';
import type {
  MuscleGroupId,
  MuscleReadinessStatus,
  WorkoutSessionLog,
} from '@/domain/schemas';
import { formatDateTimeVi } from '@/domain/utils/dateUtils';
import { MuscleBodyMapSvg } from '@/components/visual/MuscleBodyMapSvg';

export interface MuscleRecoveryViewProps {
  workoutLogs: readonly WorkoutSessionLog[];
  todayTargetMuscles?: readonly MuscleGroupId[];
  manualOverrides?: Partial<Record<MuscleGroupId, number>>;
  onChangeManualOverride?: (muscleId: MuscleGroupId, deltaPercent: number | null) => void;
  onResetAllOverrides?: () => void;
}

const STATUS_STYLE_MAP: Record<
  MuscleReadinessStatus,
  { labelVi: string; badgeClass: string; barStyle: React.CSSProperties }
> = {
  fatigued: {
    labelVi: 'Cần nghỉ',
    badgeClass: 'bg-recovery-red-bg text-recovery-red-text border border-recovery-red-svg/40',
    barStyle: { backgroundColor: 'var(--recovery-red-svg)' },
  },
  recovering: {
    labelVi: 'Đang phục hồi',
    badgeClass:
      'bg-recovery-yellow-bg text-recovery-yellow-text border border-recovery-yellow-svg/40',
    barStyle: { backgroundColor: 'var(--recovery-yellow-svg)' },
  },
  ready: {
    labelVi: 'Sẵn sàng tập',
    badgeClass:
      'bg-recovery-green-bg text-recovery-green-text border border-recovery-green-svg/40',
    barStyle: { backgroundColor: 'var(--recovery-green-svg)' },
  },
};

/**
 * Bản đồ nhiệt phục hồi cơ bắp (Muscle Recovery Heatmap - Tính năng #16):
 * - Mô hình SVG 2 mặt Trước/Sau tô màu Đỏ (0–33%), Vàng (34–74%), Xanh (75–100%).
 * - Giải thích trực quan lý do gợi ý buổi tập hôm nay.
 * - Cho phép hiệu chỉnh tay mức độ mỏi/phục hồi từng nhóm cơ.
 */
export const MuscleRecoveryView: React.FC<MuscleRecoveryViewProps> = ({
  workoutLogs,
  todayTargetMuscles = [],
  manualOverrides = {},
  onChangeManualOverride,
  onResetAllOverrides,
}) => {
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroupId>('chest');

  const heatmap = useMemo(
    () =>
      computeRecoveryState(
        workoutLogs,
        EXERCISE_BY_ID,
        new Date().toISOString(),
        manualOverrides
      ),
    [workoutLogs, manualOverrides]
  );

  const muscleColors = useMemo(() => buildHeatmapMuscleColors(heatmap), [heatmap]);

  const recommendationExplanationVi = useMemo(
    () => explainTodayRecommendationVi(heatmap, todayTargetMuscles),
    [heatmap, todayTargetMuscles]
  );

  const selectedDetail: MuscleRecoveryDetail = heatmap.entries[selectedMuscle];
  const selectedStyle = STATUS_STYLE_MAP[selectedDetail.status];
  const hasAnyOverride = Object.keys(manualOverrides).length > 0;

  return (
    <section
      aria-label="Bản đồ nhiệt phục hồi cơ bắp"
      className="bg-bg-surface border border-border-subtle rounded-card p-5 space-y-5 shadow-card"
    >
      {/* Tiêu đề & Chỉ số tổng quan */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-4">
        <div>
          <h2 className="text-lg font-bold text-text-primary flex items-center gap-2">
            <Activity className="w-5 h-5 text-accent-primary" />
            Bản đồ nhiệt phục hồi cơ bắp (14 nhóm cơ)
          </h2>
          <p className="text-xs text-text-secondary mt-1">
            Tính toán tự động từ lịch sử tập luyện gần đây theo thời gian hồi phục sinh lý của từng nhóm cơ.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-1.5 rounded-control bg-bg-elevated border border-border-subtle text-xs">
            <span className="text-text-secondary">Phục hồi toàn thân: </span>
            <span className="font-bold font-mono tabular-nums text-text-primary">
              {heatmap.overallReadinessPercent}%
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-recovery-green-bg text-recovery-green-text">
            Xanh: {heatmap.readyMuscles.length}
          </span>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-recovery-yellow-bg text-recovery-yellow-text">
            Vàng: {heatmap.recoveringMuscles.length}
          </span>
          <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-recovery-red-bg text-recovery-red-text">
            Đỏ: {heatmap.fatiguedMuscles.length}
          </span>
          {hasAnyOverride && onResetAllOverrides && (
            <button
              type="button"
              onClick={onResetAllOverrides}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control text-xs font-medium bg-bg-elevated hover:bg-bg-muted text-text-secondary border border-border-subtle transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Đặt lại tự động
            </button>
          )}
        </div>
      </div>

      {/* Hộp giải thích gợi ý buổi tập hôm nay */}
      <div className="p-3.5 rounded-card bg-accent-subtle-bg/50 border border-accent-primary/30 flex items-start gap-3">
        <Sparkles className="w-4 h-4 text-accent-primary shrink-0 mt-0.5" />
        <div className="text-xs text-text-primary leading-relaxed">
          <span className="font-bold">Lý do gợi ý buổi tập hôm nay: </span>
          {recommendationExplanationVi}
        </div>
      </div>

      {/* Nội dung 2 cột: SVG Bản đồ cơ + Chi tiết & Danh sách 14 nhóm cơ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Cột trái: Mô hình SVG 2 mặt */}
        <div className="lg:col-span-5 bg-bg-elevated/40 border border-border-subtle rounded-card p-4 space-y-3">
          <MuscleBodyMapSvg
            mode="heatmap"
            muscleColors={muscleColors}
            selectedMuscle={selectedMuscle}
            onSelectMuscle={setSelectedMuscle}
            showLegend={false}
          />

          {/* Chú thích 3 dải màu Đỏ / Vàng / Xanh */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2 border-t border-border-subtle text-xs">
            <span className="inline-flex items-center gap-1.5 text-recovery-red-text font-medium">
              <span
                className="w-3 h-3 rounded-sm inline-block"
                style={{ backgroundColor: 'var(--recovery-red-svg)' }}
              />
              Đỏ (0–33%): Cần nghỉ
            </span>
            <span className="inline-flex items-center gap-1.5 text-recovery-yellow-text font-medium">
              <span
                className="w-3 h-3 rounded-sm inline-block"
                style={{ backgroundColor: 'var(--recovery-yellow-svg)' }}
              />
              Vàng (34–74%): Đang hồi phục
            </span>
            <span className="inline-flex items-center gap-1.5 text-recovery-green-text font-medium">
              <span
                className="w-3 h-3 rounded-sm inline-block"
                style={{ backgroundColor: 'var(--recovery-green-svg)' }}
              />
              Xanh (75–100%): Sẵn sàng
            </span>
          </div>
        </div>

        {/* Cột phải: Chi tiết nhóm cơ đang chọn + Bảng 14 nhóm cơ */}
        <div className="lg:col-span-7 space-y-4">
          {/* Thẻ chi tiết nhóm cơ đang chọn */}
          <div className="p-4 rounded-card bg-bg-elevated/60 border border-border-strong space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] uppercase tracking-wide text-text-muted font-semibold">
                  Chi tiết nhóm cơ đang chọn
                </p>
                <h3 className="text-base font-bold text-text-primary mt-0.5">
                  {selectedDetail.nameVi}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-extrabold font-mono tabular-nums text-text-primary">
                  {selectedDetail.readinessPercent}%
                </span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${selectedStyle.badgeClass}`}>
                  {selectedStyle.labelVi}
                </span>
              </div>
            </div>

            {/* Thanh tiến trình phục hồi */}
            <div className="w-full h-2.5 rounded-full bg-bg-surface overflow-hidden border border-border-subtle">
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${selectedDetail.readinessPercent}%`,
                  ...selectedStyle.barStyle,
                }}
              />
            </div>

            <p className="text-xs text-text-secondary flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 text-accent-primary shrink-0 mt-0.5" />
              <span>{selectedDetail.reasonVi}</span>
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs pt-1">
              <div className="p-2 rounded bg-bg-surface border border-border-subtle">
                <span className="text-text-muted block">Tập gần nhất</span>
                <span className="font-medium text-text-primary">
                  {selectedDetail.lastTrainedAt
                    ? formatDateTimeVi(selectedDetail.lastTrainedAt)
                    : 'Chưa có dữ liệu'}
                </span>
              </div>
              <div className="p-2 rounded bg-bg-surface border border-border-subtle">
                <span className="text-text-muted block">Chu kỳ hồi phục chuẩn</span>
                <span className="font-medium font-mono tabular-nums text-text-primary">
                  {selectedDetail.standardRecoveryHours} giờ
                </span>
              </div>
              <div className="p-2 rounded bg-bg-surface border border-border-subtle">
                <span className="text-text-muted block">Còn lại để sẵn sàng</span>
                <span className="font-medium font-mono tabular-nums text-text-primary flex items-center gap-1">
                  <Clock className="w-3 h-3 text-text-muted" />
                  {selectedDetail.hoursRemaining > 0
                    ? `${selectedDetail.hoursRemaining} giờ`
                    : 'Đã sẵn sàng'}
                </span>
              </div>
            </div>

            {/* Nút hiệu chỉnh tay */}
            {onChangeManualOverride && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-subtle">
                <span className="text-xs text-text-muted mr-1">Hiệu chỉnh cảm nhận thực tế:</span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeManualOverride(
                      selectedDetail.muscleId,
                      Math.max(-80, selectedDetail.manualDeltaPercent - 25)
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control text-xs font-medium bg-recovery-red-bg text-recovery-red-text hover:opacity-90 transition-opacity"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Đánh dấu còn mỏi (-25%)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeManualOverride(
                      selectedDetail.muscleId,
                      Math.min(80, selectedDetail.manualDeltaPercent + 25)
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control text-xs font-medium bg-recovery-green-bg text-recovery-green-text hover:opacity-90 transition-opacity"
                >
                  <BatteryCharging className="w-3.5 h-3.5" />
                  Đánh dấu đã khỏe (+25%)
                </button>
                {selectedDetail.manualDeltaPercent !== 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeManualOverride(selectedDetail.muscleId, null)}
                    className="px-2 py-1 rounded-control text-xs text-text-secondary hover:text-text-primary underline"
                  >
                    Bỏ hiệu chỉnh tay
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Danh sách tóm tắt 14 nhóm cơ */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ALL_MUSCLE_IDS.map((muscleId) => {
              const item = heatmap.entries[muscleId];
              const style = STATUS_STYLE_MAP[item.status];
              const isSelected = muscleId === selectedMuscle;
              const isTodayTarget = todayTargetMuscles.includes(muscleId);

              return (
                <button
                  key={muscleId}
                  type="button"
                  onClick={() => setSelectedMuscle(muscleId)}
                  className={`p-2.5 rounded-control border text-left transition-colors ${
                    isSelected
                      ? 'bg-bg-elevated border-accent-primary'
                      : 'bg-bg-surface border-border-subtle hover:bg-bg-elevated/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-text-primary truncate">
                      {item.nameVi}
                      {isTodayTarget && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-accent-subtle-bg text-accent-subtle-text">
                          Hôm nay
                        </span>
                      )}
                    </span>
                    <span className="font-mono font-bold tabular-nums text-text-primary">
                      {item.readinessPercent}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-bg-elevated mt-1.5 overflow-hidden">
                    <div
                      className="h-full"
                      style={{
                        width: `${item.readinessPercent}%`,
                        ...style.barStyle,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
