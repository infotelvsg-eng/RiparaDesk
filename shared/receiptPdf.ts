import { encodeCode128B } from './barcode';
import {
  calculateCostItemSubtotal,
  calculateRepairBillingSummary,
  calculateRepairTotals,
  formatAcceptanceDateTime,
  formatEuro,
  formatUnlockPattern,
  getEffectiveAestheticNotes,
  getReceiptConditionsForMode,
  sanitizeUnlockPattern,
} from './logic';
import type {
  PrintProfileConfig,
  PrintProfileKey,
  RepairTicket,
  ShopSettings,
  StatusConfig,
} from './types';

export interface ReceiptPdfInput {
  mode: 'accettazione' | 'consegna';
  repair: RepairTicket;
  settings: ShopSettings;
  statuses: StatusConfig[];
  profile: PrintProfileConfig;
  technicianName?: string;
}

export interface PrinterTestPagePdfInput {
  profileKey: PrintProfileKey;
  profileLabel: string;
  groupLabel: string;
  profile: PrintProfileConfig;
  shop: Pick<ShopSettings, 'shopName' | 'shopAddress' | 'shopPhone'>;
  issuedAtIso?: string;
}

const MM_TO_PT = 72 / 25.4;
const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;
const THERMAL_80MM_WIDTH_PT = 80 * MM_TO_PT; // ~226.77pt

