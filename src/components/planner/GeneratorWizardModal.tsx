import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Clock,
  Dumbbell,
  ShieldAlert,
  Sparkles,
  Target,
  Wrench,
} from 'lucide-react';
import { ALL_EXERCISES } from '@/data/exercises';
import { INJURY_GUIDELINES } from '@/data/presets/injuryGuidelines';
import { evaluateCombinedAvailability } from '@/domain/engines/injuryFilterEngine';
import {
  SESSION_DURATION_OPTIONS,
  computeExerciseBudgetForDuration,
  generateWorkoutPlan,
  type SessionDurationOption,
} from '@/domain/engines/workoutGeneratorEngine';
import type {
  EquipmentProfile,
  InjuryRecord,
  TrainingGoal,
  UserProfile,
  WorkoutPlan,
  WorkoutSessionLog,
  WorkoutSplit,
} from '@/domain/schemas';
import { ModalDialog } from '@/components/common/ModalDialog';
import { ProgressBar } from '@/components/common/ProgressBar';

interface GeneratorWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  equipmentProfile: EquipmentProfile;
  injuryProfile: readonly InjuryRecord[];
  activeSplit: WorkoutSplit;
  recentLogs: readonly WorkoutSessionLog[];
  onPlanGenerated: (plan: WorkoutPlan) => Promise<void>;
}

const GOAL_CHOICES: readonly {
  value: TrainingGoal;
  titleVi: string;
  descVi: string;
}[] = [
  {
    value: 'hypertrophy',
    titleVi: 'Tăng cơ bắp (Hypertrophy)',
    descVi: '8–12 rep • 3–4 hiệp • Tối ưu phát triển kích thước cơ',
  },
  {
    value: 'strength',
    titleVi: 'Sức mạnh tối đa (Strength)',
    descVi: '3–6 rep • 4–5 hiệp • Tạ nặng, nghỉ lâu (2–3 phút)',
  },
  {
    value: 'fat_loss',
    titleVi: 'Giảm mỡ & Giữ cơ',
    descVi: '12–18 rep • 3 hiệp • Nhịp độ nhanh, tiêu hao cao',
  },
  {
    value: 'general_fitness',
    titleVi: 'Thể lực tổng quát',
    descVi: '8–12 rep • 3 hiệp • Cân bằng sức khỏe & độ bền',
  },
];

const SEVERITY_LABELS_VI: Record<InjuryRecord['severity'], string> = {
  mild: 'Nhẹ',
  moderate: 'Trung bình',
  severe: 'Nặng',
};

/**
 * Chuẩn hóa thời lượng mặc định của người dùng về 1 trong 5 mốc chuẩn (30/45/60/75/90).
 */
function snapToDurationOption(minutes: number): SessionDurationOption {
  let closest: SessionDurationOption = 60;
  let minDiff = Number.POSITIVE_INFINITY;
  for (const option of SESSION_DURATION_OPTIONS) {
    const diff = Math.abs(minutes - option);
    if (diff < minDiff) {
      minDiff = diff;
      closest = option;
    }
  }
  return closest;
}

/**
 * Hộp thoại thuật sĩ sinh giáo án tự động (Smart Workout Generator Wizard):
 * - Chọn mục tiêu, thời gian rảnh mỗi buổi (30/45/60/75/90 phút).
 * - Xem trước tóm tắt thiết bị (#1), chấn thương (#2), lịch chia nhóm cơ (#3) đang áp dụng.
 * - Bấm "Sinh giáo án tự động" để chạy Engine và lưu làm giáo án kích hoạt.
 */
