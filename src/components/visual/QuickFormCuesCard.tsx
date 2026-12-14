import React, { useId, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Wind,
} from 'lucide-react';
import type { Exercise } from '@/domain/schemas';

export type QuickFormCuesVariant = 'compact' | 'detailed' | 'gym-floor';

export interface QuickFormCuesCardProps {
  /** Dữ liệu bài tập cần hiển thị mẹo kỹ thuật nhanh */
  exercise: Pick<
    Exercise,
    'id' | 'nameVi' | 'formCuesVi' | 'commonMistakesVi' | 'breathingCueVi'
  >;
  /** Biến thể hiển thị phù hợp theo ngữ cảnh */
  variant?: QuickFormCuesVariant;
  /** Trạng thái mở sẵn khung mẹo (chủ yếu dùng cho variant compact) */
  defaultExpanded?: boolean;
  /** Trạng thái mở sẵn mục Lỗi cần tránh */
  defaultShowMistakes?: boolean;
  /** Lớp CSS tùy chỉnh bổ sung */
  className?: string;
}

/**
 * Thẻ hiển thị danh sách mẹo kỹ thuật nhanh (Quick Form Cues):
 * - Tối đa 3 gạch đầu dòng súc tích đọc trong 3 giây từ `formCuesVi`.
 * - Badge nhịp thở (`breathingCueVi`) nổi bật.
 * - Mục "Lỗi cần tránh" (`commonMistakesVi`) đóng/mở gọn gàng.
 * - Hỗ trợ 3 biến thể: `compact` (thẻ giáo án), `detailed` (thư viện bài tập), `gym-floor` (sàn tập).
 */
