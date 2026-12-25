import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Download, Eraser, PenTool, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { isValidPngSignatureDataUrl } from '../../shared/logic';

interface Point {
  x: number;
  y: number;
}

interface CustomerSignaturePadProps {
  signatureDataUrl?: string;
  signedAt?: string;
  ticketNumber: string;
  onSaveSignature: (pngDataUrl: string) => void;
  onClearSignature: () => void;
}

function formatSignedTimestamp(iso?: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function drawStrokesOnContext(
  ctx: CanvasRenderingContext2D,
  strokes: Point[][],
  width: number,
  height: number
) {
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#0f172a';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    if (stroke.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke[0].x, stroke[0].y, 1.3, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    ctx.beginPath();
    ctx.moveTo(stroke[0].x, stroke[0].y);
    for (let i = 1; i < stroke.length - 1; i++) {
      const midX = (stroke[i].x + stroke[i + 1].x) / 2;
      const midY = (stroke[i].y + stroke[i + 1].y) / 2;
      ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, midX, midY);
    }
    const last = stroke[stroke.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
}

export function CustomerSignaturePad({
  signatureDataUrl,
  signedAt,
  ticketNumber,
  onSaveSignature,
  onClearSignature,
}: CustomerSignaturePadProps) {
  const hasSavedSignature = isValidPngSignatureDataUrl(signatureDataUrl);

  const [isEditing, setIsEditing] = useState<boolean>(() => !hasSavedSignature);
  const [strokeCount, setStrokeCount] = useState<number>(0);
  const [justSaved, setJustSaved] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Point[][]>([]);
  const isDrawingRef = useRef<boolean>(false);
  const activePointerIdRef = useRef<number | null>(null);
  const cssSizeRef = useRef<{ width: number; height: number }>({ width: 600, height: 190 });

  // Sync editing mode when switching between different tickets
  useEffect(() => {
    setIsEditing(!hasSavedSignature);
    strokesRef.current = [];
    setStrokeCount(0);
    setJustSaved(false);
  }, [ticketNumber, hasSavedSignature]);

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = cssSizeRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStrokesOnContext(ctx, strokesRef.current, width, height);
  }, []);

  const syncCanvasDimensions = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(240, Math.round(rect.width));
    const height = 196;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    cssSizeRef.current = { width, height };
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    redrawCanvas();
  }, [redrawCanvas]);

  useEffect(() => {
    if (!isEditing) return;
    syncCanvasDimensions();

    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      syncCanvasDimensions();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [isEditing, syncCanvasDimensions]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }

    isDrawingRef.current = true;
    activePointerIdRef.current = e.pointerId;
    const pt = getLocalPoint(e);
    strokesRef.current = [...strokesRef.current, [pt]];
    setStrokeCount(strokesRef.current.length);
    setJustSaved(false);
    redrawCanvas();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const pt = getLocalPoint(e);
    const strokes = strokesRef.current;
    if (strokes.length === 0) return;
    const currentStroke = strokes[strokes.length - 1];
    const prev = currentStroke[currentStroke.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 1.2) return;
    currentStroke.push(pt);
    redrawCanvas();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || activePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
    isDrawingRef.current = false;
    activePointerIdRef.current = null;
  };

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return;
    strokesRef.current = strokesRef.current.slice(0, -1);
    setStrokeCount(strokesRef.current.length);
    redrawCanvas();
  };

  const handleClearCanvas = () => {
    strokesRef.current = [];
    setStrokeCount(0);
    redrawCanvas();
  };

  const handleConfirmSave = () => {
    const canvas = canvasRef.current;
    if (!canvas || strokesRef.current.length === 0) return;
    redrawCanvas();
    const pngDataUrl = canvas.toDataURL('image/png');
    if (!pngDataUrl.startsWith('data:image/png;base64,')) return;
    onSaveSignature(pngDataUrl);
    setIsEditing(false);
    setJustSaved(true);
  };

  const handleDownloadPng = () => {
    if (!signatureDataUrl) return;
    const safeTicket = (ticketNumber || 'scheda').replace(/[^a-zA-Z0-9_-]/g, '_');
    const a = document.createElement('a');
    a.href = signatureDataUrl;
    a.download = `firma-cliente-${safeTicket}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const formattedTime = formatSignedTimestamp(signedAt);

  if (hasSavedSignature && !isEditing) {
    return (
      <div className="space-y-3" data-testid="customer-signature-saved">
        <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-4">
          <div className="flex min-h-[150px] items-center justify-center">
            <img
              src={signatureDataUrl}
              alt={`Firma cliente scheda ${ticketNumber}`}
              data-testid="customer-signature-img"
              className="max-h-[156px] w-auto max-w-full object-contain select-none"
            />
          </div>
          <div className="pointer-events-none mx-6 border-b border-dashed border-slate-300" />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {justSaved ? 'Firma PNG salvata sulla scheda' : 'Firma PNG acquisita'}
            </span>
            {formattedTime && (
              <span className="font-mono tabular-nums text-slate-500">
                Acquisita il {formattedTime}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            L’immagine PNG è associata a questa scheda e viene inclusa automaticamente nella ricevuta di stampa.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Scarica PNG</span>
            </button>
            <button
              type="button"
              onClick={() => {
                strokesRef.current = [];
                setStrokeCount(0);
                setIsEditing(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nuova firma</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClearSignature();
                strokesRef.current = [];
                setStrokeCount(0);
                setIsEditing(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 transition-colors hover:bg-red-100 dark:hover:bg-red-900/60"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Elimina firma</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="customer-signature-editor">
      <div
        ref={containerRef}
        className="relative overflow-hidden rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 bg-white transition-colors focus-within:border-[var(--app-accent)]"
      >
        <canvas
          ref={canvasRef}
          data-testid="customer-signature-canvas"
          aria-label="Area firma cliente"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
          className="block w-full cursor-crosshair select-none touch-none"
        />

        {/* Baseline guide */}
        <div className="pointer-events-none absolute inset-x-8 bottom-8 border-b border-dashed border-slate-300" />
        <span className="pointer-events-none absolute bottom-2.5 left-8 text-[11px] font-medium text-slate-400">
          Firma del cliente
        </span>

        {strokeCount === 0 && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 px-4 text-center">
            <PenTool className="h-5 w-5 text-slate-300" aria-hidden="true" />
            <span className="text-xs font-medium text-slate-400">
              Disegna la firma qui con mouse, dito o pennino
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokeCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Annulla tratto</span>
          </button>
          <button
            type="button"
            onClick={handleClearCanvas}
            disabled={strokeCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Pulisci</span>
          </button>
          {hasSavedSignature && (
            <button
              type="button"
              onClick={() => {
                strokesRef.current = [];
                setStrokeCount(0);
                setIsEditing(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <span>Mantieni precedente</span>
            </button>
          )}
        </div>

        <button
          type="button"
          data-testid="save-signature-btn"
          onClick={handleConfirmSave}
          disabled={strokeCount === 0}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[var(--app-accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          <span>Salva firma PNG</span>
        </button>
      </div>
    </div>
  );
}
