import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Brain,
  CheckCircle2,
  Flame,
  Moon,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { EXERCISE_BY_ID, getExerciseById } from '@/data/exercises';
import { adjustSessionForReadiness } from '@/domain/engines/readinessAdjusterEngine';
import { isBodyweightOnlyExercise } from '@/domain/engines/equipmentFilterEngine';
import {
  DEFAULT_READINESS_INPUT,
  formatBilingualExerciseName,
  type EquipmentProfile,
  type PlannedExercise,
  type ReadinessInput,
  type ReadinessStatus,
  type TodayReadinessState,
  type UserProfile,
  type WorkoutDayPlan,
} from '@/domain/schemas';
import { convertWeight, formatWeight } from '@/domain/utils/unitConversion';
import { ModalDialog } from '@/components/common/ModalDialog';
import { ProgressBar } from '@/components/common/ProgressBar';

interface ReadinessCheckModalProps {
  isOpen: boolean;
  onClose: () => void;
  todayDay: WorkoutDayPlan | null;
  userProfile: UserProfile;
  equipmentProfile: EquipmentProfile;
  currentReadiness: TodayReadinessState | null;
  onApplyForToday: (
    input: ReadinessInput,
    readinessScore: number,
    status: ReadinessStatus
  ) => void;
  onRestoreOriginal: () => void;
}

interface MetricControlConfig {
  key: 'sleepQuality' | 'energyLevel' | 'sorenessLevel' | 'stressLevel';
  labelVi: string;
  descriptionVi: string;
  lowLabelVi: string;
  highLabelVi: string;
  invertedScale?: boolean;
  icon: React.ReactNode;
  scaleLabelsVi: readonly [string, string, string, string, string];
}

const METRIC_CONTROLS: readonly MetricControlConfig[] = [
  {
    key: 'sleepQuality',
    labelVi: 'Chất lượng giấc ngủ',
    descriptionVi: 'Đánh giá độ sâu và sự tỉnh táo sau khi thức dậy sáng nay.',
    lowLabelVi: '1 — Rất kém',
    highLabelVi: '5 — Rất sâu',
    icon: <Moon className="w-4 h-4 text-status-info" />,
    scaleLabelsVi: ['Rất kém', 'Chập chờn', 'Trung bình', 'Khá ngon', 'Rất sâu'],
  },
  {
    key: 'energyLevel',
    labelVi: 'Mức năng lượng hiện tại',
    descriptionVi: 'Cảm giác sung sức, sẵn sàng vận động trước buổi tập.',
    lowLabelVi: '1 — Uể oải',
    highLabelVi: '5 — Tràn đầy',
    icon: <BatteryCharging className="w-4 h-4 text-status-success" />,
    scaleLabelsVi: ['Kiệt sức', 'Uể oải', 'Bình thường', 'Khá sung', 'Tràn đầy'],
  },
  {
    key: 'sorenessLevel',
    labelVi: 'Mức độ đau nhức cơ (DOMS)',
    descriptionVi: 'Cảm giác căng tức, ê ẩm cơ bắp từ các buổi tập trước.',
    lowLabelVi: '1 — Không đau',
    highLabelVi: '5 — Đau nhiều',
    invertedScale: true,
    icon: <Activity className="w-4 h-4 text-status-warning" />,
    scaleLabelsVi: ['Không đau', 'Hơi mỏi nhẹ', 'Ê ẩm vừa', 'Đau khá rõ', 'Đau dữ dội'],
  },
  {
    key: 'stressLevel',
    labelVi: 'Căng thẳng / Stress',
    descriptionVi: 'Áp lực công việc, học tập hoặc mệt mỏi hệ thần kinh.',
    lowLabelVi: '1 — Thư thái',
    highLabelVi: '5 — Rất căng thẳng',
    invertedScale: true,
    icon: <Brain className="w-4 h-4 text-accent-primary" />,
    scaleLabelsVi: ['Thư thái', 'Nhẹ nhàng', 'Bình thường', 'Khá căng', 'Rất stress'],
  },
];

