import {
  calculateQuotePricingSummary,
  formatEuro,
  formatQuoteSpareAvailability,
  getItalianDateInputValue,
  type QuoteDiscount,
  type QuoteLineItem,
} from './logic';
import type { ShopSettings, SparePart, SparePartStatus } from './types';

export interface QuotePdfInput {
  category?: string;
  brand?: string;
  model?: string;
  quality?: string;
  customerPrice?: number;
  items?: QuoteLineItem[];
  discount?: QuoteDiscount | null;
  customerName?: string;
  customerPhone?: string;
  validityDays?: number;
  notes?: string;
  issuedAtIso?: string;
  shop: Pick<
    ShopSettings,
    'shopName' | 'shopAddress' | 'shopPhone' | 'shopEmail' | 'shopVatNumber' | 'shopOpeningHours'
  >;
}

export interface SparesListPdfInput {
  spares: SparePart[];
  scopeLabel: string;
  issuedAtIso?: string;
  shop: Pick<
    ShopSettings,
    'shopName' | 'shopAddress' | 'shopPhone' | 'shopEmail' | 'shopVatNumber' | 'shopOpeningHours'
  >;
}

const SPARE_STATUS_LABELS: Record<SparePartStatus, string> = {
  da_ordinare: 'Da ordinare',
  ordinato: 'Ordinato',
  disponibile: 'Disponibile',
  non_disponibile: 'Non disponibile',
  consegnato: 'Consegnato',
};

function escapePdfWinAnsi(input: string): string {
  let out = '';
  for (const ch of input || '') {
    const code = ch.codePointAt(0) ?? 32;
    if (code === 0x20ac) {
      // WinAnsiEncoding Euro sign
      out += '\\200';
      continue;
    }
    if (code === 0x2013 || code === 0x2014) {
      out += '-';
      continue;
    }
    if (code === 0x2018 || code === 0x2019) {
      out += "'";
      continue;
    }
    if (code === 0x201c || code === 0x201d) {
      out += '"';
      continue;
    }
    if (code === 0x2022) {
      out += '\\225';
      continue;
    }
    if (code === 0x00d7) {
      out += 'x';
      continue;
    }
    let mapped = ch;
    if (code > 255) {
      mapped = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '') || '?';
    }
    for (const c of mapped) {
      const cc = c.codePointAt(0) ?? 32;
      if (c === '\\' || c === '(' || c === ')') {
        out += `\\${c}`;
      } else if (cc >= 32 && cc <= 126) {
        out += c;
      } else if (cc >= 160 && cc <= 255) {
        out += `\\${cc.toString(8).padStart(3, '0')}`;
      } else {
        out += ' ';
      }
    }
  }
  return out;
}

