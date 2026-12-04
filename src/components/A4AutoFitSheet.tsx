import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  A4_PAGE_HEIGHT_MM,
  A4_PAGE_WIDTH_MM,
  A4_PRINTABLE_HEIGHT_MM,
  A4_PRINTABLE_WIDTH_MM,
  A4_PRINT_MARGIN_MM,
  calculateA4AutoFitScale,
} from '../../shared/logic';
import {
  measureA4PageHeightPx,
  measureA4PageWidthPx,
  measurePrintableA4HeightPx,
} from '../utils/printReceipt';

export type PrintPreviewZoom = 'fit' | 0.85 | 1;

export interface A4FitMetrics {
  scale: number;
  fitsWithoutScaling: boolean;
  contentHeightPx: number;
  printableHeightPx: number;
  scaledHeightPx: number;
  ready: boolean;
}

interface A4AutoFitSheetProps {
  children: ReactNode;
  autoFit?: boolean;
  showPrintPreview?: boolean;
  previewZoom?: PrintPreviewZoom;
  rawContentRef?: RefObject<HTMLDivElement | null>;
  onMetricsChange?: (metrics: A4FitMetrics) => void;
}

export function A4AutoFitSheet({
  children,
  autoFit = true,
  showPrintPreview = false,
  previewZoom = 'fit',
  rawContentRef,
  onMetricsChange,
}: A4AutoFitSheetProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const internalContentRef = useRef<HTMLDivElement | null>(null);
  const [stageWidthPx, setStageWidthPx] = useState<number>(0);
  const [metrics, setMetrics] = useState<A4FitMetrics>({
    scale: 1,
    fitsWithoutScaling: true,
    contentHeightPx: 0,
    printableHeightPx: Math.round((A4_PRINTABLE_HEIGHT_MM * 96) / 25.4),
    scaledHeightPx: 0,
    ready: false,
  });

  const assignContentRef = (node: HTMLDivElement | null) => {
    internalContentRef.current = node;
    if (rawContentRef && 'current' in rawContentRef) {
      rawContentRef.current = node;
    }
  };

  useLayoutEffect(() => {
    const contentEl = internalContentRef.current;
    if (!contentEl || typeof document === 'undefined') return;

    let rafId = 0;

    const recompute = () => {
      const el = internalContentRef.current;
      if (!el) return;
      const printableHeightPx = measurePrintableA4HeightPx(document);
      const naturalHeightPx = Math.ceil(el.scrollHeight);
      const fit = autoFit
        ? calculateA4AutoFitScale(naturalHeightPx, printableHeightPx)
        : {
            scale: 1,
            fitsWithoutScaling: naturalHeightPx <= printableHeightPx,
            scaledHeightPx: naturalHeightPx,
          };

      const next: A4FitMetrics = {
        scale: fit.scale,
        fitsWithoutScaling: fit.fitsWithoutScaling,
        contentHeightPx: naturalHeightPx,
        printableHeightPx,
        scaledHeightPx: fit.scaledHeightPx,
        ready: naturalHeightPx > 0,
      };

      setMetrics((prev) => {
        if (
          prev.scale === next.scale &&
          prev.fitsWithoutScaling === next.fitsWithoutScaling &&
          prev.contentHeightPx === next.contentHeightPx &&
          prev.printableHeightPx === next.printableHeightPx &&
          prev.scaledHeightPx === next.scaledHeightPx &&
          prev.ready === next.ready
        ) {
          return prev;
        }
        return next;
      });
    };

    const scheduleRecompute = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(recompute);
    };

    recompute();

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleRecompute) : null;
    observer?.observe(contentEl);

    const images = Array.from(contentEl.querySelectorAll('img'));
    const onImageDone = () => scheduleRecompute();
    for (const img of images) {
      if (!img.complete) {
        img.addEventListener('load', onImageDone);
        img.addEventListener('error', onImageDone);
      }
    }

    if ('fonts' in document && document.fonts?.ready) {
      void document.fonts.ready.then(scheduleRecompute).catch(() => undefined);
    }

    window.addEventListener('resize', scheduleRecompute);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer?.disconnect();
      for (const img of images) {
        img.removeEventListener('load', onImageDone);
        img.removeEventListener('error', onImageDone);
      }
      window.removeEventListener('resize', scheduleRecompute);
    };
  }, [autoFit, showPrintPreview, children]);

  useEffect(() => {
    onMetricsChange?.(metrics);
  }, [metrics, onMetricsChange]);

  useLayoutEffect(() => {
    if (!showPrintPreview) return;
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const updateStageWidth = () => {
      const rect = stageEl.getBoundingClientRect();
      // Account for inner horizontal padding of the desk stage
      const available = Math.max(240, Math.floor(rect.width - 32));
      setStageWidthPx(available);
    };

    updateStageWidth();
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateStageWidth) : null;
    observer?.observe(stageEl);
    window.addEventListener('resize', updateStageWidth);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateStageWidth);
    };
  }, [showPrintPreview]);

  const a4PageWidthPx =
    typeof document !== 'undefined'
      ? measureA4PageWidthPx(document)
      : (A4_PAGE_WIDTH_MM * 96) / 25.4;
  const a4PageHeightPx =
    typeof document !== 'undefined'
      ? measureA4PageHeightPx(document)
      : (A4_PAGE_HEIGHT_MM * 96) / 25.4;

  const viewportZoomScale = (() => {
    if (!showPrintPreview) return 1;
    if (previewZoom === 'fit') {
      if (stageWidthPx <= 0) return 1;
      return Math.min(1, Math.max(0.45, Math.floor((stageWidthPx / a4PageWidthPx) * 1000) / 1000));
    }
    return previewZoom;
  })();

  const effectiveScale = autoFit ? metrics.scale : 1;
  const shouldScaleContent = autoFit && effectiveScale < 1 && metrics.scaledHeightPx > 0;
  const scalePercent = Math.round(effectiveScale * 100);

  const printableBody = (
    <div
      className="a4-autofit-clip mx-auto"
      style={{
        width: `${A4_PRINTABLE_WIDTH_MM}mm`,
        maxWidth: showPrintPreview ? undefined : '100%',
        height: shouldScaleContent ? `${metrics.scaledHeightPx}px` : undefined,
        overflow: shouldScaleContent ? 'hidden' : undefined,
      }}
    >
      <div
        className="a4-autofit-inner"
        style={{
          width: `${A4_PRINTABLE_WIDTH_MM}mm`,
          maxWidth: showPrintPreview ? undefined : '100%',
          transform: shouldScaleContent ? `scale(${effectiveScale})` : undefined,
          transformOrigin: 'top center',
        }}
      >
        <div ref={assignContentRef} className="w-full">
          {children}
        </div>
      </div>
    </div>
  );

  if (!showPrintPreview) {
    return (
      <div className="a4-normal-wrapper overflow-x-auto print:overflow-visible">
        {printableBody}
      </div>
    );
  }

  const sheetVisualHeightPx = autoFit
    ? a4PageHeightPx
    : Math.max(a4PageHeightPx, metrics.contentHeightPx + (A4_PRINT_MARGIN_MM * 2 * 96) / 25.4);

  return (
    <div
      ref={stageRef}
      data-testid="a4-print-preview-stage"
      className="a4-preview-stage rounded-xl border border-slate-300 bg-slate-200/90 p-4 sm:p-6 overflow-x-auto print:rounded-none print:border-0 print:bg-white print:p-0 print:overflow-visible"
    >
      {/* Sheet metadata header above the paper (screen only) */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-md bg-slate-900 px-2.5 py-1 font-semibold text-white">
            Anteprima foglio A4 · Pagina 1 di 1
          </span>
          <span className="rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] font-semibold text-slate-800">
            {A4_PAGE_WIDTH_MM} × {A4_PAGE_HEIGHT_MM} mm · Margini {A4_PRINT_MARGIN_MM} mm
          </span>
        </div>
        <span
          data-testid="a4-fit-scale-badge"
          className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900"
        >
          {autoFit
            ? metrics.fitsWithoutScaling
              ? 'Adattamento A4 attivo · Scala 100% (1 foglio)'
              : `Adattamento automatico A4 · Scala ${scalePercent}% (1 foglio)`
            : 'Scala libera 100%'}
        </span>
      </div>

      {/* Centered scaled paper sheet */}
      <div className="flex justify-center print:block">
        <div
          className="a4-preview-zoom-wrap relative shrink-0"
          style={{
            width: `${Math.ceil(a4PageWidthPx * viewportZoomScale)}px`,
            height: `${Math.ceil(sheetVisualHeightPx * viewportZoomScale)}px`,
          }}
        >
          <div
            className="a4-preview-zoom-inner origin-top-left"
            style={{
              width: `${A4_PAGE_WIDTH_MM}mm`,
              transform: viewportZoomScale < 1 ? `scale(${viewportZoomScale})` : undefined,
            }}
          >
            <div
              data-testid="a4-print-preview-sheet"
              className="a4-paper-frame relative mx-auto border border-slate-300 bg-white shadow-[0_12px_36px_rgba(15,23,42,0.18)]"
              style={{
                width: `${A4_PAGE_WIDTH_MM}mm`,
                minHeight: `${A4_PAGE_HEIGHT_MM}mm`,
                height: autoFit ? `${A4_PAGE_HEIGHT_MM}mm` : undefined,
                padding: `${A4_PRINT_MARGIN_MM}mm`,
                boxSizing: 'border-box',
              }}
            >
              {/* Subtle printable margin frame visible only on screen */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute border border-dashed border-sky-300/70 no-print"
                style={{
                  top: `${A4_PRINT_MARGIN_MM}mm`,
                  right: `${A4_PRINT_MARGIN_MM}mm`,
                  bottom: `${A4_PRINT_MARGIN_MM}mm`,
                  left: `${A4_PRINT_MARGIN_MM}mm`,
                }}
              />
              {printableBody}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
