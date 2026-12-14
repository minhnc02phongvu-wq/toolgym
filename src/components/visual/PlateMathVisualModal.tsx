import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Disc,
  Info,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  DEFAULT_PLATE_WEIGHTS_KG,
  DEFAULT_PLATE_WEIGHTS_LB,
  STANDARD_BARBELLS,
  STANDARD_PLATES_KG,
  STANDARD_PLATES_LB,
} from '@/data/constants/plateConfigs';
import {
  calculatePlateDistribution,
  type LoadedPlateItem,
} from '@/domain/engines/plateMathEngine';
import type { WeightUnit } from '@/domain/schemas';
import { convertWeight } from '@/domain/utils/unitConversion';
import { ModalDialog } from '@/components/common/ModalDialog';

export interface PlateMathVisualModalProps {
  /** Trạng thái đóng/mở hộp thoại */
  isOpen: boolean;
  /** Hàm đóng hộp thoại */
  onClose: () => void;
  /** Mức tạ mục tiêu khởi tạo (kg) */
  initialTargetWeightKg?: number;
  /** Trọng lượng thanh đòn mặc định khởi tạo (kg) */
  initialBarWeightKg?: number;
  /** Tên bài tập đang xem (nếu mở từ thẻ bài tập) */
  exerciseNameVi?: string;
  /** Đơn vị ưu tiên ban đầu ('kg' hoặc 'lb') */
  preferredUnit?: WeightUnit;
  /** Danh sách bánh tạ đang có sẵn tại phòng tập (kg) */
  availablePlatesKg?: readonly number[];
  /** Danh sách bánh tạ đang có sẵn tại phòng tập (lb) */
  availablePlatesLb?: readonly number[];
}

