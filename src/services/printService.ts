import { loggerService } from '@/services/loggerService';

/**
 * Mở hộp thoại In / Lưu PDF của trình duyệt.
 */
export function triggerPrintWorkoutSheet(): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
      return true;
    }
    return false;
  } catch (error) {
    loggerService.warn('PrintService', 'Không thể mở hộp thoại in trình duyệt.', error);
    return false;
  }
}

/**
 * Tải xuống tệp văn bản (Markdown / CSV) và tự động thu hồi ObjectURL để giải phóng RAM.
 */
export function downloadTextFile(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Sao chép văn bản vào Clipboard.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    return false;
  } catch (error) {
    loggerService.warn('PrintService', 'Không thể sao chép vào Clipboard.', error);
    return false;
  }
}
