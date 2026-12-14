import React from 'react';

interface ProgressBarProps {
  value: number;
  labelVi?: string;
  showPercentage?: boolean;
  tone?: 'primary' | 'success' | 'warning' | 'danger';
  size?: 'sm' | 'md';
}

const TONE_CLASS: Record<NonNullable<ProgressBarProps['tone']>, string> = {
  primary: 'bg-accent-primary',
  success: 'bg-status-success',
  warning: 'bg-status-warning',
  danger: 'bg-status-danger',
};

/**
 * Thanh tiến trình chuẩn accessible dùng cho xuất/nhập dữ liệu và theo dõi phục hồi.
 */
export const ProgressBar: React.FC<ProgressBarProps> = ({
  value,
  labelVi,
  showPercentage = true,
  tone = 'primary',
  size = 'md',
}) => {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const heightClass = size === 'sm' ? 'h-2' : 'h-3';

  return (
    <div className="w-full space-y-1.5">
      {(labelVi || showPercentage) && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-text-secondary truncate">{labelVi ?? 'Đang xử lý...'}</span>
          {showPercentage && (
            <span className="font-mono tabular-nums font-semibold text-text-primary">
              {clamped}%
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clamped}
        aria-label={labelVi ?? 'Tiến trình xử lý'}
        className={`w-full ${heightClass} rounded-full bg-bg-muted overflow-hidden border border-border-subtle`}
      >
        <div
          className={`h-full ${TONE_CLASS[tone]} transition-all duration-300 ease-out rounded-full`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};
