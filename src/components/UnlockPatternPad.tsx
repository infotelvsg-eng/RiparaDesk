import { useRef, useState } from 'react';
import { QrCode, RotateCcw } from 'lucide-react';
import { formatUnlockPattern, sanitizeUnlockPattern } from '../../shared/logic';

interface UnlockPatternPadProps {
  value: number[];
  onChange: (nextPattern: number[]) => void;
  variant?: 'default' | 'mobile';
  onOpenQrClick?: () => void;
  qrDisabled?: boolean;
}

interface DotCoord {
  id: number;
  cx: number;
  cy: number;
}

const PAD_SIZE = 180;
const GRID_POSITIONS = [34, 90, 146];
const HIT_RADIUS = 24;

const DOTS: DotCoord[] = [
  { id: 1, cx: GRID_POSITIONS[0], cy: GRID_POSITIONS[0] },
  { id: 2, cx: GRID_POSITIONS[1], cy: GRID_POSITIONS[0] },
  { id: 3, cx: GRID_POSITIONS[2], cy: GRID_POSITIONS[0] },
  { id: 4, cx: GRID_POSITIONS[0], cy: GRID_POSITIONS[1] },
  { id: 5, cx: GRID_POSITIONS[1], cy: GRID_POSITIONS[1] },
  { id: 6, cx: GRID_POSITIONS[2], cy: GRID_POSITIONS[1] },
  { id: 7, cx: GRID_POSITIONS[0], cy: GRID_POSITIONS[2] },
  { id: 8, cx: GRID_POSITIONS[1], cy: GRID_POSITIONS[2] },
  { id: 9, cx: GRID_POSITIONS[2], cy: GRID_POSITIONS[2] },
];

const DOT_MAP = new Map<number, DotCoord>(DOTS.map((d) => [d.id, d]));

function getCollinearMidpoint(a: number, b: number): number | null {
  const rowA = Math.floor((a - 1) / 3);
  const colA = (a - 1) % 3;
  const rowB = Math.floor((b - 1) / 3);
  const colB = (b - 1) % 3;

  if ((rowA + rowB) % 2 === 0 && (colA + colB) % 2 === 0) {
    const midRow = (rowA + rowB) / 2;
    const midCol = (colA + colB) / 2;
    const midId = midRow * 3 + midCol + 1;
    if (midId !== a && midId !== b) {
      return midId;
    }
  }
  return null;
}

function appendDotWithMidpoint(pattern: number[], nextDot: number): number[] {
  if (pattern.includes(nextDot)) return pattern;
  if (pattern.length === 0) return [nextDot];

  const prevDot = pattern[pattern.length - 1];
  const mid = getCollinearMidpoint(prevDot, nextDot);
  if (mid !== null && !pattern.includes(mid)) {
    return [...pattern, mid, nextDot];
  }
  return [...pattern, nextDot];
}

