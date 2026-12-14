import React from 'react';

interface KeyboardShortcutBadgeProps {
  keys: readonly string[];
  labelVi?: string;
}

/**
 * Huy hiệu hiển thị phím tắt chuẩn bằng font monospace.
 */
export const KeyboardShortcutBadge: React.FC<KeyboardShortcutBadgeProps> = ({ keys, labelVi }) => {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
      {labelVi && <span>{labelVi}</span>}
      {keys.map((key) => (
        <kbd
          key={key}
          className="px-1.5 py-0.5 rounded border border-border-strong bg-bg-elevated font-mono text-[11px] font-medium text-text-secondary shadow-sm"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
};
