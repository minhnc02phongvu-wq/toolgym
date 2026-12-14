import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ALL_EXERCISES } from '@/data/exercises';
import { MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import {
  ALL_INJURY_REGIONS,
  INJURY_GUIDELINES,
  JOINT_STRESS_TAG_LABELS_VI,
  SEVERITY_GUIDELINES_VI,
} from '@/data/presets/injuryGuidelines';
import { isExerciseAvailable } from '@/domain/engines/equipmentFilterEngine';
import {
  evaluateCombinedAvailability,
  summarizeInjuryImpact,
} from '@/domain/engines/injuryFilterEngine';
import {
  INJURY_SEVERITY_LABELS_VI,
  formatBilingualExerciseName,
  type EquipmentProfile,
  type InjuryRecord,
  type InjuryRegion,
  type InjurySeverity,
} from '@/domain/schemas';
import { nowIso } from '@/domain/utils/dateUtils';
import { ProgressBar } from '@/components/common/ProgressBar';

interface InjuryManagerPanelProps {
  injuryProfile: readonly InjuryRecord[];
  equipmentProfile: EquipmentProfile;
  onSaveInjuryProfile: (
    nextInjuries: readonly InjuryRecord[],
    toastTitleVi?: string
  ) => Promise<void>;
}

const SEVERITY_OPTIONS: readonly InjurySeverity[] = ['mild', 'moderate', 'severe'];

const SEVERITY_BADGE_CLASS: Record<InjurySeverity, string> = {
  mild: 'bg-status-warning/15 text-status-warning border-status-warning/40',
  moderate: 'bg-orange-500/15 text-orange-400 border-orange-500/40',
  severe: 'bg-status-danger/15 text-status-danger border-status-danger/40',
};

/**
 * Bảng quản lý chấn thương & vùng hạn chế vận động (Injury & Limitation Filter):
 * - Thêm, bật/tắt theo dõi, chỉnh mức độ (Nhẹ / Trung bình / Nặng), ghi chú cá nhân và xóa bản ghi.
 * - Tính toán tức thì số bài An toàn / Cần thận trọng / Bị loại trừ.
 * - Cảnh báo khi kết hợp với bộ thiết bị hiện tại làm số bài khả dụng xuống dưới 5 bài.
 */
export const InjuryManagerPanel: React.FC<InjuryManagerPanelProps> = ({
  injuryProfile,
  equipmentProfile,
  onSaveInjuryProfile,
}) => {
  const [selectedRegion, setSelectedRegion] = useState<InjuryRegion>('lower_back');
  const [selectedSeverity, setSelectedSeverity] = useState<InjurySeverity>('mild');
  const [notesInput, setNotesInput] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorVi, setErrorVi] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'contraindicated' | 'caution' | 'safe'>(
    'contraindicated'
  );
  const [expandedGuidelineIds, setExpandedGuidelineIds] = useState<Record<string, boolean>>({});
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteValue, setEditingNoteValue] = useState<string>('');

  const impactSummary = useMemo(
    () => summarizeInjuryImpact(ALL_EXERCISES, injuryProfile),
    [injuryProfile]
  );

  const combinedAvailability = useMemo(
    () => evaluateCombinedAvailability(ALL_EXERCISES, equipmentProfile, injuryProfile),
    [equipmentProfile, injuryProfile]
  );

  const allowedPercent =
    impactSummary.totalCount > 0
      ? Math.round((impactSummary.allowedCount / impactSummary.totalCount) * 100)
      : 100;

  const selectedGuideline = INJURY_GUIDELINES[selectedRegion];

  const handleAddInjury = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorVi(null);
    setIsSaving(true);
    try {
      const timestamp = nowIso();
      const newRecord: InjuryRecord = {
        id: `inj_${selectedRegion}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        region: selectedRegion,
        severity: selectedSeverity,
        isActive: true,
        notesVi: notesInput.trim().slice(0, 300),
        reportedAt: timestamp,
        resolvedAt: null,
      };

      await onSaveInjuryProfile(
        [newRecord, ...injuryProfile],
        `Đã thêm theo dõi vùng ${selectedGuideline.nameVi}`
      );
      setNotesInput('');
    } catch (error) {
      setErrorVi(
        error instanceof Error ? error.message : 'Không thể lưu vùng chấn thương mới.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (record: InjuryRecord) => {
    setErrorVi(null);
    setIsSaving(true);
    try {
      const nextActive = !record.isActive;
      const timestamp = nowIso();
      const nextList = injuryProfile.map((item) =>
        item.id === record.id
          ? {
              ...item,
              isActive: nextActive,
              resolvedAt: nextActive ? null : timestamp,
            }
          : item
      );
      const regionName = INJURY_GUIDELINES[record.region].nameVi;
      await onSaveInjuryProfile(
        nextList,
        nextActive
          ? `Đã bật lọc bảo vệ cho ${regionName}`
          : `Đã tạm ngưng lọc cho ${regionName}`
      );
    } catch (error) {
      setErrorVi(
        error instanceof Error ? error.message : 'Không thể thay đổi trạng thái chấn thương.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangeSeverity = async (record: InjuryRecord, severity: InjurySeverity) => {
    if (record.severity === severity) return;
    setErrorVi(null);
    setIsSaving(true);
    try {
      const nextList = injuryProfile.map((item) =>
        item.id === record.id ? { ...item, severity } : item
      );
      const regionName = INJURY_GUIDELINES[record.region].nameVi;
      await onSaveInjuryProfile(
        nextList,
        `Đã chuyển ${regionName} sang mức ${INJURY_SEVERITY_LABELS_VI[severity]}`
      );
    } catch (error) {
      setErrorVi(
        error instanceof Error ? error.message : 'Không thể cập nhật mức độ chấn thương.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveEditedNote = async (recordId: string) => {
    setErrorVi(null);
    setIsSaving(true);
    try {
      const nextList = injuryProfile.map((item) =>
        item.id === recordId
          ? { ...item, notesVi: editingNoteValue.trim().slice(0, 300) }
          : item
      );
      await onSaveInjuryProfile(nextList, 'Đã cập nhật ghi chú chấn thương');
      setEditingNoteId(null);
      setEditingNoteValue('');
    } catch (error) {
      setErrorVi(error instanceof Error ? error.message : 'Không thể lưu ghi chú.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteInjury = async (record: InjuryRecord) => {
    setErrorVi(null);
    setIsSaving(true);
    try {
      const nextList = injuryProfile.filter((item) => item.id !== record.id);
      const regionName = INJURY_GUIDELINES[record.region].nameVi;
      await onSaveInjuryProfile(nextList, `Đã xóa bản ghi ${regionName}`);
    } catch (error) {
      setErrorVi(error instanceof Error ? error.message : 'Không thể xóa bản ghi chấn thương.');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleGuidelineCard = (id: string) => {
    setExpandedGuidelineIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section
      aria-label="Quản lý chấn thương và vùng hạn chế"
      className="space-y-5 rounded-card bg-bg-surface border border-border-subtle p-5"
    >
      {/* Tiêu đề & Chỉ số tác động kho bài tập */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border-subtle pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-status-warning" />
            <h2 className="text-lg font-bold">
              Quản lý chấn thương &amp; Vùng hạn chế (Injury &amp; Limitation Filter)
            </h2>
          </div>
          <p className="text-xs text-text-secondary">
            Khai báo vùng đau hoặc chấn thương để hệ thống tự động loại trừ bài chống chỉ định,
            giảm tải khuyến nghị (85% / 75%) và gợi ý khởi động bảo vệ khớp.
          </p>
        </div>

        <div className="p-3.5 rounded-control bg-bg-elevated border border-border-subtle min-w-[290px] space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-text-secondary">Tác động lên kho bài tập:</span>
            <span className="font-mono tabular-nums font-bold text-text-primary">
              {impactSummary.allowedCount} / {impactSummary.totalCount} bài được phép tập
            </span>
          </div>
          <ProgressBar
            value={allowedPercent}
            labelVi={`${impactSummary.safeCount} An toàn • ${impactSummary.cautionCount} Thận trọng • ${impactSummary.contraindicatedCount} Bị loại trừ`}
            tone={
              impactSummary.contraindicatedCount === 0
                ? 'success'
                : allowedPercent >= 50
                  ? 'primary'
                  : 'warning'
            }
            size="sm"
          />
          <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono tabular-nums text-center pt-0.5">
            <div className="px-2 py-1 rounded bg-status-success/15 text-status-success font-semibold">
              {impactSummary.safeCount} An toàn
            </div>
            <div className="px-2 py-1 rounded bg-status-warning/15 text-status-warning font-semibold">
              {impactSummary.cautionCount} Thận trọng
            </div>
            <div className="px-2 py-1 rounded bg-status-danger/15 text-status-danger font-semibold">
              {impactSummary.contraindicatedCount} Loại trừ
            </div>
          </div>
        </div>
      </div>

      {/* Hộp cảnh báo khi giao giữa Thiết bị (#1) và Chấn thương (#2) còn dưới 5 bài */}
      {combinedAvailability.isCriticallyLow && (
        <div
          role="alert"
          className="p-4 rounded-control bg-status-danger/15 border border-status-danger/50 space-y-2"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-status-danger shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-status-danger">
                Cảnh báo khả dụng thấp: Chỉ còn {combinedAvailability.combinedAllowedCount} bài tập phù hợp
              </h3>
              <p className="text-xs text-text-primary leading-relaxed">
                Khi kết hợp bộ dụng cụ <strong>&ldquo;{equipmentProfile.nameVi}&rdquo;</strong> (
                {combinedAvailability.equipmentAvailableCount} bài hợp thiết bị) với{' '}
                <strong>{impactSummary.activeInjuryCount} vùng chấn thương đang bật</strong>, có{' '}
                {combinedAvailability.blockedByInjuryCount} bài hợp thiết bị đã bị loại trừ do chống
                chỉ định (chỉ còn {combinedAvailability.combinedSafeOnlyCount} bài an toàn tuyệt đối).
              </p>
              <ul className="list-disc list-inside text-xs text-text-secondary space-y-1 pt-1">
                <li>
                  Nếu có thể, hãy bổ sung thêm dụng cụ linh hoạt như <strong>Dây kháng lực</strong>{' '}
                  hoặc <strong>Tạ đơn nhẹ</strong> trong Bộ lọc dụng cụ phía trên để mở rộng bài phục hồi.
                </li>
                <li>
                  Kiểm tra lại danh sách chấn thương: tạm tắt (<em>Tạm ngưng</em>) các vùng đã hết đau
                  hoặc hạ từ <strong>Nặng</strong> xuống <strong>Trung bình / Nhẹ</strong> nếu đã hồi phục một phần.
                </li>
                <li>
                  Nếu đang đau cấp nhiều khớp cùng lúc, hãy ưu tiên nghỉ ngơi, tập chuỗi khởi động bảo vệ
                  khớp và tham vấn chuyên gia vật lý trị liệu trước khi lên lịch tập tải nặng.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {errorVi && (
        <div className="p-3 rounded-control bg-status-danger/15 border border-status-danger/40 text-xs text-status-danger flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorVi}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Cột trái: Form thêm mới & Danh sách chấn thương đang quản lý */}
        <div className="xl:col-span-7 space-y-5">
          {/* Form khai báo vùng đau / chấn thương mới */}
          <form
            onSubmit={(e) => void handleAddInjury(e)}
            className="p-4 rounded-control bg-bg-elevated/50 border border-border-subtle space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                1. Thêm vùng chấn thương hoặc đau nhức mới
              </h3>
              <span className="text-[11px] text-text-muted">
                Lưu tự động vào hồ sơ thiết bị cục bộ
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1.5 text-xs">
                <span className="font-semibold text-text-secondary block">Vùng khớp / Cơ thể</span>
                <select
                  aria-label="Chọn vùng chấn thương"
                  value={selectedRegion}
                  onChange={(e) => setSelectedRegion(e.target.value as InjuryRegion)}
                  className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-sm text-text-primary tap-target"
                >
                  {ALL_INJURY_REGIONS.map((region) => (
                    <option key={region} value={region}>
                      {INJURY_GUIDELINES[region].nameVi}
                    </option>
                  ))}
                </select>
              </label>

              <div className="space-y-1.5 text-xs">
                <span className="font-semibold text-text-secondary block">Mức độ nghiêm trọng</span>
                <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Chọn mức độ chấn thương">
                  {SEVERITY_OPTIONS.map((sev) => {
                    const active = selectedSeverity === sev;
                    return (
                      <button
                        key={sev}
                        type="button"
                        onClick={() => setSelectedSeverity(sev)}
                        className={`px-2.5 py-2 rounded-control text-xs font-semibold border transition-colors tap-target ${
                          active
                            ? 'bg-accent-primary text-white border-accent-primary'
                            : 'bg-bg-surface text-text-secondary border-border-subtle hover:border-border-strong'
                        }`}
                      >
                        {INJURY_SEVERITY_LABELS_VI[sev]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="p-2.5 rounded-control bg-bg-surface border border-border-subtle text-[11px] text-text-secondary flex items-start gap-2">
              <Info className="w-4 h-4 text-accent-primary shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-text-primary">
                  Quy tắc mức {SEVERITY_GUIDELINES_VI[selectedSeverity].labelVi}:{' '}
                </span>
                <span>{SEVERITY_GUIDELINES_VI[selectedSeverity].ruleSummaryVi}</span>
              </div>
            </div>

            <label className="space-y-1.5 text-xs block">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-text-secondary">
                  Ghi chú cá nhân (tình huống đau, bên trái/phải...)
                </span>
                <span className="font-mono text-[11px] text-text-muted">
                  {notesInput.length}/300
                </span>
              </div>
              <textarea
                rows={2}
                maxLength={300}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="Ví dụ: Đau âm ỉ thắt lưng bên phải sau khi ngồi lâu, tránh cúi sâu..."
                className="w-full px-3 py-2 rounded-control bg-bg-surface border border-border-subtle focus:border-accent-primary outline-none text-xs text-text-primary resize-none"
              />
            </label>

            {/* Gợi ý khởi động & lưu ý y khoa nhanh cho vùng đang chọn */}
            <div className="p-3 rounded-control bg-bg-surface/80 border border-border-subtle space-y-2 text-xs">
              <div className="font-semibold text-text-primary flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-accent-primary" />
                Tham chiếu bảo vệ khớp: {selectedGuideline.nameVi}
              </div>
              <p className="text-[11px] text-text-secondary leading-relaxed">
                {selectedGuideline.riskDescriptionVi}
              </p>
              {selectedGuideline.jointStressTags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selectedGuideline.jointStressTags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded bg-bg-elevated border border-border-subtle text-[10px] text-text-secondary"
                    >
                      Nhãn tải khớp: {JOINT_STRESS_TAG_LABELS_VI[tag]}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-control bg-accent-primary hover:bg-accent-hover disabled:opacity-60 text-white text-xs font-semibold transition-colors tap-target"
              >
                <Plus className="w-4 h-4" />
                {isSaving ? 'Đang lưu...' : 'Thêm vùng hạn chế'}
              </button>
            </div>
          </form>

          {/* Danh sách chấn thương đã khai báo */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                2. Danh sách vùng chấn thương đang theo dõi ({injuryProfile.length})
              </h3>
              <span className="text-[11px] text-text-muted">
                {impactSummary.activeInjuryCount} đang bật lọc
              </span>
            </div>

            {injuryProfile.length === 0 ? (
              <div className="p-6 rounded-control bg-bg-elevated/40 border border-border-subtle text-center space-y-1.5">
                <ShieldCheck className="w-7 h-7 text-status-success mx-auto" />
                <div className="text-sm font-semibold text-text-primary">
                  Chưa có vùng chấn thương nào được khai báo
                </div>
                <p className="text-xs text-text-secondary">
                  Toàn bộ {ALL_EXERCISES.length} bài tập trong thư viện hiện đang ở trạng thái An
                  toàn. Nếu có vùng khớp bị đau nhức, hãy thêm ở biểu mẫu phía trên.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {injuryProfile.map((record) => {
                  const guideline = INJURY_GUIDELINES[record.region];
                  const isExpanded = Boolean(expandedGuidelineIds[record.id]);
                  const isEditingThisNote = editingNoteId === record.id;

                  return (
                    <div
                      key={record.id}
                      className={`p-3.5 rounded-control border space-y-2.5 transition-colors ${
                        record.isActive
                          ? 'bg-bg-elevated/60 border-border-strong'
                          : 'bg-bg-surface/60 border-border-subtle opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-text-primary">
                              {guideline.nameVi}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                SEVERITY_BADGE_CLASS[record.severity]
                              }`}
                            >
                              Mức {INJURY_SEVERITY_LABELS_VI[record.severity]}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                record.isActive
                                  ? 'bg-status-info/15 text-status-info'
                                  : 'bg-bg-muted text-text-muted'
                              }`}
                            >
                              {record.isActive ? 'Đang kích hoạt' : 'Đã tạm ngưng'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleToggleActive(record)}
                            className={`px-2.5 py-1 rounded-control text-xs font-medium border transition-colors ${
                              record.isActive
                                ? 'bg-bg-surface border-border-subtle text-text-secondary hover:text-text-primary'
                                : 'bg-status-success/15 border-status-success/40 text-status-success'
                            }`}
                          >
                            {record.isActive ? 'Tạm ngưng' : 'Kích hoạt lại'}
                          </button>

                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleDeleteInjury(record)}
                            aria-label={`Xóa chấn thương ${guideline.nameVi}`}
                            className="p-1.5 rounded-control hover:bg-status-danger/15 text-status-danger transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Chọn nhanh mức độ ngay trên từng bản ghi */}
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="text-text-muted">Đổi mức độ:</span>
                        {SEVERITY_OPTIONS.map((sev) => (
                          <button
                            key={sev}
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleChangeSeverity(record, sev)}
                            className={`px-2 py-0.5 rounded border transition-colors ${
                              record.severity === sev
                                ? 'bg-accent-primary text-white border-accent-primary font-semibold'
                                : 'bg-bg-surface text-text-secondary border-border-subtle hover:border-border-strong'
                            }`}
                          >
                            {INJURY_SEVERITY_LABELS_VI[sev]}
                          </button>
                        ))}
                      </div>

                      {/* Ghi chú cá nhân */}
                      {isEditingThisNote ? (
                        <div className="space-y-2 pt-1">
                          <textarea
                            rows={2}
                            maxLength={300}
                            value={editingNoteValue}
                            onChange={(e) => setEditingNoteValue(e.target.value)}
                            aria-label={`Chỉnh sửa ghi chú cho ${guideline.nameVi}`}
                            className="w-full px-2.5 py-1.5 rounded-control bg-bg-surface border border-accent-primary outline-none text-xs text-text-primary resize-none"
                          />
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingNoteId(null)}
                              className="px-2.5 py-1 rounded bg-bg-muted text-xs text-text-secondary"
                            >
                              Hủy
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => void handleSaveEditedNote(record.id)}
                              className="px-2.5 py-1 rounded bg-accent-primary text-white text-xs font-semibold"
                            >
                              Lưu ghi chú
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2 text-xs text-text-secondary bg-bg-surface/60 px-2.5 py-1.5 rounded">
                          <span className="leading-relaxed">
                            {record.notesVi ? record.notesVi : 'Chưa có ghi chú cá nhân.'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(record.id);
                              setEditingNoteValue(record.notesVi);
                            }}
                            aria-label={`Sửa ghi chú ${guideline.nameVi}`}
                            className="p-1 rounded hover:bg-bg-elevated text-text-muted hover:text-text-primary shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Mở rộng xem gợi ý khởi động & lưu ý y khoa */}
                      <div>
                        <button
                          type="button"
                          onClick={() => toggleGuidelineCard(record.id)}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-primary hover:underline"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3.5 h-3.5" />
                              Thu gọn hướng dẫn khởi động &amp; lưu ý y khoa
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3.5 h-3.5" />
                              Xem gợi ý khởi động &amp; lưu ý y khoa
                            </>
                          )}
                        </button>

                        {isExpanded && (
                          <div className="mt-2 p-3 rounded-control bg-bg-surface border border-border-subtle space-y-2 text-[11px]">
                            <div>
                              <div className="font-bold text-accent-primary mb-1">
                                Gợi ý khởi động bảo vệ khớp:
                              </div>
                              <ul className="list-disc list-inside space-y-0.5 text-text-secondary">
                                {guideline.warmupSuggestionsVi.map((tip, idx) => (
                                  <li key={idx}>{tip}</li>
                                ))}
                              </ul>
                            </div>
                            <div className="text-status-warning">
                              <span className="font-bold">Lưu ý y khoa: </span>
                              {guideline.medicalSafetyNoteVi}
                            </div>
                            <div className="text-text-secondary">
                              <span className="font-bold text-text-primary">Hướng thay thế: </span>
                              {guideline.safeAlternativeHintsVi}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Cột phải: Xem trước tác động lên từng bài tập */}
        <div className="xl:col-span-5 flex flex-col rounded-control bg-bg-elevated/40 border border-border-subtle p-4 space-y-3">
          <div className="space-y-2">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-accent-primary" />
              Xem trước phân loại an toàn bài tập
            </h3>

            <div className="grid grid-cols-3 gap-1 rounded-control bg-bg-surface border border-border-subtle p-1 text-xs">
              <button
                type="button"
                onClick={() => setPreviewTab('contraindicated')}
                className={`px-2 py-1.5 rounded-control font-medium transition-colors ${
                  previewTab === 'contraindicated'
                    ? 'bg-status-danger text-white font-semibold'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Loại trừ ({impactSummary.contraindicatedCount})
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('caution')}
                className={`px-2 py-1.5 rounded-control font-medium transition-colors ${
                  previewTab === 'caution'
                    ? 'bg-status-warning text-slate-950 font-semibold'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                Thận trọng ({impactSummary.cautionCount})
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('safe')}
                className={`px-2 py-1.5 rounded-control font-medium transition-colors ${
                  previewTab === 'safe'
                    ? 'bg-status-success text-slate-950 font-semibold'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                An toàn ({impactSummary.safeCount})
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-[280px] max-h-[520px] overflow-y-auto space-y-2 pr-1">
            {previewTab === 'contraindicated' && (
              <>
                {impactSummary.contraindicatedExercises.length === 0 ? (
                  <div className="p-6 text-center rounded-control bg-bg-surface border border-border-subtle text-xs text-status-success font-medium">
                    Không có bài tập nào bị loại trừ với hồ sơ chấn thương hiện tại.
                  </div>
                ) : (
                  impactSummary.contraindicatedExercises.map(({ exercise, evaluation }) => (
                    <div
                      key={exercise.id}
                      className="p-2.5 rounded-control bg-bg-surface border border-status-danger/40 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-text-primary">
                          {formatBilingualExerciseName(exercise)}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-status-danger/15 text-status-danger text-[10px] font-mono font-bold shrink-0">
                          0% tải
                        </span>
                      </div>
                      <ul className="space-y-0.5 text-[11px] text-status-danger">
                        {evaluation.warningsVi.map((warning, idx) => (
                          <li key={idx}>• {warning}</li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </>
            )}

            {previewTab === 'caution' && (
              <>
                {impactSummary.cautionExercises.length === 0 ? (
                  <div className="p-6 text-center rounded-control bg-bg-surface border border-border-subtle text-xs text-text-secondary">
                    Không có bài tập nào nằm ở mức Cần thận trọng.
                  </div>
                ) : (
                  impactSummary.cautionExercises.map(({ exercise, evaluation }) => {
                    const hasEquip = isExerciseAvailable(exercise, equipmentProfile);
                    return (
                      <div
                        key={exercise.id}
                        className="p-2.5 rounded-control bg-bg-surface border border-status-warning/40 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-text-primary">
                            {formatBilingualExerciseName(exercise)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-status-warning/15 text-status-warning text-[10px] font-mono font-bold shrink-0">
                            Tối đa {Math.round(evaluation.loadModifier * 100)}% tải
                          </span>
                        </div>
                        <ul className="space-y-0.5 text-[11px] text-text-secondary">
                          {evaluation.warningsVi.map((warning, idx) => (
                            <li key={idx}>• {warning}</li>
                          ))}
                        </ul>
                        {!hasEquip && (
                          <div className="text-[10px] text-text-muted italic">
                            (Lưu ý: Bài này cũng chưa có đủ dụng cụ trong cấu hình thiết bị hiện tại)
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </>
            )}

            {previewTab === 'safe' && (
              <>
                {impactSummary.safeExercises.length === 0 ? (
                  <div className="p-6 text-center rounded-control bg-bg-surface border border-border-subtle text-xs text-status-danger">
                    Không còn bài tập nào ở mức An toàn tuyệt đối.
                  </div>
                ) : (
                  impactSummary.safeExercises.map((exercise) => {
                    const hasEquip = isExerciseAvailable(exercise, equipmentProfile);
                    return (
                      <div
                        key={exercise.id}
                        className="p-2.5 rounded-control bg-bg-surface border border-border-subtle space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-semibold text-text-primary">
                            {formatBilingualExerciseName(exercise)}
                          </span>
                          <CheckCircle2 className="w-3.5 h-3.5 text-status-success shrink-0 mt-0.5" />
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
                          <span className={hasEquip ? 'text-status-success' : 'text-status-warning'}>
                            {hasEquip ? 'Hợp thiết bị' : 'Thiếu thiết bị'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