function escapePdfWinAnsi(input: string): string {
  let out = '';
  for (const ch of input || '') {
    const code = ch.codePointAt(0) ?? 32;
    if (code === 0x20ac) {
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
    if (code === 0x2022 || code === 0x00b7) {
      out += '\\225';
      continue;
    }
    if (code === 0x2192) {
      out += '->';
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

function wrapLines(text: string, maxChars: number): string[] {
  const safeMax = Math.max(12, maxChars);
  const paragraphs = (text || '').replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (word.length > safeMax) {
        if (current) {
          out.push(current);
          current = '';
        }
        for (let i = 0; i < word.length; i += safeMax) {
          out.push(word.slice(i, i + safeMax));
        }
        continue;
      }
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= safeMax) {
        current = `${current} ${word}`;
      } else {
        out.push(current);
        current = word;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

function formatIsoDateIt(iso?: string): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!m) return iso.trim();
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function assembleSinglePagePdf(widthPt: number, heightPt: number, streamContent: string): Uint8Array {
  const encoder = new TextEncoder();
  const streamBytes = encoder.encode(streamContent);
  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt.toFixed(2)} ${heightPt.toFixed(2)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
    `7 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const parts: Uint8Array[] = [encoder.encode(header)];
  const offsets: number[] = [0];
  let byteOffset = parts[0].length;

  for (const obj of objects) {
    offsets.push(byteOffset);
    const bytes = encoder.encode(obj);
    parts.push(bytes);
    byteOffset += bytes.length;
  }

  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(encoder.encode(xref + trailer));

  const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
  const pdf = new Uint8Array(totalLen);
  let pos = 0;
  for (const p of parts) {
    pdf.set(p, pos);
    pos += p.length;
  }
  return pdf;
}

function drawCode128BarcodeCommands(
  ticketNumber: string,
  x: number,
  yBottom: number,
  maxWidth: number,
  height: number
): string[] {
  const { bars, totalModules } = encodeCode128B(ticketNumber || '0000');
  if (bars.length === 0 || totalModules <= 0) return [];
  const barW = Math.min(1.6, maxWidth / totalModules);
  const actualWidth = barW * totalModules;
  const startX = x + Math.max(0, (maxWidth - actualWidth) / 2);
  const cmds: string[] = ['0 0 0 rg'];

  for (const bar of bars) {
    const bx = startX + bar.x * barW;
    const bw = bar.width * barW;
    cmds.push(`${bx.toFixed(2)} ${yBottom.toFixed(2)} ${bw.toFixed(2)} ${height.toFixed(2)} re f`);
  }
  return cmds;
}

interface ThermalOp {
  height: number;
  render: (yTop: number, widthPt: number, marginPt: number) => string[];
}

function buildThermal80mmReceiptPdf(input: ReceiptPdfInput): Uint8Array {
  const { mode, repair, settings, statuses, profile } = input;
  const isDelivery = mode === 'consegna';
  const marginPt = Math.max(2, Math.min(28, profile.marginMm * MM_TO_PT));
  const contentWidth = THERMAL_80MM_WIDTH_PT - marginPt * 2;
  const charsSmall = Math.max(24, Math.floor(contentWidth / 4.4));
  const charsNormal = Math.max(22, Math.floor(contentWidth / 4.9));

  const ops: ThermalOp[] = [];
  const pushText = (
    text: string,
    opts?: { font?: 'F1' | 'F2' | 'F3'; size?: number; align?: 'left' | 'center'; gap?: number; maxChars?: number }
  ) => {
    const font = opts?.font ?? 'F1';
    const size = opts?.size ?? 8.5;
    const align = opts?.align ?? 'left';
    const gap = opts?.gap ?? 2;
    const maxChars = opts?.maxChars ?? (size <= 7.5 ? charsSmall : charsNormal);
    const lines = wrapLines(text, maxChars);
    const lineH = size * 1.28;
    const totalH = lines.length * lineH + gap;
    ops.push({
      height: totalH,
      render: (yTop, widthPt, mPt) => {
        const cmds: string[] = ['0 0 0 rg'];
        let cursor = yTop - size;
        for (const line of lines) {
          const estWidth = line.length * size * 0.52;
          const x =
            align === 'center'
              ? Math.max(mPt, (widthPt - estWidth) / 2)
              : mPt;
          cmds.push(
            `BT /${font} ${size.toFixed(1)} Tf 1 0 0 1 ${x.toFixed(2)} ${cursor.toFixed(2)} Tm (${escapePdfWinAnsi(line)}) Tj ET`
          );
          cursor -= lineH;
        }
        return cmds;
      },
    });
  };

  const pushKeyValRow = (left: string, right: string, bold = false, size = 8.5) => {
    const lineH = size * 1.32;
    ops.push({
      height: lineH + 1.5,
      render: (yTop, widthPt, mPt) => {
        const y = yTop - size;
        const font = bold ? 'F2' : 'F1';
        const rightW = right.length * size * 0.54;
        const rightX = Math.max(mPt + 40, widthPt - mPt - rightW);
        return [
          '0 0 0 rg',
          `BT /${font} ${size.toFixed(1)} Tf 1 0 0 1 ${mPt.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfWinAnsi(left)}) Tj ET`,
          `BT /F2 ${size.toFixed(1)} Tf 1 0 0 1 ${rightX.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfWinAnsi(right)}) Tj ET`,
        ];
      },
    });
  };

  const pushDivider = () => {
    ops.push({
      height: 7,
      render: (yTop, widthPt, mPt) => {
        const y = yTop - 3.5;
        return [
          'q [2 2] 0 d 0.5 w 0 0 0 RG',
          `${mPt.toFixed(2)} ${y.toFixed(2)} m ${(widthPt - mPt).toFixed(2)} ${y.toFixed(2)} l S Q`,
        ];
      },
    });
  };

  const pushBanner = (title: string) => {
    ops.push({
      height: 18,
      render: (yTop, widthPt, mPt) => {
        const rectH = 14;
        const rectY = yTop - rectH;
        const estW = title.length * 8.5 * 0.56;
        const textX = Math.max(mPt + 4, (widthPt - estW) / 2);
        return [
          `0 0 0 rg ${mPt.toFixed(2)} ${rectY.toFixed(2)} ${(widthPt - mPt * 2).toFixed(2)} ${rectH} re f`,
          `1 1 1 rg BT /F2 8.5 Tf 1 0 0 1 ${textX.toFixed(2)} ${(rectY + 4).toFixed(2)} Tm (${escapePdfWinAnsi(title)}) Tj ET`,
          '0 0 0 rg',
        ];
      },
    });
  };

  // Shop header
  pushText((settings.shopName || 'CENTRO ASSISTENZA').toUpperCase(), {
    font: 'F2',
    size: 11,
    align: 'center',
    gap: 2,
    maxChars: 24,
  });
  if (settings.shopAddress) pushText(settings.shopAddress, { size: 7.5, align: 'center', gap: 1 });
  const contactLine = [settings.shopPhone ? `Tel. ${settings.shopPhone}` : '', settings.shopEmail]
    .filter(Boolean)
    .join(' - ');
  if (contactLine) pushText(contactLine, { size: 7.5, align: 'center', gap: 1 });
  if (settings.shopVatNumber) {
    pushText(`P.IVA: ${settings.shopVatNumber}`, { font: 'F3', size: 7.5, align: 'center', gap: 1 });
  }
  if (settings.shopOpeningHours) {
    pushText(`Orari: ${settings.shopOpeningHours}`, { size: 7, align: 'center', gap: 2 });
  }
  pushDivider();

  // Banner + Ticket Number + Barcode
  pushBanner(isDelivery ? 'RICEVUTA DI CONSEGNA' : 'RICEVUTA ACCETTAZIONE');
  pushText(repair.ticketNumber || 'N/D', { font: 'F3', size: 14, align: 'center', gap: 2, maxChars: 18 });
  const statusLabel = statuses.find((s) => s.id === repair.statusId)?.label || repair.statusId;
  const acceptanceDate = formatAcceptanceDateTime(repair.createdAt);
  pushText(`${acceptanceDate} - ${statusLabel}`, { font: 'F2', size: 7.5, align: 'center', gap: 3 });

  ops.push({
    height: 30,
    render: (yTop, _w, mPt) =>
      drawCode128BarcodeCommands(repair.ticketNumber || '0000', mPt + 4, yTop - 26, contentWidth - 8, 24),
  });
  pushDivider();

  // Customer
  const customerName = `${repair.customerLastName || ''} ${repair.customerFirstName || ''}`.trim() || 'Cliente';
  pushText('CLIENTE', { font: 'F2', size: 7.5, gap: 1 });
  pushText(customerName, { font: 'F2', size: 9.5, gap: 1 });
  pushText(
    `Tel: ${repair.customerPhone || '-'}${repair.customerPhone2 ? ` / ${repair.customerPhone2}` : ''}`,
    { font: 'F3', size: 8, gap: 1 }
  );
  if (repair.customerEmail) pushText(`Email: ${repair.customerEmail}`, { size: 7.5, gap: 1 });
  pushDivider();

  // Device
  const deviceLabel = [repair.deviceType, repair.brand, repair.model].filter(Boolean).join(' ').trim() || 'Dispositivo';
  pushText('DISPOSITIVO', { font: 'F2', size: 7.5, gap: 1 });
  pushText(deviceLabel, { font: 'F2', size: 9.5, gap: 1 });
  if (repair.imeiOrSerial) pushText(`IMEI/SN: ${repair.imeiOrSerial}`, { font: 'F3', size: 7.8, gap: 1 });

  const cleanPattern = sanitizeUnlockPattern(repair.unlockPattern);
  if (!isDelivery) {
    if (repair.unlockCodePrivacy) {
      pushText('PIN/Codice: Non fornito (Privacy)', { size: 7.8, gap: 1 });
    } else {
      if (repair.unlockCode) pushText(`PIN/Codice: ${repair.unlockCode}`, { font: 'F3', size: 7.8, gap: 1 });
      if (cleanPattern.length >= 2) {
        pushText(`Segno sblocco: ${formatUnlockPattern(cleanPattern)}`, { size: 7.8, gap: 1 });
      }
    }
  }
  if (repair.reportedIssue) {
    pushText(`Difetto: ${repair.reportedIssue}`, { size: 8, gap: 2 });
  }
  const aesthetic = getEffectiveAestheticNotes(repair);
  if (!isDelivery && aesthetic) {
    pushText(`Note estetiche: ${aesthetic}`, { size: 7.5, gap: 1.5 });
  }
  if (repair.repairNotes) {
    pushText(`Intervento: ${repair.repairNotes}`, { size: 8, gap: 2 });
  }
  pushDivider();

  // Totals / Quote / Billing
  const totals = calculateRepairTotals(
    repair.costItems,
    repair.vatRate,
    repair.pricesIncludeVat,
    repair.repairDiscount ?? 0
  );
  const billing = calculateRepairBillingSummary(
    repair.costItems,
    repair.repairDiscount ?? 0,
    repair.depositAmount ?? 0
  );
  if (isDelivery) {
    if (repair.costItems.length > 0) {
      pushText('DETTAGLIO INTERVENTO', { font: 'F2', size: 7.5, gap: 2 });
      for (const item of repair.costItems) {
        const sub = calculateCostItemSubtotal(item);
        pushKeyValRow(
          `${item.description || 'Voce'} x${item.quantity}`.slice(0, 26),
          formatEuro(sub),
          false,
          7.8
        );
      }
    }
    const hasItems = repair.costItems.length > 0;
    const baseTotal = hasItems ? billing.itemsSubtotal : (repair.quoteAmount ?? 0);
    if (baseTotal > 0) pushKeyValRow('Totale lavori:', formatEuro(baseTotal), false, 8.2);
    if (billing.globalDiscount > 0) pushKeyValRow('Sconto:', `-${formatEuro(billing.globalDiscount)}`, false, 8.2);
    if (billing.depositAmount > 0) pushKeyValRow('Acconto versato:', `-${formatEuro(billing.depositAmount)}`, false, 8.2);
    const finalDue = hasItems
      ? billing.totalToPay
      : Math.max(0, baseTotal - billing.globalDiscount - billing.depositAmount);
    pushKeyValRow('TOTALE DA PAGARE:', formatEuro(finalDue), true, 9.5);
  } else {
    if (repair.quoteDescription?.trim()) {
      pushText(`Prev.: ${repair.quoteDescription.trim()}`, { size: 8, gap: 1.5 });
    }
    const quoteBase = repair.costItems.length > 0 ? totals.totalGross : (repair.quoteAmount ?? 0);
    if (quoteBase > 0) {
      const decision = repair.quoteConfirmed
        ? ' (Accettato)'
        : repair.quoteRejected
          ? ' (Rifiutato)'
          : '';
      pushKeyValRow('Preventivo:', `${formatEuro(quoteBase)}${decision}`, true, 8.8);
    }
    if ((repair.depositAmount ?? 0) > 0) {
      pushKeyValRow('Acconto versato:', formatEuro(repair.depositAmount ?? 0), false, 8.2);
    }
    const deliveryDate = formatIsoDateIt(repair.estimatedDeliveryDate);
    if (deliveryDate || repair.estimatedDeliveryTime) {
      pushKeyValRow(
        'Consegna prev.:',
        `${deliveryDate}${repair.estimatedDeliveryTime ? ` ${repair.estimatedDeliveryTime}` : ''}`.trim(),
        false,
        8
      );
    }
  }
  pushDivider();

  // Conditions
  if (profile.includeConditions) {
    const conditions = getReceiptConditionsForMode(settings, mode);
    if (conditions.length > 0) {
      pushText('CONDIZIONI', { font: 'F2', size: 7.2, gap: 1.5 });
      for (const cond of conditions) {
        pushText(`${cond.title}: ${cond.text}`, { size: 6.5, gap: 1.5, maxChars: charsSmall + 4 });
      }
      pushDivider();
    }
  }

  // Signature area
  pushText('Firma Cliente: ________________________', { size: 8, gap: 10 });
  if (input.technicianName) {
    pushText(`Operatore/Tecnico: ${input.technicianName}`, { size: 7.5, gap: 4 });
  }
  pushText('Grazie per averci scelto.', { font: 'F2', size: 7.5, align: 'center', gap: 4 });

  const totalContentHeight = ops.reduce((sum, op) => sum + op.height, 0);
  const pageHeightPt = Math.max(240, totalContentHeight + marginPt * 2 + 10);

  const streamCmds: string[] = [];
  let cursorY = pageHeightPt - marginPt;
  for (const op of ops) {
    streamCmds.push(...op.render(cursorY, THERMAL_80MM_WIDTH_PT, marginPt));
    cursorY -= op.height;
  }

  return assembleSinglePagePdf(THERMAL_80MM_WIDTH_PT, pageHeightPt, streamCmds.join('\n'));
}

function buildA4ReceiptPdf(input: ReceiptPdfInput): Uint8Array {
  const { mode, repair, settings, statuses, profile } = input;
  const isDelivery = mode === 'consegna';
  const isLandscape = profile.orientation === 'landscape';
  const pageW = isLandscape ? A4_HEIGHT_PT : A4_WIDTH_PT;
  const pageH = isLandscape ? A4_WIDTH_PT : A4_HEIGHT_PT;
  const margin = Math.max(14, Math.min(56, profile.marginMm * MM_TO_PT));
  const contentW = pageW - margin * 2;

  const cmds: string[] = [];
  let y = pageH - margin;

  const drawText = (
    text: string,
    x: number,
    yPos: number,
    size = 9.5,
    font: 'F1' | 'F2' | 'F3' = 'F1',
    rgb: [number, number, number] = [0.06, 0.09, 0.16]
  ) => {
    cmds.push(
      `${rgb[0]} ${rgb[1]} ${rgb[2]} rg BT /${font} ${size.toFixed(1)} Tf 1 0 0 1 ${x.toFixed(2)} ${yPos.toFixed(2)} Tm (${escapePdfWinAnsi(text)}) Tj ET`
    );
  };

  const drawLine = (x1: number, y1: number, x2: number, y2: number, width = 0.6) => {
    cmds.push(`0.78 0.82 0.88 RG ${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  };

  const drawSectionHeader = (title: string) => {
    y -= 6;
    cmds.push(`0.94 0.96 0.98 rg ${margin.toFixed(2)} ${(y - 16).toFixed(2)} ${contentW.toFixed(2)} 18 re f`);
    drawText(title.toUpperCase(), margin + 8, y - 11, 8.5, 'F2', [0.12, 0.18, 0.3]);
    y -= 24;
  };

  // Header
  drawText((settings.shopName || 'CENTRO ASSISTENZA').toUpperCase(), margin, y - 14, 15, 'F2');
  const docTitle = isDelivery ? 'RICEVUTA DI CONSEGNA' : 'RICEVUTA DI ACCETTAZIONE';
  const titleEstW = docTitle.length * 11 * 0.56;
  drawText(docTitle, pageW - margin - titleEstW, y - 14, 11, 'F2', [0.08, 0.34, 0.72]);
  drawText(`Scheda N. ${repair.ticketNumber}`, pageW - margin - (`Scheda N. ${repair.ticketNumber}`.length * 10 * 0.6), y - 30, 10, 'F3');

  let shopY = y - 28;
  if (settings.shopAddress) {
    drawText(settings.shopAddress, margin, shopY, 8.5, 'F1', [0.28, 0.33, 0.41]);
    shopY -= 12;
  }
  const shopContacts = [
    settings.shopPhone ? `Tel. ${settings.shopPhone}` : '',
    settings.shopEmail || '',
    settings.shopVatNumber ? `P.IVA ${settings.shopVatNumber}` : '',
  ]
    .filter(Boolean)
    .join('  -  ');
  if (shopContacts) {
    drawText(shopContacts, margin, shopY, 8.5, 'F1', [0.28, 0.33, 0.41]);
    shopY -= 12;
  }
  if (settings.shopOpeningHours) {
    drawText(`Orari: ${settings.shopOpeningHours}`, margin, shopY, 8, 'F1', [0.35, 0.4, 0.48]);
    shopY -= 12;
  }

  // Barcode on top-right
  cmds.push(...drawCode128BarcodeCommands(repair.ticketNumber || '0000', pageW - margin - 155, y - 62, 155, 26));
  y = Math.min(shopY - 6, y - 72);
  drawLine(margin, y, pageW - margin, y, 1);
  y -= 14;

  // Date & Status line
  const statusLabel = statuses.find((s) => s.id === repair.statusId)?.label || repair.statusId;
  const acceptanceDate = formatAcceptanceDateTime(repair.createdAt);
  drawText(`Data accettazione: ${acceptanceDate}`, margin, y, 8.5, 'F2');
  drawText(`Stato: ${statusLabel}`, margin + contentW * 0.55, y, 8.5, 'F2');
  y -= 16;

  // Two-column Customer + Device block
  const colW = (contentW - 16) / 2;
  const col2X = margin + colW + 16;
  drawSectionHeader('Dati Cliente e Dispositivo');

  const blockStartY = y;
  let leftY = blockStartY;
  let rightY = blockStartY;

  const customerName = `${repair.customerLastName || ''} ${repair.customerFirstName || ''}`.trim() || 'Cliente';
  drawText(`Cliente: ${customerName}`, margin, leftY, 9.5, 'F2');
  leftY -= 14;
  drawText(
    `Telefono: ${repair.customerPhone || '-'}${repair.customerPhone2 ? ` / ${repair.customerPhone2}` : ''}`,
    margin,
    leftY,
    9
  );
  leftY -= 13;
  if (repair.customerEmail) {
    drawText(`Email: ${repair.customerEmail}`, margin, leftY, 8.5);
    leftY -= 13;
  }

  const deviceTitle = [repair.deviceType, repair.brand, repair.model].filter(Boolean).join(' ').trim() || 'Dispositivo';
  drawText(`Dispositivo: ${deviceTitle}`, col2X, rightY, 9.5, 'F2');
  rightY -= 14;
  drawText(`IMEI / Seriale: ${repair.imeiOrSerial || '-'}`, col2X, rightY, 9, 'F3');
  rightY -= 13;
  if (!isDelivery) {
    const cleanPattern = sanitizeUnlockPattern(repair.unlockPattern);
    const unlockInfo = repair.unlockCodePrivacy
      ? 'Non fornito (Privacy)'
      : [repair.unlockCode ? `PIN: ${repair.unlockCode}` : '', cleanPattern.length >= 2 ? `Segno: ${formatUnlockPattern(cleanPattern)}` : '']
          .filter(Boolean)
          .join(' | ') || 'Nessuno';
    drawText(`Sblocco: ${unlockInfo}`, col2X, rightY, 8.5);
    rightY -= 13;
  }

  y = Math.min(leftY, rightY) - 8;

  // Issue & Technical notes
  drawSectionHeader(isDelivery ? 'Intervento Eseguito e Difetto' : 'Difetto Dichiarato e Condizioni Estetiche');
  const maxCharsWide = Math.floor(contentW / 4.8);
  const issueLines = wrapLines(`Difetto dichiarato: ${repair.reportedIssue || '-'}`, maxCharsWide);
  for (const line of issueLines.slice(0, 6)) {
    drawText(line, margin, y, 9);
    y -= 13;
  }
  const aesthetic = getEffectiveAestheticNotes(repair);
  if (aesthetic) {
    for (const line of wrapLines(`Condizioni estetiche: ${aesthetic}`, maxCharsWide).slice(0, 4)) {
      drawText(line, margin, y, 8.5, 'F1', [0.25, 0.3, 0.38]);
      y -= 12;
    }
  }
  if (repair.deliveredAccessories?.trim()) {
    drawText(`Accessori consegnati: ${repair.deliveredAccessories.trim().slice(0, 100)}`, margin, y, 8.5);
    y -= 13;
  }
  if (repair.repairNotes?.trim()) {
    for (const line of wrapLines(`Note riparazione: ${repair.repairNotes.trim()}`, maxCharsWide).slice(0, 5)) {
      drawText(line, margin, y, 8.8, 'F2');
      y -= 13;
    }
  }

  // Economic summary
  drawSectionHeader(isDelivery ? 'Riepilogo Economico Consegna' : 'Preventivo e Consegna Prevista');
  const totals = calculateRepairTotals(
    repair.costItems,
    repair.vatRate,
    repair.pricesIncludeVat,
    repair.repairDiscount ?? 0
  );
  const billing = calculateRepairBillingSummary(
    repair.costItems,
    repair.repairDiscount ?? 0,
    repair.depositAmount ?? 0
  );
  if (isDelivery) {
    if (repair.costItems.length > 0) {
      for (const item of repair.costItems.slice(0, 10)) {
        const sub = calculateCostItemSubtotal(item);
        drawText(`${item.description || 'Intervento'} (x${item.quantity})`, margin, y, 9);
        drawText(formatEuro(sub), pageW - margin - 70, y, 9, 'F2');
        y -= 13;
      }
      drawLine(margin, y + 4, pageW - margin, y + 4, 0.5);
      y -= 6;
    }
    const hasItems = repair.costItems.length > 0;
    const baseTotal = hasItems ? billing.itemsSubtotal : (repair.quoteAmount ?? 0);
    if (baseTotal > 0) {
      drawText('Totale intervento:', margin, y, 9);
      drawText(formatEuro(baseTotal), pageW - margin - 70, y, 9, 'F2');
      y -= 13;
    }
    if (billing.globalDiscount > 0) {
      drawText('Sconto applicato:', margin, y, 9);
      drawText(`-${formatEuro(billing.globalDiscount)}`, pageW - margin - 70, y, 9, 'F2');
      y -= 13;
    }
    if (billing.depositAmount > 0) {
      drawText('Acconto già versato:', margin, y, 9);
      drawText(`-${formatEuro(billing.depositAmount)}`, pageW - margin - 70, y, 9, 'F2');
      y -= 13;
    }
    const finalDue = hasItems
      ? billing.totalToPay
      : Math.max(0, baseTotal - billing.globalDiscount - billing.depositAmount);
    drawText('TOTALE DA SALDARE:', margin, y, 10.5, 'F2');
    drawText(formatEuro(finalDue), pageW - margin - 75, y, 11, 'F2', [0.05, 0.3, 0.65]);
    y -= 18;
  } else {
    if (repair.quoteDescription?.trim()) {
      for (const line of wrapLines(`Descrizione preventivo: ${repair.quoteDescription.trim()}`, maxCharsWide).slice(0, 3)) {
        drawText(line, margin, y, 9);
        y -= 13;
      }
    }
    const quoteBase = repair.costItems.length > 0 ? totals.totalGross : (repair.quoteAmount ?? 0);
    const decision = repair.quoteConfirmed
      ? 'Accettato'
      : repair.quoteRejected
        ? 'Rifiutato'
        : quoteBase > 0
          ? 'Da confermare'
          : 'Da definire';
    drawText(
      `Preventivo: ${quoteBase > 0 ? formatEuro(quoteBase) : 'Da definire'} (${decision})`,
      margin,
      y,
      9.5,
      'F2'
    );
    const deliveryDate = formatIsoDateIt(repair.estimatedDeliveryDate);
    if (deliveryDate) {
      drawText(
        `Consegna prevista: ${deliveryDate}${repair.estimatedDeliveryTime ? ` ore ${repair.estimatedDeliveryTime}` : ''}`,
        margin + contentW * 0.5,
        y,
        9
      );
    }
    y -= 14;
    if ((repair.depositAmount ?? 0) > 0) {
      drawText(`Acconto versato: ${formatEuro(repair.depositAmount ?? 0)}`, margin, y, 9, 'F2');
      y -= 14;
    }
  }

  // Conditions
  if (profile.includeConditions && y > margin + 120) {
    const conditions = getReceiptConditionsForMode(settings, mode);
    if (conditions.length > 0) {
      drawSectionHeader('Condizioni di Servizio e Privacy');
      const condChars = Math.floor(contentW / 3.9);
      for (const cond of conditions) {
        if (y < margin + 78) break;
        const lines = wrapLines(`${cond.title}: ${cond.text}`, condChars);
        for (const line of lines) {
          if (y < margin + 78) break;
          drawText(line, margin, y, 7.2, 'F1', [0.28, 0.33, 0.4]);
          y -= 9.5;
        }
        y -= 3;
      }
    }
  }

  // Signature Footer
  const sigY = Math.max(margin + 28, Math.min(y - 24, margin + 62));
  drawLine(margin, sigY, margin + 210, sigY, 0.6);
  drawText('Firma Cliente per accettazione', margin, sigY - 12, 8, 'F1', [0.3, 0.35, 0.42]);

  const techSigX = pageW - margin - 210;
  drawLine(techSigX, sigY, pageW - margin, sigY, 0.6);
  drawText(
    `Firma Tecnico / Accettazione${input.technicianName ? ` (${input.technicianName})` : ''}`,
    techSigX,
    sigY - 12,
    8,
    'F1',
    [0.3, 0.35, 0.42]
  );

  return assembleSinglePagePdf(pageW, pageH, cmds.join('\n'));
}

export function generateReceiptPdf(input: ReceiptPdfInput): Uint8Array {
  if (input.profile.paperFormat === 'thermal80mm') {
    return buildThermal80mmReceiptPdf(input);
  }
  return buildA4ReceiptPdf(input);
}

export function generatePrinterTestPagePdf(input: PrinterTestPagePdfInput): Uint8Array {
  const { profile, profileLabel, groupLabel, shop } = input;
  const nowStr = new Date(input.issuedAtIso || Date.now()).toLocaleString('it-IT', {
    timeZone: 'Europe/Rome',
  });

  if (profile.paperFormat === 'thermal80mm') {
    const marginPt = Math.max(2, Math.min(28, profile.marginMm * MM_TO_PT));
    const pageH = 220;
    const cmds: string[] = [
      '0 0 0 rg',
      `BT /F2 11 Tf 1 0 0 1 ${marginPt.toFixed(2)} ${(pageH - 22).toFixed(2)} Tm (${escapePdfWinAnsi((shop.shopName || 'RIPARASOFT').toUpperCase())}) Tj ET`,
      `BT /F2 9.5 Tf 1 0 0 1 ${marginPt.toFixed(2)} ${(pageH - 42).toFixed(2)} Tm (${escapePdfWinAnsi('PROVA STAMPA TERMICA 80MM')}) Tj ET`,
      `BT /F1 8.5 Tf 1 0 0 1 ${marginPt.toFixed(2)} ${(pageH - 60).toFixed(2)} Tm (${escapePdfWinAnsi(`Modulo: ${groupLabel}`)}) Tj ET`,
      `BT /F1 8.5 Tf 1 0 0 1 ${marginPt.toFixed(2)} ${(pageH - 74).toFixed(2)} Tm (${escapePdfWinAnsi(`Documento: ${profileLabel}`)}) Tj ET`,
      `BT /F1 8.5 Tf 1 0 0 1 ${marginPt.toFixed(2)} ${(pageH - 88).toFixed(2)} Tm (${escapePdfWinAnsi(`Stampante: ${profile.printerName || 'Predefinita di sistema'}`)}) Tj ET`,
      `BT /F1 8.5 Tf 1 0 0 1 ${marginPt.toFixed(2)} ${(pageH - 102).toFixed(2)} Tm (${escapePdfWinAnsi(`Copie: ${profile.copies}  Margini: ${profile.marginMm}mm`)}) Tj ET`,
      `BT /F1 8 Tf 1 0 0 1 ${marginPt.toFixed(2)} ${(pageH - 118).toFixed(2)} Tm (${escapePdfWinAnsi(`Data: ${nowStr}`)}) Tj ET`,
      ...drawCode128BarcodeCommands('TEST-80MM', marginPt + 8, pageH - 160, THERMAL_80MM_WIDTH_PT - marginPt * 2 - 16, 28),
      `BT /F2 8.5 Tf 1 0 0 1 ${marginPt.toFixed(2)} ${(pageH - 182).toFixed(2)} Tm (${escapePdfWinAnsi('Configurazione stampa verificata OK')}) Tj ET`,
    ];
    return assembleSinglePagePdf(THERMAL_80MM_WIDTH_PT, pageH, cmds.join('\n'));
  }

  const isLandscape = profile.orientation === 'landscape';
  const pageW = isLandscape ? A4_HEIGHT_PT : A4_WIDTH_PT;
  const pageH = isLandscape ? A4_WIDTH_PT : A4_HEIGHT_PT;
  const m = Math.max(20, Math.min(56, profile.marginMm * MM_TO_PT));
  const cmds: string[] = [
    '0.06 0.09 0.16 rg',
    `BT /F2 16 Tf 1 0 0 1 ${m.toFixed(2)} ${(pageH - m - 20).toFixed(2)} Tm (${escapePdfWinAnsi(shop.shopName || 'RiparaSoft')}) Tj ET`,
    `BT /F2 12 Tf 1 0 0 1 ${m.toFixed(2)} ${(pageH - m - 46).toFixed(2)} Tm (${escapePdfWinAnsi('PAGINA DI PROVA - IMPOSTAZIONI DI STAMPA')}) Tj ET`,
    `BT /F1 10 Tf 1 0 0 1 ${m.toFixed(2)} ${(pageH - m - 74).toFixed(2)} Tm (${escapePdfWinAnsi(`Sezione: ${groupLabel} - ${profileLabel}`)}) Tj ET`,
    `BT /F1 10 Tf 1 0 0 1 ${m.toFixed(2)} ${(pageH - m - 92).toFixed(2)} Tm (${escapePdfWinAnsi(`Stampante selezionata: ${profile.printerName || 'Predefinita di sistema'}`)}) Tj ET`,
    `BT /F1 10 Tf 1 0 0 1 ${m.toFixed(2)} ${(pageH - m - 110).toFixed(2)} Tm (${escapePdfWinAnsi(`Formato: A4 (${isLandscape ? 'Orizzontale' : 'Verticale'}) · Copie: ${profile.copies} · Margini: ${profile.marginMm} mm`)}) Tj ET`,
    `BT /F1 10 Tf 1 0 0 1 ${m.toFixed(2)} ${(pageH - m - 128).toFixed(2)} Tm (${escapePdfWinAnsi(`Stampa diretta senza finestra di dialogo: ${profile.directPrintEnabled ? 'ATTIVA' : 'Disattiva'}`)}) Tj ET`,
    `BT /F1 9.5 Tf 1 0 0 1 ${m.toFixed(2)} ${(pageH - m - 150).toFixed(2)} Tm (${escapePdfWinAnsi(`Data/Ora test: ${nowStr}`)}) Tj ET`,
    ...drawCode128BarcodeCommands('TEST-A4', m, pageH - m - 200, 180, 32),
  ];
  return assembleSinglePagePdf(pageW, pageH, cmds.join('\n'));
}