export const GeneratorWizardModal: React.FC<GeneratorWizardModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  equipmentProfile,
  injuryProfile,
  activeSplit,
  recentLogs,
  onPlanGenerated,
}) => {
  const [selectedGoal, setSelectedGoal] = useState<TrainingGoal>(userProfile.goal);
  const [selectedMinutes, setSelectedMinutes] = useState<SessionDurationOption>(() =>
    snapToDurationOption(userProfile.defaultSessionMinutes)
  );
  const [customPlanName, setCustomPlanName] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [progressValue, setProgressValue] = useState<number>(0);
  const [errorVi, setErrorVi] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedGoal(userProfile.goal);
      setSelectedMinutes(snapToDurationOption(userProfile.defaultSessionMinutes));
      setCustomPlanName('');
      setIsGenerating(false);
      setProgressValue(0);
      setErrorVi(null);
    }
  }, [isOpen, userProfile.goal, userProfile.defaultSessionMinutes]);

  const activeInjuries = useMemo(
    () => injuryProfile.filter((item) => item.isActive),
    [injuryProfile]
  );

  const combinedAvailability = useMemo(
    () => evaluateCombinedAvailability(ALL_EXERCISES, equipmentProfile, injuryProfile),
    [equipmentProfile, injuryProfile]
  );

  const estimatedBudgetPreview = useMemo(
    () => computeExerciseBudgetForDuration(selectedMinutes, 10, selectedGoal),
    [selectedMinutes, selectedGoal]
  );

  const handleGenerate = async () => {
    setErrorVi(null);
    setIsGenerating(true);
    setProgressValue(25);

    try {
      // Nhường một frame để hiển thị thanh tiến trình mượt mà
      await new Promise((resolve) => setTimeout(resolve, 60));
      setProgressValue(65);

      const result = generateWorkoutPlan(
        {
          userProfile,
          equipmentProfile,
          injuryProfile,
          split: activeSplit,
          sessionDurationMinutes: selectedMinutes,
          recentLogs,
          goalOverride: selectedGoal,
          planNameVi: customPlanName.trim() || undefined,
        },
        ALL_EXERCISES
      );

      setProgressValue(90);
      await onPlanGenerated(result.plan);
      setProgressValue(100);
      onClose();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Không thể sinh giáo án tự động lúc này.';
      setErrorVi(message);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      titleVi="Trình sinh giáo án tự động (Smart Workout Generator)"
      subtitleVi="Tối ưu bài tập, số hiệp, số lần lặp và mức tạ theo hồ sơ thiết bị, chấn thương và thời gian rảnh."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Bước 1: Chọn mục tiêu tập luyện */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-accent-primary flex items-center gap-1.5">
            <Target className="w-4 h-4" />
            1. Mục tiêu tập luyện ưu tiên
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {GOAL_CHOICES.map((choice) => {
              const active = selectedGoal === choice.value;
              return (
                <button
                  key={choice.value}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setSelectedGoal(choice.value)}
                  className={`text-left p-3 rounded-control border transition-colors tap-target ${
                    active
                      ? 'bg-accent-soft border-accent-primary text-text-primary'
                      : 'bg-bg-elevated/60 border-border-subtle hover:bg-bg-elevated text-text-secondary'
                  }`}
                >
                  <div className="text-sm font-bold text-text-primary">{choice.titleVi}</div>
                  <div className="text-xs text-text-secondary mt-0.5">{choice.descVi}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Bước 2: Chọn thời gian rảnh mỗi buổi */}
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-accent-primary flex items-center gap-1.5">
              <Clock className="w-4 h-4" />
              2. Thời gian rảnh mỗi buổi tập
            </h3>
            <span className="text-xs text-text-secondary">
              Ngân sách dự kiến:{' '}
              <strong className="text-text-primary font-mono">
                tối đa {estimatedBudgetPreview} bài/buổi
              </strong>{' '}
              (không vượt giới hạn ngày của lịch chia nhóm cơ)
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {SESSION_DURATION_OPTIONS.map((minutes) => {
              const active = selectedMinutes === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  disabled={isGenerating}
                  onClick={() => setSelectedMinutes(minutes)}
                  className={`py-2.5 px-2 rounded-control border font-mono tabular-nums text-sm font-bold transition-colors tap-target ${
                    active
                      ? 'bg-accent-primary border-accent-primary text-white'
                      : 'bg-bg-elevated/60 border-border-subtle text-text-primary hover:bg-bg-elevated'
                  }`}
                >
                  {minutes} phút
                </button>
              );
            })}
          </div>
        </section>

        {/* Bước 3: Tên giáo án tùy chọn */}
        <section className="space-y-1.5">
          <label htmlFor="wizard-plan-name" className="block text-xs font-semibold text-text-secondary">
            Tên giáo án (tùy chọn — để trống để tự đặt theo thông số)
          </label>
          <input
            id="wizard-plan-name"
            type="text"
            value={customPlanName}
            disabled={isGenerating}
            onChange={(e) => setCustomPlanName(e.target.value)}
            maxLength={120}
            placeholder="Ví dụ: Giáo án Upper/Lower 60 phút mùa hè..."
            className="w-full px-3.5 py-2.5 rounded-control bg-bg-primary border border-border-subtle focus:border-accent-primary outline-none text-sm tap-target"
          />
        </section>

        {/* Bước 4: Xem trước tóm tắt thiết bị / chấn thương / split đang áp dụng */}
        <section className="p-4 rounded-card bg-bg-elevated/60 border border-border-subtle space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            Tóm tắt điều kiện lọc đang áp dụng
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-control bg-bg-surface border border-border-subtle space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-text-primary">
                <Calendar className="w-4 h-4 text-accent-primary shrink-0" />
                <span>Lịch chia nhóm cơ</span>
              </div>
              <div className="text-text-secondary font-medium">{activeSplit.nameVi}</div>
              <div className="text-text-muted font-mono">
                {activeSplit.days.length} buổi/tuần
              </div>
            </div>

            <div className="p-3 rounded-control bg-bg-surface border border-border-subtle space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-text-primary">
                <Wrench className="w-4 h-4 text-status-info shrink-0" />
                <span>Thiết bị khả dụng</span>
              </div>
              <div className="text-text-secondary font-medium">{equipmentProfile.nameVi}</div>
              <div className="text-text-muted font-mono">
                {equipmentProfile.availableEquipment.length} thiết bị •{' '}
                {combinedAvailability.equipmentAvailableCount}/{ALL_EXERCISES.length} bài khớp
              </div>
            </div>

            <div className="p-3 rounded-control bg-bg-surface border border-border-subtle space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-text-primary">
                <ShieldAlert
                  className={`w-4 h-4 shrink-0 ${
                    activeInjuries.length > 0 ? 'text-status-warning' : 'text-status-success'
                  }`}
                />
                <span>Bảo vệ chấn thương</span>
              </div>
              {activeInjuries.length === 0 ? (
                <div className="text-status-success font-medium">
                  Không có vùng chấn thương đang bật
                </div>
              ) : (
                <div className="text-text-secondary space-y-0.5">
                  {activeInjuries.slice(0, 3).map((injury) => (
                    <div key={injury.id} className="truncate">
                      • {INJURY_GUIDELINES[injury.region]?.nameVi ?? injury.region} (
                      {SEVERITY_LABELS_VI[injury.severity]})
                    </div>
                  ))}
                  {activeInjuries.length > 3 && (
                    <div className="text-text-muted">
                      +{activeInjuries.length - 3} vùng khác
                    </div>
                  )}
                </div>
              )}
              <div className="text-text-muted font-mono">
                Còn {combinedAvailability.combinedAllowedCount} bài khả thi an toàn
              </div>
            </div>
          </div>

          {combinedAvailability.isCriticallyLow && (
            <div className="p-3 rounded-control bg-status-warning/15 border border-status-warning/40 flex items-start gap-2 text-xs text-text-primary">
              <AlertTriangle className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
              <span>
                Số bài tập thỏa mãn đồng thời Thiết bị + Chấn thương hiện chỉ còn{' '}
                <strong>{combinedAvailability.combinedAllowedCount} bài</strong>. Giáo án sinh ra sẽ
                ghi chú rõ các buổi bị thiếu bài và tuyệt đối không đưa bài chống chỉ định vào.
              </span>
            </div>
          )}
        </section>

        {isGenerating && (
          <ProgressBar
            value={progressValue}
            labelVi="Đang lọc bài tập, xếp nhóm cơ và tính toán mức tạ..."
          />
        )}

        {errorVi && (
          <div className="p-3 rounded-control bg-status-danger/15 border border-status-danger/50 text-xs text-status-danger font-medium">
            {errorVi}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-3 pt-2 border-t border-border-subtle">
          <button
            type="button"
            disabled={isGenerating}
            onClick={onClose}
            className="px-4 py-2.5 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-sm font-medium text-text-secondary tap-target"
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            disabled={isGenerating}
            onClick={handleGenerate}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-bold tap-target"
          >
            <Sparkles className="w-4 h-4" />
            <Dumbbell className="w-4 h-4" />
            {isGenerating ? 'Đang sinh giáo án...' : 'Sinh giáo án tự động'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
};
