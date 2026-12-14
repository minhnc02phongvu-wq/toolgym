import React, { useId, useMemo, useState } from 'react';
import { Info } from 'lucide-react';
import { ALL_MUSCLE_IDS, MUSCLE_METADATA } from '@/data/constants/muscleMetadata';
import type { MuscleGroupId } from '@/domain/schemas';

export type MuscleBodyMapMode = 'exercise' | 'heatmap';
export type MuscleRegionRole = 'primary' | 'secondary' | 'neutral' | 'heatmap';

export interface MuscleBodyMapSvgProps {
  /** Chế độ hiển thị: 'exercise' (cho bài tập) hoặc 'heatmap' (cho bản đồ phục hồi) */
  mode?: MuscleBodyMapMode;
  /** Danh sách nhóm cơ chính (dùng trong mode='exercise') */
  primaryMuscles?: readonly MuscleGroupId[];
  /** Danh sách nhóm cơ phụ (dùng trong mode='exercise') */
  secondaryMuscles?: readonly MuscleGroupId[];
  /** Bảng màu tùy biến theo từng nhóm cơ (dùng trong mode='heatmap') */
  muscleColors?: Partial<Record<MuscleGroupId, string>>;
  /** Nhóm cơ đang được chọn cố định (nếu điều khiển từ ngoài) */
  selectedMuscle?: MuscleGroupId | null;
  /** Callback khi người dùng chọn/nhấn vào 1 trong 14 nhóm cơ */
  onSelectMuscle?: (muscle: MuscleGroupId) => void;
  /** Hiển thị chú thích màu bên dưới bản đồ */
  showLegend?: boolean;
  /** Lớp CSS tùy chỉnh bổ sung */
  className?: string;
}

interface MuscleGeometryDef {
  id: MuscleGroupId;
  view: 'front' | 'back';
  /** Các đường dẫn SVG đối xứng trái/phải của nhóm cơ */
  paths: readonly string[];
  /** Tọa độ tâm để hiển thị điểm nhấn hoặc neo nhãn */
  anchor: { x: number; y: number };
}

/**
 * Tọa độ giải phẫu cho đủ 14 nhóm cơ chuẩn trên 2 mặt (Mặt trước x=140, Mặt sau x=420).
 * Tỷ lệ chuẩn hóa theo khung nhìn viewBox="0 0 560 440".
 */