export function UnlockPatternThumbnail({
  value,
  size = 56,
  variant = 'default',
}: {
  value?: number[];
  size?: number;
  variant?: 'default' | 'print';
}) {
  const pattern = sanitizeUnlockPattern(value);
  if (pattern.length === 0) {
    return null;
  }

  const isPrint = variant === 'print';
  const strokeColor = isPrint ? '#475569' : 'var(--app-accent)';
  const selectedDotColor = isPrint ? '#475569' : 'var(--app-accent)';
  const startHaloColor = isPrint ? '#64748b' : 'var(--app-accent)';
  const unselectedDotColor = '#cbd5e1';

  const polylinePoints = pattern
    .map((id) => {
      const dot = DOT_MAP.get(id);
      return dot ? `${dot.cx},${dot.cy}` : '';
    })
    .filter(Boolean)
    .join(' ');

  const sequenceLabel = formatUnlockPattern(pattern);

  return (
    <div
      data-testid="unlock-pattern-thumbnail"
      title={`Segno di sblocco: ${sequenceLabel}`}
      aria-label={`Segno di sblocco: ${sequenceLabel}`}
      style={{ width: size, height: size }}
      className={
        isPrint
          ? 'inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white p-0.5'
          : 'inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 shadow-2xs'
      }
    >
      <svg
        viewBox={`0 0 ${PAD_SIZE} ${PAD_SIZE}`}
        className="h-full w-full"
        role="img"
        aria-label={`Immagine segno di sblocco ${sequenceLabel}`}
      >
        {isPrint && <rect x="0" y="0" width={PAD_SIZE} height={PAD_SIZE} fill="#ffffff" />}
        {pattern.length > 1 && (
          <polyline
            points={polylinePoints}
            fill="none"
            stroke={strokeColor}
            strokeWidth={8}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={isPrint ? 0.95 : 0.9}
          />
        )}
        {DOTS.map((dot) => {
          const stepIndex = pattern.indexOf(dot.id);
          const isSelected = stepIndex !== -1;
          const isStart = stepIndex === 0;
          return (
            <g key={dot.id}>
              {isStart && (
                <circle
                  cx={dot.cx}
                  cy={dot.cy}
                  r={22}
                  fill={startHaloColor}
                  opacity={0.22}
                />
              )}
              <circle
                cx={dot.cx}
                cy={dot.cy}
                r={isSelected ? 14 : 7}
                fill={isSelected ? selectedDotColor : unselectedDotColor}
              />
              {isSelected && (
                <text
                  x={dot.cx}
                  y={dot.cy + 5}
                  textAnchor="middle"
                  fontSize="14"
                  fontWeight="700"
                  fill="#ffffff"
                  fontFamily="ui-monospace, monospace"
                >
                  {stepIndex + 1}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function UnlockPatternPad({
  value,
  onChange,
  variant = 'default',
  onOpenQrClick,
  qrDisabled = false,
}: UnlockPatternPadProps) {
  const isMobile = variant === 'mobile';
  const committed = sanitizeUnlockPattern(value);
  const [draggingPattern, setDraggingPattern] = useState<number[] | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);

  const padRef = useRef<HTMLDivElement | null>(null);
  const dragPatternRef = useRef<number[] | null>(null);
  const dragStartDotRef = useRef<number | null>(null);
  const didDragToMultipleRef = useRef(false);

  const activePattern = draggingPattern ?? committed;

  const getLocalCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * PAD_SIZE,
      y: ((clientY - rect.top) / rect.height) * PAD_SIZE,
    };
  };

  const findHitDot = (x: number, y: number): number | null => {
    let closestId: number | null = null;
    let closestDist = HIT_RADIUS;
    for (const dot of DOTS) {
      const dist = Math.hypot(x - dot.cx, y - dot.cy);
      if (dist <= closestDist) {
        closestDist = dist;
        closestId = dot.id;
      }
    }
    return closestId;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const coords = getLocalCoords(e.clientX, e.clientY);
    if (!coords) return;
    const hit = findHitDot(coords.x, coords.y);
    if (hit === null) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }

    dragStartDotRef.current = hit;
    didDragToMultipleRef.current = false;
    const initial = [hit];
    dragPatternRef.current = initial;
    setDraggingPattern(initial);
    setPointerPos(coords);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragPatternRef.current) return;
    const coords = getLocalCoords(e.clientX, e.clientY);
    if (!coords) return;
    setPointerPos(coords);

    const hit = findHitDot(coords.x, coords.y);
    if (hit !== null && !dragPatternRef.current.includes(hit)) {
      didDragToMultipleRef.current = true;
      const next = appendDotWithMidpoint(dragPatternRef.current, hit);
      dragPatternRef.current = next;
      setDraggingPattern(next);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragPatternRef.current) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    const traced = dragPatternRef.current;
    const startDot = dragStartDotRef.current;
    const dragged = didDragToMultipleRef.current;

    dragPatternRef.current = null;
    dragStartDotRef.current = null;
    didDragToMultipleRef.current = false;
    setDraggingPattern(null);
    setPointerPos(null);

    if (dragged && traced.length > 1) {
      onChange(traced);
      return;
    }

    // Single tap/click on one dot: append to existing sequence if not already visited
    if (startDot !== null) {
      if (committed.includes(startDot)) {
        // Clicking an already-visited dot restarts from that dot if it's the only gesture
        onChange([startDot]);
      } else {
        onChange(appendDotWithMidpoint(committed, startDot));
      }
    }
  };

  const handleClear = () => {
    if (committed.length === 0) return;
    onChange([]);
  };

  const polylinePoints = activePattern
    .map((id) => {
      const dot = DOT_MAP.get(id);
      return dot ? `${dot.cx},${dot.cy}` : '';
    })
    .filter(Boolean)
    .join(' ');

  const lastDot = activePattern.length > 0 ? DOT_MAP.get(activePattern[activePattern.length - 1]) : null;
  const formattedSequence = formatUnlockPattern(committed);

  return (
    <div
      className={
        isMobile
          ? 'flex flex-col items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4'
          : 'mt-1.5 flex flex-col gap-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 sm:flex-row sm:items-center'
      }
    >
      {/* Interactive 3x3 9-dot tracing surface */}
      <div
        ref={padRef}
        role="group"
        aria-label="Griglia a 9 punti per segno di sblocco smartphone"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className={`relative shrink-0 select-none touch-none rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-crosshair self-center ${
          isMobile ? 'h-[240px] w-[240px]' : 'h-[180px] w-[180px] sm:self-auto rounded-lg'
        }`}
      >
        <svg
          viewBox={`0 0 ${PAD_SIZE} ${PAD_SIZE}`}
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          {activePattern.length > 1 && (
            <polyline
              points={polylinePoints}
              fill="none"
              stroke="var(--app-accent)"
              strokeWidth={3.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.9}
            />
          )}
          {draggingPattern && lastDot && pointerPos && (
            <line
              x1={lastDot.cx}
              y1={lastDot.cy}
              x2={pointerPos.x}
              y2={pointerPos.y}
              stroke="var(--app-accent)"
              strokeWidth={2.5}
              strokeDasharray="4 4"
              strokeLinecap="round"
              opacity={0.65}
            />
          )}
        </svg>

        {DOTS.map((dot) => {
          const stepIndex = activePattern.indexOf(dot.id);
          const isSelected = stepIndex !== -1;
          const isFirst = stepIndex === 0;
          return (
            <button
              key={dot.id}
              type="button"
              tabIndex={0}
              data-pattern-dot={dot.id}
              aria-label={`Punto ${dot.id}${isSelected ? `, passaggio ${stepIndex + 1}` : ''}`}
              aria-pressed={isSelected}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (!committed.includes(dot.id)) {
                    onChange(appendDotWithMidpoint(committed, dot.id));
                  }
                }
              }}
              style={{
                left: `${(dot.cx / PAD_SIZE) * 100}%`,
                top: `${(dot.cy / PAD_SIZE) * 100}%`,
              }}
              className="absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              <span
                className={`flex items-center justify-center rounded-full transition-transform ${
                  isSelected
                    ? `h-7 w-7 bg-[var(--app-accent)] text-white font-mono text-[11px] font-bold tabular-nums ${
                        isFirst ? 'ring-4 ring-[var(--app-accent)]/25' : ''
                      }`
                    : 'h-3.5 w-3.5 border-2 border-slate-400 dark:border-slate-500 bg-white dark:bg-slate-800'
                }`}
              >
                {isSelected ? stepIndex + 1 : ''}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sequence readout and controls */}
      <div
        className={`flex min-w-0 flex-1 flex-col justify-between gap-3 ${
          isMobile ? 'w-full items-center text-center' : ''
        }`}
      >
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {isMobile
              ? 'Trascina il dito sui punti per tracciare il segno di sblocco, oppure tocca i punti in sequenza.'
              : 'Trascina con il mouse o il dito sui punti per tracciare il segno, oppure clicca i punti in sequenza.'}
          </p>
          <p className="font-mono text-xs tabular-nums text-slate-800 dark:text-slate-100">
            {formattedSequence ? (
              <>
                <span className="text-slate-500 dark:text-slate-400">Sequenza: </span>
                <span className="font-semibold text-[var(--app-accent)]">{formattedSequence}</span>
              </>
            ) : (
              <span className="text-slate-400 dark:text-slate-500">Nessun segno tracciato</span>
            )}
          </p>
        </div>

        <div className={`flex flex-wrap items-center gap-2 ${isMobile ? 'justify-center' : ''}`}>
          {onOpenQrClick && (
            <button
              type="button"
              data-testid="show-pattern-qr-btn"
              disabled={qrDisabled}
              onClick={onOpenQrClick}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:border-[var(--app-accent)] hover:text-[var(--app-accent)] disabled:opacity-45 whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
              <span>QR Code cliente</span>
            </button>
          )}

          <button
            type="button"
            disabled={committed.length === 0}
            onClick={handleClear}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-medium text-red-600 dark:text-red-400 transition-colors hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-45 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cancella segno</span>
          </button>
        </div>
      </div>
    </div>
  );
}