function wrapLines(text: string, maxCharsPerLine: number): string[] {
  const safeMax = Math.max(10, maxCharsPerLine);
  const paragraphs = (text || '').replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') {
        lines.push('');
      }
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= safeMax) {
        current = `${current} ${word}`;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function formatItalianDateFromIso(isoDateYmd: string): string {
  const m = isoDateYmd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDateYmd;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function buildMultiPagePdfDocument(
  pagesOps: string[][],
  pageWidth: number,
  pageHeight: number
): Uint8Array {
  const safePages = pagesOps.length > 0 ? pagesOps : [[]];
  const encoder = new TextEncoder();

  // Object numbering:
  // 1: Catalog
  // 2: Pages
  // 3: Helvetica (F1)
  // 4: Helvetica-Bold (F2)
  // For each page i (0..N-1):
  //   pageObjNum = 5 + i * 2
  //   contentObjNum = 6 + i * 2
  const pageObjNums = safePages.map((_, i) => 5 + i * 2);
  const objects: string[] = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`,
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${safePages.length} >>\nendobj\n`,
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`,
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`,
  ];

  safePages.forEach((ops, i) => {
    const pageObjNum = 5 + i * 2;
    const contentObjNum = 6 + i * 2;
    const stream = ops.join('\n');
    const streamLen = encoder.encode(stream).length;
    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamLen} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteOffset = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteOffset += b.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  for (const obj of objects) {
    offsets.push(byteOffset);
    pushStr(obj);
  }

  const xrefOffset = byteOffset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export function buildQuotePdfFilename(input: {
  brand?: string;
  model?: string;
  category?: string;
  itemCount?: number;
  issuedAtIso?: string;
}): string {
  const dateYmd = getItalianDateInputValue(input.issuedAtIso ?? new Date().toISOString());
  const sanitize = (v: string) =>
    v
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28);

  const parts = ['Preventivo'];
  if (typeof input.itemCount === 'number' && input.itemCount > 1) {
    parts.push(`${input.itemCount}_Ricambi`);
  } else {
    const b = sanitize(input.brand || '');
    const m = sanitize(input.model || '');
    const c = sanitize(input.category || '');
    if (b) parts.push(b);
    if (m) parts.push(m);
    if (!b && !m && c) parts.push(c);
  }
  parts.push(dateYmd);
  return `${parts.join('_')}.pdf`;
}

export function buildSparesExportFilename(
  format: 'pdf' | 'excel',
  scope: 'all' | 'selected',
  issuedAtIso?: string
): string {
  const dateYmd = getItalianDateInputValue(issuedAtIso ?? new Date().toISOString());
  const scopePart = scope === 'selected' ? 'Selezionati' : 'Intera_Lista';
  const ext = format === 'pdf' ? 'pdf' : 'xls';
  return `Listino_Preventivi_${scopePart}_${dateYmd}.${ext}`;
}

/**
 * Generates a clean, valid A4 Portrait PDF (PDF 1.4, Type1 Helvetica + WinAnsiEncoding)
 * summarizing a single or multi-item customer repair quote with unit costs, optional discount,
 * and overall total ready for WhatsApp attachment or download.
 */
export function generateQuotePdf(input: QuotePdfInput): Uint8Array {
  const pageWidth = 595;
  const pageHeight = 842;
  const marginX = 44;
  const usableWidth = pageWidth - marginX * 2;
  const minContentY = 82;

  const issuedDateYmd = getItalianDateInputValue(input.issuedAtIso ?? new Date().toISOString());
  const issuedDateLabel = formatItalianDateFromIso(issuedDateYmd);
  const validityDays =
    typeof input.validityDays === 'number' && Number.isFinite(input.validityDays) && input.validityDays > 0
      ? Math.round(input.validityDays)
      : 15;

  const rawItems: QuoteLineItem[] =
    Array.isArray(input.items) && input.items.length > 0
      ? input.items
      : [
          {
            category: input.category || 'Riparazione',
            brand: input.brand || '',
            model: input.model || '',
            quality: input.quality || 'Standard',
            quantity: 1,
            unitPrice:
              typeof input.customerPrice === 'number' && Number.isFinite(input.customerPrice)
                ? input.customerPrice
                : 0,
          },
        ];

  const pricing = calculateQuotePricingSummary(rawItems, input.discount);

  const shopName = (input.shop.shopName || 'Centro Assistenza').trim();
  const shopAddress = (input.shop.shopAddress || '').trim();
  const shopPhone = (input.shop.shopPhone || '').trim();
  const shopEmail = (input.shop.shopEmail || '').trim();
  const shopVat = (input.shop.shopVatNumber || '').trim();
  const shopHours = (input.shop.shopOpeningHours || '').trim();

  const customerName = (input.customerName || '').trim();
  const customerPhone = (input.customerPhone || '').trim();
  const notes = (input.notes || '').trim();

  const pagesOps: string[][] = [];
  let ops: string[] = [];
  pagesOps.push(ops);

  const drawFooter = (targetOps: string[], pageNum: number, totalPages: number) => {
    targetOps.push('0.86 0.89 0.93 RG 0.6 w');
    targetOps.push(`${marginX} 56 m ${pageWidth - marginX} 56 l S`);
    const footerText = [shopName, shopPhone ? `Tel. ${shopPhone}` : '', shopEmail || '']
      .filter(Boolean)
      .join('  -  ');
    targetOps.push('0.45 0.50 0.58 rg');
    targetOps.push('BT');
    targetOps.push('/F1 8 Tf');
    targetOps.push(`1 0 0 1 ${marginX} 40 Tm`);
    targetOps.push(`(${escapePdfWinAnsi(footerText)}) Tj`);
    if (totalPages > 1) {
      targetOps.push(`1 0 0 1 ${pageWidth - marginX - 58} 40 Tm`);
      targetOps.push(`(${escapePdfWinAnsi(`Pagina ${pageNum}/${totalPages}`)}) Tj`);
    }
    targetOps.push('ET');
  };

  // Top accent bar
  ops.push('0.145 0.388 0.922 rg');
  ops.push(`0 ${pageHeight - 10} ${pageWidth} 10 re f`);

  // Header left: Shop info
  let leftY = pageHeight - 48;
  ops.push('0.06 0.09 0.16 rg');
  ops.push('BT');
  ops.push('/F2 17 Tf');
  ops.push(`1 0 0 1 ${marginX} ${leftY} Tm`);
  ops.push(`(${escapePdfWinAnsi(shopName)}) Tj`);
  ops.push('ET');

  leftY -= 16;
  const shopDetails: string[] = [];
  if (shopAddress) shopDetails.push(shopAddress);
  const contactLine = [shopPhone ? `Tel: ${shopPhone}` : '', shopEmail ? `Email: ${shopEmail}` : '']
    .filter(Boolean)
    .join('  |  ');
  if (contactLine) shopDetails.push(contactLine);
  if (shopVat) shopDetails.push(`P.IVA / C.F.: ${shopVat}`);
  if (shopHours) shopDetails.push(`Orari: ${shopHours}`);

  ops.push('0.35 0.40 0.48 rg');
  for (const detail of shopDetails) {
    for (const wrapped of wrapLines(detail, 54)) {
      ops.push('BT');
      ops.push('/F1 9 Tf');
      ops.push(`1 0 0 1 ${marginX} ${leftY} Tm`);
      ops.push(`(${escapePdfWinAnsi(wrapped)}) Tj`);
      ops.push('ET');
      leftY -= 12.5;
    }
  }

  // Header right: PREVENTIVO badge & date
  const rightBoxW = 178;
  const rightBoxH = 66;
  const rightBoxX = pageWidth - marginX - rightBoxW;
  const rightBoxY = pageHeight - 98;
  ops.push('0.94 0.96 1.0 rg');
  ops.push(`${rightBoxX} ${rightBoxY} ${rightBoxW} ${rightBoxH} re f`);
  ops.push('0.75 0.84 0.98 RG 0.8 w');
  ops.push(`${rightBoxX} ${rightBoxY} ${rightBoxW} ${rightBoxH} re S`);

  ops.push('0.145 0.388 0.922 rg');
  ops.push('BT');
  ops.push('/F2 15 Tf');
  ops.push(`1 0 0 1 ${rightBoxX + 14} ${rightBoxY + 42} Tm`);
  ops.push(`(PREVENTIVO) Tj`);
  ops.push('ET');

  ops.push('0.20 0.25 0.33 rg');
  ops.push('BT');
  ops.push('/F1 9.5 Tf');
  ops.push(`1 0 0 1 ${rightBoxX + 14} ${rightBoxY + 25} Tm`);
  ops.push(`(${escapePdfWinAnsi(`Data: ${issuedDateLabel}`)}) Tj`);
  ops.push(`1 0 0 1 ${rightBoxX + 14} ${rightBoxY + 11} Tm`);
  ops.push(`(${escapePdfWinAnsi(`Validita: ${validityDays} giorni`)}) Tj`);
  ops.push('ET');

  // Divider line
  let cursorY = Math.min(leftY - 12, rightBoxY - 20);
  ops.push('0.85 0.88 0.92 RG 0.8 w');
  ops.push(`${marginX} ${cursorY} m ${pageWidth - marginX} ${cursorY} l S`);
  cursorY -= 24;

  // Optional Customer Box
  if (customerName || customerPhone) {
    const custH = 44;
    ops.push('0.97 0.98 0.99 rg');
    ops.push(`${marginX} ${cursorY - custH + 12} ${usableWidth} ${custH} re f`);
    ops.push('0.86 0.89 0.93 RG 0.6 w');
    ops.push(`${marginX} ${cursorY - custH + 12} ${usableWidth} ${custH} re S`);

    ops.push('0.40 0.45 0.53 rg');
    ops.push('BT');
    ops.push('/F2 8 Tf');
    ops.push(`1 0 0 1 ${marginX + 12} ${cursorY - 2} Tm`);
    ops.push(`(DESTINATARIO) Tj`);
    ops.push('ET');

    const custLine = [
      customerName ? `Cliente: ${customerName}` : '',
      customerPhone ? `Recapito: ${customerPhone}` : '',
    ]
      .filter(Boolean)
      .join('    |    ');
    ops.push('0.08 0.12 0.20 rg');
    ops.push('BT');
    ops.push('/F2 10.5 Tf');
    ops.push(`1 0 0 1 ${marginX + 12} ${cursorY - 20} Tm`);
    ops.push(`(${escapePdfWinAnsi(custLine)}) Tj`);
    ops.push('ET');

    cursorY -= custH + 18;
  }

  // Section heading
  ops.push('0.10 0.15 0.24 rg');
  ops.push('BT');
  ops.push('/F2 11 Tf');
  ops.push(`1 0 0 1 ${marginX} ${cursorY} Tm`);
  ops.push(
    `(${escapePdfWinAnsi(
      pricing.items.length > 1
        ? `RIEPILOGO RICAMBI E INTERVENTI (${pricing.items.length})`
        : 'DETTAGLIO INTERVENTO PREVENTIVATO'
    )}) Tj`
  );
  ops.push('ET');
  cursorY -= 14;

  const hasDeviceOrQualityDetails = pricing.items.some(
    (item) => Boolean(item.brand?.trim() || item.model?.trim() || item.quality?.trim())
  );

  // Columns:
  // Full mode: Tipologia (138), Dispositivo/Qualità (172), Q.tà (36), Unitario (80), Totale (81) -> 507
  // Description-only mode (Calcola prezzo): Descrizione (310), Q.tà (36), Unitario (80), Totale (81) -> 507
  const col1X = marginX;
  const col2X = marginX + 138;
  const col3X = marginX + 310;
  const col4X = marginX + 346;
  const col5X = marginX + 426;
  const headerH = 24;

  const drawTableHeader = () => {
    ops.push('0.145 0.388 0.922 rg');
    ops.push(`${marginX} ${cursorY - headerH} ${usableWidth} ${headerH} re f`);
    ops.push('1 1 1 rg');
    ops.push('BT');
    ops.push('/F2 8.5 Tf');
    if (hasDeviceOrQualityDetails) {
      ops.push(`1 0 0 1 ${col1X + 8} ${cursorY - 15} Tm`);
      ops.push(`(TIPOLOGIA RICAMBIO) Tj`);
      ops.push(`1 0 0 1 ${col2X + 8} ${cursorY - 15} Tm`);
      ops.push(`(DISPOSITIVO / QUALITA) Tj`);
    } else {
      ops.push(`1 0 0 1 ${col1X + 8} ${cursorY - 15} Tm`);
      ops.push(`(DESCRIZIONE RICAMBIO / INTERVENTO) Tj`);
    }
    ops.push(`1 0 0 1 ${col3X + 6} ${cursorY - 15} Tm`);
    ops.push(`(Q.TA) Tj`);
    ops.push(`1 0 0 1 ${col4X + 8} ${cursorY - 15} Tm`);
    ops.push(`(UNITARIO) Tj`);
    ops.push(`1 0 0 1 ${col5X + 8} ${cursorY - 15} Tm`);
    ops.push(`(TOTALE) Tj`);
    ops.push('ET');
    cursorY -= headerH;
  };

  const startNewPage = (withTableHeader: boolean) => {
    ops = [];
    pagesOps.push(ops);
    ops.push('0.145 0.388 0.922 rg');
    ops.push(`0 ${pageHeight - 8} ${pageWidth} 8 re f`);
    cursorY = pageHeight - 40;
    if (withTableHeader) {
      drawTableHeader();
    }
  };

  drawTableHeader();

  const pdfTodayIso = input.issuedAtIso
    ? getItalianDateInputValue(new Date(input.issuedAtIso))
    : getItalianDateInputValue(new Date());

  pricing.items.forEach((item, idx) => {
    const catText = (item.category || 'Riparazione').trim();
    const devBase = [item.brand?.trim(), item.model?.trim()].filter(Boolean).join(' ');
    const qualText = (item.quality || '').trim();
    const devFull = devBase
      ? qualText
        ? `${devBase} (${qualText})`
        : devBase
      : qualText || '-';
    const availabilityText = formatQuoteSpareAvailability(
      item.availability,
      item.expectedArrivalDate,
      pdfTodayIso
    );

    const catLines = hasDeviceOrQualityDetails
      ? wrapLines(catText, 21)
      : [
          ...wrapLines(catText, 50),
          ...(availabilityText ? wrapLines(availabilityText, 50) : []),
        ];
    const devLines = hasDeviceOrQualityDetails
      ? [
          ...wrapLines(devFull, 27),
          ...(availabilityText ? wrapLines(availabilityText, 27) : []),
        ]
      : [];
    const maxLines = Math.max(1, catLines.length, devLines.length);
    const rowH = Math.max(30, 14 + maxLines * 13);

    if (cursorY - rowH < minContentY) {
      startNewPage(true);
    }

    if (idx % 2 === 1) {
      ops.push('0.97 0.98 0.995 rg');
    } else {
      ops.push('1 1 1 rg');
    }
    ops.push(`${marginX} ${cursorY - rowH} ${usableWidth} ${rowH} re f`);
    ops.push('0.84 0.87 0.92 RG 0.5 w');
    ops.push(`${marginX} ${cursorY - rowH} ${usableWidth} ${rowH} re S`);

    ops.push('0.08 0.12 0.20 rg');
    for (let i = 0; i < catLines.length; i += 1) {
      ops.push('BT');
      ops.push('/F2 9.5 Tf');
      ops.push(`1 0 0 1 ${col1X + 8} ${cursorY - 16 - i * 13} Tm`);
      ops.push(`(${escapePdfWinAnsi(catLines[i])}) Tj`);
      ops.push('ET');
    }
    if (hasDeviceOrQualityDetails) {
      for (let i = 0; i < devLines.length; i += 1) {
        ops.push('BT');
        ops.push('/F1 9.5 Tf');
        ops.push(`1 0 0 1 ${col2X + 8} ${cursorY - 16 - i * 13} Tm`);
        ops.push(`(${escapePdfWinAnsi(devLines[i])}) Tj`);
        ops.push('ET');
      }
    }

    ops.push('BT');
    ops.push('/F1 9.5 Tf');
    ops.push(`1 0 0 1 ${col3X + 10} ${cursorY - 16} Tm`);
    ops.push(`(${escapePdfWinAnsi(String(item.quantity))}) Tj`);
    ops.push(`1 0 0 1 ${col4X + 8} ${cursorY - 16} Tm`);
    ops.push(`(${escapePdfWinAnsi(formatEuro(item.unitPrice))}) Tj`);
    ops.push('/F2 9.5 Tf');
    ops.push(`1 0 0 1 ${col5X + 8} ${cursorY - 16} Tm`);
    ops.push(`(${escapePdfWinAnsi(formatEuro(item.lineTotal))}) Tj`);
    ops.push('ET');

    cursorY -= rowH;
  });

  cursorY -= 18;

  // Total summary card (right-aligned)
  const hasBreakdown = pricing.discountAmount > 0 || pricing.items.length > 1;
  const totalBoxW = 276;
  const totalBoxH = pricing.discountAmount > 0 ? 96 : hasBreakdown ? 78 : 62;
  if (cursorY - totalBoxH < minContentY + 30) {
    startNewPage(false);
  }
  const totalBoxX = pageWidth - marginX - totalBoxW;
  ops.push('0.93 0.97 0.95 rg');
  ops.push(`${totalBoxX} ${cursorY - totalBoxH} ${totalBoxW} ${totalBoxH} re f`);
  ops.push('0.16 0.62 0.42 RG 1 w');
  ops.push(`${totalBoxX} ${cursorY - totalBoxH} ${totalBoxW} ${totalBoxH} re S`);

  let boxY = cursorY - 18;
  if (hasBreakdown) {
    ops.push('0.22 0.30 0.36 rg');
    ops.push('BT');
    ops.push('/F1 9 Tf');
    ops.push(`1 0 0 1 ${totalBoxX + 14} ${boxY} Tm`);
    ops.push(`(${escapePdfWinAnsi(`Subtotale ricambi: ${formatEuro(pricing.subtotal)}`)}) Tj`);
    ops.push('ET');
    boxY -= 15;
  }

  if (pricing.discountAmount > 0) {
    ops.push('0.70 0.32 0.05 rg');
    ops.push('BT');
    ops.push('/F2 9.5 Tf');
    ops.push(`1 0 0 1 ${totalBoxX + 14} ${boxY} Tm`);
    ops.push(
      `(${escapePdfWinAnsi(`${pricing.discountLabel}: -${formatEuro(pricing.discountAmount)}`)}) Tj`
    );
    ops.push('ET');
    boxY -= 17;
  }

  ops.push('0.10 0.36 0.25 rg');
  ops.push('BT');
  ops.push('/F2 8.5 Tf');
  ops.push(`1 0 0 1 ${totalBoxX + 14} ${boxY} Tm`);
  ops.push(`(TOTALE COMPLESSIVO (IVA E MANODOPERA INCLUSE)) Tj`);
  ops.push('ET');

  ops.push('0.05 0.28 0.18 rg');
  ops.push('BT');
  ops.push('/F2 17 Tf');
  ops.push(`1 0 0 1 ${totalBoxX + 14} ${boxY - 24} Tm`);
  ops.push(`(${escapePdfWinAnsi(formatEuro(pricing.finalTotal))}) Tj`);
  ops.push('ET');

  cursorY -= totalBoxH + 22;

  // Optional Notes Box
  if (notes) {
    const noteLines = wrapLines(notes, 86).slice(0, 14);
    const notesH = 30 + noteLines.length * 13.5;
    if (cursorY - notesH < minContentY + 24) {
      startNewPage(false);
    }
    ops.push('0.98 0.985 0.995 rg');
    ops.push(`${marginX} ${cursorY - notesH} ${usableWidth} ${notesH} re f`);
    ops.push('0.85 0.88 0.92 RG 0.6 w');
    ops.push(`${marginX} ${cursorY - notesH} ${usableWidth} ${notesH} re S`);

    ops.push('0.30 0.36 0.44 rg');
    ops.push('BT');
    ops.push('/F2 9 Tf');
    ops.push(`1 0 0 1 ${marginX + 12} ${cursorY - 17} Tm`);
    ops.push(`(NOTE E CONDIZIONI DEL PREVENTIVO) Tj`);
    ops.push('ET');

    ops.push('0.15 0.20 0.28 rg');
    noteLines.forEach((line, idx) => {
      ops.push('BT');
      ops.push('/F1 9.5 Tf');
      ops.push(`1 0 0 1 ${marginX + 12} ${cursorY - 34 - idx * 13.5} Tm`);
      ops.push(`(${escapePdfWinAnsi(line)}) Tj`);
      ops.push('ET');
    });

    cursorY -= notesH + 18;
  }

  // Standard quote validity notice
  const infoLines = wrapLines(
    `Il presente preventivo e comprensivo di ricambio, manodopera tecnica e IVA, ed ha validita di ${validityDays} giorni dalla data di emissione (${issuedDateLabel}). Eventuali danni ulteriori riscontrati in fase di apertura del dispositivo saranno comunicati prima di procedere.`,
    92
  );
  if (cursorY - infoLines.length * 13 < minContentY) {
    startNewPage(false);
  }
  ops.push('0.40 0.45 0.53 rg');
  infoLines.forEach((line, idx) => {
    const y = Math.max(minContentY, cursorY - idx * 12.5);
    ops.push('BT');
    ops.push('/F1 8.5 Tf');
    ops.push(`1 0 0 1 ${marginX} ${y} Tm`);
    ops.push(`(${escapePdfWinAnsi(line)}) Tj`);
    ops.push('ET');
  });

  pagesOps.forEach((pageOpList, i) => drawFooter(pageOpList, i + 1, pagesOps.length));

  return buildMultiPagePdfDocument(pagesOps, pageWidth, pageHeight);
}

/**
 * Generates a Landscape A4 multi-page PDF export of the Preventivi spares list
 * (either full list or selected spares).
 */
export function generateSparesListPdf(input: SparesListPdfInput): Uint8Array {
  const pageWidth = 842;
  const pageHeight = 595;
  const marginX = 36;
  const usableWidth = pageWidth - marginX * 2; // 770 pt
  const minContentY = 66;

  const issuedDateYmd = getItalianDateInputValue(input.issuedAtIso ?? new Date().toISOString());
  const issuedDateLabel = formatItalianDateFromIso(issuedDateYmd);
  const shopName = (input.shop.shopName || 'Centro Assistenza').trim();
  const shopPhone = (input.shop.shopPhone || '').trim();
  const shopEmail = (input.shop.shopEmail || '').trim();

  // 9 columns totaling 770 pt
  const cols = [
    { key: 'category', label: 'TIPOLOGIA', x: marginX, w: 100, maxChars: 17 },
    { key: 'brand', label: 'MARCA', x: marginX + 100, w: 76, maxChars: 13 },
    { key: 'model', label: 'MODELLO', x: marginX + 176, w: 138, maxChars: 24 },
    { key: 'quality', label: 'QUALITA', x: marginX + 314, w: 76, maxChars: 13 },
    { key: 'supplier', label: 'FORNITORE', x: marginX + 390, w: 96, maxChars: 16 },
    { key: 'purchase', label: 'ACQUISTO', x: marginX + 486, w: 68, maxChars: 12 },
    { key: 'labor', label: 'MANODOP.', x: marginX + 554, w: 68, maxChars: 12 },
    { key: 'price', label: 'PREZZO', x: marginX + 622, w: 72, maxChars: 13 },
    { key: 'status', label: 'STATO', x: marginX + 694, w: 76, maxChars: 14 },
  ];

  const pagesOps: string[][] = [];
  let ops: string[] = [];
  pagesOps.push(ops);

  let cursorY = pageHeight - 36;

  const drawPageChrome = (isFirstPage: boolean) => {
    ops.push('0.145 0.388 0.922 rg');
    ops.push(`0 ${pageHeight - 8} ${pageWidth} 8 re f`);

    if (isFirstPage) {
      ops.push('0.06 0.09 0.16 rg');
      ops.push('BT');
      ops.push('/F2 15 Tf');
      ops.push(`1 0 0 1 ${marginX} ${pageHeight - 38} Tm`);
      ops.push(`(${escapePdfWinAnsi(`${shopName} - Listino Ricambi e Preventivi`)}) Tj`);
      ops.push('ET');

      ops.push('0.35 0.40 0.48 rg');
      ops.push('BT');
      ops.push('/F1 9.5 Tf');
      ops.push(`1 0 0 1 ${marginX} ${pageHeight - 54} Tm`);
      ops.push(
        `(${escapePdfWinAnsi(`${input.scopeLabel}  |  Data esportazione: ${issuedDateLabel}`)}) Tj`
      );
      ops.push('ET');
      cursorY = pageHeight - 70;
    } else {
      cursorY = pageHeight - 34;
    }

    // Table header
    const headerH = 22;
    ops.push('0.145 0.388 0.922 rg');
    ops.push(`${marginX} ${cursorY - headerH} ${usableWidth} ${headerH} re f`);
    ops.push('1 1 1 rg');
    ops.push('BT');
    ops.push('/F2 8 Tf');
    for (const c of cols) {
      ops.push(`1 0 0 1 ${c.x + 5} ${cursorY - 14} Tm`);
      ops.push(`(${escapePdfWinAnsi(c.label)}) Tj`);
    }
    ops.push('ET');
    cursorY -= headerH;
  };

  drawPageChrome(true);

  let totalCustomerSum = 0;

  input.spares.forEach((sp, idx) => {
    const purchaseVal =
      typeof sp.purchasePrice === 'number' && Number.isFinite(sp.purchasePrice) && sp.purchasePrice > 0
        ? formatEuro(sp.purchasePrice)
        : '-';
    const laborVal =
      typeof sp.laborCost === 'number' && Number.isFinite(sp.laborCost) && sp.laborCost > 0
        ? formatEuro(sp.laborCost)
        : '-';
    const priceNum =
      typeof sp.price === 'number' && Number.isFinite(sp.price) && sp.price > 0 ? sp.price : 0;
    totalCustomerSum += priceNum;

    const values = [
      sp.category || '-',
      sp.brand || '-',
      sp.model || '-',
      sp.quality || '-',
      sp.supplier?.trim() || '-',
      purchaseVal,
      laborVal,
      formatEuro(priceNum),
      SPARE_STATUS_LABELS[sp.status] || sp.status,
    ];

    const wrappedCols = values.map((val, cIdx) => wrapLines(val, cols[cIdx].maxChars).slice(0, 2));
    const maxLines = Math.max(1, ...wrappedCols.map((l) => l.length));
    const rowH = Math.max(22, 10 + maxLines * 11);

    if (cursorY - rowH < minContentY) {
      ops = [];
      pagesOps.push(ops);
      drawPageChrome(false);
    }

    if (idx % 2 === 1) {
      ops.push('0.97 0.98 0.995 rg');
    } else {
      ops.push('1 1 1 rg');
    }
    ops.push(`${marginX} ${cursorY - rowH} ${usableWidth} ${rowH} re f`);
    ops.push('0.86 0.89 0.93 RG 0.45 w');
    ops.push(`${marginX} ${cursorY - rowH} ${usableWidth} ${rowH} re S`);

    wrappedCols.forEach((lines, cIdx) => {
      const font = cIdx === 7 || cIdx === 2 ? '/F2' : '/F1';
      ops.push('0.10 0.14 0.22 rg');
      lines.forEach((line, lineIdx) => {
        ops.push('BT');
        ops.push(`${font} 8.5 Tf`);
        ops.push(`1 0 0 1 ${cols[cIdx].x + 5} ${cursorY - 13 - lineIdx * 11} Tm`);
        ops.push(`(${escapePdfWinAnsi(line)}) Tj`);
        ops.push('ET');
      });
    });

    cursorY -= rowH;
  });

  // Summary strip on last page
  if (cursorY - 34 < minContentY) {
    ops = [];
    pagesOps.push(ops);
    drawPageChrome(false);
  }
  cursorY -= 12;
  const sumH = 26;
  ops.push('0.94 0.96 1.0 rg');
  ops.push(`${marginX} ${cursorY - sumH} ${usableWidth} ${sumH} re f`);
  ops.push('0.75 0.84 0.98 RG 0.7 w');
  ops.push(`${marginX} ${cursorY - sumH} ${usableWidth} ${sumH} re S`);
  ops.push('0.08 0.14 0.28 rg');
  ops.push('BT');
  ops.push('/F2 9.5 Tf');
  ops.push(`1 0 0 1 ${marginX + 10} ${cursorY - 16} Tm`);
  ops.push(
    `(${escapePdfWinAnsi(`Totale articoli esportati: ${input.spares.length}   |   Somma prezzi finali: ${formatEuro(Math.round(totalCustomerSum * 100) / 100)}`)}) Tj`
  );
  ops.push('ET');

  // Footers
  const footerLeft = [shopName, shopPhone ? `Tel. ${shopPhone}` : '', shopEmail || '']
    .filter(Boolean)
    .join('  -  ');
  pagesOps.forEach((pageOpList, i) => {
    pageOpList.push('0.86 0.89 0.93 RG 0.6 w');
    pageOpList.push(`${marginX} 44 m ${pageWidth - marginX} 44 l S`);
    pageOpList.push('0.45 0.50 0.58 rg');
    pageOpList.push('BT');
    pageOpList.push('/F1 8 Tf');
    pageOpList.push(`1 0 0 1 ${marginX} 30 Tm`);
    pageOpList.push(`(${escapePdfWinAnsi(footerLeft)}) Tj`);
    pageOpList.push(`1 0 0 1 ${pageWidth - marginX - 66} 30 Tm`);
    pageOpList.push(`(${escapePdfWinAnsi(`Pagina ${i + 1}/${pagesOps.length}`)}) Tj`);
    pageOpList.push('ET');
  });

  return buildMultiPagePdfDocument(pagesOps, pageWidth, pageHeight);
}

function escapeXml(value: string): string {
  return (value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates an Excel SpreadsheetML (.xls) workbook containing the spares list
 * with styled headers, native numeric currency cells, and a total summary row.
 */
export function generateSparesListExcel(spares: SparePart[], worksheetTitle = 'Preventivi'): string {
  const safeSheetName = (worksheetTitle || 'Preventivi').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);
  let totalPrice = 0;

  const dataRows = spares
    .map((sp) => {
      const purchase =
        typeof sp.purchasePrice === 'number' && Number.isFinite(sp.purchasePrice)
          ? Math.round(Math.max(0, sp.purchasePrice) * 100) / 100
          : 0;
      const labor =
        typeof sp.laborCost === 'number' && Number.isFinite(sp.laborCost)
          ? Math.round(Math.max(0, sp.laborCost) * 100) / 100
          : 0;
      const price =
        typeof sp.price === 'number' && Number.isFinite(sp.price)
          ? Math.round(Math.max(0, sp.price) * 100) / 100
          : 0;
      totalPrice += price;
      const statusLabel = SPARE_STATUS_LABELS[sp.status] || sp.status;

      return `      <Row>
        <Cell><Data ss:Type="String">${escapeXml(sp.category || '')}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(sp.brand || '')}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(sp.model || '')}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(sp.quality || '')}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(sp.supplier || '')}</Data></Cell>
        <Cell ss:StyleID="Currency"><Data ss:Type="Number">${purchase.toFixed(2)}</Data></Cell>
        <Cell ss:StyleID="Currency"><Data ss:Type="Number">${labor.toFixed(2)}</Data></Cell>
        <Cell ss:StyleID="CurrencyBold"><Data ss:Type="Number">${price.toFixed(2)}</Data></Cell>
        <Cell><Data ss:Type="String">${escapeXml(statusLabel)}</Data></Cell>
      </Row>`;
    })
    .join('\n');

  const roundedTotal = (Math.round(totalPrice * 100) / 100).toFixed(2);

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Default" ss:Name="Normal">
      <Font ss:FontName="Calibri" ss:Size="11"/>
    </Style>
    <Style ss:ID="Header">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
      <Interior ss:Color="#2563EB" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="Currency">
      <NumberFormat ss:Format="#,##0.00 &quot;€&quot;"/>
    </Style>
    <Style ss:ID="CurrencyBold">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1"/>
      <NumberFormat ss:Format="#,##0.00 &quot;€&quot;"/>
    </Style>
    <Style ss:ID="TotalRow">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1"/>
      <Interior ss:Color="#EFF6FF" ss:Pattern="Solid"/>
    </Style>
    <Style ss:ID="TotalCurrency">
      <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1"/>
      <Interior ss:Color="#EFF6FF" ss:Pattern="Solid"/>
      <NumberFormat ss:Format="#,##0.00 &quot;€&quot;"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="${escapeXml(safeSheetName)}">
    <Table>
      <Column ss:Width="115"/>
      <Column ss:Width="90"/>
      <Column ss:Width="150"/>
      <Column ss:Width="90"/>
      <Column ss:Width="115"/>
      <Column ss:Width="95"/>
      <Column ss:Width="95"/>
      <Column ss:Width="105"/>
      <Column ss:Width="105"/>
      <Row>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Tipologia</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Marca</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Modello</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Qualità</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Fornitore</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Prezzo acquisto (€)</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Manodopera (€)</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Prezzo finale (€)</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">Stato</Data></Cell>
      </Row>
${dataRows}
      <Row>
        <Cell ss:StyleID="TotalRow"><Data ss:Type="String">TOTALE (${spares.length} articoli)</Data></Cell>
        <Cell ss:StyleID="TotalRow"><Data ss:Type="String"></Data></Cell>
        <Cell ss:StyleID="TotalRow"><Data ss:Type="String"></Data></Cell>
        <Cell ss:StyleID="TotalRow"><Data ss:Type="String"></Data></Cell>
        <Cell ss:StyleID="TotalRow"><Data ss:Type="String"></Data></Cell>
        <Cell ss:StyleID="TotalRow"><Data ss:Type="String"></Data></Cell>
        <Cell ss:StyleID="TotalRow"><Data ss:Type="String"></Data></Cell>
        <Cell ss:StyleID="TotalCurrency"><Data ss:Type="Number">${roundedTotal}</Data></Cell>
        <Cell ss:StyleID="TotalRow"><Data ss:Type="String"></Data></Cell>
      </Row>
    </Table>
  </Worksheet>
</Workbook>`;
}
