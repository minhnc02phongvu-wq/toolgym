import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Download, RotateCcw } from 'lucide-react';
import { loggerService } from '@/services/loggerService';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

/**
 * Ranh giới bắt lỗi toàn cục cho ứng dụng React, hiển thị thông báo tiếng Việt thân thiện
 * và cung cấp tùy chọn tải nhật ký lỗi hoặc khởi động lại giao diện.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Đã xảy ra lỗi không mong muốn trong giao diện.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    loggerService.error('ErrorBoundary', 'Lỗi React chưa được xử lý', {
      message: error.message,
      componentStack: errorInfo.componentStack,
    });
  }

  private handleReload = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  private handleDownloadLogs = (): void => {
    const content = loggerService.exportLogsText() || 'Chưa có nhật ký lỗi nào được ghi nhận.';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `tool-gym-error-log-${Date.now()}.txt`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-bg-primary text-text-primary flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-bg-surface border border-border-strong rounded-card p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-status-danger">
              <AlertTriangle className="w-7 h-7 shrink-0" />
              <h1 className="text-xl font-bold">Ứng dụng gặp sự cố hiển thị</h1>
            </div>
            <p className="text-sm text-text-secondary leading-relaxed">
              Dữ liệu tập luyện của bạn vẫn được bảo vệ trong bộ nhớ trình duyệt. Vui lòng thử tải
              lại trang hoặc xuất tệp nhật ký lỗi để kiểm tra.
            </p>
            <div className="bg-bg-elevated border border-border-subtle rounded-control p-3 text-xs font-mono text-status-danger break-words">
              {this.state.errorMessage}
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover text-white font-medium text-sm transition-colors tap-target"
              >
                <RotateCcw className="w-4 h-4" />
                Tải lại ứng dụng
              </button>
              <button
                type="button"
                onClick={this.handleDownloadLogs}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-text-primary font-medium text-sm transition-colors tap-target"
              >
                <Download className="w-4 h-4" />
                Tải nhật ký hệ thống
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
