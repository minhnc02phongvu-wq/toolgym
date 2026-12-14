import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import type { ToastItem, ToastType } from '@/hooks/useAppDatabase';

interface ToastNotificationProps {
  toasts: readonly ToastItem[];
  onDismiss: (id: string) => void;
}

const TOAST_STYLE: Record<
  ToastType,
  { border: string; icon: React.ReactNode; titleColor: string }
> = {
  success: {
    border: 'border-status-success/50',
    icon: <CheckCircle2 className="w-5 h-5 text-status-success shrink-0" />,
    titleColor: 'text-status-success',
  },
  info: {
    border: 'border-status-info/50',
    icon: <Info className="w-5 h-5 text-status-info shrink-0" />,
    titleColor: 'text-status-info',
  },
  warning: {
    border: 'border-status-warning/50',
    icon: <AlertTriangle className="w-5 h-5 text-status-warning shrink-0" />,
    titleColor: 'text-status-warning',
  },
  error: {
    border: 'border-status-danger/50',
    icon: <AlertCircle className="w-5 h-5 text-status-danger shrink-0" />,
    titleColor: 'text-status-danger',
  },
};

/**
 * Hệ thống thông báo nổi góc dưới bên phải màn hình.
 */
export const ToastNotification: React.FC<ToastNotificationProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-full pointer-events-none no-print"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const style = TOAST_STYLE[toast.type];
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-card bg-bg-elevated border ${style.border} shadow-xl`}
          >
            {style.icon}
            <div className="flex-1 min-w-0">
              <p className={`text-sm font-semibold ${style.titleColor}`}>{toast.titleVi}</p>
              {toast.messageVi && (
                <p className="text-xs text-text-secondary mt-0.5 leading-relaxed">
                  {toast.messageVi}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Đóng thông báo"
              className="p-1 rounded text-text-muted hover:text-text-primary transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
