import React, { useMemo, useState } from 'react';
import { Award, BarChart3, Calendar, Clock, Dumbbell, Search, TrendingUp } from 'lucide-react';
import { ALL_EXERCISES, EXERCISE_BY_ID } from '@/data/exercises';
import {
  computeExercise1RMSeries,
  computeOverallAnalyticsSummary,
  computeWeeklyVolumeSeries,
  extractPersonalRecords,
} from '@/domain/engines/analyticsEngine';
import type { WeightUnit, WorkoutSessionLog } from '@/domain/schemas';
import { formatDateTimeVi } from '@/domain/utils/dateUtils';
import { convertWeight, formatWeight } from '@/domain/utils/unitConversion';

export interface AnalyticsDashboardProps {
  workoutLogs: readonly WorkoutSessionLog[];
  preferredUnit: WeightUnit;
}

/**
 * Bảng điều khiển Thống kê Tiến độ & Kỷ lục cá nhân (Tính năng #17):
 * - 4 thẻ KPI tổng quan.
 * - Biểu đồ cột SVG thuần: Tổng Volume nâng tạ theo tuần.
 * - Biểu đồ đường SVG thuần: Tiến độ 1RM ước tính theo bài tập.
 * - Bảng Kỷ lục cá nhân (PR) tìm kiếm & lọc nhanh.
 */
