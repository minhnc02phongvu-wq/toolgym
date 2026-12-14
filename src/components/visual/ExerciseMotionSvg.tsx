import React, { useEffect, useId, useMemo, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { EXERCISE_VISUAL_MAP, type ExerciseVisualSpec } from '@/data/exercises/exerciseVisualMap';
import type { AnimationType, Exercise } from '@/domain/schemas';

export type MotionCategory =
  | 'push_linear'
  | 'pull_linear'
  | 'hinge_arc'
  | 'squat_vertical'
  | 'isolation_arc'
  | 'isometric';

export interface ExerciseMotionSvgProps {
  /** Dữ liệu bài tập cần mô phỏng chuyển động */
  exercise: Pick<Exercise, 'id' | 'nameVi' | 'svgVisualId' | 'animationType'>;
  /** Lớp CSS tùy chỉnh bổ sung */
  className?: string;
}

interface MotionMetadata {
  category: MotionCategory;
  labelVi: string;
  tempoVi: string;
  forceLabelVi: string;
  /** Đường dẫn mũi tên hướng lực trong khung viewBox 120x80 */
  arrowPath: string;
  /** Độ dài ký hiệu hướng lực phụ (nếu có) */
  secondaryArrowPath?: string;
}

const MOTION_CATEGORY_META: Record<MotionCategory, MotionMetadata> = {
  push_linear: {
    category: 'push_linear',
    labelVi: 'Đẩy tuyến tính',
    tempoVi: 'Nhịp 2-0-1: 2s hạ có kiểm soát • 1s đẩy dứt khoát',
    forceLabelVi: 'Hướng lực đẩy thẳng',
    arrowPath: 'M98 44 V18',
  },
  pull_linear: {
    category: 'pull_linear',
    labelVi: 'Kéo tuyến tính',
    tempoVi: 'Nhịp 1-1-2: 1s kéo • 1s siết cơ • 2s nhả chậm',
    forceLabelVi: 'Hướng lực kéo về trục',
    arrowPath: 'M98 20 V48',
  },
  hinge_arc: {
    category: 'hinge_arc',
    labelVi: 'Bản lề hông cung tròn',
    tempoVi: 'Nhịp 3-1-1: 3s đẩy hông ra sau • 1s siết mông-đùi sau',
    forceLabelVi: 'Quỹ đạo bản lề hông',
    arrowPath: 'M92 22 Q104 38 92 54',
  },
  squat_vertical: {
    category: 'squat_vertical',
    labelVi: 'Chuyển động đứng - ngồi thẳng',
    tempoVi: 'Nhịp 3-1-1: 3s hạ trọng tâm • 1s giữ đáy • 1s đạp đứng',
    forceLabelVi: 'Trục lực thẳng đứng',
    arrowPath: 'M100 54 V20',
  },
  isolation_arc: {
    category: 'isolation_arc',
    labelVi: 'Cô lập theo cung khớp',
    tempoVi: 'Nhịp 2-1-2: 2s co cơ theo cung • 1s giữ đỉnh • 2s hạ chậm',
    forceLabelVi: 'Hướng cung khớp cô lập',
    arrowPath: 'M94 52 Q106 36 92 22',
  },
  isometric: {
    category: 'isometric',
    labelVi: 'Giữ tĩnh đẳng trường (Isometric)',
    tempoVi: 'Nhịp giữ tĩnh: Gồng chặt Core đều nhịp thở 20–45s',
    forceLabelVi: 'Lực kháng xoay & ổn định',
    arrowPath: 'M24 22 H48',
    secondaryArrowPath: 'M96 22 H72',
  },
};

/**
 * Ánh xạ kiểu animation trong schema (14 loại) về 6 nhóm chuyển động cơ sinh học chuẩn.
 */
export function resolveMotionCategory(
  animationType: AnimationType | MotionCategory | string
): MotionCategory {
  switch (animationType) {
    case 'push_linear':
    case 'press':
      return 'push_linear';
    case 'pull_linear':
    case 'row':
    case 'pulldown':
      return 'pull_linear';
    case 'hinge_arc':
    case 'hinge':
      return 'hinge_arc';
    case 'squat_vertical':
    case 'squat':
    case 'lunge':
    case 'calf':
      return 'squat_vertical';
    case 'isolation_arc':
    case 'curl':
    case 'extension':
    case 'fly':
    case 'raise':
    case 'core_dynamic':
      return 'isolation_arc';
    case 'isometric':
    case 'core_hold':
    case 'carry':
    default:
      return 'isometric';
  }
}

function getPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const FALLBACK_VISUAL: ExerciseVisualSpec = {
  id: 'svg_fallback',
  titleVi: 'Minh họa quỹ đạo chuyển động bài tập',
  animationType: 'press',
  viewBox: '0 0 120 80',
  basePaths: ['M18 66 H102'],
  motionPaths: ['M42 28 H78', 'M60 28 V52'],
  focalPoint: { x: 60, y: 40 },
};

/**
 * Khung mô phỏng hoạt ảnh SVG chuyển động bài tập theo `exercise.animationType` và `exerciseVisualMap.ts`.
 * Hiển thị khung tĩnh, phần chuyển động, điểm nhấn khớp, mũi tên hướng lực, nhịp độ và nút Phát / Tạm dừng.
 */
export const ExerciseMotionSvg: React.FC<ExerciseMotionSvgProps> = ({
  exercise,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const arrowMarkerId = `force-arrow-${uid}`;
  const gridPatternId = `motion-grid-${uid}`;

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    getPrefersReducedMotion()
  );
  const [isPlaying, setIsPlaying] = useState<boolean>(() => !getPrefersReducedMotion());

  // Theo dõi thay đổi cài đặt prefers-reduced-motion từ hệ điều hành
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
      if (event.matches) {
        setIsPlaying(false);
      }
    };
    mediaQuery.addEventListener?.('change', handleChange);
    return () => {
      mediaQuery.removeEventListener?.('change', handleChange);
    };
  }, []);

  // Reset trạng thái phát hợp lý khi đổi sang bài tập khác
  useEffect(() => {
    setIsPlaying(!prefersReducedMotion);
  }, [exercise.id, prefersReducedMotion]);

  const visual = useMemo(
    () => EXERCISE_VISUAL_MAP[exercise.svgVisualId] ?? FALLBACK_VISUAL,
    [exercise.svgVisualId]
  );

  const motionCategory = useMemo(
    () => resolveMotionCategory(exercise.animationType || visual.animationType),
    [exercise.animationType, visual.animationType]
  );

  const meta = MOTION_CATEGORY_META[motionCategory];

  return (
    <section
      aria-label={`Hoạt ảnh mô phỏng chuyển động bài ${exercise.nameVi}`}
      data-motion-category={motionCategory}
      data-playing={String(isPlaying)}
      className={`rounded-card bg-bg-elevated/55 border border-border-subtle p-3.5 space-y-3 ${
        isPlaying ? '' : 'motion-stage--paused'
      } ${className}`.trim()}
    >
      {/* Thanh tiêu đề + nút Phát / Tạm dừng */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wider text-accent-primary truncate">
            Mô phỏng chuyển động
          </div>
          <div className="text-[11px] text-text-secondary truncate">{meta.labelVi}</div>
        </div>

        <button
          type="button"
          onClick={() => setIsPlaying((prev) => !prev)}
          aria-pressed={isPlaying}
          aria-label={isPlaying ? 'Tạm dừng hoạt ảnh chuyển động' : 'Phát hoạt ảnh chuyển động'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-control bg-bg-surface hover:bg-accent-soft border border-border-subtle hover:border-accent-primary text-xs font-semibold text-text-primary transition-colors tap-target shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary"
        >
          {isPlaying ? (
            <>
              <Pause className="w-3.5 h-3.5 text-status-warning" aria-hidden="true" />
              <span>Tạm dừng</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 text-status-success" aria-hidden="true" />
              <span>Phát</span>
            </>
          )}
        </button>
      </div>

      {/* Sân khấu SVG chuyển động */}
      <div className="relative rounded-control bg-bg-primary border border-border-subtle p-2 overflow-hidden">
        <svg
          viewBox={visual.viewBox}
          className="w-full h-40 sm:h-44"
          role="img"
          aria-label={`${visual.titleVi} — ${meta.forceLabelVi}`}
        >
          <defs>
            <pattern id={gridPatternId} width="10" height="10" patternUnits="userSpaceOnUse">
              <path
                d="M 10 0 L 0 0 0 10"
                fill="none"
                stroke="var(--border-subtle)"
                strokeWidth="0.4"
              />
            </pattern>
            <marker
              id={arrowMarkerId}
              viewBox="0 0 10 10"
              refX="6"
              refY="5"
              markerWidth="5"
              markerHeight="5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 8 5 L 0 8.5 z" fill="var(--status-info)" />
            </marker>
          </defs>

          {/* Lưới nền kỹ thuật */}
          <rect x="0" y="0" width="120" height="80" fill={`url(#${gridPatternId})`} opacity="0.65" />

          {/* Khung thiết bị & điểm tựa tĩnh */}
          <g aria-hidden="true">
            {visual.basePaths.map((d, idx) => (
              <path
                key={`base-${idx}`}
                d={d}
                fill="none"
                stroke="var(--text-muted)"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </g>

          {/* Mũi tên hướng lực sinh cơ học */}
          <g aria-hidden="true">
            <path
              d={meta.arrowPath}
              fill="none"
              stroke="var(--status-info)"
              strokeWidth="1.6"
              strokeLinecap="round"
              markerEnd={`url(#${arrowMarkerId})`}
              className="motion-arrow-flow"
            />
            {meta.secondaryArrowPath && (
              <path
                d={meta.secondaryArrowPath}
                fill="none"
                stroke="var(--status-info)"
                strokeWidth="1.6"
                strokeLinecap="round"
                markerEnd={`url(#${arrowMarkerId})`}
                className="motion-arrow-flow"
              />
            )}
          </g>

          {/* Phần cơ thể / tạ chuyển động theo nhóm animationType */}
          <g className={`motion-anim-target motion-anim--${motionCategory}`}>
            {visual.motionPaths.map((d, idx) => (
              <path
                key={`motion-${idx}`}
                d={d}
                fill="none"
                stroke="var(--accent-primary)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </g>

          {/* Điểm nhấn khớp & nhóm cơ chịu lực chính */}
          <g aria-hidden="true">
            <circle
              cx={visual.focalPoint.x}
              cy={visual.focalPoint.y}
              r="7.5"
              fill="var(--status-warning)"
              fillOpacity="0.22"
              className="motion-pulse-ring"
            />
            <circle
              cx={visual.focalPoint.x}
              cy={visual.focalPoint.y}
              r="3.2"
              fill="var(--status-warning)"
              stroke="var(--bg-primary)"
              strokeWidth="1"
            />
          </g>
        </svg>

        {/* Nhãn góc dưới trạng thái chuyển động */}
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-status-warning shrink-0" aria-hidden="true" />
            <span>Điểm khớp chính</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-status-info shrink-0" aria-hidden="true" />
            <span>{meta.forceLabelVi}</span>
          </span>
        </div>
      </div>

      {/* Thanh nhịp chuyển động (Tempo / Cadence) */}
      <div className="rounded-control bg-bg-surface/80 border border-border-subtle px-3 py-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-text-primary">{meta.tempoVi}</span>
          {prefersReducedMotion && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-muted text-text-muted shrink-0">
              Giảm chuyển động
            </span>
          )}
        </div>
        <div className="h-1.5 rounded-full bg-bg-muted overflow-hidden relative" aria-hidden="true">
          <div className="w-1/2 h-full rounded-full bg-accent-primary/80 motion-tempo-dot" />
        </div>
      </div>
    </section>
  );
};
