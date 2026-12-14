import { loggerService } from '@/services/loggerService';

/**
 * Adapter lưu cấu hình nhẹ vào localStorage có xử lý an toàn QuotaExceededError
 * và lỗi bảo mật khi trình duyệt chặn cookie/storage.
 */
class LocalStorageAdapter {
  private memoryFallback = new Map<string, string>();

  private isQuotaExceeded(error: unknown): boolean {
    if (!(error instanceof DOMException)) {
      return false;
    }
    return (
      error.name === 'QuotaExceededError' ||
      error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
      error.code === 22 ||
      error.code === 1014
    );
  }

  public getItem(key: string): string | null {
    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
        return globalThis.localStorage.getItem(key);
      }
    } catch (error) {
      loggerService.warn('LocalStorageAdapter', `Không thể đọc khóa "${key}" từ localStorage.`, error);
    }
    return this.memoryFallback.get(key) ?? null;
  }

  public setItem(key: string, value: string): { ok: boolean; quotaExceeded: boolean } {
    this.memoryFallback.set(key, value);
    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
        globalThis.localStorage.setItem(key, value);
        return { ok: true, quotaExceeded: false };
      }
      return { ok: true, quotaExceeded: false };
    } catch (error) {
      const quotaExceeded = this.isQuotaExceeded(error);
      if (quotaExceeded) {
        loggerService.error(
          'LocalStorageAdapter',
          `Bộ nhớ localStorage đã đầy khi lưu khóa "${key}". Đã giữ tạm trên RAM.`,
          error
        );
      } else {
        loggerService.warn('LocalStorageAdapter', `Không thể ghi khóa "${key}" vào localStorage.`, error);
      }
      return { ok: false, quotaExceeded };
    }
  }

  public removeItem(key: string): void {
    this.memoryFallback.delete(key);
    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
        globalThis.localStorage.removeItem(key);
      }
    } catch (error) {
      loggerService.warn('LocalStorageAdapter', `Không thể xóa khóa "${key}" khỏi localStorage.`, error);
    }
  }
}

export const localStorageAdapter = new LocalStorageAdapter();