const MUSCLE_GEOMETRIES: readonly MuscleGeometryDef[] = [
  // ======================== MẶT TRƯỚC (ANTERIOR) ========================
  {
    id: 'front_delts',
    view: 'front',
    anchor: { x: 96, y: 103 },
    paths: [
      'M97 88 C106 89 112 96 110 109 C106 116 97 118 93 111 C90 102 92 92 97 88 Z',
      'M183 88 C174 89 168 96 170 109 C174 116 183 118 187 111 C190 102 188 92 183 88 Z',
    ],
  },
  {
    id: 'side_delts',
    view: 'front',
    anchor: { x: 84, y: 106 },
    paths: [
      'M95 89 C85 93 80 104 83 117 C86 122 92 121 94 113 C92 103 93 95 95 89 Z',
      'M185 89 C195 93 200 104 197 117 C194 122 188 121 186 113 C188 103 187 95 185 89 Z',
    ],
  },
  {
    id: 'chest',
    view: 'front',
    anchor: { x: 140, y: 114 },
    paths: [
      'M111 94 C122 91 133 94 138 101 L138 132 C127 137 114 134 108 125 C107 114 108 102 111 94 Z',
      'M169 94 C158 91 147 94 142 101 L142 132 C153 137 166 134 172 125 C173 114 172 102 169 94 Z',
    ],
  },
  {
    id: 'biceps',
    view: 'front',
    anchor: { x: 88, y: 144 },
    paths: [
      'M84 123 C91 122 97 126 98 136 C97 151 92 162 84 162 C78 158 78 140 84 123 Z',
      'M196 123 C189 122 183 126 182 136 C183 151 188 162 196 162 C202 158 202 140 196 123 Z',
    ],
  },
  {
    id: 'core',
    view: 'front',
    anchor: { x: 140, y: 174 },
    paths: [
      // Cơ thẳng bụng trái & phải
      'M126 140 L138 140 L138 154 L125 154 Z',
      'M142 140 L154 140 L155 154 L142 154 Z',
      'M125 157 L138 157 L138 172 L126 172 Z',
      'M142 157 L155 157 L154 172 L142 172 Z',
      'M126 175 L138 175 L138 190 L128 190 Z',
      'M142 175 L154 175 L152 190 L142 190 Z',
      'M129 193 L139 193 L139 211 L133 207 Z',
      'M141 193 L151 193 L147 207 L141 211 Z',
      // Cơ liên sườn (obliques) trái & phải
      'M111 144 C118 146 122 156 123 173 C124 188 122 197 115 196 C110 183 109 162 111 144 Z',
      'M169 144 C162 146 158 156 157 173 C156 188 158 197 165 196 C170 183 171 162 169 144 Z',
    ],
  },
  {
    id: 'quads',
    view: 'front',
    anchor: { x: 120, y: 264 },
    paths: [
      // Đùi trước trái (cơ thẳng đùi + cơ rộng ngoài + cơ rộng trong)
      'M111 222 C121 220 132 225 135 242 C137 265 134 290 127 302 C121 304 117 299 116 289 C112 268 109 242 111 222 Z',
      'M108 228 C102 246 101 273 108 296 C111 300 114 297 115 289 C112 267 110 245 108 228 Z',
      // Đùi trước phải
      'M169 222 C159 220 148 225 145 242 C143 265 146 290 153 302 C159 304 163 299 164 289 C168 268 171 242 169 222 Z',
      'M172 228 C178 246 179 273 172 296 C169 300 166 297 165 289 C168 267 170 245 172 228 Z',
    ],
  },

  // ======================== MẶT SAU (POSTERIOR) ========================
  {
    id: 'upper_back',
    view: 'back',
    anchor: { x: 420, y: 108 },
    paths: [
      // Cầu vai trên & lưng trên hình thoi (Traps + Rhomboids)
      'M409 76 L420 79 L431 76 L450 91 C444 106 436 122 424 144 L420 149 L416 144 C404 122 396 106 390 91 Z',
    ],
  },
  {
    id: 'rear_delts',
    view: 'back',
    anchor: { x: 376, y: 106 },
    paths: [
      'M388 92 C376 92 367 100 366 114 C371 121 381 121 387 114 C390 106 390 98 388 92 Z',
      'M452 92 C464 92 473 100 474 114 C469 121 459 121 453 114 C450 106 450 98 452 92 Z',
    ],
  },
  {
    id: 'triceps',
    view: 'back',
    anchor: { x: 368, y: 142 },
    paths: [
      'M366 121 C374 120 381 125 381 137 C379 152 374 162 367 162 C361 157 361 138 366 121 Z',
      'M474 121 C466 120 459 125 459 137 C461 152 466 162 473 162 C479 157 479 138 474 121 Z',
    ],
  },
  {
    id: 'lats',
    view: 'back',
    anchor: { x: 396, y: 152 },
    paths: [
      'M388 120 C397 122 408 134 414 150 C412 167 407 180 398 184 C390 169 385 143 388 120 Z',
      'M452 120 C443 122 432 134 426 150 C428 167 433 180 442 184 C450 169 455 143 452 120 Z',
    ],
  },
  {
    id: 'lower_back',
    view: 'back',
    anchor: { x: 420, y: 178 },
    paths: [
      'M412 153 L418 153 L418 197 L409 193 C407 180 409 164 412 153 Z',
      'M428 153 L422 153 L422 197 L431 193 C433 180 431 164 428 153 Z',
    ],
  },
  {
    id: 'glutes',
    view: 'back',
    anchor: { x: 420, y: 218 },
    paths: [
      'M390 198 C401 195 414 199 418 209 L418 237 C406 243 391 238 386 226 C384 214 386 204 390 198 Z',
      'M450 198 C439 195 426 199 422 209 L422 237 C434 243 449 238 454 226 C456 214 454 204 450 198 Z',
    ],
  },
  {
    id: 'hamstrings',
    view: 'back',
    anchor: { x: 400, y: 274 },
    paths: [
      'M388 242 C398 245 409 245 415 242 C416 266 413 288 408 304 C399 306 392 303 388 296 C385 279 385 259 388 242 Z',
      'M452 242 C442 245 431 245 425 242 C424 266 427 288 432 304 C441 306 448 303 452 296 C455 279 455 259 452 242 Z',
    ],
  },
  {
    id: 'calves',
    view: 'back',
    anchor: { x: 396, y: 348 },
    paths: [
      'M387 322 C395 320 404 322 407 332 C408 349 404 364 398 374 C393 374 389 367 386 355 C384 342 384 330 387 322 Z',
      'M453 322 C445 320 436 322 433 332 C432 349 436 364 442 374 C447 374 451 367 454 355 C456 342 456 330 453 322 Z',
    ],
  },
];

