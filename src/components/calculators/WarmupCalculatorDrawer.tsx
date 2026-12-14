import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Disc,
  Dumbbell,
  Flame,
  Info,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { generateWarmupSets } from '@/domain/engines/warmupGeneratorEngine';
import {
  formatBilingualExerciseName,
  type EquipmentProfile,
  type Exercise,
  type WeightUnit,
} from '@/domain/schemas';
import { convertWeight, formatWeight, toKilograms } from '@/domain/utils/unitConversion';
import { KeyboardShortcutBadge } from '@/components/common/KeyboardShortcutBadge';
import { PlateMathVisualModal } from '@/components/visual/PlateMathVisualModal';

export interface WarmupPlateMathPayload {
  exercise: Exercise;
  targetWeightKg: number;
  barWeightKg: number;
}

export interface WarmupCalculatorDrawerProps {
  /** Trạng thái mở/đóng drawer */
  isOpen: boolean;
  /** Hàm đóng drawer */
  onClose: () => void;
  /** Bài tập đang tính khởi động */
  exercise: Exercise | null;
  /** Mức tạ làm việc ban đầu (kg) */
  initialWorkingWeightKg: number;
  /** Trọng lượng thanh đòn chuẩn của bài tập (kg) */
  initialBarWeightKg?: number;
  /** Hồ sơ thiết bị hiện tại để làm tròn tạ khởi động sát thực tế */
  equipmentProfile: EquipmentProfile;
  /** Đơn vị hiển thị mặc định ('kg' hoặc 'lb') */
  preferredUnit?: WeightUnit;
  /** Có phải bài được gợi ý "Nên khởi động" hay không */
  isRecommended?: boolean;
  /** Callback mở Máy tính lắp bánh tạ nhanh cho mức tạ đã chọn */
  onOpenPlateMath?: (payload: WarmupPlateMathPayload) => void;
}

function formatInputNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Ngăn kéo (Drawer) tính toán lộ trình khởi động tự động (Auto Warm-up Generator):
 * - Hiển thị bảng 2–3 hiệp khởi động (Hiệp, % tải, Mức tạ kg/lb, Số rep, Thời gian nghỉ).
 * - Cho phép chỉnh thử mức tạ làm việc và đổi đơn vị kg/lb theo thời gian thực.
 * - Tích hợp nút mở nhanh Máy tính lắp bánh tạ cho từng hiệp nếu là bài dùng thanh đòn.
 */