export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  workoutLogs,
  preferredUnit,
}) => {
  const summary = useMemo(() => computeOverallAnalyticsSummary(workoutLogs), [workoutLogs]);
  const weeklySeries = useMemo(() => computeWeeklyVolumeSeries(workoutLogs, 8), [workoutLogs]);
  const prRows = useMemo(() => extractPersonalRecords(workoutLogs, EXERCISE_BY_ID), [workoutLogs]);

  const [selectedExerciseId, setSelectedExerciseId] = useState<string>(
    () => prRows[0]?.exerciseId ?? ALL_EXERCISES[0]?.id ?? 'barbell_bench_press'
  );
  const [prSearch, setPrSearch] = useState('');

  const oneRmSeries = useMemo(
    () => computeExercise1RMSeries(workoutLogs, selectedExerciseId),
    [workoutLogs, selectedExerciseId]
  );

  const filteredPrRows = useMemo(() => {
    const q = prSearch.trim().toLowerCase();
    if (!q) return prRows;
    return prRows.filter((row) => row.exerciseNameVi.toLowerCase().includes(q));
  }, [prRows, prSearch]);

  const maxWeeklyVolume = Math.max(1, ...weeklySeries.map((w) => w.totalVolumeKg));
  const min1RM = oneRmSeries.length > 0 ? Math.min(...oneRmSeries.map((p) => p.estimated1RMKg)) : 0;
  const max1RM = oneRmSeries.length > 0 ? Math.max(...oneRmSeries.map((p) => p.estimated1RMKg)) : 100;
  const span1RM = Math.max(5, max1RM - min1RM);

  return (
    <div className="space-y-6">
      {/* 4 thẻ KPI tổng quan */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-1">
          <div className="flex items-center justify-between text-xs text-text-secondary">
            <span>Tổng buổi tập hoàn thành</span>
            <Calendar className="w-4 h-4 text-accent-primary" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-text-primary">
            {summary.totalCompletedSessions} buổi
          </div>
        </div>

        <div className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-1">
          <div className="flex items-center justify-between text-xs text-text-secondary">
            <span>Tổng khối lượng tạ (Volume)</span>
            <Dumbbell className="w-4 h-4 text-status-success" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-text-primary">
            {formatWeight(convertWeight(summary.totalVolumeKg, 'kg', preferredUnit), preferredUnit)}
          </div>
        </div>

        <div className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-1">
          <div className="flex items-center justify-between text-xs text-text-secondary">
            <span>Tổng hiệp chính đã tập</span>
            <TrendingUp className="w-4 h-4 text-accent-primary" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-text-primary">
            {summary.totalWorkingSets} hiệp
          </div>
        </div>

        <div className="p-4 rounded-card bg-bg-surface border border-border-subtle space-y-1">
          <div className="flex items-center justify-between text-xs text-text-secondary">
            <span>Thời lượng trung bình / buổi</span>
            <Clock className="w-4 h-4 text-status-info" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-text-primary">
            {summary.averageDurationMinutes} phút
          </div>
        </div>
      </section>

      {/* Biểu đồ SVG */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Biểu đồ cột Volume theo tuần */}
        <div className="p-5 rounded-card bg-bg-surface border border-border-subtle space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-accent-primary" />
                Tổng khối lượng tạ theo tuần ({preferredUnit})
              </h3>
              <p className="text-xs text-text-secondary mt-0.5">
                Theo dõi xu hướng tăng tiến tổng tải tập luyện qua các tuần.
              </p>
            </div>
          </div>

          {weeklySeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center rounded-control bg-bg-elevated/40 border border-dashed border-border-subtle text-xs text-text-muted">
              Chưa có buổi tập hoàn thành nào để vẽ biểu đồ Volume.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox="0 0 480 210"
                className="w-full h-52"
                role="img"
                aria-label="Biểu đồ cột tổng khối lượng tạ theo tuần"
              >
                {weeklySeries.map((pt, idx) => {
                  const barSlot = 440 / weeklySeries.length;
                  const barWidth = Math.min(44, barSlot * 0.6);
                  const x = 24 + idx * barSlot + (barSlot - barWidth) / 2;
                  const barH = Math.max(6, (pt.totalVolumeKg / maxWeeklyVolume) * 140);
                  const y = 170 - barH;
                  const displayVal = Math.round(convertWeight(pt.totalVolumeKg, 'kg', preferredUnit));

                  return (
                    <g key={pt.weekKey}>
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={barH}
                        rx={5}
                        fill="var(--accent-solid)"
                        opacity={0.9}
                      />
                      <text
                        x={x + barWidth / 2}
                        y={y - 6}
                        textAnchor="middle"
                        fill="var(--text-primary)"
                        fontSize="10"
                        fontFamily="var(--font-mono)"
                      >
                        {displayVal}
                      </text>
                      <text
                        x={x + barWidth / 2}
                        y={192}
                        textAnchor="middle"
                        fill="var(--text-secondary)"
                        fontSize="10"
                      >
                        {pt.labelVi}
                      </text>
                    </g>
                  );
                })}
                <line
                  x1="16"
                  y1="170"
                  x2="464"
                  y2="170"
                  stroke="var(--border-subtle)"
                  strokeWidth="1"
                />
              </svg>
            </div>
          )}
        </div>

        {/* Biểu đồ đường tiến độ 1RM */}
        <div className="p-5 rounded-card bg-bg-surface border border-border-subtle space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-status-success" />
                Tiến độ 1RM ước tính ({preferredUnit})
              </h3>
              <p className="text-xs text-text-secondary mt-0.5">
                Chọn bài tập để xem sức mạnh tối đa ước tính qua từng buổi.
              </p>
            </div>
            <select
              aria-label="Chọn bài tập xem tiến độ 1RM"
              value={selectedExerciseId}
              onChange={(e) => setSelectedExerciseId(e.target.value)}
              className="px-3 py-1.5 rounded-control bg-bg-elevated border border-border-subtle text-xs text-text-primary max-w-[220px]"
            >
              {ALL_EXERCISES.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.nameVi}
                </option>
              ))}
            </select>
          </div>

          {oneRmSeries.length === 0 ? (
            <div className="h-52 flex items-center justify-center rounded-control bg-bg-elevated/40 border border-dashed border-border-subtle text-xs text-text-muted">
              Chưa có dữ liệu tập cho bài tập này.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox="0 0 480 210"
                className="w-full h-52"
                role="img"
                aria-label="Biểu đồ đường tiến độ 1RM ước tính"
              >
                <line
                  x1="24"
                  y1="170"
                  x2="456"
                  y2="170"
                  stroke="var(--border-subtle)"
                  strokeWidth="1"
                />
                {oneRmSeries.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="var(--recovery-green-svg)"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={oneRmSeries
                      .map((pt, idx) => {
                        const x =
                          36 + (idx / Math.max(1, oneRmSeries.length - 1)) * 408;
                        const y = 158 - ((pt.estimated1RMKg - min1RM) / span1RM) * 124;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />
                )}
                {oneRmSeries.map((pt, idx) => {
                  const x =
                    oneRmSeries.length === 1
                      ? 240
                      : 36 + (idx / Math.max(1, oneRmSeries.length - 1)) * 408;
                  const y = 158 - ((pt.estimated1RMKg - min1RM) / span1RM) * 124;
                  const display1RM =
                    Math.round(convertWeight(pt.estimated1RMKg, 'kg', preferredUnit) * 10) / 10;

                  return (
                    <g key={`${pt.dateIso}-${idx}`}>
                      <circle
                        cx={x}
                        cy={y}
                        r={5}
                        fill="var(--bg-surface)"
                        stroke="var(--recovery-green-svg)"
                        strokeWidth="2.5"
                      />
                      <text
                        x={x}
                        y={y - 10}
                        textAnchor="middle"
                        fill="var(--text-primary)"
                        fontSize="10"
                        fontFamily="var(--font-mono)"
                      >
                        {display1RM}
                      </text>
                      <text
                        x={x}
                        y={192}
                        textAnchor="middle"
                        fill="var(--text-secondary)"
                        fontSize="10"
                      >
                        {pt.labelVi}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>
      </section>

      {/* Bảng Kỷ lục cá nhân (PR) */}
      <section className="p-5 rounded-card bg-bg-surface border border-border-subtle space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
              <Award className="w-5 h-5 text-status-warning" />
              Bảng Kỷ lục cá nhân (PR)
            </h3>
            <p className="text-xs text-text-secondary mt-0.5">
              Tự động tổng hợp 1RM ước tính cao nhất, mức tạ nặng nhất và Volume 1 buổi cao nhất.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={prSearch}
              onChange={(e) => setPrSearch(e.target.value)}
              placeholder="Tìm bài tập trong bảng PR..."
              className="w-full pl-9 pr-3 py-1.5 rounded-control bg-bg-elevated border border-border-subtle text-xs text-text-primary"
            />
          </div>
        </div>

        {filteredPrRows.length === 0 ? (
          <div className="p-6 text-center rounded-control bg-bg-elevated/40 border border-dashed border-border-subtle text-xs text-text-muted">
            Chưa có kỷ lục cá nhân nào được ghi nhận. Hãy hoàn thành buổi tập ở mục Ghi nhật ký!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border-subtle text-text-secondary">
                  <th className="py-2.5 pr-4 font-semibold">Bài tập</th>
                  <th className="py-2.5 px-3 font-semibold text-right">1RM ước tính</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Tạ nặng nhất</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Volume buổi cao nhất</th>
                  <th className="py-2.5 pl-3 font-semibold text-right">Ngày đạt PR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filteredPrRows.map((row) => (
                  <tr key={row.exerciseId} className="hover:bg-bg-elevated/40">
                    <td className="py-2.5 pr-4 font-medium text-text-primary">
                      {row.exerciseNameVi}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-status-success">
                      {formatWeight(convertWeight(row.best1RMKg, 'kg', preferredUnit), preferredUnit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-text-primary">
                      {formatWeight(convertWeight(row.bestWeightKg, 'kg', preferredUnit), preferredUnit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-text-secondary">
                      {formatWeight(
                        convertWeight(row.bestSessionVolumeKg, 'kg', preferredUnit),
                        preferredUnit
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right text-text-muted">
                      {formatDateTimeVi(row.achievedAtIso)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
