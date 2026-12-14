import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { KeyboardShortcutBadge } from './KeyboardShortcutBadge';

interface ModalDialogProps {
  isOpen: boolean;
  onClose: () => void;
  titleVi: string;
  subtitleVi?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}

/**
 * Hộp thoại modal chuẩn accessible, hỗ trợ phím Esc để đóng nhanh.
 */
export const ModalDialog: React.FC<ModalDialogProps> = ({
  isOpen,
  onClose,
  titleVi,
  subtitleVi,
  maxWidthClass = 'max-w-2xl',
  children,
}) => {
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

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={titleVi}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90vh] flex flex-col bg-bg-surface border border-border-strong rounded-card shadow-2xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-border-subtle bg-bg-elevated/60">
          <div>
            <h2 className="text-lg font-bold text-text-primary">{titleVi}</h2>
            {subtitleVi && <p className="text-xs text-text-secondary mt-0.5">{subtitleVi}</p>}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <KeyboardShortcutBadge keys={['Esc']} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng hộp thoại"
              className="p-2 rounded-control text-text-secondary hover:text-text-primary hover:bg-bg-muted transition-colors tap-target"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
};
