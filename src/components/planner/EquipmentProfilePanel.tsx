import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Dumbbell,
  Filter,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Wrench,
} from 'lucide-react';
import { EQUIPMENT_LABELS_VI, MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import { ALL_EXERCISES } from '@/data/exercises';
import {
  CORE_EQUIPMENT_IDS,
  EQUIPMENT_PRESET_MAP,
  OPTIONAL_EQUIPMENT_IDS,
  cloneEquipmentProfileAsCustom,
  createEquipmentPresetProfile,
} from '@/data/presets/equipmentPresets';
import {
  roundWeightToEquipment,
  summarizeEquipmentCoverage,
} from '@/domain/engines/equipmentFilterEngine';
import {
  formatBilingualExerciseName,
  type EquipmentId,
  type EquipmentProfile,
  type MuscleGroupId,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';
import { ProgressBar } from '@/components/common/ProgressBar';

interface EquipmentProfilePanelProps {
  profiles: readonly EquipmentProfile[];
  activeProfileId: string;
  onSaveEquipmentState: (
    nextProfiles: readonly EquipmentProfile[],
    activeProfileId: string,
    toastTitleVi?: string
  ) => Promise<void>;
}

const COMMON_DUMBBELL_CHIPS_KG: readonly number[] = [
  2, 4, 6, 8, 10, 12, 12.5, 14, 15, 16, 17.5, 18, 20, 22.5, 25, 27.5, 30, 32.5, 35, 37.5, 40, 45,
  50,
];

const BARBELL_INCREMENT_OPTIONS: readonly number[] = [1.25, 2.5, 5];

/**
 * Bảng quản lý bộ dụng cụ tập luyện (Equipment Profile Manager):
 * - Chọn nhanh 4 bộ Preset chuẩn hoặc nhân bản/tạo mới cấu hình tùy chỉnh.
 * - Cấu hình chi tiết 12 thiết bị chính + phụ kiện, dải tạ đơn & bước nhảy tạ đòn.
 * - Xem ngay số lượng bài tập khả dụng và danh sách xem trước theo 14 nhóm cơ.
 */
export const EquipmentProfilePanel: React.FC<EquipmentProfilePanelProps> = ({
  profiles,
  activeProfileId,
  onSaveEquipmentState,
}) => {
  const activeFromDb = useMemo(
    () => profiles.find((item) => item.id === activeProfileId) ?? profiles[0]!,
    [profiles, activeProfileId]
  );

  const [selectedId, setSelectedId] = useState<string>(activeFromDb.id);
  const [draftProfile, setDraftProfile] = useState<EquipmentProfile>(activeFromDb);
  const [customDumbbellInput, setCustomDumbbellInput] = useState<string>('');
  const [previewMuscleFilter, setPreviewMuscleFilter] = useState<MuscleGroupId | 'all'>('all');
  const [previewMode, setPreviewMode] = useState<'available' | 'missing'>('available');
  const [sampleTargetWeightKg, setSampleTargetWeightKg] = useState<string>('21.3');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [validationErrorVi, setValidationErrorVi] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Đồng bộ lại bản nháp khi dữ liệu DB thay đổi từ bên ngoài (ví dụ sau Reset hoặc Import)
  useEffect(() => {
    const matched = profiles.find((item) => item.id === activeProfileId) ?? profiles[0];
    if (matched) {
      setSelectedId(matched.id);
      setDraftProfile({
        ...matched,
        availableEquipment: [...matched.availableEquipment],
        dumbbellWeightsKg: [...matched.dumbbellWeightsKg],
      });
      setValidationErrorVi(null);
    }
  }, [activeProfileId, profiles]);

  const selectedSourceProfile = useMemo(
    () => profiles.find((item) => item.id === selectedId) ?? activeFromDb,
    [profiles, selectedId, activeFromDb]
  );

  const hasUnsavedChanges = useMemo(() => {
    const eqChanged =
      JSON.stringify([...draftProfile.availableEquipment].sort()) !==
      JSON.stringify([...selectedSourceProfile.availableEquipment].sort());
    const dbChanged =
      JSON.stringify([...draftProfile.dumbbellWeightsKg].sort((a, b) => a - b)) !==
      JSON.stringify([...selectedSourceProfile.dumbbellWeightsKg].sort((a, b) => a - b));
    return (
      draftProfile.id !== activeProfileId ||
      draftProfile.nameVi !== selectedSourceProfile.nameVi ||
      draftProfile.descriptionVi !== selectedSourceProfile.descriptionVi ||
      draftProfile.barbellIncrementKg !== selectedSourceProfile.barbellIncrementKg ||
      eqChanged ||
      dbChanged
    );
  }, [draftProfile, selectedSourceProfile, activeProfileId]);

  // Tính toán độ phủ bài tập theo thời gian thực dựa trên draftProfile
  const coverage = useMemo(
    () => summarizeEquipmentCoverage(ALL_EXERCISES, draftProfile),
    [draftProfile]
  );

  const previewAvailableExercises = useMemo(() => {
    if (previewMuscleFilter === 'all') {
      return coverage.availableExercises;
    }
    return coverage.availableExercises.filter((ex) =>
      ex.primaryMuscles.includes(previewMuscleFilter)
    );
  }, [coverage.availableExercises, previewMuscleFilter]);

  const previewMissingExercises = useMemo(() => {
    if (previewMuscleFilter === 'all') {
      return coverage.unavailableExercises;
    }
    return coverage.unavailableExercises.filter((item) =>
      item.exercise.primaryMuscles.includes(previewMuscleFilter)
    );
  }, [coverage.unavailableExercises, previewMuscleFilter]);

  // Tính thử nghiệm làm tròn tạ cho bài tập mẫu tạ đơn & tạ đòn
  const roundingPreview = useMemo(() => {
    const parsedWeight = Number(sampleTargetWeightKg);
    const dbExercise = ALL_EXERCISES.find((ex) => ex.requiredEquipment.includes('dumbbell'));
    const bbExercise = ALL_EXERCISES.find((ex) => ex.requiredEquipment.includes('barbell'));

    return {
      dumbbellRoundedKg: dbExercise
        ? roundWeightToEquipment(parsedWeight, dbExercise, draftProfile)
        : 0,
      barbellRoundedKg: bbExercise
        ? roundWeightToEquipment(parsedWeight, bbExercise, draftProfile)
        : 0,
    };
  }, [sampleTargetWeightKg, draftProfile]);

  const handleSelectProfileCard = async (profile: EquipmentProfile) => {
    setValidationErrorVi(null);
    setConfirmDeleteId(null);
    setSelectedId(profile.id);
    setDraftProfile({
      ...profile,
      availableEquipment: [...profile.availableEquipment],
      dumbbellWeightsKg: [...profile.dumbbellWeightsKg],
    });
    // Nếu không có thay đổi dở dang thì áp dụng chuyển ngay bộ dụng cụ
    if (profile.id !== activeProfileId) {
      setIsSaving(true);
      try {
        await onSaveEquipmentState(
          profiles,
          profile.id,
          'Đã chuyển bộ dụng cụ tập luyện'
        );
      } finally {
        setIsSaving(false);
      }
    }
  };

  const handleToggleEquipment = (equipmentId: EquipmentId) => {
    setValidationErrorVi(null);
    setDraftProfile((prev) => {
      const exists = prev.availableEquipment.includes(equipmentId);
      let nextEquipment: EquipmentId[];

      if (exists) {
        if (prev.availableEquipment.length <= 1) {
          setValidationErrorVi('Phải giữ lại ít nhất 1 thiết bị hoặc Trọng lượng cơ thể.');
          return prev;
        }
        nextEquipment = prev.availableEquipment.filter((id) => id !== equipmentId);
      } else {
        nextEquipment = [...prev.availableEquipment, equipmentId];
      }

      return {
        ...prev,
        availableEquipment: nextEquipment,
      };
    });
  };

  const handleSelectAllCoreEquipment = () => {
    setValidationErrorVi(null);
    setDraftProfile((prev) => ({
      ...prev,
      availableEquipment: Array.from(
        new Set([...prev.availableEquipment, ...CORE_EQUIPMENT_IDS])
      ),
    }));
  };

  const handleResetToBodyweightOnly = () => {
    setValidationErrorVi(null);
    setDraftProfile((prev) => ({
      ...prev,
      availableEquipment: ['bodyweight'],
    }));
  };

  const handleToggleDumbbellChip = (weightKg: number) => {
    setValidationErrorVi(null);
    setDraftProfile((prev) => {
      const exists = prev.dumbbellWeightsKg.some((w) => Math.abs(w - weightKg) < 0.01);
      const nextWeights = exists
        ? prev.dumbbellWeightsKg.filter((w) => Math.abs(w - weightKg) >= 0.01)
        : [...prev.dumbbellWeightsKg, weightKg].sort((a, b) => a - b);

      return {
        ...prev,
        dumbbellWeightsKg: nextWeights,
      };
    });
  };

  const handleAddCustomDumbbellWeight = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(customDumbbellInput);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 150) {
      setValidationErrorVi('Mức tạ đơn thêm mới phải lớn hơn 0 kg và tối đa 150 kg.');
      return;
    }

    const rounded = Math.round(parsed * 100) / 100;
    setValidationErrorVi(null);
    setDraftProfile((prev) => {
      if (prev.dumbbellWeightsKg.some((w) => Math.abs(w - rounded) < 0.01)) {
        return prev;
      }
      return {
        ...prev,
        dumbbellWeightsKg: [...prev.dumbbellWeightsKg, rounded].sort((a, b) => a - b),
      };
    });
    setCustomDumbbellInput('');
  };

  const handleApplyEvenDumbbells = () => {
    setValidationErrorVi(null);
    const evenWeights = Array.from({ length: 20 }, (_, index) => (index + 1) * 2);
    setDraftProfile((prev) => ({
      ...prev,
      dumbbellWeightsKg: evenWeights,
    }));
  };

  const handleSaveChanges = async () => {
    const trimmedName = draftProfile.nameVi.trim();
    if (!trimmedName) {
      setValidationErrorVi('Vui lòng nhập tên cho cấu hình bộ dụng cụ.');
      return;
    }
    if (draftProfile.availableEquipment.length === 0) {
      setValidationErrorVi('Cần chọn ít nhất một thiết bị hoặc Trọng lượng cơ thể.');
      return;
    }
    if (
      !Number.isFinite(draftProfile.barbellIncrementKg) ||
      draftProfile.barbellIncrementKg < 0.5 ||
      draftProfile.barbellIncrementKg > 10
    ) {
      setValidationErrorVi('Bước nhảy tạ đòn phải nằm trong khoảng 0.5 kg đến 10 kg.');
      return;
    }

    setValidationErrorVi(null);
    setIsSaving(true);
    try {
      const updatedProfile: EquipmentProfile = {
        ...draftProfile,
        nameVi: trimmedName,
        updatedAt: nowIso(),
      };
      const existsInList = profiles.some((item) => item.id === updatedProfile.id);
      const nextProfiles = existsInList
        ? profiles.map((item) => (item.id === updatedProfile.id ? updatedProfile : item))
        : [...profiles, updatedProfile];

      await onSaveEquipmentState(
        nextProfiles,
        updatedProfile.id,
        'Đã lưu và áp dụng bộ dụng cụ tập luyện'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCloneAsCustom = async () => {
    setValidationErrorVi(null);
    setIsSaving(true);
    try {
      const cloned = cloneEquipmentProfileAsCustom(
        draftProfile,
        `${draftProfile.nameVi} (Tùy chỉnh)`,
        nowIso()
      );
      const nextProfiles = [...profiles, cloned];
      await onSaveEquipmentState(
        nextProfiles,
        cloned.id,
        'Đã nhân bản cấu hình dụng cụ tùy chỉnh'
      );
      setSelectedId(cloned.id);
      setDraftProfile(cloned);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestorePresetDefault = async () => {
    if (!draftProfile.presetId || !EQUIPMENT_PRESET_MAP[draftProfile.presetId]) {
      return;
    }
    setValidationErrorVi(null);
    setIsSaving(true);
    try {
      const restored = createEquipmentPresetProfile(draftProfile.presetId, nowIso());
      const nextProfiles = profiles.map((item) =>
        item.id === restored.id ? restored : item
      );
      await onSaveEquipmentState(
        nextProfiles,
        restored.id,
        'Đã khôi phục thông số chuẩn của Preset'
      );
      setDraftProfile(restored);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCustomProfile = async (profileId: string) => {
    const target = profiles.find((item) => item.id === profileId);
    if (!target || target.isPreset) {
      return;
    }
    setIsSaving(true);
    try {
      const remaining = profiles.filter((item) => item.id !== profileId);
      const fallbackActiveId =
        activeProfileId === profileId ? (remaining[0]?.id ?? 'full-gym') : activeProfileId;
      await onSaveEquipmentState(
        remaining,
        fallbackActiveId,
        'Đã xóa cấu hình dụng cụ tùy chỉnh'
      );
      setConfirmDeleteId(null);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      aria-label="Quản lý bộ dụng cụ tập luyện"
      className="space-y-5 rounded-card bg-bg-surface border border-border-subtle p-5"
    >
      {/* Tiêu đề & Chỉ số khả dụng tức thì */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border-subtle pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Wrench className="w-5 h-5 text-accent-primary" />
            <h2 className="text-lg font-bold">
              Bộ lọc dụng cụ tập luyện (Equipment Profile Manager)
            </h2>
          </div>
          <p className="text-xs text-text-secondary">
            Chọn bộ dụng cụ thực tế tại phòng gym hoặc ở nhà để tự động lọc bài tập phù hợp và làm
            tròn mức tạ theo đúng cặp tạ đơn / bánh tạ hiện có.
          </p>
        </div>

        <div className="p-3.5 rounded-control bg-bg-elevated border border-border-subtle min-w-[270px] space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-text-secondary">Độ phủ bài tập:</span>
            <span className="text-sm font-bold text-accent-primary font-mono tabular-nums">
              {coverage.availableCount} / {coverage.totalCount} bài tập khả dụng
            </span>
          </div>
          <ProgressBar
            value={coverage.coveragePercent}
            labelVi={`${coverage.availableCount} / ${coverage.totalCount} bài tập khả dụng với thiết bị hiện tại`}
            tone={
              coverage.coveragePercent >= 75
                ? 'success'
                : coverage.coveragePercent >= 40
                  ? 'primary'
                  : 'warning'
            }
            size="sm"
          />
        </div>
      </div>

      {/* 1. Chọn nhanh Preset & Danh sách cấu hình */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
            1. Chọn nhanh cấu hình mẫu (Preset) hoặc hồ sơ tùy chỉnh
          </h3>
          <button
            type="button"
            onClick={handleCloneAsCustom}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-strong text-xs font-semibold text-text-primary transition-colors tap-target"
          >
            <Copy className="w-3.5 h-3.5 text-accent-primary" />
            Nhân bản thành cấu hình mới
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {profiles.map((profile) => {
            const isSelected = profile.id === selectedId;
            const isActiveInDb = profile.id === activeProfileId;
            return (
              <div
                key={profile.id}
                className={`rounded-control border p-3.5 transition-colors flex flex-col justify-between gap-2.5 ${
                  isSelected
                    ? 'bg-accent-soft border-accent-primary'
                    : 'bg-bg-elevated/60 border-border-subtle hover:bg-bg-elevated'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void handleSelectProfileCard(profile)}
                  className="text-left space-y-1.5 w-full"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-bold text-text-primary leading-snug">
                      {profile.nameVi}
                    </span>
                    {isActiveInDb && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-status-success/20 text-status-success text-[10px] font-bold shrink-0">
                        <CheckCircle2 className="w-3 h-3" />
                        Đang dùng
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-text-secondary line-clamp-2">
                    {profile.descriptionVi || 'Cấu hình thiết bị tùy chỉnh theo nhu cầu cá nhân.'}
                  </p>
                </button>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border-subtle/70 text-[11px] text-text-muted">
                  <span className="font-mono tabular-nums">
                    {profile.availableEquipment.length} thiết bị •{' '}
                    {profile.isPreset ? 'Preset chuẩn' : 'Tùy chỉnh'}
                  </span>

                  {!profile.isPreset && (
                    <div>
                      {confirmDeleteId === profile.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteCustomProfile(profile.id)}
                            className="px-2 py-0.5 rounded bg-status-danger text-white font-semibold"
                          >
                            Xóa
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-0.5 rounded bg-bg-muted text-text-secondary"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(profile.id)}
                          aria-label={`Xóa cấu hình ${profile.nameVi}`}
                          className="p-1 rounded hover:bg-status-danger/15 text-status-danger"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Chỉnh sửa chi tiết cấu hình đang chọn */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Cột trái: Tên, danh sách checkbox thiết bị, dải tạ */}
        <div className="xl:col-span-7 space-y-5">
          {/* Thông tin tên & mô tả */}
          <div className="p-4 rounded-control bg-bg-elevated/50 border border-border-subtle space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                2. Tùy chỉnh thiết bị & thông số tạ
              </h3>
              {draftProfile.isPreset && draftProfile.presetId && (
                <button
                  type="button"
                  onClick={() => void handleRestorePresetDefault()}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1 text-xs text-text-secondary hover:text-text-primary"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Khôi phục Preset gốc
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="text-text-secondary font-medium">Tên bộ dụng cụ</span>
                <input
                  type="text"
                  value={draftProfile.nameVi}
                  maxLength={80}
                  onChange={(e) =>
                    setDraftProfile((prev) => ({ ...prev, nameVi: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary tap-target"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-text-secondary font-medium">Mô tả ngắn</span>
                <input
                  type="text"
                  value={draftProfile.descriptionVi}
                  maxLength={240}
                  placeholder="Ví dụ: Góc tập tại nhà có ghế và tạ đơn..."
                  onChange={(e) =>
                    setDraftProfile((prev) => ({ ...prev, descriptionVi: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary tap-target"
                />
              </label>
            </div>
          </div>

          {/* Checkbox 12 thiết bị cốt lõi + phụ kiện bổ trợ */}
          <div className="p-4 rounded-control bg-bg-elevated/50 border border-border-subtle space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-text-primary">
                  Danh sách 12 loại thiết bị chính
                </h4>
                <p className="text-[11px] text-text-muted">
                  Tích chọn các thiết bị bạn có thể sử dụng. Bài tập Trọng lượng cơ thể luôn khả dụng.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleSelectAllCoreEquipment}
                  className="px-2.5 py-1 rounded bg-bg-surface border border-border-subtle hover:border-accent-primary text-text-primary"
                >
                  Chọn tất cả (12)
                </button>
                <button
                  type="button"
                  onClick={handleResetToBodyweightOnly}
                  className="px-2.5 py-1 rounded bg-bg-surface border border-border-subtle hover:border-status-warning text-text-secondary"
                >
                  Chỉ Bodyweight
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {CORE_EQUIPMENT_IDS.map((eqId) => {
                const checked = draftProfile.availableEquipment.includes(eqId);
                return (
                  <label
                    key={eqId}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-control border cursor-pointer transition-colors text-xs tap-target ${
                      checked
                        ? 'bg-accent-soft/80 border-accent-primary/60 text-text-primary font-medium'
                        : 'bg-bg-surface border-border-subtle text-text-secondary hover:bg-bg-elevated'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleEquipment(eqId)}
                      className="w-4 h-4 accent-accent-primary rounded"
                    />
                    <span className="truncate">{EQUIPMENT_LABELS_VI[eqId]}</span>
                  </label>
                );
              })}
            </div>

            <div className="pt-2 border-t border-border-subtle/70 space-y-2">
              <div className="text-xs font-semibold text-text-secondary">
                Phụ kiện & thiết bị bổ trợ tùy chọn
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {OPTIONAL_EQUIPMENT_IDS.map((eqId) => {
                  const checked = draftProfile.availableEquipment.includes(eqId);
                  return (
                    <label
                      key={eqId}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-control border cursor-pointer transition-colors text-xs tap-target ${
                        checked
                          ? 'bg-accent-soft/80 border-accent-primary/60 text-text-primary font-medium'
                          : 'bg-bg-surface border-border-subtle text-text-secondary hover:bg-bg-elevated'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleEquipment(eqId)}
                        className="w-4 h-4 accent-accent-primary rounded"
                      />
                      <span className="truncate">{EQUIPMENT_LABELS_VI[eqId]}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Cấu hình dải tạ đơn & bước nhảy tạ đòn */}
          <div className="p-4 rounded-control bg-bg-elevated/50 border border-border-subtle space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-text-primary flex items-center gap-1.5">
                    <Dumbbell className="w-4 h-4 text-accent-primary" />
                    Dải mức tạ đơn sẵn có (kg / quả)
                  </h4>
                  <p className="text-[11px] text-text-muted">
                    Đang có {draftProfile.dumbbellWeightsKg.length} mức tạ đơn. Nếu để trống, hệ thống
                    sẽ làm tròn theo bước mặc định ({draftProfile.dumbbellStepKg} kg).
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={handleApplyEvenDumbbells}
                    className="px-2.5 py-1 rounded bg-bg-surface border border-border-subtle hover:border-accent-primary"
                  >
                    Dải chẵn 2–40 kg
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftProfile((prev) => ({ ...prev, dumbbellWeightsKg: [] }))
                    }
                    className="px-2.5 py-1 rounded bg-bg-surface border border-border-subtle text-text-secondary"
                  >
                    Xóa hết
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {Array.from(
                  new Set([...COMMON_DUMBBELL_CHIPS_KG, ...draftProfile.dumbbellWeightsKg])
                )
                  .sort((a, b) => a - b)
                  .map((weightKg) => {
                    const active = draftProfile.dumbbellWeightsKg.some(
                      (w) => Math.abs(w - weightKg) < 0.01
                    );
                    return (
                      <button
                        key={weightKg}
                        type="button"
                        onClick={() => handleToggleDumbbellChip(weightKg)}
                        className={`px-2.5 py-1 rounded-control text-xs font-mono tabular-nums border transition-colors ${
                          active
                            ? 'bg-accent-primary text-white border-accent-primary font-semibold'
                            : 'bg-bg-surface text-text-secondary border-border-subtle hover:border-border-strong'
                        }`}
                      >
                        {weightKg} kg
                      </button>
                    );
                  })}
              </div>

              <form onSubmit={handleAddCustomDumbbellWeight} className="flex items-center gap-2 pt-1">
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={150}
                  value={customDumbbellInput}
                  onChange={(e) => setCustomDumbbellInput(e.target.value)}
                  placeholder="Thêm mức tạ lẻ (vd: 7.5)"
                  className="w-48 px-3 py-1.5 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-xs font-mono tabular-nums"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-control bg-bg-surface hover:bg-bg-muted border border-border-strong text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Thêm mức tạ
                </button>
              </form>
            </div>

            <hr className="border-border-subtle" />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <span className="text-xs font-bold text-text-primary block">
                  Bước nhảy tạ đòn (Barbell / EZ-Bar)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {BARBELL_INCREMENT_OPTIONS.map((inc) => {
                    const selected = Math.abs(draftProfile.barbellIncrementKg - inc) < 0.01;
                    return (
                      <button
                        key={inc}
                        type="button"
                        onClick={() =>
                          setDraftProfile((prev) => ({ ...prev, barbellIncrementKg: inc }))
                        }
                        className={`px-3 py-1.5 rounded-control text-xs font-mono tabular-nums border ${
                          selected
                            ? 'bg-accent-primary text-white border-accent-primary font-semibold'
                            : 'bg-bg-surface text-text-secondary border-border-subtle'
                        }`}
                      >
                        {inc} kg
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    step="0.25"
                    min={0.5}
                    max={10}
                    aria-label="Bước nhảy tạ đòn tùy chỉnh (kg)"
                    value={draftProfile.barbellIncrementKg}
                    onChange={(e) =>
                      setDraftProfile((prev) => ({
                        ...prev,
                        barbellIncrementKg: Number(e.target.value) || 2.5,
                      }))
                    }
                    className="w-20 px-2.5 py-1.5 rounded-control bg-bg-surface border border-border-subtle text-xs font-mono tabular-nums"
                  />
                </div>
              </div>

              {/* Thử nghiệm làm tròn tạ thực tế */}
              <div className="p-3 rounded-control bg-bg-surface border border-border-subtle space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-text-secondary">
                    Kiểm tra làm tròn tạ (kg):
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    value={sampleTargetWeightKg}
                    onChange={(e) => setSampleTargetWeightKg(e.target.value)}
                    aria-label="Mức tạ mục tiêu kiểm thử làm tròn"
                    className="w-20 px-2 py-1 rounded bg-bg-elevated border border-border-subtle text-xs font-mono tabular-nums text-right"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-text-secondary">
                  <span>Tạ đơn gần nhất:</span>
                  <span className="font-mono font-bold text-accent-primary">
                    {roundingPreview.dumbbellRoundedKg} kg
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-text-secondary">
                  <span>Tạ đòn làm tròn:</span>
                  <span className="font-mono font-bold text-status-info">
                    {roundingPreview.barbellRoundedKg} kg
                  </span>
                </div>
              </div>
            </div>
          </div>

          {validationErrorVi && (
            <div className="p-3 rounded-control bg-status-danger/15 border border-status-danger/40 text-xs text-status-danger flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationErrorVi}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-text-muted">
              {hasUnsavedChanges
                ? 'Có thay đổi chưa lưu trong bộ dụng cụ đang chỉnh sửa.'
                : 'Cấu hình đã đồng bộ với cơ sở dữ liệu cục bộ.'}
            </span>
            <button
              type="button"
              onClick={() => void handleSaveChanges()}
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-control bg-accent-primary hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-semibold transition-colors tap-target"
            >
              <Save className="w-4 h-4" />
              {isSaving ? 'Đang lưu cấu hình...' : 'Lưu & Áp dụng cấu hình'}
            </button>
          </div>
        </div>

        {/* Cột phải: Xem trước danh sách bài tập lọc được theo 14 nhóm cơ */}
        <div className="xl:col-span-5 flex flex-col rounded-control bg-bg-elevated/40 border border-border-subtle p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Filter className="w-4 h-4 text-accent-primary" />
              Xem trước bài tập theo nhóm cơ
            </h3>

            <div className="inline-flex rounded-control bg-bg-surface border border-border-subtle p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPreviewMode('available')}
                className={`px-2.5 py-1 rounded-control font-medium transition-colors ${
                  previewMode === 'available'
                    ? 'bg-accent-primary text-white'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Khả dụng ({coverage.availableCount})
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('missing')}
                className={`px-2.5 py-1 rounded-control font-medium transition-colors ${
                  previewMode === 'missing'
                    ? 'bg-status-warning text-slate-950 font-semibold'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Thiếu thiết bị ({coverage.unavailableCount})
              </button>
            </div>
          </div>

          {/* Bộ lọc nhanh theo 14 nhóm cơ */}
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
            <button
              type="button"
              onClick={() => setPreviewMuscleFilter('all')}
              className={`px-2.5 py-1 rounded-control text-[11px] font-medium border ${
                previewMuscleFilter === 'all'
                  ? 'bg-accent-soft border-accent-primary text-accent-primary font-semibold'
                  : 'bg-bg-surface border-border-subtle text-text-secondary'
              }`}
            >
              Tất cả ({coverage.availableCount}/{coverage.totalCount})
            </button>
            {coverage.byMuscle.map((muscle) => {
              const selected = previewMuscleFilter === muscle.muscleId;
              return (
                <button
                  key={muscle.muscleId}
                  type="button"
                  onClick={() => setPreviewMuscleFilter(muscle.muscleId)}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-control text-[11px] border ${
                    selected
                      ? 'bg-accent-soft border-accent-primary text-text-primary font-semibold'
                      : 'bg-bg-surface border-border-subtle text-text-secondary hover:text-text-primary'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: muscle.colorHex }}
                  />
                  <span>{muscle.muscleNameVi}</span>
                  <span className="font-mono tabular-nums text-[10px] opacity-80">
                    {muscle.availableExercises.length}/{muscle.totalCountForMuscle}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Danh sách bài tập kết quả */}
          <div className="flex-1 min-h-[260px] max-h-[460px] overflow-y-auto space-y-2 pr-1">
            {previewMode === 'available' ? (
              previewAvailableExercises.length === 0 ? (
                <div className="p-6 text-center rounded-control bg-bg-surface border border-border-subtle text-xs text-text-secondary">
                  Không có bài tập khả dụng cho nhóm cơ này với thiết bị hiện tại.
                </div>
              ) : (
                previewAvailableExercises.map((exercise) => (
                  <div
                    key={exercise.id}
                    className="p-2.5 rounded-control bg-bg-surface border border-border-subtle space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-text-primary">
                        {formatBilingualExerciseName(exercise)}
                      </span>
                      <Check className="w-3.5 h-3.5 text-status-success shrink-0 mt-0.5" />
                    </div>
                    <div className="flex flex-wrap items-center gap-1 text-[10px] text-text-muted">
                      {exercise.primaryMuscles.map((m) => (
                        <span
                          key={m}
                          className="px-1.5 py-0.5 rounded bg-accent-primary/10 text-accent-primary"
                        >
                          {MUSCLE_METADATA[m].nameVi}
                        </span>
                      ))}
                      <span>•</span>
                      <span>
                        {exercise.requiredEquipment
                          .map((eq) => EQUIPMENT_LABELS_VI[eq])
                          .join(', ')}
                      </span>
                    </div>
                  </div>
                ))
              )
            ) : previewMissingExercises.length === 0 ? (
              <div className="p-6 text-center rounded-control bg-bg-surface border border-border-subtle text-xs text-status-success font-medium">
                Tuyệt vời! Bạn có đủ dụng cụ cho toàn bộ bài tập ở nhóm cơ này.
              </div>
            ) : (
              previewMissingExercises.map(({ exercise, missingEquipment }) => (
                <div
                  key={exercise.id}
                  className="p-2.5 rounded-control bg-bg-surface border border-status-warning/30 space-y-1"
                >
                  <div className="text-xs font-semibold text-text-primary">
                    {formatBilingualExerciseName(exercise)}
                  </div>
                  <div className="text-[11px] text-status-warning">
                    Còn thiếu:{' '}
                    {missingEquipment.map((eq) => EQUIPMENT_LABELS_VI[eq]).join(', ')}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
