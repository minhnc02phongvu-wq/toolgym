import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_AUDIO_SETTINGS, type AudioSettings } from '@/domain/schemas';
import { audioTimerService } from '@/services/audioTimerService';

export type RestTimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface UseRestTimerOptions {
  audioSettings?: AudioSettings;
  defaultRestSeconds?: number;
}

export interface UseRestTimerReturn {
  status: RestTimerStatus;
  totalSeconds: number;
  remainingSeconds: number;
  progressPercent: number;
  labelVi: string | null;
  endTimestampMs: number | null;
  start: (seconds: number, labelVi?: string) => void;
  pause: () => void;
  resume: () => void;
  skip: () => void;
  addSeconds: (delta: number) => void;
  reset: () => void;
}

const MIN_TIMER_SECONDS = 5;
const TICK_INTERVAL_MS = 200;

/**
 * Định dạng số giây thành chuỗi MM:SS (ví dụ: 90 -> "01:30").
 */
export function formatRestTimeMmSs(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Hook quản lý bộ đếm thời gian nghỉ thông minh dựa trên mốc thời gian thực Date.now() (endTimestampMs),
 * đảm bảo không bị trễ khi trình duyệt giảm tốc tab nền, đồng thời tự động phát âm báo và cập nhật tiêu đề tab.
 */
export function useRestTimer(options: UseRestTimerOptions = {}): UseRestTimerReturn {
  const {
    audioSettings = DEFAULT_AUDIO_SETTINGS,
    defaultRestSeconds = 90,
  } = options;

  const safeDefaultSeconds = Math.max(MIN_TIMER_SECONDS, Math.round(defaultRestSeconds));

  const [status, setStatus] = useState<RestTimerStatus>('idle');
  const [totalSeconds, setTotalSeconds] = useState<number>(safeDefaultSeconds);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [labelVi, setLabelVi] = useState<string | null>(null);
  const [endTimestampMs, setEndTimestampMs] = useState<number | null>(null);

  const endTimestampMsRef = useRef<number | null>(null);
  const hasPlayedCompleteRef = useRef<boolean>(false);
  const lastTickSecondRef = useRef<number | null>(null);
  const audioSettingsRef = useRef<AudioSettings>(audioSettings);
  const originalTitleRef = useRef<string | null>(null);

  audioSettingsRef.current = audioSettings;

  /**
   * Khôi phục tiêu đề tab trình duyệt về nguyên bản nếu đã bị thay đổi bởi đồng hồ.
   */
  const restoreDocumentTitle = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (originalTitleRef.current !== null) {
      document.title = originalTitleRef.current;
      originalTitleRef.current = null;
    }
  }, []);

  /**
   * Đánh dấu hoàn thành bộ đếm và phát âm thanh thông báo đúng 1 lần.
   */
  const completeTimer = useCallback(() => {
    endTimestampMsRef.current = null;
    setEndTimestampMs(null);
    setRemainingSeconds(0);
    setStatus('completed');

    if (!hasPlayedCompleteRef.current) {
      hasPlayedCompleteRef.current = true;
      void audioTimerService.playTimerComplete(audioSettingsRef.current);
    }
  }, []);

  /**
   * Đồng bộ số giây còn lại từ đồng hồ hệ thống Date.now().
   */
  const syncFromClock = useCallback(() => {
    const targetEndMs = endTimestampMsRef.current;
    if (targetEndMs === null) return;

    const remainingMs = targetEndMs - Date.now();
    if (remainingMs <= 0) {
      completeTimer();
      return;
    }

    const nextRemaining = Math.max(1, Math.ceil(remainingMs / 1000));
    setRemainingSeconds((prev) => (prev === nextRemaining ? prev : nextRemaining));

    // Phát tiếng tick nhẹ cho 3 giây cuối (chỉ 1 lần cho mỗi mốc 3, 2, 1)
    if (
      nextRemaining <= 3 &&
      nextRemaining >= 1 &&
      lastTickSecondRef.current !== nextRemaining
    ) {
      lastTickSecondRef.current = nextRemaining;
      void audioTimerService.playCountdownTick(audioSettingsRef.current);
    }
  }, [completeTimer]);

  /**
   * Bắt đầu đếm ngược với thời lượng chỉ định (tối thiểu 5 giây).
   */
  const start = useCallback((seconds: number, nextLabelVi?: string) => {
    const clampedSeconds = Math.max(MIN_TIMER_SECONDS, Math.round(seconds));
    const nextEndMs = Date.now() + clampedSeconds * 1000;

    endTimestampMsRef.current = nextEndMs;
    hasPlayedCompleteRef.current = false;
    lastTickSecondRef.current = null;

    setTotalSeconds(clampedSeconds);
    setRemainingSeconds(clampedSeconds);
    setLabelVi(nextLabelVi?.trim() ? nextLabelVi.trim() : null);
    setEndTimestampMs(nextEndMs);
    setStatus('running');

    void audioTimerService.unlock();
  }, []);

  /**
   * Tạm dừng bộ đếm hiện tại và chốt số giây còn lại.
   */
  const pause = useCallback(() => {
    if (status !== 'running' || endTimestampMsRef.current === null) return;

    const remainingMs = endTimestampMsRef.current - Date.now();
    if (remainingMs <= 0) {
      completeTimer();
      return;
    }

    const snappedSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
    endTimestampMsRef.current = null;
    setEndTimestampMs(null);
    setRemainingSeconds(snappedSeconds);
    setStatus('paused');
  }, [completeTimer, status]);

  /**
   * Tiếp tục đếm ngược từ số giây đang tạm dừng.
   */
  const resume = useCallback(() => {
    if (status !== 'paused' || remainingSeconds <= 0) return;

    const nextEndMs = Date.now() + remainingSeconds * 1000;
    endTimestampMsRef.current = nextEndMs;
    hasPlayedCompleteRef.current = false;
    setEndTimestampMs(nextEndMs);
    setStatus('running');

    void audioTimerService.unlock();
  }, [remainingSeconds, status]);

  /**
   * Bỏ qua thời gian nghỉ hiện tại và đưa đồng hồ về trạng thái chờ (không phát chuông).
   */
  const skip = useCallback(() => {
    endTimestampMsRef.current = null;
    hasPlayedCompleteRef.current = true;
    lastTickSecondRef.current = null;
    setEndTimestampMs(null);
    setRemainingSeconds(0);
    setLabelVi(null);
    setStatus('idle');
    restoreDocumentTitle();
  }, [restoreDocumentTitle]);

  /**
   * Đặt lại bộ đếm về trạng thái ban đầu theo thời lượng nghỉ mặc định.
   */
  const reset = useCallback(() => {
    endTimestampMsRef.current = null;
    hasPlayedCompleteRef.current = false;
    lastTickSecondRef.current = null;
    setEndTimestampMs(null);
    setTotalSeconds(safeDefaultSeconds);
    setRemainingSeconds(0);
    setLabelVi(null);
    setStatus('idle');
    restoreDocumentTitle();
  }, [restoreDocumentTitle, safeDefaultSeconds]);

  /**
   * Cộng hoặc trừ nhanh số giây (+15s / -15s), luôn đảm bảo tối thiểu 5 giây khi đang hoạt động.
   */
  const addSeconds = useCallback(
    (delta: number) => {
      if (!Number.isFinite(delta) || delta === 0) return;

      if (status === 'running' && endTimestampMsRef.current !== null) {
        const now = Date.now();
        const currentRemaining = Math.max(0, Math.ceil((endTimestampMsRef.current - now) / 1000));
        const nextRemaining = Math.max(MIN_TIMER_SECONDS, Math.round(currentRemaining + delta));
        const nextEndMs = now + nextRemaining * 1000;

        endTimestampMsRef.current = nextEndMs;
        if (nextRemaining > 3) {
          lastTickSecondRef.current = null;
        }
        setEndTimestampMs(nextEndMs);
        setRemainingSeconds(nextRemaining);
        setTotalSeconds((prev) => Math.max(prev, nextRemaining));
        return;
      }

      if (status === 'paused') {
        const nextRemaining = Math.max(MIN_TIMER_SECONDS, Math.round(remainingSeconds + delta));
        if (nextRemaining > 3) {
          lastTickSecondRef.current = null;
        }
        setRemainingSeconds(nextRemaining);
        setTotalSeconds((prev) => Math.max(prev, nextRemaining));
        return;
      }

      if (status === 'completed' && delta > 0) {
        start(Math.max(MIN_TIMER_SECONDS, Math.round(delta)), labelVi ?? undefined);
      }
    },
    [labelVi, remainingSeconds, start, status]
  );

  // Vòng lặp đồng bộ thời gian thực & sự kiện quay lại tab trình duyệt
  useEffect(() => {
    if (status !== 'running') return;

    const timerId = window.setInterval(syncFromClock, TICK_INTERVAL_MS);
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        syncFromClock();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      window.clearInterval(timerId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [status, syncFromClock]);

  // Cập nhật tiêu đề tab trình duyệt khi đang đếm hoặc tạm dừng, khôi phục khi xong/bỏ qua
  useEffect(() => {
    if (typeof document === 'undefined') return;

    if (status === 'running') {
      if (originalTitleRef.current === null) {
        originalTitleRef.current = document.title;
      }
      document.title = `⏱ ${formatRestTimeMmSs(remainingSeconds)} — Nghỉ giữa hiệp | Tool Gym`;
      return;
    }

    if (status === 'paused') {
      if (originalTitleRef.current === null) {
        originalTitleRef.current = document.title;
      }
      document.title = `⏸ ${formatRestTimeMmSs(remainingSeconds)} — Tạm dừng nghỉ | Tool Gym`;
      return;
    }

    restoreDocumentTitle();
  }, [remainingSeconds, restoreDocumentTitle, status]);

  // Đảm bảo khôi phục tiêu đề tab nếu component unmount khi đồng hồ đang chạy
  useEffect(() => {
    return () => {
      restoreDocumentTitle();
    };
  }, [restoreDocumentTitle]);

  const progressPercent =
    status === 'completed'
      ? 100
      : status === 'idle' || totalSeconds <= 0
        ? 0
        : Math.max(0, Math.min(100, Math.round((remainingSeconds / totalSeconds) * 100)));

  return {
    status,
    totalSeconds,
    remainingSeconds,
    progressPercent,
    labelVi,
    endTimestampMs,
    start,
    pause,
    resume,
    skip,
    addSeconds,
    reset,
  };
}