function formatWeightClean(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Tìm thanh đòn khớp nhất trong danh sách chuẩn theo trọng lượng kg/lb.
 */
function resolveBarOptionId(barWeight: number, unit: WeightUnit): string {
  const matched = STANDARD_BARBELLS.find((bar) => {
    const compare = unit === 'lb' ? bar.weightLb : bar.weightKg;
    return Math.abs(compare - barWeight) < 0.2;
  });
  return matched ? matched.id : 'custom';
}

/**
 * Hình vẽ SVG thanh đòn và cặp bánh tạ màu chuẩn quốc tế lắp đối xứng hai bên.
 */
const BarbellPlateSvg: React.FC<{
  perSidePlates: readonly LoadedPlateItem[];
  barWeight: number;
  unit: WeightUnit;
}> = ({ perSidePlates, barWeight, unit }) => {
  const viewWidth = 640;
  const viewHeight = 220;
  const centerY = 110;
  const leftCollarInnerX = 225;
  const leftCollarOuterX = 215;
  const rightCollarInnerX = 415;
  const rightCollarOuterX = 425;
  const maxSleeveSpace = 176;
  const maxPlateHeight = 148;

  const plateWidths = useMemo(() => {
    const rawWidths = perSidePlates.map((p) => Math.max(10, Math.round(p.thicknessRatio * 22)));
    const gap = 2;
    const lockClampReserve = perSidePlates.length > 0 ? 12 : 0;
    const totalRaw =
      rawWidths.reduce((sum, w) => sum + w, 0) +
      Math.max(0, perSidePlates.length) * gap +
      lockClampReserve;

    if (totalRaw <= maxSleeveSpace || totalRaw === 0) {
      return { widths: rawWidths, gap };
    }

    const scale = (maxSleeveSpace - lockClampReserve) / (totalRaw - lockClampReserve);
    return {
      widths: rawWidths.map((w) => Math.max(5, Math.floor(w * scale))),
      gap: Math.max(1, Math.floor(gap * scale)),
    };
  }, [perSidePlates]);

  // Tính tọa độ từng bánh tạ đối xứng bên trái và bên phải
  const placedPlates = useMemo(() => {
    const leftItems: Array<{
      key: string;
      x: number;
      y: number;
      width: number;
      height: number;
      plate: LoadedPlateItem;
    }> = [];
    const rightItems: Array<{
      key: string;
      x: number;
      y: number;
      width: number;
      height: number;
      plate: LoadedPlateItem;
    }> = [];

    let leftCursor = leftCollarOuterX - 2;
    let rightCursor = rightCollarOuterX + 2;

    perSidePlates.forEach((plate, idx) => {
      const width = plateWidths.widths[idx] ?? 14;
      const height = Math.max(42, Math.round(plate.diameterRatio * maxPlateHeight));
      const y = centerY - height / 2;

      leftCursor -= width;
      leftItems.push({
        key: `left-${idx}-${plate.weight}`,
        x: leftCursor,
        y,
        width,
        height,
        plate,
      });
      leftCursor -= plateWidths.gap;

      rightItems.push({
        key: `right-${idx}-${plate.weight}`,
        x: rightCursor,
        y,
        width,
        height,
        plate,
      });
      rightCursor += width + plateWidths.gap;
    });

    return {
      leftItems,
      rightItems,
      leftClampX: leftCursor - 9,
      rightClampX: rightCursor + 1,
    };
  }, [perSidePlates, plateWidths]);

  return (
    <div className="p-3 rounded-card bg-bg-elevated/60 border border-border-subtle">
      <svg
        viewBox={`0 0 ${viewWidth} ${viewHeight}`}
        className="w-full h-auto max-h-[220px]"
        role="img"
        aria-label={`Minh họa lắp bánh tạ đối xứng trên thanh đòn ${formatWeightClean(barWeight)} ${unit}`}
      >
        {/* Trục thanh đòn chính */}
        <rect
          x="18"
          y={centerY - 5}
          width={viewWidth - 36}
          height="10"
          rx="4"
          fill="#94A3B8"
        />
        {/* Ống lắp tạ (Sleeves) trái và phải */}
        <rect
          x="24"
          y={centerY - 8}
          width={leftCollarOuterX - 24}
          height="16"
          rx="3"
          fill="#CBD5E1"
        />
        <rect
          x={rightCollarOuterX}
          y={centerY - 8}
          width={viewWidth - 24 - rightCollarOuterX}
          height="16"
          rx="3"
          fill="#CBD5E1"
        />

        {/* Đường nhám (Knurling) ở giữa đòn */}
        <rect
          x="252"
          y={centerY - 5}
          width="46"
          height="10"
          fill="#64748B"
          opacity="0.55"
        />
        <rect
          x="342"
          y={centerY - 5}
          width="46"
          height="10"
          fill="#64748B"
          opacity="0.55"
        />

        {/* Vòng chặn trong (Inner Collars) */}
        <rect
          x={leftCollarOuterX}
          y={centerY - 18}
          width={leftCollarInnerX - leftCollarOuterX}
          height="36"
          rx="2"
          fill="#475569"
          stroke="#1E293B"
          strokeWidth="1"
        />
        <rect
          x={rightCollarInnerX}
          y={centerY - 18}
          width={rightCollarOuterX - rightCollarInnerX}
          height="36"
          rx="2"
          fill="#475569"
          stroke="#1E293B"
          strokeWidth="1"
        />

        {/* Nhãn trọng lượng thanh đòn ở giữa */}
        <g>
          <rect
            x="275"
            y={centerY + 18}
            width="90"
            height="22"
            rx="11"
            fill="#1E293B"
            opacity="0.85"
          />
          <text
            x="320"
            y={centerY + 33}
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="#F8FAFC"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            Đòn {formatWeightClean(barWeight)} {unit}
          </text>
        </g>

        {/* Các bánh tạ bên trái */}
        {placedPlates.leftItems.map((item) => (
          <g key={item.key}>
            <rect
              x={item.x}
              y={item.y}
              width={item.width}
              height={item.height}
              rx="3"
              fill={item.plate.colorHex}
              stroke="#0F172A"
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
            {item.width >= 13 && (
              <text
                x={item.x + item.width / 2}
                y={centerY + 3}
                textAnchor="middle"
                fontSize={item.width >= 18 ? '9.5' : '8'}
                fontWeight="700"
                fill={item.plate.textColorHex}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {formatWeightClean(item.plate.weight)}
              </text>
            )}
          </g>
        ))}

        {/* Các bánh tạ bên phải */}
        {placedPlates.rightItems.map((item) => (
          <g key={item.key}>
            <rect
              x={item.x}
              y={item.y}
              width={item.width}
              height={item.height}
              rx="3"
              fill={item.plate.colorHex}
              stroke="#0F172A"
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
            {item.width >= 13 && (
              <text
                x={item.x + item.width / 2}
                y={centerY + 3}
                textAnchor="middle"
                fontSize={item.width >= 18 ? '9.5' : '8'}
                fontWeight="700"
                fill={item.plate.textColorHex}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {formatWeightClean(item.plate.weight)}
              </text>
            )}
          </g>
        ))}

        {/* Khóa giữ tạ ngoài cùng hai bên khi có lắp bánh */}
        {perSidePlates.length > 0 && (
          <>
            <rect
              x={Math.max(20, placedPlates.leftClampX)}
              y={centerY - 15}
              width="8"
              height="30"
              rx="2"
              fill="#F59E0B"
              stroke="#78350F"
              strokeWidth="1"
            />
            <rect
              x={Math.min(viewWidth - 28, placedPlates.rightClampX)}
              y={centerY - 15}
              width="8"
              height="30"
              rx="2"
              fill="#F59E0B"
              stroke="#78350F"
              strokeWidth="1"
            />
          </>
        )}
      </svg>
    </div>
  );
};

/**
 * Hộp thoại Máy tính lắp bánh tạ trực quan (Plate Math Calculator):
 * - Vẽ thanh đòn và bánh tạ màu chuẩn IPF/LB đối xứng hai bên.
 * - Nhập hoặc tăng/giảm nhanh mức tạ mục tiêu (±2.5 kg / ±5 kg).
 * - Chọn loại thanh đòn và tích chọn/bỏ chọn các cỡ bánh tạ đang có tại phòng tập.
 */
export const PlateMathVisualModal: React.FC<PlateMathVisualModalProps> = ({
  isOpen,
  onClose,
  initialTargetWeightKg = 60,
  initialBarWeightKg = 20,
  exerciseNameVi,
  preferredUnit = 'kg',
  availablePlatesKg,
  availablePlatesLb,
}) => {
  const [unit, setUnit] = useState<WeightUnit>(preferredUnit);
  const [targetWeightInput, setTargetWeightInput] = useState<string>('60');
  const [barWeight, setBarWeight] = useState<number>(initialBarWeightKg);
  const [selectedPlatesKg, setSelectedPlatesKg] = useState<number[]>(
    availablePlatesKg && availablePlatesKg.length > 0
      ? [...availablePlatesKg]
      : [...DEFAULT_PLATE_WEIGHTS_KG]
  );
  const [selectedPlatesLb, setSelectedPlatesLb] = useState<number[]>(
    availablePlatesLb && availablePlatesLb.length > 0
      ? [...availablePlatesLb]
      : [...DEFAULT_PLATE_WEIGHTS_LB]
  );

  // Đồng bộ lại thông số mỗi lần mở modal với ngữ cảnh bài tập mới
  useEffect(() => {
    if (!isOpen) return;
    const nextUnit: WeightUnit = preferredUnit === 'lb' ? 'lb' : 'kg';
    setUnit(nextUnit);

    const safeBarKg =
      Number.isFinite(initialBarWeightKg) && initialBarWeightKg >= 0
        ? initialBarWeightKg
        : 20;
    const safeTargetKg =
      Number.isFinite(initialTargetWeightKg) && initialTargetWeightKg > 0
        ? initialTargetWeightKg
        : Math.max(safeBarKg, 60);

    if (nextUnit === 'lb') {
      const matchedBar = STANDARD_BARBELLS.find(
        (bar) => Math.abs(bar.weightKg - safeBarKg) < 0.2
      );
      setBarWeight(
        matchedBar ? matchedBar.weightLb : convertWeight(safeBarKg, 'kg', 'lb', 1)
      );
      setTargetWeightInput(String(convertWeight(safeTargetKg, 'kg', 'lb', 1)));
    } else {
      setBarWeight(safeBarKg);
      setTargetWeightInput(formatWeightClean(safeTargetKg));
    }

    setSelectedPlatesKg(
      availablePlatesKg && availablePlatesKg.length > 0
        ? [...availablePlatesKg]
        : [...DEFAULT_PLATE_WEIGHTS_KG]
    );
    setSelectedPlatesLb(
      availablePlatesLb && availablePlatesLb.length > 0
        ? [...availablePlatesLb]
        : [...DEFAULT_PLATE_WEIGHTS_LB]
    );
  }, [
    isOpen,
    initialTargetWeightKg,
    initialBarWeightKg,
    preferredUnit,
    availablePlatesKg,
    availablePlatesLb,
  ]);

  const parsedTargetWeight = useMemo(() => {
    const normalized = targetWeightInput.replace(',', '.').trim();
    if (!normalized) return 0;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }, [targetWeightInput]);

  const activeAvailablePlates = unit === 'lb' ? selectedPlatesLb : selectedPlatesKg;

  const distribution = useMemo(
    () => calculatePlateDistribution(parsedTargetWeight, barWeight, activeAvailablePlates, unit),
    [parsedTargetWeight, barWeight, activeAvailablePlates, unit]
  );

  const handleSwitchUnit = (nextUnit: WeightUnit) => {
    if (nextUnit === unit) return;
    const convertedTarget =
      parsedTargetWeight > 0
        ? convertWeight(parsedTargetWeight, unit, nextUnit, 1)
        : nextUnit === 'lb'
          ? 135
          : 60;

    const matchedBar = STANDARD_BARBELLS.find((bar) => {
      const val = unit === 'lb' ? bar.weightLb : bar.weightKg;
      return Math.abs(val - barWeight) < 0.2;
    });
    const nextBar = matchedBar
      ? nextUnit === 'lb'
        ? matchedBar.weightLb
        : matchedBar.weightKg
      : convertWeight(barWeight, unit, nextUnit, 1);

    setUnit(nextUnit);
    setBarWeight(nextBar);
    setTargetWeightInput(formatWeightClean(convertedTarget));
  };

  const handleAdjustWeight = (delta: number) => {
    const base = parsedTargetWeight > 0 ? parsedTargetWeight : barWeight;
    const next = Math.max(0, Math.round((base + delta) * 100) / 100);
    setTargetWeightInput(formatWeightClean(next));
  };

  const handleTogglePlate = (plateWeight: number) => {
    if (unit === 'lb') {
      setSelectedPlatesLb((prev) =>
        prev.includes(plateWeight)
          ? prev.filter((w) => w !== plateWeight)
          : [...prev, plateWeight].sort((a, b) => b - a)
      );
      return;
    }
    setSelectedPlatesKg((prev) =>
      prev.includes(plateWeight)
        ? prev.filter((w) => w !== plateWeight)
        : [...prev, plateWeight].sort((a, b) => b - a)
    );
  };

  const handleSelectAllPlates = () => {
    if (unit === 'lb') {
      setSelectedPlatesLb([...DEFAULT_PLATE_WEIGHTS_LB]);
    } else {
      setSelectedPlatesKg([...DEFAULT_PLATE_WEIGHTS_KG]);
    }
  };

  const plateCatalog = unit === 'lb' ? STANDARD_PLATES_LB : STANDARD_PLATES_KG;
  const activeBarId = resolveBarOptionId(barWeight, unit);
  const quickSteps = unit === 'lb' ? [-10, -5, -2.5, 2.5, 5, 10] : [-5, -2.5, 2.5, 5];

  if (!isOpen) {
    return null;
  }

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      titleVi="Máy tính lắp bánh tạ (Plate Math)"
      subtitleVi={
        exerciseNameVi
          ? `Tính phân bổ bánh tạ đối xứng cho bài: ${exerciseNameVi}`
          : 'Tra cứu nhanh cách lắp bánh tạ đối xứng hai bên thanh đòn theo chuẩn phòng tập'
      }
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Thanh điều khiển chính: Mức tạ mục tiêu + Đơn vị + Thanh đòn */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-7 p-4 rounded-card bg-bg-elevated/60 border border-border-subtle space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="plate-math-target-input"
                className="text-xs font-bold text-text-primary"
              >
                Mức tạ mục tiêu ({unit})
              </label>
              <div
                className="inline-flex rounded-control bg-bg-surface border border-border-subtle p-0.5"
                role="group"
                aria-label="Chọn đơn vị tạ"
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
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAdjustWeight(-2.5)}
                aria-label={`Giảm 2.5 ${unit}`}
                className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-control bg-bg-surface hover:bg-bg-muted border border-border-subtle text-xs font-bold text-text-primary tap-target shrink-0"
              >
                <Minus className="w-3.5 h-3.5" />
                2.5
              </button>
              <input
                id="plate-math-target-input"
                type="number"
                step="0.5"
                min="0"
                value={targetWeightInput}
                onChange={(e) => setTargetWeightInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-lg font-bold font-mono tabular-nums text-center text-text-primary tap-target"
              />
              <button
                type="button"
                onClick={() => handleAdjustWeight(2.5)}
                aria-label={`Tăng 2.5 ${unit}`}
                className="inline-flex items-center justify-center gap-1 px-3 py-2.5 rounded-control bg-bg-surface hover:bg-bg-muted border border-border-subtle text-xs font-bold text-text-primary tap-target shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                2.5
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-text-muted mr-1">Chỉnh nhanh:</span>
              {quickSteps.map((step) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => handleAdjustWeight(step)}
                  className="px-2.5 py-1 rounded-control bg-bg-surface hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-[11px] font-mono font-semibold text-text-primary transition-colors"
                >
                  {step > 0 ? `+${step}` : step} {unit}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-5 p-4 rounded-card bg-bg-elevated/60 border border-border-subtle space-y-2.5">
            <label
              htmlFor="plate-math-bar-select"
              className="block text-xs font-bold text-text-primary"
            >
              Loại thanh đòn sử dụng
            </label>
            <select
              id="plate-math-bar-select"
              value={activeBarId}
              onChange={(e) => {
                const selected = STANDARD_BARBELLS.find((b) => b.id === e.target.value);
                if (selected) {
                  setBarWeight(unit === 'lb' ? selected.weightLb : selected.weightKg);
                }
              }}
              className="w-full px-3 py-2.5 rounded-control bg-bg-surface border border-border-subtle text-xs font-semibold text-text-primary tap-target"
            >
              {STANDARD_BARBELLS.map((bar) => (
                <option key={bar.id} value={bar.id}>
                  {bar.nameVi}
                </option>
              ))}
              {activeBarId === 'custom' && (
                <option value="custom">
                  Thanh đòn tùy chỉnh ({formatWeightClean(barWeight)} {unit})
                </option>
              )}
            </select>

            <div className="text-[11px] text-text-secondary leading-relaxed pt-1">
              Trọng lượng đòn hiện tại:{' '}
              <strong className="font-mono text-text-primary">
                {formatWeightClean(barWeight)} {unit}
              </strong>
              . Hệ thống tự trừ trọng lượng đòn và chia đều phần còn lại cho hai bên.
            </div>
          </div>
        </div>

        {/* Hình vẽ SVG thanh đòn & bánh tạ đối xứng */}
        <BarbellPlateSvg
          perSidePlates={distribution.perSidePlates}
          barWeight={distribution.barWeight}
          unit={distribution.unit}
        />

        {/* Bảng tóm tắt kết quả và trạng thái lắp bánh */}
        <div
          className={`p-4 rounded-card border space-y-3 ${
            distribution.status === 'exact'
              ? 'bg-status-success/10 border-status-success/40'
              : distribution.status === 'approximate'
                ? 'bg-status-warning/10 border-status-warning/40'
                : distribution.status === 'bar_only'
                  ? 'bg-status-info/10 border-status-info/40'
                  : 'bg-status-danger/10 border-status-danger/40'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2 text-sm font-bold text-text-primary">
              {distribution.status === 'exact' ? (
                <CheckCircle2 className="w-4 h-4 text-status-success shrink-0 mt-0.5" />
              ) : distribution.status === 'approximate' ? (
                <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              ) : distribution.status === 'bar_only' ? (
                <Info className="w-4 h-4 text-status-info shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-status-danger shrink-0 mt-0.5" />
              )}
              <span>{distribution.summaryVi}</span>
            </div>

            <span className="text-xs font-mono tabular-nums px-2.5 py-1 rounded-full bg-bg-surface border border-border-subtle text-text-primary shrink-0 self-start sm:self-auto">
              Đạt: {formatWeightClean(distribution.achievedWeight)} {distribution.unit}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle">
              <div className="text-[11px] text-text-muted">Mục tiêu</div>
              <div className="font-bold font-mono tabular-nums text-text-primary mt-0.5">
                {formatWeightClean(distribution.targetWeight)} {distribution.unit}
              </div>
            </div>
            <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle">
              <div className="text-[11px] text-text-muted">Thực tế đạt được</div>
              <div className="font-bold font-mono tabular-nums text-status-success mt-0.5">
                {formatWeightClean(distribution.achievedWeight)} {distribution.unit}
              </div>
            </div>
            <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle">
              <div className="text-[11px] text-text-muted">Bánh tạ mỗi bên</div>
              <div className="font-bold font-mono tabular-nums text-accent-primary mt-0.5">
                {formatWeightClean(distribution.perSideWeight)} {distribution.unit}
              </div>
            </div>
            <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle">
              <div className="text-[11px] text-text-muted">Chênh lệch</div>
              <div className="font-bold font-mono tabular-nums text-text-primary mt-0.5">
                {distribution.isExact
                  ? `0 ${distribution.unit}`
                  : `${formatWeightClean(distribution.achievedWeight - distribution.targetWeight)} ${distribution.unit}`}
              </div>
            </div>
          </div>

          {/* Danh sách từng bánh tạ cần lắp mỗi bên */}
          {distribution.groupedPerSide.length > 0 && (
            <div className="pt-2 border-t border-border-subtle/70 space-y-2">
              <div className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                <Disc className="w-3.5 h-3.5 text-accent-primary" />
                <span>Danh sách bánh tạ cần lắp mỗi bên (từ trong ra ngoài):</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {distribution.groupedPerSide.map((item) => (
                  <div
                    key={item.weight}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-control bg-bg-surface border border-border-subtle text-xs font-semibold"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/30 shrink-0"
                      style={{ backgroundColor: item.colorHex }}
                    />
                    <span className="font-mono font-bold text-text-primary">
                      {item.count} × {formatWeightClean(item.weight)} {item.unit}
                    </span>
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-text-secondary">
                Thứ tự lắp từng bánh mỗi bên:{' '}
                <span className="font-mono font-semibold text-text-primary">
                  {distribution.perSidePlates
                    .map((p) => `${formatWeightClean(p.weight)}${p.unit}`)
                    .join(' → ')}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Bộ lọc cỡ bánh tạ có sẵn tại phòng tập */}
        <div className="p-4 rounded-card bg-bg-elevated/50 border border-border-subtle space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-text-primary">
                Bánh tạ hiện có tại phòng tập ({unit})
              </h3>
              <p className="text-[11px] text-text-muted">
                Bỏ chọn những cỡ bánh tạ phòng tập không có để hệ thống tự tính lại tổ hợp phù hợp.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSelectAllPlates}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-bg-surface hover:bg-bg-muted border border-border-subtle text-[11px] font-semibold text-text-primary"
            >
              <RotateCcw className="w-3 h-3" />
              Chọn đủ tất cả
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {plateCatalog.map((plate) => {
              const isChecked = activeAvailablePlates.some(
                (w) => Math.abs(w - plate.weight) < 0.001
              );
              return (
                <label
                  key={plate.weight}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-control border text-xs font-semibold cursor-pointer transition-colors tap-target ${
                    isChecked
                      ? 'bg-accent-soft border-accent-primary text-text-primary'
                      : 'bg-bg-surface border-border-subtle text-text-muted opacity-70 hover:opacity-100'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => handleTogglePlate(plate.weight)}
                    className="w-3.5 h-3.5 accent-accent-primary rounded"
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-black/30 shrink-0"
                    style={{ backgroundColor: plate.colorHex }}
                  />
                  <span className="font-mono">{plate.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
};
