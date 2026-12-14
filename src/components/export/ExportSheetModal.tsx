import React, { useMemo, useState } from 'react';
import { Check, Copy, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { EXERCISE_BY_ID } from '@/data/exercises';
import {
  formatWorkoutDayToCsv,
  formatWorkoutDayToMarkdown,
} from '@/domain/engines/exportFormatterEngine';
import type { WeightUnit, WorkoutDayPlan } from '@/domain/schemas';
import { convertWeight, formatWeight } from '@/domain/utils/unitConversion';
import {
  copyTextToClipboard,
  downloadTextFile,
  triggerPrintWorkoutSheet,
} from '@/services/printService';
import { ModalDialog } from '@/components/common/ModalDialog';

export interface ExportSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  day: WorkoutDayPlan | null;
  planNameVi: string;
  unit: WeightUnit;
}

/**
 * Hộp thoại Xuất / In giáo án nhanh (Tính năng #18):
 * - Xem trước bảng giáo án chuẩn in A4.
 * - Xuất PDF (qua hộp thoại In), tải Markdown (.md), tải CSV (.csv) hoặc sao chép ghi chú.
 */
export const ExportSheetModal: React.FC<ExportSheetModalProps> = ({
  isOpen,
  onClose,
  day,
  planNameVi,
  unit,
}) => {
  const [copied, setCopied] = useState(false);

  const markdownContent = useMemo(() => {
    if (!day) return '';
    return formatWorkoutDayToMarkdown(day, planNameVi, EXERCISE_BY_ID, unit);
  }, [day, planNameVi, unit]);

  const csvContent = useMemo(() => {
    if (!day) return '';
    return formatWorkoutDayToCsv(day, planNameVi, EXERCISE_BY_ID, unit);
  }, [day, planNameVi, unit]);

  if (!day) return null;

  const safeSlug = day.dayLabelVi
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '');

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(markdownContent);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      titleVi="Xuất & In giáo án nhanh"
      subtitleVi={`${planNameVi} • ${day.dayLabelVi}`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Thanh nút xuất */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => triggerPrintWorkoutSheet()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-accent-primary hover:bg-accent-hover text-white text-xs font-bold tap-target"
          >
            <Printer className="w-4 h-4" />
            In / Lưu PDF
          </button>

          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                markdownContent,
                `giao-an-${safeSlug || 'hom-nay'}.md`,
                'text/markdown;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-semibold text-text-primary tap-target"
          >
            <FileText className="w-4 h-4 text-accent-primary" />
            Tải Markdown (.md)
          </button>

          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                csvContent,
                `giao-an-${safeSlug || 'hom-nay'}.csv`,
                'text/csv;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-semibold text-text-primary tap-target"
          >
            <FileSpreadsheet className="w-4 h-4 text-status-success" />
            Tải CSV / Sheets (.csv)
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-control bg-bg-elevated hover:bg-bg-muted border border-border-subtle text-xs font-semibold text-text-primary tap-target"
          >
            {copied ? (
              <Check className="w-4 h-4 text-status-success" />
            ) : (
              <Copy className="w-4 h-4 text-text-secondary" />
            )}
            {copied ? 'Đã sao chép!' : 'Sao chép ghi chú'}
          </button>
        </div>

        {/* Xem trước bảng giáo án */}
        <div className="p-4 rounded-card bg-bg-elevated/40 border border-border-subtle overflow-x-auto">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-text-primary">
              {planNameVi} — {day.dayLabelVi}
            </h3>
            <p className="text-xs text-text-secondary">
              {day.focusVi} • ~{day.estimatedMinutes} phút • {day.exercises.length} bài tập
            </p>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border-subtle text-text-secondary">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-3">Bài tập</th>
                <th className="py-2 px-2 text-center">Hiệp × Rep</th>
                <th className="py-2 px-2 text-right">Mức tạ</th>
                <th className="py-2 px-2 text-center">RPE</th>
                <th className="py-2 pl-2 text-right">Nghỉ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {day.exercises.map((item) => {
                const ex = EXERCISE_BY_ID.get(item.exerciseId);
                const weightVal =
                  typeof item.recommendedWeightKg === 'number' && item.recommendedWeightKg > 0
                    ? formatWeight(convertWeight(item.recommendedWeightKg, 'kg', unit), unit)
                    : 'Bodyweight';
                return (
                  <tr key={item.id}>
                    <td className="py-2 pr-2 font-mono text-text-muted">{item.order}</td>
                    <td className="py-2 pr-3 font-medium text-text-primary">
                      {ex ? `${ex.nameVi} (${ex.nameEn})` : item.exerciseId}
                    </td>
                    <td className="py-2 px-2 text-center font-mono tabular-nums">
                      {item.targetSets} × {item.targetRepMin}–{item.targetRepMax}
                    </td>
                    <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums text-accent-primary">
                      {weightVal}
                    </td>
                    <td className="py-2 px-2 text-center font-mono">
                      {item.targetRpe ?? '—'}
                    </td>
                    <td className="py-2 pl-2 text-right font-mono text-text-secondary">
                      {item.restSeconds}s
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </ModalDialog>
  );
};