const ROLE_LABEL_VI: Record<MuscleRegionRole, string> = {
  primary: 'Nhóm cơ chính',
  secondary: 'Nhóm cơ phụ',
  neutral: 'Không tác động',
  heatmap: 'Mức tải phục hồi',
};

/**
 * Khung hình cơ thể người giải phẫu 2 mặt (Mặt trước & Mặt sau) chứa 14 nhóm cơ tương tác:
 * - Chế độ `exercise`: phân tách rõ Nhóm cơ chính, Nhóm cơ phụ (mờ 45% + gạch chéo/viền đứt) và nhóm không tác động.
 * - Chế độ `heatmap`: nhận `muscleColors` và `onSelectMuscle` để tái sử dụng cho Bản đồ phục hồi cơ.
 */
export const MuscleBodyMapSvg: React.FC<MuscleBodyMapSvgProps> = ({
  mode = 'exercise',
  primaryMuscles = [],
  secondaryMuscles = [],
  muscleColors,
  selectedMuscle = null,
  onSelectMuscle,
  showLegend = true,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const hatchPatternId = `muscle-secondary-hatch-${uid}`;
  const silhouetteGradId = `body-silhouette-grad-${uid}`;
  const muscleSheenId = `muscle-3d-sheen-${uid}`;
  const dropShadowId = `muscle-3d-shadow-${uid}`;

  const [hoveredMuscle, setHoveredMuscle] = useState<MuscleGroupId | null>(null);
  const [internalSelectedMuscle, setInternalSelectedMuscle] = useState<MuscleGroupId | null>(null);

  const primarySet = useMemo(() => new Set<MuscleGroupId>(primaryMuscles), [primaryMuscles]);
  const secondarySet = useMemo(() => new Set<MuscleGroupId>(secondaryMuscles), [secondaryMuscles]);

  const activeMuscle = hoveredMuscle ?? selectedMuscle ?? internalSelectedMuscle;

  const getRegionRole = (muscleId: MuscleGroupId): MuscleRegionRole => {
    if (mode === 'heatmap') {
      return 'heatmap';
    }
    if (primarySet.has(muscleId)) {
      return 'primary';
    }
    if (secondarySet.has(muscleId)) {
      return 'secondary';
    }
    return 'neutral';
  };

  const handleMuscleActivate = (muscleId: MuscleGroupId) => {
    setInternalSelectedMuscle((prev) => (prev === muscleId ? null : muscleId));
    onSelectMuscle?.(muscleId);
  };

  const activeMeta = activeMuscle ? MUSCLE_METADATA[activeMuscle] : null;
  const activeRole = activeMuscle ? getRegionRole(activeMuscle) : null;

  return (
    <figure
      className={`rounded-card bg-bg-elevated/55 border border-border-subtle p-3.5 space-y-3 ${className}`.trim()}
      aria-label="Bản đồ giải phẫu 14 nhóm cơ hai mặt trước và sau"
    >
      {/* Thanh tiêu đề & thông tin nhóm cơ đang tương tác */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-h-[28px]">
        <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
          Bản đồ giải phẫu nhóm cơ (2 mặt)
        </span>
        {activeMeta && activeRole ? (
          <div
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-bg-surface border border-border-strong text-[11px] font-medium text-text-primary shadow-sm"
          >
            <span className="font-bold">{activeMeta.nameVi}</span>
            <span className="text-text-muted">•</span>
            <span
              className={
                activeRole === 'primary'
                  ? 'text-status-danger font-bold'
                  : activeRole === 'secondary'
                    ? 'text-status-warning font-semibold'
                    : 'text-text-secondary'
              }
            >
              {ROLE_LABEL_VI[activeRole]}
            </span>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span>Di chuột hoặc chạm vào vùng cơ để xem tên</span>
          </span>
        )}
      </div>

      {/* Khung SVG 2 mặt Mặt trước & Mặt sau */}
      <div className="relative rounded-control bg-bg-primary/80 border border-border-subtle p-2">
        <svg
          viewBox="0 0 560 440"
          className="w-full h-auto max-h-[360px] select-none"
          role="img"
          aria-label="Mô hình cơ thể người mặt trước và mặt sau hiển thị 14 nhóm cơ"
        >
          <defs>
            {/* Đổ bóng 3D nhẹ cho khối cơ thể */}
            <linearGradient id={silhouetteGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--body-silhouette)" stopOpacity="1" />
              <stop offset="55%" stopColor="var(--body-silhouette)" stopOpacity="0.92" />
              <stop offset="100%" stopColor="var(--bg-primary)" stopOpacity="0.95" />
            </linearGradient>

            {/* Ánh sáng tạo khối 3D trên từng bó cơ */}
            <linearGradient id={muscleSheenId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
              <stop offset="55%" stopColor="#ffffff" stopOpacity="0.03" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.24" />
            </linearGradient>

            {/* Pattern gạch chéo cho Nhóm cơ phụ */}
            <pattern
              id={hatchPatternId}
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="var(--muscle-secondary-stroke)"
                strokeWidth="1.6"
                strokeOpacity="0.65"
              />
            </pattern>

            <filter id={dropShadowId} x="-8%" y="-8%" width="116%" height="116%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#000000" floodOpacity="0.35" />
            </filter>
          </defs>

          {/* Nhãn phân tách Mặt trước / Mặt sau */}
          <g aria-hidden="true">
            <rect
              x="92"
              y="8"
              width="96"
              height="20"
              rx="10"
              fill="var(--bg-elevated)"
              stroke="var(--border-subtle)"
            />
            <text
              x="140"
              y="21.5"
              textAnchor="middle"
              fill="var(--text-secondary)"
              fontSize="10"
              fontWeight="700"
              letterSpacing="0.8"
            >
              MẶT TRƯỚC
            </text>

            <rect
              x="372"
              y="8"
              width="96"
              height="20"
              rx="10"
              fill="var(--bg-elevated)"
              stroke="var(--border-subtle)"
            />
            <text
              x="420"
              y="21.5"
              textAnchor="middle"
              fill="var(--text-secondary)"
              fontSize="10"
              fontWeight="700"
              letterSpacing="0.8"
            >
              MẶT SAU
            </text>

            {/* Đường ngăn cách mảnh giữa 2 mặt */}
            <line
              x1="280"
              y1="26"
              x2="280"
              y2="424"
              stroke="var(--border-subtle)"
              strokeDasharray="4 4"
            />
          </g>

          {/* ================================================================
              KHUNG CƠ THỂ NỀN MẶT TRƯỚC (x = 140)
             ================================================================ */}
          <g aria-hidden="true" filter={`url(#${dropShadowId})`}>
            {/* Đầu & cổ */}
            <ellipse
              cx="140"
              cy="53"
              rx="15.5"
              ry="19"
              fill={`url(#${silhouetteGradId})`}
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="1.4"
            />
            <path
              d="M131 70 L127 84 L153 84 L149 70 Z"
              fill={`url(#${silhouetteGradId})`}
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="1.2"
            />
            {/* Thân, tay & chân tổng thể mặt trước */}
            <path
              d="M127 84 L102 88 C88 91 80 101 79 116 L73 160 L63 206 C60 214 63 224 68 226 C72 225 75 217 77 207 L89 166 L98 134 L106 135 L107 186 L109 216 L101 268 L104 316 L101 356 L108 404 L102 420 C102 425 117 426 121 419 L123 402 L131 352 L133 314 L137 244 L140 241 L143 244 L147 314 L149 352 L157 402 L159 419 C163 426 178 425 178 420 L172 404 L179 356 L176 316 L179 268 L171 216 L173 186 L174 135 L182 134 L191 166 L203 207 C205 217 208 225 212 226 C217 224 220 214 217 206 L207 160 L201 116 C200 101 192 91 178 88 L153 84 Z"
              fill={`url(#${silhouetteGradId})`}
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            {/* Đường giải phẫu phụ: xương đòn, khớp gối, cẳng tay */}
            <path
              d="M114 89 Q140 97 166 89 M140 96 V136 M112 311 Q120 307 128 311 M152 311 Q160 307 168 311"
              fill="none"
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="1"
              strokeOpacity="0.6"
            />
            {/* Cẳng tay trang trí tạo khối giải phẫu tự nhiên */}
            <path
              d="M78 164 C84 166 88 175 84 195 L74 205 C71 190 73 174 78 164 Z M202 164 C196 166 192 175 196 195 L206 205 C209 190 207 174 202 164 Z"
              fill="var(--muscle-neutral)"
              fillOpacity="0.35"
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="0.8"
            />
          </g>

          {/* ================================================================
              KHUNG CƠ THỂ NỀN MẶT SAU (x = 420)
             ================================================================ */}
          <g aria-hidden="true" filter={`url(#${dropShadowId})`}>
            {/* Đầu & cổ */}
            <ellipse
              cx="420"
              cy="53"
              rx="15.5"
              ry="19"
              fill={`url(#${silhouetteGradId})`}
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="1.4"
            />
            <path
              d="M410 70 L407 84 L433 84 L430 70 Z"
              fill={`url(#${silhouetteGradId})`}
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="1.2"
            />
            {/* Thân, tay & chân tổng thể mặt sau */}
            <path
              d="M407 84 L382 88 C368 91 360 101 359 116 L353 160 L343 206 C340 214 343 224 348 226 C352 225 355 217 357 207 L369 166 L378 134 L386 135 L387 186 L389 216 L381 268 L384 316 L381 356 L388 404 L382 420 C382 425 397 426 401 419 L403 402 L411 352 L413 314 L417 244 L420 241 L423 244 L427 314 L429 352 L437 402 L439 419 C443 426 458 425 458 420 L452 404 L459 356 L456 316 L459 268 L451 216 L453 186 L454 135 L462 134 L471 166 L483 207 C485 217 488 225 492 226 C497 224 500 214 497 206 L487 160 L481 116 C480 101 472 91 458 88 L433 84 Z"
              fill={`url(#${silhouetteGradId})`}
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
            {/* Đường trục cột sống & gân gót */}
            <path
              d="M420 84 V204 M394 374 V403 M446 374 V403"
              fill="none"
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="1"
              strokeOpacity="0.6"
            />
            {/* Cẳng tay mặt sau */}
            <path
              d="M358 164 C364 166 368 175 364 195 L354 205 C351 190 353 174 358 164 Z M482 164 C476 166 472 175 476 195 L486 205 C489 190 487 174 482 164 Z"
              fill="var(--muscle-neutral)"
              fillOpacity="0.35"
              stroke="var(--body-silhouette-stroke)"
              strokeWidth="0.8"
            />
          </g>

          {/* ================================================================
              14 VÙNG TƯƠNG TÁC NHÓM CƠ (`data-muscle`)
             ================================================================ */}
          {MUSCLE_GEOMETRIES.map((region) => {
            const role = getRegionRole(region.id);
            const meta = MUSCLE_METADATA[region.id];
            const isActive = activeMuscle === region.id;
            const customHeatmapColor = mode === 'heatmap' ? muscleColors?.[region.id] : undefined;

            const regionStyle: React.CSSProperties =
              role === 'primary'
                ? {
                    fill: 'var(--muscle-primary)',
                    stroke: 'var(--muscle-primary-stroke)',
                    fillOpacity: 0.92,
                    strokeWidth: isActive ? 2 : 1.3,
                  }
                : role === 'secondary'
                  ? {
                      fill: 'var(--muscle-secondary)',
                      stroke: 'var(--muscle-secondary-stroke)',
                      fillOpacity: 0.45,
                      strokeDasharray: '3 2',
                      strokeWidth: isActive ? 1.9 : 1.2,
                    }
                  : role === 'heatmap'
                    ? {
                        fill: customHeatmapColor ?? 'var(--muscle-neutral)',
                        stroke: customHeatmapColor
                          ? 'var(--text-primary)'
                          : 'var(--muscle-neutral-stroke)',
                        fillOpacity: customHeatmapColor ? 0.9 : 0.72,
                        strokeWidth: isActive ? 2 : 1,
                      }
                    : {
                        fill: 'var(--muscle-neutral)',
                        stroke: 'var(--muscle-neutral-stroke)',
                        fillOpacity: 0.84,
                        strokeWidth: isActive ? 1.8 : 0.9,
                      };

            return (
              <g
                key={region.id}
                data-muscle={region.id}
                data-role={role}
                data-view={region.view}
                role="button"
                tabIndex={0}
                aria-label={`${meta.nameVi} — ${ROLE_LABEL_VI[role]}`}
                aria-pressed={selectedMuscle === region.id || internalSelectedMuscle === region.id}
                className={`muscle-region muscle-region--${role}`}
                style={regionStyle}
                onMouseEnter={() => setHoveredMuscle(region.id)}
                onMouseLeave={() =>
                  setHoveredMuscle((prev) => (prev === region.id ? null : prev))
                }
                onFocus={() => setHoveredMuscle(region.id)}
                onBlur={() =>
                  setHoveredMuscle((prev) => (prev === region.id ? null : prev))
                }
                onClick={() => handleMuscleActivate(region.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleMuscleActivate(region.id);
                  }
                }}
              >
                {region.paths.map((d, idx) => (
                  <path key={`${region.id}-p-${idx}`} d={d} strokeLinejoin="round" />
                ))}

                {/* Phủ gạch chéo nhận diện riêng cho Nhóm cơ phụ */}
                {role === 'secondary' &&
                  region.paths.map((d, idx) => (
                    <path
                      key={`${region.id}-hatch-${idx}`}
                      d={d}
                      fill={`url(#${hatchPatternId})`}
                      stroke="none"
                      pointerEvents="none"
                    />
                  ))}

                {/* Phủ ánh sáng 3D nhẹ cho nhóm cơ đang được kích hoạt */}
                {(role === 'primary' || role === 'heatmap') &&
                  region.paths.map((d, idx) => (
                    <path
                      key={`${region.id}-sheen-${idx}`}
                      d={d}
                      fill={`url(#${muscleSheenId})`}
                      stroke="none"
                      pointerEvents="none"
                    />
                  ))}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Chú thích màu (Legend) */}
      {showLegend && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-text-secondary"
          aria-label="Chú thích màu nhóm cơ"
        >
          {mode === 'exercise' ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-sm border"
                  style={{
                    backgroundColor: 'var(--muscle-primary)',
                    borderColor: 'var(--muscle-primary-stroke)',
                  }}
                />
                <span className="font-medium text-text-primary">Nhóm cơ chính</span>
              </span>

              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-sm border border-dashed"
                  style={{
                    backgroundColor: 'var(--muscle-secondary)',
                    opacity: 0.7,
                    borderColor: 'var(--muscle-secondary-stroke)',
                    backgroundImage:
                      'repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(255,255,255,0.45) 2px, rgba(255,255,255,0.45) 4px)',
                  }}
                />
                <span>Nhóm cơ phụ (45% + gạch chéo)</span>
              </span>

              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 rounded-sm border"
                  style={{
                    backgroundColor: 'var(--muscle-neutral)',
                    borderColor: 'var(--muscle-neutral-stroke)',
                  }}
                />
                <span>Không tác động</span>
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium text-text-primary">
                Chạm vào từng nhóm cơ trên mô hình để lọc hoặc xem mức phục hồi
              </span>
            </div>
          )}

          <span className="font-mono text-[10px] text-text-muted">
            {ALL_MUSCLE_IDS.length} nhóm cơ giải phẫu
          </span>
        </div>
      )}
    </figure>
  );
};