export const QuickFormCuesCard: React.FC<QuickFormCuesCardProps> = ({
  exercise,
  variant = 'detailed',
  defaultExpanded,
  defaultShowMistakes,
  className = '',
}) => {
  const reactId = useId();
  const cuesPanelId = `quick-cues-panel-${exercise.id}-${reactId}`;
  const mistakesPanelId = `quick-mistakes-panel-${exercise.id}-${reactId}`;

  const isCompact = variant === 'compact';
  const isGymFloor = variant === 'gym-floor';

  const [isCuesExpanded, setIsCuesExpanded] = useState<boolean>(
    defaultExpanded ?? !isCompact
  );
  const [isMistakesExpanded, setIsMistakesExpanded] = useState<boolean>(
    defaultShowMistakes ?? variant === 'detailed'
  );

  // Luôn lấy tối đa 3 chỉ dẫn quan trọng nhất để người tập đọc nhanh trong 3 giây
  const quickCues = exercise.formCuesVi.slice(0, 3);
  const mistakes = exercise.commonMistakesVi;

  const renderBody = () => (
    <div
      id={cuesPanelId}
      className={isGymFloor ? 'space-y-4' : 'space-y-3'}
    >
      {/* Tiêu đề & số lượng mẹo (hiển thị ở detailed & gym-floor; compact đã có ở nút toggle) */}
      {!isCompact && (
        <div className="flex items-center justify-between gap-2">
          <h4
            className={`font-bold uppercase tracking-wider flex items-center gap-1.5 text-accent-primary ${
              isGymFloor ? 'text-sm' : 'text-xs'
            }`}
          >
            <Sparkles className={isGymFloor ? 'w-4 h-4 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
            <span>Mẹo kỹ thuật nhanh ({quickCues.length})</span>
          </h4>
          <span
            className={`px-2 py-0.5 rounded-full bg-accent-primary/10 text-accent-primary font-semibold ${
              isGymFloor ? 'text-xs' : 'text-[11px]'
            }`}
          >
            Đọc nhanh 3 giây
          </span>
        </div>
      )}

      {/* Danh sách 3 gạch đầu dòng ngắn gọn */}
      <ul
        aria-label={`3 mẹo kỹ thuật nhanh cho bài ${exercise.nameVi}`}
        className={isGymFloor ? 'space-y-2.5' : 'space-y-1.5'}
      >
        {quickCues.map((cue, index) => (
          <li
            key={index}
            className={`flex items-start gap-2.5 rounded-control border border-border-subtle bg-bg-elevated/70 ${
              isGymFloor ? 'p-3 text-base leading-relaxed' : 'px-3 py-2 text-xs leading-relaxed'
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-flex items-center justify-center rounded-full bg-accent-primary/15 text-accent-primary font-mono font-bold shrink-0 mt-0.5 ${
                isGymFloor ? 'w-6 h-6 text-xs' : 'w-5 h-5 text-[11px]'
              }`}
            >
              {index + 1}
            </span>
            <span className="text-text-primary flex-1">{cue}</span>
            <CheckCircle2
              aria-hidden="true"
              className={`text-status-success/80 shrink-0 mt-0.5 ${
                isGymFloor ? 'w-4 h-4' : 'w-3.5 h-3.5'
              }`}
            />
          </li>
        ))}
      </ul>

      {/* Badge Nhịp thở rõ ràng */}
      <div
        className={`flex items-start gap-2.5 rounded-control border border-status-info/35 bg-status-info/10 ${
          isGymFloor ? 'p-3 text-sm' : 'p-2.5 text-xs'
        }`}
      >
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-info/20 text-status-info font-bold shrink-0">
          <Wind className="w-3.5 h-3.5 shrink-0" />
          <span>Nhịp thở</span>
        </span>
        <p className="text-text-primary leading-relaxed flex-1">
          {exercise.breathingCueVi}
        </p>
      </div>

      {/* Mục "Lỗi cần tránh" có thể đóng/mở gọn gàng */}
      {mistakes.length > 0 && (
        <div className="rounded-control border border-status-warning/35 bg-status-warning/5 overflow-hidden">
          <button
            type="button"
            onClick={() => setIsMistakesExpanded((prev) => !prev)}
            aria-expanded={isMistakesExpanded}
            aria-controls={mistakesPanelId}
            className={`w-full flex items-center justify-between gap-2 text-left font-semibold text-status-warning hover:bg-status-warning/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:ring-inset ${
              isGymFloor ? 'px-3.5 py-3 text-sm tap-target' : 'px-3 py-2 text-xs'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Lỗi cần tránh ({mistakes.length})</span>
            </span>
            {isMistakesExpanded ? (
              <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
          </button>

          {isMistakesExpanded && (
            <ul
              id={mistakesPanelId}
              className={`border-t border-status-warning/25 space-y-1.5 text-text-secondary ${
                isGymFloor ? 'p-3.5 text-sm leading-relaxed' : 'px-3 py-2.5 text-xs leading-relaxed'
              }`}
            >
              {mistakes.map((mistake, index) => (
                <li key={index} className="flex items-start gap-2">
                  <span aria-hidden="true" className="text-status-warning font-bold shrink-0">
                    •
                  </span>
                  <span>{mistake}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );

  return (
    <section
      aria-label={`Mẹo kỹ thuật nhanh bài ${exercise.nameVi}`}
      data-variant={variant}
      className={`${
        isGymFloor
          ? 'p-4 rounded-card bg-bg-surface border-2 border-border-strong'
          : isCompact
            ? 'rounded-control border border-border-subtle bg-bg-surface/80'
            : 'p-4 rounded-card bg-bg-elevated/50 border border-border-subtle'
      } ${className}`.trim()}
    >
      {isCompact ? (
        <div>
          <button
            type="button"
            onClick={() => setIsCuesExpanded((prev) => !prev)}
            aria-expanded={isCuesExpanded}
            aria-controls={cuesPanelId}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold text-text-primary hover:bg-bg-elevated/80 rounded-control transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:ring-inset tap-target"
          >
            <span className="inline-flex items-center gap-1.5 text-accent-primary">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Mẹo kỹ thuật ({quickCues.length})</span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] text-text-muted font-medium">
              <span>{isCuesExpanded ? 'Thu gọn' : 'Xem nhanh'}</span>
              {isCuesExpanded ? (
                <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
            </span>
          </button>

          {isCuesExpanded && (
            <div className="px-3 pb-3 pt-1 border-t border-border-subtle/70">
              {renderBody()}
            </div>
          )}
        </div>
      ) : (
        renderBody()
      )}
    </section>
  );
};
