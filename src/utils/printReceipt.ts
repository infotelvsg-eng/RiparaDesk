import {
  A4_PAGE_HEIGHT_MM,
  A4_PAGE_WIDTH_MM,
  A4_PRINTABLE_HEIGHT_MM,
  A4_PRINTABLE_WIDTH_MM,
  A4_PRINT_MARGIN_MM,
  calculateA4AutoFitScale,
} from '../../shared/logic';

export function isRunningInsideIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function measureMmToPx(doc: Document, mm: number): number {
  const fallbackPx = (mm * 96) / 25.4;
  if (!doc?.body) return fallbackPx;
  const probe = doc.createElement('div');
  probe.style.position = 'fixed';
  probe.style.left = '-9999px';
  probe.style.top = '0';
  probe.style.width = '1px';
  probe.style.height = `${mm}mm`;
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  doc.body.appendChild(probe);
  const measured = probe.getBoundingClientRect().height;
  doc.body.removeChild(probe);
  return Number.isFinite(measured) && measured > 0 ? measured : fallbackPx;
}

export function measurePrintableA4HeightPx(doc: Document): number {
  return measureMmToPx(doc, A4_PRINTABLE_HEIGHT_MM);
}

export function measureA4PageWidthPx(doc: Document): number {
  return measureMmToPx(doc, A4_PAGE_WIDTH_MM);
}

export function measureA4PageHeightPx(doc: Document): number {
  return measureMmToPx(doc, A4_PAGE_HEIGHT_MM);
}

async function waitForImagesAndFonts(doc: Document): Promise<void> {
  const images = Array.from(doc.querySelectorAll('img'));
  const imagePromises = images.map(
    (img) =>
      new Promise<void>((resolve) => {
        if (img.complete && img.naturalWidth > 0) {
          resolve();
          return;
        }
        const done = () => {
          img.removeEventListener('load', done);
          img.removeEventListener('error', done);
          resolve();
        };
        img.addEventListener('load', done);
        img.addEventListener('error', done);
      })
  );

  const fontPromise =
    'fonts' in doc && doc.fonts?.ready ? doc.fonts.ready.catch(() => undefined) : Promise.resolve();

  await Promise.race([
    Promise.all([...imagePromises, fontPromise]),
    new Promise<void>((resolve) => setTimeout(resolve, 1500)),
  ]);
}

function collectHeadStyles(): string {
  const nodes: string[] = [];
  const headElements = Array.from(
    document.head.querySelectorAll('link[rel="stylesheet"], style')
  );
  for (const el of headElements) {
    nodes.push(el.outerHTML);
  }
  return nodes.join('\n');
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface PrintViaSystemOptions {
  autoFitA4?: boolean;
}

export async function printElementViaSystemPrinter(
  element: HTMLElement,
  documentTitle: string,
  options?: PrintViaSystemOptions
): Promise<'printed' | 'blocked'> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return 'blocked';
  }

  const autoFitA4 = options?.autoFitA4 !== false;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.title = documentTitle;
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = `${A4_PAGE_WIDTH_MM}mm`;
  iframe.style.height = `${A4_PAGE_HEIGHT_MM}mm`;
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';
  iframe.style.zIndex = '-1';

  document.body.appendChild(iframe);

  const cleanup = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  try {
    const iframeDoc = iframe.contentDocument;
    const iframeWin = iframe.contentWindow;
    if (!iframeDoc || !iframeWin) {
      cleanup();
      return 'blocked';
    }

    const stylesHtml = collectHeadStyles();
    const safeTitle = escapeHtmlText(documentTitle);
    const clonedMarkup = element.outerHTML;

    iframeDoc.open();
    iframeDoc.write(`<!doctype html>
<html lang="it">
  <head>
    <meta charset="utf-8" />
    <base href="${escapeHtmlText(window.location.origin)}/" />
    <title>${safeTitle}</title>
    ${stylesHtml}
    <style>
      @page {
        size: A4 portrait;
        margin: ${A4_PRINT_MARGIN_MM}mm;
      }
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        color: #0f172a !important;
        color-scheme: light !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .no-print {
        display: none !important;
      }
      .print-avoid-break {
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .a4-print-root {
        width: ${A4_PRINTABLE_WIDTH_MM}mm;
        margin: 0 auto;
        background: #ffffff;
      }
      .a4-print-clip {
        width: ${A4_PRINTABLE_WIDTH_MM}mm;
      }
      .a4-print-content {
        width: ${A4_PRINTABLE_WIDTH_MM}mm;
        transform-origin: top center;
      }
    </style>
  </head>
  <body>
    <div class="a4-print-root">
      <div class="a4-print-clip" id="a4-print-clip">
        <div class="a4-print-content" id="a4-print-content">
          ${clonedMarkup}
        </div>
      </div>
    </div>
  </body>
</html>`);
    iframeDoc.close();

    await waitForImagesAndFonts(iframeDoc);
    await new Promise<void>((resolve) => setTimeout(resolve, 60));

    // Apply automatic single-page A4 scaling inside the print document so tall receipts
    // never overflow onto an unwanted second sheet.
    if (autoFitA4) {
      const clipEl = iframeDoc.getElementById('a4-print-clip');
      const contentEl = iframeDoc.getElementById('a4-print-content');
      if (clipEl && contentEl) {
        const printableHeightPx = measurePrintableA4HeightPx(iframeDoc);
        const contentHeightPx = Math.ceil(contentEl.scrollHeight);
        const { scale, scaledHeightPx } = calculateA4AutoFitScale(
          contentHeightPx,
          printableHeightPx
        );
        if (scale < 1) {
          clipEl.style.height = `${scaledHeightPx}px`;
          clipEl.style.overflow = 'hidden';
          contentEl.style.transform = `scale(${scale})`;
          contentEl.style.transformOrigin = 'top center';
        }
      }
    }

    await new Promise<void>((resolve) => setTimeout(resolve, 30));

    let beforePrintFired = false;
    let cleaned = false;
    const safeCleanup = () => {
      if (cleaned) return;
      cleaned = true;
      cleanup();
    };

    const handleBeforePrint = () => {
      beforePrintFired = true;
    };
    const handleAfterPrint = () => {
      setTimeout(safeCleanup, 200);
    };

    iframeWin.addEventListener('beforeprint', handleBeforePrint);
    iframeWin.addEventListener('afterprint', handleAfterPrint);

    const startedAt = performance.now();
    iframeWin.focus();
    iframeWin.print();
    const elapsedMs = performance.now() - startedAt;

    // Fallback cleanup if afterprint doesn't fire (e.g. blocked or older browsers)
    setTimeout(safeCleanup, 60_000);

    // If native print dialog actually opened, either beforeprint fired or print() blocked synchronously
    if (beforePrintFired || elapsedMs >= 60) {
      return 'printed';
    }

    // Wait briefly in case beforeprint dispatches asynchronously
    await new Promise<void>((resolve) => setTimeout(resolve, 180));
    if (beforePrintFired) {
      return 'printed';
    }

    safeCleanup();
    return 'blocked';
  } catch {
    cleanup();
    return 'blocked';
  }
}
