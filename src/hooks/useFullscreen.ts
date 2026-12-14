import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

interface WakeLockApiLike {
  request: (type: 'screen') => Promise<WakeLockSentinelLike>;
}

interface DocumentWithWebkitFullscreen extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface HTMLElementWithWebkitFullscreen extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

export interface UseFullscreenReturn {
  isFullscreen: boolean;
  isWakeLockActive: boolean;
  isSupported: boolean;
  enterFullscreen: () => Promise<void>;
  exitFullscreen: () => Promise<void>;
  toggleFullscreen: () => Promise<void>;
}

function getCurrentFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as DocumentWithWebkitFullscreen;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/**
 * Hook bọc Fullscreen API và Screen Wake Lock API an toàn cho môi trường trình duyệt & test:
 * - Tự động đồng bộ trạng thái `isFullscreen` theo sự kiện `fullscreenchange`.
 * - Xin giữ sáng màn hình (`navigator.wakeLock.request('screen')`) khi vào toàn màn hình và giải phóng khi thoát.
 * - Bọc try/catch toàn bộ để không bao giờ gây lỗi trên trình duyệt không hỗ trợ hoặc jsdom.
 */
export function useFullscreen(): UseFullscreenReturn {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    Boolean(getCurrentFullscreenElement())
  );
  const [isWakeLockActive, setIsWakeLockActive] = useState<boolean>(false);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const isSupported =
    typeof document !== 'undefined' &&
    typeof document.documentElement?.requestFullscreen === 'function';

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (!sentinel) {
      setIsWakeLockActive(false);
      return;
    }
    try {
      if (!sentinel.released) {
        await sentinel.release();
      }
    } catch {
      // Bỏ qua lỗi giải phóng Wake Lock trên các trình duyệt không hỗ trợ đầy đủ
    } finally {
      setIsWakeLockActive(false);
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (typeof navigator === 'undefined') return;
    const wakeLockApi = (navigator as unknown as { wakeLock?: WakeLockApiLike }).wakeLock;
    if (!wakeLockApi || typeof wakeLockApi.request !== 'function') return;

    try {
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        setIsWakeLockActive(true);
        return;
      }
      const sentinel = await wakeLockApi.request('screen');
      wakeLockRef.current = sentinel;
      setIsWakeLockActive(true);
    } catch {
      // Bỏ qua nếu trình duyệt từ chối Wake Lock (ví dụ pin yếu hoặc tab nền)
      setIsWakeLockActive(false);
    }
  }, []);

  const enterFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;

    const target = document.documentElement as HTMLElementWithWebkitFullscreen | null;
    if (target && !getCurrentFullscreenElement()) {
      try {
        if (typeof target.requestFullscreen === 'function') {
          await target.requestFullscreen();
        } else if (typeof target.webkitRequestFullscreen === 'function') {
          await target.webkitRequestFullscreen();
        }
      } catch {
        // Không crash nếu trình duyệt chặn requestFullscreen (ví dụ không có user gesture)
      }
    }

    setIsFullscreen(Boolean(getCurrentFullscreenElement()));
    await requestWakeLock();
  }, [requestWakeLock]);

  const exitFullscreen = useCallback(async () => {
    if (typeof document !== 'undefined' && getCurrentFullscreenElement()) {
      const doc = document as DocumentWithWebkitFullscreen;
      try {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // Bỏ qua nếu thoát toàn màn hình thất bại
      }
    }

    setIsFullscreen(Boolean(getCurrentFullscreenElement()));
    await releaseWakeLock();
  }, [releaseWakeLock]);

  const toggleFullscreen = useCallback(async () => {
    if (getCurrentFullscreenElement() || isFullscreen) {
      await exitFullscreen();
    } else {
      await enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen, isFullscreen]);

  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleFullscreenChange = () => {
      const active = Boolean(getCurrentFullscreenElement());
      setIsFullscreen(active);
      if (!active) {
        void releaseWakeLock();
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      void releaseWakeLock();
    };
  }, [releaseWakeLock]);

  return {
    isFullscreen,
    isWakeLockActive,
    isSupported,
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
  };
}
