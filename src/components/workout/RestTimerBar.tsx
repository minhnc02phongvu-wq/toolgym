import React, { useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Pause,
  Play,
  SkipForward,
  SlidersHorizontal,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { AudioSettings, AudioTone } from '@/domain/schemas';
import { formatRestTimeMmSs, type UseRestTimerReturn } from '@/hooks/useRestTimer';
import { audioTimerService } from '@/services/audioTimerService';

export interface RestTimerBarProps {
  timer: UseRestTimerReturn;
  audioSettings: AudioSettings;
  onUpdateAudioSettings: (updates: Partial<AudioSettings>) => void | Promise<void>;
}

const PRESET_SECONDS = [60, 90, 120, 180] as const;

const TONE_OPTIONS: readonly { value: AudioTone; labelVi: string }[] = [
  { value: 'beep_triple', labelVi: 'Bíp 3 lần (Rõ)' },
  { value: 'beep_single', labelVi: 'Bíp đơn (Gọn)' },
  { value: 'chime', labelVi: 'Chuông hài hòa' },
];

/**
 * Thanh Mini Rest Timer Pill hiển thị trên Top Status Bar, luôn truy cập được ở mọi tab.
 * Hỗ trợ đếm ngược MM:SS (tabular-nums), thanh tiến trình đổi màu theo mốc 15s,
 * nút nhanh 60s/90s/120s/180s, ±15s, tạm dừng/tiếp tục, bỏ qua và điều chỉnh âm thanh loa.
 */
export const RestTimerBar: React.FC<RestTimerBarProps> = ({
  timer,
  audioSettings,
  onUpdateAudioSettings,
}) => {
  const [isAudioPanelOpen, setIsAudioPanelOpen] = useState(false);
  const [speakerFeedbackVi, setSpeakerFeedbackVi] = useState<string | null>(null);

  const isActive = timer.status === 'running' || timer.status === 'paused';
  const isCompleted = timer.status === 'completed';
  const isWarningWindow = isActive && timer.remainingSeconds > 0 && timer.remainingSeconds <= 15;

  // Xác định màu sắc thanh tiến trình: Xanh dương (>15s) -> Vàng (15s cuối) -> Xanh lá (hết giờ)
  const colorStage: 'idle' | 'blue' | 'yellow' | 'green' = isCompleted
    ? 'green'
    : isWarningWindow
      ? 'yellow'
      : isActive
        ? 'blue'
        : 'idle';

  const progressBarClass =
    colorStage === 'green'
      ? 'bg-status-success'
      : colorStage === 'yellow'
        ? 'bg-status-warning'
        : colorStage === 'blue'
          ? 'bg-accent-primary'
          : 'bg-bg-muted';

  const containerBorderClass =
    colorStage === 'green'
      ? 'border-status-success/60 bg-status-success/10'
      : colorStage === 'yellow'
        ? 'border-status-warning/60 bg-status-warning/10'
        : colorStage === 'blue'
          ? 'border-accent-primary/50 bg-bg-elevated'
          : 'border-border-subtle bg-bg-elevated/80';

  const clockColorClass =
    colorStage === 'green'
      ? 'text-status-success'
      : colorStage === 'yellow'
        ? 'text-status-warning'
        : colorStage === 'blue'
          ? 'text-accent-primary'
          : 'text-text-secondary';

  const statusTextVi =
    timer.status === 'running'
      ? 'Đang nghỉ'
      : timer.status === 'paused'
        ? 'Tạm dừng'
        : timer.status === 'completed'
          ? 'Hết giờ nghỉ!'
          : 'Đồng hồ nghỉ';

  const handleToggleMute = () => {
    void onUpdateAudioSettings({ enabled: !audioSettings.enabled });
  };

  const handleTestSpeaker = async () => {
    const ok = await audioTimerService.testSpeaker(audioSettings);
    setSpeakerFeedbackVi(
      ok
        ? 'Đã phát tín hiệu thử loa.'
        : 'Trình duyệt chưa cho phép phát âm thanh hoặc không hỗ trợ Web Audio.'
    );
    window.setTimeout(() => {
      setSpeakerFeedbackVi(null);
    }, 3000);
  };

  return (
    <div className="relative">
      <section
        aria-label="Bộ đếm thời gian nghỉ thông minh"
        className={`rounded-card border px-3 py-2 transition-colors shadow-sm ${containerBorderClass}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* Đồng hồ MM:SS + trạng thái */}
          <div className="flex items-center gap-2 pr-1">
            <span
              className={`w-7 h-7 rounded-control flex items-center justify-center shrink-0 ${
                isCompleted
                  ? 'bg-status-success/20 text-status-success'
                  : isWarningWindow
                    ? 'bg-status-warning/20 text-status-warning'
                    : 'bg-accent-soft text-accent-primary'
              }`}
            >
              {isCompleted ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Timer className="w-4 h-4" />
              )}
            </span>

            <div className="leading-tight">
              <div
                data-testid="rest-timer-clock"
                className={`font-mono tabular-nums text-base sm:text-lg font-bold tracking-tight ${clockColorClass}`}
              >
                {formatRestTimeMmSs(timer.remainingSeconds)}
              </div>
              <div className="text-[10px] text-text-muted truncate max-w-[130px]">
                {timer.labelVi ? `${statusTextVi} • ${timer.labelVi}` : statusTextVi}
              </div>
            </div>
          </div>

          {/* Các nút chọn nhanh thời gian nghỉ */}
          <div className="flex items-center gap-1" role="group" aria-label="Thời gian nghỉ nhanh">
            {PRESET_SECONDS.map((sec) => {
              const isSelectedPreset = isActive && timer.totalSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => timer.start(sec)}
                  className={`px-2 py-1 rounded-control text-xs font-mono tabular-nums font-semibold border transition-colors ${
                    isSelectedPreset
                      ? 'bg-accent-primary text-white border-accent-primary'
                      : 'bg-bg-surface hover:bg-bg-muted text-text-primary border-border-subtle'
                  }`}
                >
                  {sec}s
                </button>
              );
            })}
          </div>

          {/* Điều chỉnh ±15s */}
          <div className="flex items-center gap-1" role="group" aria-label="Điều chỉnh nhanh 15 giây">
            <button
              type="button"
              onClick={() => timer.addSeconds(-15)}
              disabled={!isActive}
              aria-label="Giảm 15 giây"
              className="px-2 py-1 rounded-control text-xs font-mono tabular-nums font-semibold bg-bg-surface hover:bg-bg-muted disabled:opacity-40 disabled:pointer-events-none border border-border-subtle text-text-primary transition-colors"
            >
              -15s
            </button>
            <button
              type="button"
              onClick={() => timer.addSeconds(15)}
              disabled={!isActive && !isCompleted}
              aria-label="Tăng 15 giây"
              className="px-2 py-1 rounded-control text-xs font-mono tabular-nums font-semibold bg-bg-surface hover:bg-bg-muted disabled:opacity-40 disabled:pointer-events-none border border-border-subtle text-text-primary transition-colors"
            >
              +15s
            </button>
          </div>

          {/* Tạm dừng / Tiếp tục & Bỏ qua */}
          <div className="flex items-center gap-1">
            {timer.status === 'paused' ? (
              <button
                type="button"
                onClick={timer.resume}
                aria-label="Tiếp tục đếm ngược"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs font-semibold transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Tiếp tục</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={timer.pause}
                disabled={timer.status !== 'running'}
                aria-label="Tạm dừng đếm ngược"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-bg-surface hover:bg-bg-muted disabled:opacity-40 disabled:pointer-events-none border border-border-subtle text-text-primary text-xs font-semibold transition-colors"
              >
                <Pause className="w-3.5 h-3.5" />
                <span>Tạm dừng</span>
              </button>
            )}

            <button
              type="button"
              onClick={timer.skip}
              disabled={timer.status === 'idle'}
              aria-label="Bỏ qua thời gian nghỉ"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-control bg-bg-surface hover:bg-bg-muted disabled:opacity-40 disabled:pointer-events-none border border-border-subtle text-text-secondary hover:text-text-primary text-xs font-medium transition-colors"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Bỏ qua</span>
            </button>
          </div>

          {/* Điều khiển âm thanh: Bật/Tắt, Thử loa, Tùy chọn nâng cao */}
          <div className="flex items-center gap-1 pl-1 border-l border-border-subtle">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-pressed={audioSettings.enabled}
              aria-label={
                audioSettings.enabled ? 'Tắt âm thanh thông báo' : 'Bật âm thanh thông báo'
              }
              title={
                audioSettings.enabled
                  ? 'Âm báo đang bật — Nhấn để tắt tiếng'
                  : 'Âm báo đang tắt — Nhấn để bật tiếng'
              }
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-control border text-xs font-medium transition-colors ${
                audioSettings.enabled
                  ? 'bg-status-success/15 border-status-success/40 text-status-success'
                  : 'bg-bg-surface border-border-subtle text-text-muted hover:text-text-primary'
              }`}
            >
              {audioSettings.enabled ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" />
              )}
              <span className="hidden xl:inline">
                {audioSettings.enabled ? 'Âm bật' : 'Đã tắt'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleTestSpeaker()}
              aria-label="Thử loa"
              title="Phát thử âm báo qua loa máy tính"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-control bg-bg-surface hover:bg-bg-muted border border-border-subtle text-xs font-medium text-text-primary transition-colors"
            >
              <BellRing className="w-3.5 h-3.5 text-accent-primary" />
              <span>Thử loa</span>
            </button>

            <button
              type="button"
              onClick={() => setIsAudioPanelOpen((prev) => !prev)}
              aria-expanded={isAudioPanelOpen}
              aria-label="Cài đặt âm thanh chi tiết"
              title="Chọn kiểu chuông & âm lượng"
              className={`p-1.5 rounded-control border text-xs transition-colors ${
                isAudioPanelOpen
                  ? 'bg-accent-soft border-accent-primary/40 text-accent-primary'
                  : 'bg-bg-surface hover:bg-bg-muted border-border-subtle text-text-secondary'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Thanh tiến trình đổi màu (Xanh dương >15s -> Vàng 15s cuối -> Xanh lá khi hết giờ) */}
        <div
          role="progressbar"
          aria-label="Tiến trình thời gian nghỉ"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={timer.progressPercent}
          data-color-stage={colorStage}
          className="mt-2 h-1.5 w-full rounded-full bg-bg-muted overflow-hidden"
        >
          <div
            className={`h-full transition-all duration-200 rounded-full ${progressBarClass}`}
            style={{ width: `${timer.progressPercent}%` }}
          />
        </div>
      </section>

      {/* Bảng tùy chỉnh kiểu chuông & âm lượng lưu vào UserProfile */}
      {isAudioPanelOpen && (
        <div
          role="dialog"
          aria-label="Tùy chỉnh âm thanh bộ đếm nghỉ"
          className="absolute right-0 top-full mt-2 w-72 p-3.5 rounded-card bg-bg-surface border border-border-strong shadow-xl z-50 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-text-primary">Tùy chọn âm thanh loa</span>
            <button
              type="button"
              onClick={() => setIsAudioPanelOpen(false)}
              className="text-[11px] text-text-muted hover:text-text-primary"
            >
              Đóng
            </button>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="text-text-secondary font-medium">Kiểu âm báo hết giờ</span>
            <select
              value={audioSettings.tone}
              onChange={(e) =>
                void onUpdateAudioSettings({ tone: e.target.value as AudioTone })
              }
              className="w-full px-2.5 py-1.5 rounded-control bg-bg-elevated border border-border-subtle text-xs text-text-primary outline-none focus:border-accent-primary"
            >
              {TONE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.labelVi}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-text-secondary font-medium">Âm lượng loa</span>
              <span className="font-mono tabular-nums text-text-primary font-semibold">
                {Math.round(audioSettings.volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audioSettings.volume}
              onChange={(e) =>
                void onUpdateAudioSettings({ volume: Number(e.target.value) })
              }
              className="w-full accent-accent-primary"
            />
          </label>

          <label className="flex items-center gap-2 text-xs text-text-primary cursor-pointer">
            <input
              type="checkbox"
              checked={audioSettings.countdownTickEnabled}
              onChange={(e) =>
                void onUpdateAudioSettings({ countdownTickEnabled: e.target.checked })
              }
              className="w-4 h-4 accent-accent-primary rounded"
            />
            <span>Phát tiếng tick nhẹ ở 3 giây cuối</span>
          </label>

          {speakerFeedbackVi && (
            <p className="text-[11px] text-status-info bg-status-info/10 border border-status-info/30 rounded-control px-2.5 py-1.5">
              {speakerFeedbackVi}
            </p>
          )}
        </div>
      )}

      {!isAudioPanelOpen && speakerFeedbackVi && (
        <div className="mt-1 text-[11px] text-status-info text-right">{speakerFeedbackVi}</div>
      )}
    </div>
  );
};