function formatExerciseWeightDisplay(
  weightKg: number | undefined,
  exerciseId: string,
  unit: UserProfile['preferredUnit']
): string {
  const exercise = getExerciseById(exerciseId);
  const isBwOnly = exercise ? isBodyweightOnlyExercise(exercise) : false;
  if (typeof weightKg !== 'number' || weightKg <= 0) {
    return isBwOnly ? 'Trọng lượng cơ thể' : '0 ' + unit;
  }
  const converted = unit === 'kg' ? weightKg : convertWeight(weightKg, 'kg', 'lb', 1);
  return formatWeight(converted, unit);
}

/**
 * Hộp thoại kiểm tra mức độ sẵn sàng & điều chỉnh tải buổi tập hôm nay (Readiness & Fatigue Adjuster).
 */
export const ReadinessCheckModal: React.FC<ReadinessCheckModalProps> = ({
  isOpen,
  onClose,
  todayDay,
  userProfile,
  equipmentProfile,
  currentReadiness,
  onApplyForToday,
  onRestoreOriginal,
}) => {
  const [input, setInput] = useState<ReadinessInput>(() =>
    currentReadiness ? { ...currentReadiness.input } : { ...DEFAULT_READINESS_INPUT }
  );

  useEffect(() => {
    if (isOpen) {
      setInput(
        currentReadiness ? { ...currentReadiness.input } : { ...DEFAULT_READINESS_INPUT }
      );
    }
  }, [isOpen, currentReadiness]);

  const exercises = useMemo<readonly PlannedExercise[]>(
    () => todayDay?.exercises ?? [],
    [todayDay]
  );

  const previewResult = useMemo(
    () =>
      adjustSessionForReadiness(exercises, input, EXERCISE_BY_ID, equipmentProfile, {
        boostPeakRpe: true,
      }),
    [exercises, input, equipmentProfile]
  );

  const badgeClasses =
    previewResult.visualColor === 'green'
      ? 'bg-status-success/15 text-status-success border-status-success/40'
      : previewResult.visualColor === 'yellow'
        ? 'bg-status-warning/15 text-status-warning border-status-warning/40'
        : 'bg-status-danger/15 text-status-danger border-status-danger/40';

  const progressTone =
    previewResult.visualColor === 'green'
      ? 'success'
      : previewResult.visualColor === 'yellow'
        ? 'warning'
        : 'danger';

  const statusColorLabelVi =
    previewResult.visualColor === 'green'
      ? 'Xanh — Sẵn sàng tốt'
      : previewResult.visualColor === 'yellow'
        ? 'Vàng — Cần giảm nhẹ tải'
        : 'Đỏ — Nên tập phục hồi nhẹ';

  const handleUpdateMetric = (
    key: MetricControlConfig['key'],
    value: number
  ) => {
    setInput((prev) => ({
      ...prev,
      [key]: Math.min(5, Math.max(1, Math.round(value))),
    }));
  };

  const handleApply = () => {
    onApplyForToday(input, previewResult.readinessScore, previewResult.status);
    onClose();
  };

  const handleRestore = () => {
    if (currentReadiness) {
      onRestoreOriginal();
    } else {
      setInput({ ...DEFAULT_READINESS_INPUT });
    }
    onClose();
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      titleVi="Kiểm tra mức độ sẵn sàng đầu ngày"
      subtitleVi={
        todayDay
          ? `Tự động điều chỉnh buổi "${todayDay.dayLabelVi}" hôm nay — Không làm thay đổi giáo án gốc.`
          : 'Đánh giá nhanh thể trạng đầu ngày để điều chỉnh khối lượng & mức tạ phù hợp.'
      }
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-5">
        {/* Khu vực 1: 4 chỉ số đánh giá nhanh + giờ ngủ tùy chọn */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {METRIC_CONTROLS.map((metric) => {
            const currentValue = input[metric.key];
            const scaleText = metric.scaleLabelsVi[currentValue - 1] ?? '';
            return (
              <div
                key={metric.key}
                className="p-3.5 rounded-control bg-bg-elevated/70 border border-border-subtle space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-xs sm:text-sm font-bold text-text-primary flex items-center gap-1.5">
                      {metric.icon}
                      <span>{metric.labelVi}</span>
                    </div>
                    <p className="text-[11px] text-text-secondary leading-snug">
                      {metric.descriptionVi}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-bg-surface border border-border-subtle text-xs font-mono font-bold text-accent-primary shrink-0">
                    {currentValue}/5 • {scaleText}
                  </span>
                </div>

                {/* Nút chọn nhanh 1–5 */}
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((num) => {
                    const isSelected = currentValue === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => handleUpdateMetric(metric.key, num)}
                        className={`py-1.5 rounded-control text-xs font-bold font-mono border transition-colors ${
                          isSelected
                            ? 'bg-accent-primary border-accent-primary text-white'
                            : 'bg-bg-surface border-border-subtle text-text-secondary hover:bg-bg-muted'
                        }`}
                      >
                        {num}
                      </button>
                    );
                  })}
                </div>

                {/* Thanh trượt trực quan */}
                <div className="space-y-1">
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={currentValue}
                    onChange={(e) => handleUpdateMetric(metric.key, Number(e.target.value))}
                    aria-label={metric.labelVi}
                    className="w-full accent-accent-primary cursor-pointer"
                  />
                  <div className="flex items-center justify-between text-[10px] text-text-muted">
                    <span>{metric.lowLabelVi}</span>
                    <span>{metric.highLabelVi}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Giờ ngủ đêm qua (tùy chọn bổ trợ) */}
        <div className="p-3.5 rounded-control bg-bg-elevated/50 border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-text-primary">
              Thời lượng ngủ đêm qua (giờ)
            </div>
            <div className="text-[11px] text-text-secondary">
              Ngủ dưới 6 giờ sẽ tự động trừ điểm cảnh báo mệt mỏi thần kinh.
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <input
              type="range"
              min={3}
              max={11}
              step={0.5}
              value={input.sleepHours ?? 7.5}
              onChange={(e) =>
                setInput((prev) => ({ ...prev, sleepHours: Number(e.target.value) }))
              }
              aria-label="Thời lượng ngủ đêm qua tính bằng giờ"
              className="w-36 accent-accent-primary cursor-pointer"
            />
            <span className="px-2.5 py-1 rounded-control bg-bg-surface border border-border-subtle text-xs font-mono font-bold tabular-nums text-text-primary min-w-[68px] text-center">
              {(input.sleepHours ?? 7.5).toFixed(1)} giờ
            </span>
          </div>
        </div>

        {/* Khu vực 2: Kết quả Điểm sẵn sàng & Khuyến nghị */}
        <div className="p-4 rounded-card bg-bg-elevated border border-border-subtle space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="text-3xl font-extrabold font-mono tabular-nums text-text-primary">
                {previewResult.readinessScore}%
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-bold ${badgeClasses}`}
                  >
                    {previewResult.visualColor === 'red' ? (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    ) : previewResult.visualColor === 'yellow' ? (
                      <Flame className="w-3.5 h-3.5" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    {previewResult.statusLabelVi}
                  </span>
                  <span className="text-[11px] text-text-muted font-medium">
                    ({statusColorLabelVi})
                  </span>
                </div>
                <p className="text-xs text-text-secondary">{previewResult.summaryNoteVi}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs font-mono shrink-0">
              <span className="px-2.5 py-1 rounded bg-bg-surface border border-border-subtle text-text-secondary">
                Tổng hiệp: {previewResult.originalTotalSets} →{' '}
                <strong className="text-text-primary">{previewResult.adjustedTotalSets}</strong>
              </span>
              <span className="px-2.5 py-1 rounded bg-bg-surface border border-border-subtle text-text-secondary">
                Hệ số tạ:{' '}
                <strong className="text-text-primary">
                  {Math.round(previewResult.loadMultiplier * 100)}%
                </strong>
              </span>
            </div>
          </div>

          <ProgressBar
            value={previewResult.readinessScore}
            showPercentage={false}
            tone={progressTone}
            size="md"
          />

          {previewResult.recommendationsVi.length > 0 && (
            <ul className="space-y-1 text-xs text-text-secondary pt-1">
              {previewResult.recommendationsVi.map((tip, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-accent-primary shrink-0 mt-0.5" />
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Khu vực 3: Bảng so sánh Trước vs Sau điều chỉnh */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
              Bảng so sánh Trước vs Sau điều chỉnh ({exercises.length} bài tập hôm nay)
            </h3>
            <span className="text-[11px] text-text-muted">
              Làm tròn theo bộ thiết bị: {equipmentProfile.nameVi}
            </span>
          </div>

          {exercises.length === 0 ? (
            <div className="p-4 rounded-control bg-bg-elevated/50 border border-border-subtle text-xs text-text-secondary text-center">
              Buổi tập hôm nay hiện chưa có bài tập nào để xem trước bảng điều chỉnh.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-control border border-border-subtle">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-bg-elevated text-text-secondary border-b border-border-subtle">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Bài tập</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Số hiệp (Trước → Sau)</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Mức tạ (Trước → Sau)</th>
                    <th className="py-2.5 px-3 font-semibold text-center">RPE (Trước → Sau)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle bg-bg-surface">
                  {exercises.map((before, idx) => {
                    const after = previewResult.adjustedExercises[idx] ?? before;
                    const exercise = getExerciseById(before.exerciseId);
                    const beforeWeightText = formatExerciseWeightDisplay(
                      before.recommendedWeightKg,
                      before.exerciseId,
                      userProfile.preferredUnit
                    );
                    const afterWeightText = formatExerciseWeightDisplay(
                      after.recommendedWeightKg,
                      after.exerciseId,
                      userProfile.preferredUnit
                    );
                    const setsChanged = before.targetSets !== after.targetSets;
                    const weightChanged =
                      before.recommendedWeightKg !== after.recommendedWeightKg;
                    const rpeChanged = before.targetRpe !== after.targetRpe;

                    return (
                      <tr key={before.id} className="hover:bg-bg-elevated/40">
                        <td className="py-2.5 px-3 font-medium text-text-primary">
                          #{before.order}{' '}
                          {exercise ? formatBilingualExerciseName(exercise) : before.exerciseId}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                          <span className="text-text-muted">{before.targetSets}</span>
                          <span className="mx-1.5 text-text-muted">→</span>
                          <span
                            className={
                              setsChanged
                                ? 'font-bold text-status-warning'
                                : 'font-semibold text-text-primary'
                            }
                          >
                            {after.targetSets}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                          <span className="text-text-muted">{beforeWeightText}</span>
                          <span className="mx-1.5 text-text-muted">→</span>
                          <span
                            className={
                              weightChanged
                                ? 'font-bold text-status-warning'
                                : 'font-semibold text-status-success'
                            }
                          >
                            {afterWeightText}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums">
                          <span className="text-text-muted">
                            {before.targetRpe ?? '—'}
                          </span>
                          <span className="mx-1.5 text-text-muted">→</span>
                          <span
                            className={
                              rpeChanged
                                ? 'font-bold text-accent-primary'
                                : 'font-semibold text-text-primary'
                            }
                          >
                            {after.targetRpe ?? '—'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Thanh hành động */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-border-subtle">
          <button
            type="button"
            onClick={handleRestore}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs sm:text-sm font-semibold text-text-primary tap-target"
          >
            <RotateCcw className="w-4 h-4 text-text-secondary" />
            Khôi phục giáo án gốc
          </button>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs sm:text-sm font-medium text-text-secondary tap-target"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={!todayDay}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover disabled:opacity-50 text-white text-xs sm:text-sm font-bold tap-target"
            >
              <CheckCircle2 className="w-4 h-4" />
              Áp dụng cho buổi tập hôm nay
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};