export const WarmupCalculatorDrawer: React.FC<WarmupCalculatorDrawerProps> = ({
  isOpen,
  onClose,
  exercise,
  initialWorkingWeightKg,
  initialBarWeightKg,
  equipmentProfile,
  preferredUnit = 'kg',
  isRecommended = false,
  onOpenPlateMath,
}) => {
  const [unit, setUnit] = useState<WeightUnit>(preferredUnit);
  const [weightInput, setWeightInput] = useState<string>('0');
  const [localPlateMathTargetKg, setLocalPlateMathTargetKg] = useState<number | null>(null);

  const resolvedBarWeightKg = useMemo(() => {
    if (typeof initialBarWeightKg === 'number' && Number.isFinite(initialBarWeightKg)) {
      return Math.max(0, initialBarWeightKg);
    }
    if (!exercise) return 0;
    if (exercise.barbellSpec?.usesBarbell && exercise.barbellSpec.standardBarWeightKg > 0) {
      return exercise.barbellSpec.standardBarWeightKg;
    }
    if (exercise.requiredEquipment.includes('barbell')) {
      return equipmentProfile.barbellWeightKg;
    }
    if (exercise.requiredEquipment.includes('ez_bar')) {
      return 10;
    }
    return 0;
  }, [initialBarWeightKg, exercise, equipmentProfile.barbellWeightKg]);

  const supportsPlateMath = Boolean(
    exercise &&
      (exercise.barbellSpec?.usesBarbell ||
        exercise.requiredEquipment.includes('barbell') ||
        exercise.requiredEquipment.includes('ez_bar'))
  );

  // Đồng bộ lại mức tạ ban đầu mỗi khi mở Drawer cho bài tập mới
  useEffect(() => {
    if (!isOpen) {
      setLocalPlateMathTargetKg(null);
      return;
    }
    const nextUnit: WeightUnit = preferredUnit === 'lb' ? 'lb' : 'kg';
    setUnit(nextUnit);

    const safeInitialKg =
      Number.isFinite(initialWorkingWeightKg) && initialWorkingWeightKg > 0
        ? initialWorkingWeightKg
        : 0;
    const displayVal =
      nextUnit === 'lb'
        ? convertWeight(safeInitialKg, 'kg', 'lb', 1)
        : safeInitialKg;
    setWeightInput(formatInputNumber(displayVal));
  }, [isOpen, initialWorkingWeightKg, preferredUnit, exercise?.id]);

  // Hỗ trợ đóng Drawer nhanh bằng phím Esc
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const parsedInputWeight = useMemo(() => {
    const normalized = weightInput.replace(',', '.').trim();
    if (!normalized) return 0;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [weightInput]);

  const workingWeightKg = useMemo(() => {
    if (parsedInputWeight <= 0) return 0;
    return unit === 'lb' ? toKilograms(parsedInputWeight, 'lb') : parsedInputWeight;
  }, [parsedInputWeight, unit]);

  const warmupPlan = useMemo(() => {
    const isCompound = exercise ? exercise.mechanic === 'compound' : true;
    return generateWarmupSets({
      workingWeightKg,
      barWeightKg: resolvedBarWeightKg,
      isCompound,
      exercise: exercise ?? undefined,
      equipmentProfile,
    });
  }, [exercise, workingWeightKg, resolvedBarWeightKg, equipmentProfile]);

  const handleSwitchUnit = (nextUnit: WeightUnit) => {
    if (nextUnit === unit) return;
    const converted =
      parsedInputWeight > 0 ? convertWeight(parsedInputWeight, unit, nextUnit, 1) : 0;
    setUnit(nextUnit);
    setWeightInput(formatInputNumber(converted));
  };

  const handleAdjustWeight = (delta: number) => {
    const next = Math.max(0, Math.round((parsedInputWeight + delta) * 100) / 100);
    setWeightInput(formatInputNumber(next));
  };

  const handleResetWeight = () => {
    const safeInitialKg =
      Number.isFinite(initialWorkingWeightKg) && initialWorkingWeightKg > 0
        ? initialWorkingWeightKg
        : 0;
    const displayVal =
      unit === 'lb' ? convertWeight(safeInitialKg, 'kg', 'lb', 1) : safeInitialKg;
    setWeightInput(formatInputNumber(displayVal));
  };

  const handleLaunchPlateMath = (targetWeightKg: number) => {
    if (!exercise || !supportsPlateMath) return;
    const safeTarget = targetWeightKg > 0 ? targetWeightKg : Math.max(resolvedBarWeightKg, 20);
    if (onOpenPlateMath) {
      onOpenPlateMath({
        exercise,
        targetWeightKg: safeTarget,
        barWeightKg: resolvedBarWeightKg > 0 ? resolvedBarWeightKg : equipmentProfile.barbellWeightKg,
      });
      return;
    }
    setLocalPlateMathTargetKg(safeTarget);
  };

  if (!isOpen || !exercise) {
    return null;
  }

  const quickStep = unit === 'lb' ? 5 : 2.5;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Tính toán khởi động cho ${exercise.nameVi}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside className="w-full max-w-2xl h-full flex flex-col bg-bg-surface border-l border-border-strong shadow-2xl overflow-hidden">
        {/* Đầu Drawer */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-border-subtle bg-bg-elevated/70">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-status-warning/15 text-status-warning text-[11px] font-bold">
                <Flame className="w-3.5 h-3.5" />
                Khởi động tự động
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                  exercise.mechanic === 'compound'
                    ? 'bg-accent-primary/15 text-accent-primary'
                    : 'bg-bg-muted text-text-secondary'
                }`}
              >
                {exercise.mechanic === 'compound' ? 'Đa khớp (Compound)' : 'Đơn khớp (Isolation)'}
              </span>
              {isRecommended && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-success/15 text-status-success text-[11px] font-bold">
                  <Sparkles className="w-3 h-3" />
                  Nên khởi động
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-bold text-text-primary leading-snug">
              Lộ trình khởi động — {formatBilingualExerciseName(exercise)}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <KeyboardShortcutBadge keys={['Esc']} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng bảng tính khởi động"
              className="p-2 rounded-control text-text-secondary hover:text-text-primary hover:bg-bg-muted transition-colors tap-target"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Nội dung cuộn được */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Khu vực chỉnh thử mức tạ làm việc */}
          <section className="p-4 rounded-card bg-bg-elevated/60 border border-border-subtle space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="warmup-working-weight-input"
                className="text-xs font-bold text-text-primary flex items-center gap-1.5"
              >
                <Dumbbell className="w-3.5 h-3.5 text-accent-primary" />
                <span>Chỉnh thử mức tạ làm việc ({unit})</span>
              </label>

              <div className="flex items-center gap-2">
                <div
                  className="inline-flex rounded-control bg-bg-surface border border-border-subtle p-0.5"
                  role="group"
                  aria-label="Chọn đơn vị hiển thị"
                >
                  <button
                    type="button"
                    onClick={() => handleSwitchUnit('kg')}
                    className={`px-2.5 py-1 rounded text-xs font-bold transition-colors ${
                      unit === 'kg'
                        ? 'bg-accent-primary text-white'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    kg
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchUnit('lb')}
                    className={`px-2.5 py-1 rounded text-xs font-bold transition-colors ${
                      unit === 'lb'
                        ? 'bg-accent-primary text-white'
                        : 'text-text-secondary hover:text-text-primary'
                    }`}
                  >
                    lb
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleResetWeight}
                  title="Khôi phục mức tạ gợi ý của giáo án"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-bg-surface hover:bg-bg-muted border border-border-subtle text-[11px] font-semibold text-text-secondary hover:text-text-primary"
                >
                  <RotateCcw className="w-3 h-3" />
                  Mặc định
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAdjustWeight(-quickStep)}
                aria-label={`Giảm ${quickStep} ${unit}`}
                className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-control bg-bg-surface hover:bg-bg-muted border border-border-subtle text-xs font-bold text-text-primary tap-target shrink-0"
              >
                <Minus className="w-3.5 h-3.5" />
                {quickStep}
              </button>
              <input
                id="warmup-working-weight-input"
                type="number"
                step="0.5"
                min="0"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                aria-label={`Mức tạ làm việc (${unit})`}
                className="w-full px-3.5 py-2.5 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-lg font-bold font-mono tabular-nums text-center text-text-primary tap-target"
              />
              <button
                type="button"
                onClick={() => handleAdjustWeight(quickStep)}
                aria-label={`Tăng ${quickStep} ${unit}`}
                className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-control bg-bg-surface hover:bg-bg-muted border border-border-subtle text-xs font-bold text-text-primary tap-target shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                {quickStep}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-secondary">
              <span>
                Đang tính theo:{' '}
                <strong className="font-mono text-text-primary">
                  {formatWeight(workingWeightKg, 'kg')}
                </strong>{' '}
                (
                <span className="font-mono">
                  {formatWeight(convertWeight(workingWeightKg, 'kg', 'lb', 1), 'lb')}
                </span>
                )
              </span>
              {resolvedBarWeightKg > 0 && (
                <span>
                  Thanh đòn chuẩn:{' '}
                  <strong className="font-mono text-text-primary">
                    {unit === 'lb'
                      ? formatWeight(convertWeight(resolvedBarWeightKg, 'kg', 'lb', 1), 'lb')
                      : formatWeight(resolvedBarWeightKg, 'kg')}
                  </strong>
                </span>
              )}
            </div>
          </section>

          {/* Tóm tắt chiến lược khởi động */}
          <section className="p-3.5 rounded-control bg-status-info/10 border border-status-info/40 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-status-info flex items-center gap-1.5">
                <Info className="w-4 h-4 shrink-0" />
                <span>
                  {warmupPlan.sets.length > 0
                    ? `Đề xuất ${warmupPlan.sets.length} hiệp khởi động`
                    : 'Hướng dẫn khởi động không tạ'}
                </span>
              </div>
              {warmupPlan.totalEstimatedMinutes > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-bg-surface border border-border-subtle text-[11px] font-mono text-text-primary">
                  <Clock className="w-3 h-3 text-status-warning" />~
                  {warmupPlan.totalEstimatedMinutes} phút
                </span>
              )}
            </div>
            <p className="text-text-primary leading-relaxed">{warmupPlan.noteVi}</p>
          </section>

          {/* Bảng chi tiết từng hiệp khởi động */}
          {warmupPlan.sets.length > 0 ? (
            <section className="space-y-3">
              <div className="overflow-x-auto rounded-card border border-border-subtle">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-bg-elevated/80 border-b border-border-subtle text-text-secondary">
                      <th className="py-2.5 px-3 font-semibold">Hiệp</th>
                      <th className="py-2.5 px-3 font-semibold">% tải</th>
                      <th className="py-2.5 px-3 font-semibold">Mức tạ ({unit})</th>
                      <th className="py-2.5 px-3 font-semibold">Số rep</th>
                      <th className="py-2.5 px-3 font-semibold">Nghỉ</th>
                      {supportsPlateMath && (
                        <th className="py-2.5 px-3 font-semibold text-right">Bánh tạ</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-subtle bg-bg-surface">
                    {warmupPlan.sets.map((set) => {
                      const primaryWeight =
                        unit === 'lb'
                          ? convertWeight(set.weightKg, 'kg', 'lb', 1)
                          : set.weightKg;
                      const secondaryWeightText =
                        unit === 'lb'
                          ? formatWeight(set.weightKg, 'kg')
                          : formatWeight(convertWeight(set.weightKg, 'kg', 'lb', 1), 'lb');

                      return (
                        <tr key={set.setNumber} className="hover:bg-bg-elevated/40">
                          <td className="py-3 px-3 font-bold text-text-primary whitespace-nowrap">
                            <div>Hiệp {set.setNumber}</div>
                            {set.isBarOnly && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-bg-muted text-[10px] font-medium text-text-secondary">
                                Thanh đòn không
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums font-bold text-accent-primary whitespace-nowrap">
                            {set.percentOfWorking}%
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-bold font-mono tabular-nums text-status-success text-sm">
                              {formatWeight(primaryWeight, unit)}
                            </div>
                            <div className="text-[10px] font-mono text-text-muted">
                              ≈ {secondaryWeightText}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums font-semibold text-text-primary whitespace-nowrap">
                            {set.repsDisplayVi}
                          </td>
                          <td className="py-3 px-3 font-mono tabular-nums text-text-secondary whitespace-nowrap">
                            {set.restSeconds}s
                          </td>
                          {supportsPlateMath && (
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleLaunchPlateMath(set.weightKg)}
                                aria-label={`Xem lắp bánh tạ hiệp khởi động ${set.setNumber}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-control bg-bg-elevated hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-[11px] font-semibold text-text-primary transition-colors"
                              >
                                <Disc className="w-3.5 h-3.5 text-status-success" />
                                <span>Lắp tạ</span>
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Lưu ý kỹ thuật cho từng hiệp */}
              <div className="p-3.5 rounded-card bg-bg-elevated/40 border border-border-subtle space-y-2">
                <div className="text-xs font-bold text-text-primary">
                  Ghi chú thực hiện từng hiệp
                </div>
                <ul className="space-y-1.5 text-xs text-text-secondary">
                  {warmupPlan.sets.map((set) => (
                    <li key={set.setNumber} className="leading-relaxed">
                      <strong className="text-text-primary">Hiệp {set.setNumber}:</strong>{' '}
                      {set.noteVi}
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          ) : (
            <div className="p-5 rounded-card bg-bg-elevated/40 border border-border-subtle text-center space-y-2">
              <p className="text-sm font-semibold text-text-primary">
                Không cần xếp bánh tạ khởi động
              </p>
              <p className="text-xs text-text-secondary leading-relaxed">
                Hãy xoay khớp mục tiêu 3–5 phút và thực hiện động tác không tạ có kiểm soát trước khi
                vào hiệp chính thức.
              </p>
            </div>
          )}

          {/* Nút xem nhanh lắp bánh tạ cho mức tạ làm việc chính (nếu là bài tạ đòn) */}
          {supportsPlateMath && workingWeightKg > 0 && (
            <div className="p-3.5 rounded-card bg-bg-elevated/60 border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-text-secondary">
                <span className="font-semibold text-text-primary">Chuyển sang hiệp chính?</span>{' '}
                Xem nhanh cách lắp bánh tạ cho mức{' '}
                <strong className="font-mono text-text-primary">
                  {unit === 'lb'
                    ? formatWeight(convertWeight(workingWeightKg, 'kg', 'lb', 1), 'lb')
                    : formatWeight(workingWeightKg, 'kg')}
                </strong>
                .
              </div>
              <button
                type="button"
                onClick={() => handleLaunchPlateMath(workingWeightKg)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs font-bold transition-colors shrink-0 tap-target"
              >
                <Disc className="w-3.5 h-3.5" />
                <span>Xem lắp bánh tạ mức chính</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {!onOpenPlateMath && supportsPlateMath && (
        <PlateMathVisualModal
          isOpen={localPlateMathTargetKg !== null}
          onClose={() => setLocalPlateMathTargetKg(null)}
          initialTargetWeightKg={localPlateMathTargetKg ?? workingWeightKg}
          initialBarWeightKg={
            resolvedBarWeightKg > 0 ? resolvedBarWeightKg : equipmentProfile.barbellWeightKg
          }
          exerciseNameVi={formatBilingualExerciseName(exercise)}
          preferredUnit={unit}
          availablePlatesKg={equipmentProfile.availablePlatesKg}
          availablePlatesLb={equipmentProfile.availablePlatesLb}
        />
      )}
    </div>
  );
};
