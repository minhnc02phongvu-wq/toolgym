import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileUp,
  RotateCcw,
  Save,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  DifficultyLevel,
  Gender,
  TrainingGoal,
  UserProfile,
  WeightUnit,
} from '@/domain/schemas';
import { loggerService, type LogEntry } from '@/services/loggerService';
import type { BackupExportResult, ProgressCallback } from '@/storage/jsonBackupService';
import { ModalDialog } from '@/components/common/ModalDialog';
import { ProgressBar } from '@/components/common/ProgressBar';

interface SettingsBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  onSaveProfile: (updates: Partial<UserProfile>) => Promise<void>;
  onExportBackup: (onProgress?: ProgressCallback) => Promise<BackupExportResult>;
  onImportBackup: (jsonText: string, onProgress?: ProgressCallback) => Promise<void>;
  onResetDatabase: () => Promise<void>;
}

/**
 * Hộp thoại chỉnh sửa hồ sơ người tập, xuất/nhập sao lưu JSON có thanh tiến trình và nhật ký hệ thống.
 */
export const SettingsBackupModal: React.FC<SettingsBackupModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  onSaveProfile,
  onExportBackup,
  onImportBackup,
  onResetDatabase,
}) => {
  const [displayName, setDisplayName] = useState(userProfile.displayName);
  const [gender, setGender] = useState<Gender>(userProfile.gender);
  const [bodyWeightKg, setBodyWeightKg] = useState(String(userProfile.bodyWeightKg));
  const [heightCm, setHeightCm] = useState(String(userProfile.heightCm));
  const [preferredUnit, setPreferredUnit] = useState<WeightUnit>(userProfile.preferredUnit);
  const [goal, setGoal] = useState<TrainingGoal>(userProfile.goal);
  const [experienceLevel, setExperienceLevel] = useState<DifficultyLevel>(
    userProfile.experienceLevel
  );
  const [weeklyTargetSessions, setWeeklyTargetSessions] = useState(
    String(userProfile.weeklyTargetSessions)
  );
  const [defaultSessionMinutes, setDefaultSessionMinutes] = useState(
    String(userProfile.defaultSessionMinutes)
  );

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [backupProgress, setBackupProgress] = useState<number | null>(null);
  const [backupStatusVi, setBackupStatusVi] = useState<string>('');
  const [backupErrorVi, setBackupErrorVi] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [logs, setLogs] = useState<readonly LogEntry[]>(() => loggerService.getLogs());

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDisplayName(userProfile.displayName);
      setGender(userProfile.gender);
      setBodyWeightKg(String(userProfile.bodyWeightKg));
      setHeightCm(String(userProfile.heightCm));
      setPreferredUnit(userProfile.preferredUnit);
      setGoal(userProfile.goal);
      setExperienceLevel(userProfile.experienceLevel);
      setWeeklyTargetSessions(String(userProfile.weeklyTargetSessions));
      setDefaultSessionMinutes(String(userProfile.defaultSessionMinutes));
      setBackupErrorVi(null);
      setConfirmReset(false);
      setLogs(loggerService.getLogs());
    }
  }, [isOpen, userProfile]);

  useEffect(() => {
    return loggerService.subscribe(() => {
      setLogs(loggerService.getLogs());
    });
  }, []);

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      await onSaveProfile({
        displayName: displayName.trim() || 'Người tập Tool Gym',
        gender,
        bodyWeightKg: Number(bodyWeightKg) || 70,
        heightCm: Number(heightCm) || 170,
        preferredUnit,
        goal,
        experienceLevel,
        weeklyTargetSessions: Number(weeklyTargetSessions) || 4,
        defaultSessionMinutes: Number(defaultSessionMinutes) || 60,
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleExportClick = async () => {
    setBackupErrorVi(null);
    setBackupProgress(0);
    setBackupStatusVi('Đang chuẩn bị xuất dữ liệu...');
    try {
      const result = await onExportBackup((percent, message) => {
        setBackupProgress(percent);
        setBackupStatusVi(message);
      });
      const blob = new Blob([result.jsonContent], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = result.fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setBackupErrorVi(
        error instanceof Error ? error.message : 'Không thể xuất tệp sao lưu JSON.'
      );
      setBackupProgress(null);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setBackupErrorVi(null);
    setBackupProgress(5);
    setBackupStatusVi(`Đang đọc tệp ${file.name}...`);

    try {
      const text = await file.text();
      await onImportBackup(text, (percent, message) => {
        setBackupProgress(percent);
        setBackupStatusVi(message);
      });
    } catch (error) {
      setBackupErrorVi(
        error instanceof Error ? error.message : 'Tệp sao lưu không hợp lệ hoặc bị hỏng.'
      );
      setBackupProgress(null);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmReset = async () => {
    await onResetDatabase();
    setConfirmReset(false);
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      titleVi="Hồ sơ cá nhân & Quản lý dữ liệu"
      subtitleVi="Mọi thông số và nhật ký được lưu cục bộ trên thiết bị của bạn."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-6">
        {/* Form hồ sơ người tập */}
        <form onSubmit={handleSubmitProfile} className="space-y-4">
          <h3 className="text-sm font-bold uppercase tracking-wider text-text-secondary">
            1. Thông tin hồ sơ cơ bản
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <label className="space-y-1 text-xs">
              <span className="text-text-secondary font-medium">Tên hiển thị</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={60}
                required
                className="w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary tap-target"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-text-secondary font-medium">Đơn vị tạ ưa thích</span>
              <select
                value={preferredUnit}
                onChange={(e) => setPreferredUnit(e.target.value as WeightUnit)}
                className="w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary tap-target"
              >
                <option value="kg">Kilôgam (kg)</option>
                <option value="lb">Pound (lb)</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-text-secondary font-medium">Cân nặng (kg)</span>
              <input
                type="number"
                min={25}
                max={300}
                step="0.5"
                value={bodyWeightKg}
                onChange={(e) => setBodyWeightKg(e.target.value)}
                className="w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm font-mono tabular-nums text-text-primary tap-target"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-text-secondary font-medium">Chiều cao (cm)</span>
              <input
                type="number"
                min={100}
                max={250}
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm font-mono tabular-nums text-text-primary tap-target"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-text-secondary font-medium">Mục tiêu chính</span>
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value as TrainingGoal)}
                className="w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary tap-target"
              >
                <option value="hypertrophy">Tăng cơ bắp (Hypertrophy)</option>
                <option value="strength">Tăng sức mạnh tối đa (Strength)</option>
                <option value="fat_loss">Giảm mỡ & Giữ cơ</option>
                <option value="general_fitness">Thể lực tổng quát</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-text-secondary font-medium">Trình độ tập luyện</span>
              <select
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as DifficultyLevel)}
                className="w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary tap-target"
              >
                <option value="beginner">Mới bắt đầu (Dưới 6 tháng)</option>
                <option value="intermediate">Trung cấp (6 tháng - 2 năm)</option>
                <option value="advanced">Nâng cao (Trên 2 năm)</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-text-secondary font-medium">Số buổi tập mục tiêu / tuần</span>
              <input
                type="number"
                min={1}
                max={7}
                value={weeklyTargetSessions}
                onChange={(e) => setWeeklyTargetSessions(e.target.value)}
                className="w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm font-mono tabular-nums text-text-primary tap-target"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-text-secondary font-medium">Thời lượng mỗi buổi (phút)</span>
              <input
                type="number"
                min={15}
                max={180}
                step={5}
                value={defaultSessionMinutes}
                onChange={(e) => setDefaultSessionMinutes(e.target.value)}
                className="w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm font-mono tabular-nums text-text-primary tap-target"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-text-secondary font-medium">Giới tính tham chiếu</span>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
                className="w-full px-3 py-2 rounded-control bg-bg-elevated border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary tap-target"
              >
                <option value="male">Nam</option>
                <option value="female">Nữ</option>
                <option value="other">Khác</option>
              </select>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSavingProfile}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-control bg-accent-primary hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-semibold transition-colors tap-target"
            >
              <Save className="w-4 h-4" />
              {isSavingProfile ? 'Đang lưu...' : 'Lưu thông tin hồ sơ'}
            </button>
          </div>
        </form>

        <hr className="border-border-subtle" />

        {/* Sao lưu & Khôi phục JSON */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-text-secondary">
            2. Sao lưu & Khôi phục dữ liệu (JSON)
          </h3>
          <p className="text-xs text-text-secondary leading-relaxed">
            Xuất toàn bộ giáo án, nhật ký tập luyện và cấu hình ra tệp JSON để sao lưu hoặc chuyển
            sang thiết bị khác. Hệ thống tự động kiểm tra checksum và chống mã độc cấu trúc.
          </p>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExportClick}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-strong text-sm font-medium text-text-primary transition-colors tap-target"
            >
              <Download className="w-4 h-4 text-accent-primary" />
              Xuất bản sao lưu JSON
            </button>

            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-strong text-sm font-medium text-text-primary cursor-pointer transition-colors tap-target">
              <FileUp className="w-4 h-4 text-status-success" />
              <span>Nhập từ tệp JSON</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
          </div>

          {backupProgress !== null && (
            <div className="p-3 rounded-control bg-bg-elevated border border-border-subtle">
              <ProgressBar
                value={backupProgress}
                labelVi={backupStatusVi}
                tone={backupProgress === 100 ? 'success' : 'primary'}
              />
            </div>
          )}

          {backupErrorVi && (
            <div className="p-3 rounded-control bg-status-danger/15 border border-status-danger/40 text-xs text-status-danger flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{backupErrorVi}</span>
            </div>
          )}
        </div>

        <hr className="border-border-subtle" />

        {/* Nhật ký hệ thống (Ring Buffer 200 log) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold uppercase tracking-wider text-text-secondary flex items-center gap-2">
              <Terminal className="w-4 h-4" />
              3. Nhật ký chẩn đoán hệ thống ({logs.length}/200)
            </h3>
            <button
              type="button"
              onClick={() => loggerService.clear()}
              className="inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-primary"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Xóa nhật ký
            </button>
          </div>
          <div className="max-h-36 overflow-y-auto rounded-control bg-bg-primary border border-border-subtle p-2.5 font-mono text-[11px] space-y-1">
            {logs.length === 0 ? (
              <div className="text-text-muted">Chưa có sự kiện nào được ghi nhận.</div>
            ) : (
              [...logs].reverse().map((entry) => (
                <div key={entry.id} className="leading-snug">
                  <span className="text-text-muted">{entry.timestamp.slice(11, 19)}</span>{' '}
                  <span
                    className={
                      entry.level === 'ERROR'
                        ? 'text-status-danger font-bold'
                        : entry.level === 'WARN'
                          ? 'text-status-warning font-semibold'
                          : 'text-status-info'
                    }
                  >
                    [{entry.level}]
                  </span>{' '}
                  <span className="text-text-secondary">[{entry.context}]</span>{' '}
                  <span className="text-text-primary">{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <hr className="border-border-subtle" />

        {/* Vùng đặt lại dữ liệu mặc định */}
        <div className="p-3.5 rounded-control bg-status-danger/10 border border-status-danger/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-status-danger">Đặt lại dữ liệu gốc</p>
            <p className="text-xs text-text-secondary">
              Xóa toàn bộ nhật ký tập, giáo án và đưa hồ sơ về mặc định ban đầu.
            </p>
          </div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control border border-status-danger/50 text-status-danger hover:bg-status-danger/20 text-xs font-semibold shrink-0 tap-target"
            >
              <RotateCcw className="w-4 h-4" />
              Đặt lại dữ liệu
            </button>
          ) : (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-3 py-2 rounded-control bg-status-danger text-white text-xs font-semibold tap-target"
              >
                Xác nhận xóa hết
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-2 rounded-control bg-bg-elevated text-text-secondary text-xs font-medium tap-target"
              >
                Hủy
              </button>
            </div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
};
