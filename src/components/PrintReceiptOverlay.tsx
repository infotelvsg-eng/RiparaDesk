import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Printer,
  Scissors,
  X,
} from 'lucide-react';
import { encodeCode128B } from '../../shared/barcode';
import {
  calculateCostItemSubtotal,
  calculateRepairBillingSummary,
  calculateRepairTotals,
  formatAcceptanceDateTime,
  formatEuro,
  getEffectiveAestheticNotes,
  getReceiptConditionsForMode,
  resolveTechnicianSignatureForReceipt,
} from '../../shared/logic';
import type { Operator, RepairTicket, ShopSettings, StatusConfig } from '../../shared/types';
import { api } from '../utils/api';
import { isRunningInsideIframe, printElementViaSystemPrinter } from '../utils/printReceipt';
import { A4AutoFitSheet, type A4FitMetrics, type PrintPreviewZoom } from './A4AutoFitSheet';
import { UnlockPatternThumbnail } from './UnlockPatternPad';

export type ReceiptPrintMode = 'accettazione' | 'consegna';

export interface ReceiptDocumentBodyProps {
  mode?: ReceiptPrintMode;
  repair: RepairTicket;
  settings: ShopSettings;
  statuses: StatusConfig[];
  operators?: Operator[];
  currentOperator?: Operator | null;
  resolvedTechnicianSignature?: { signatureDataUrl: string; technicianName: string } | null;
}

interface PrintReceiptOverlayProps {
  open: boolean;
  mode?: ReceiptPrintMode;
  repair: RepairTicket;
  settings: ShopSettings;
  statuses: StatusConfig[];
  operators?: Operator[];
  currentOperator?: Operator | null;
  onClose: () => void;
}

function CompactReceiptBarcode({
  ticketNumber,
  widthClass = 'w-[154px]',
}: {
  ticketNumber: string;
  widthClass?: string;
}) {
  const encoded = useMemo(() => encodeCode128B(ticketNumber), [ticketNumber]);
  if (encoded.bars.length === 0) return null;

  return (
    <div
      className={`inline-flex flex-col items-center rounded border border-slate-300 bg-white px-2 py-1 ${widthClass}`}
    >
      <svg
        role="img"
        aria-label={`Barcode Code 128 per ${encoded.encodedText}`}
        viewBox={`0 0 ${encoded.totalModules} 26`}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        className="h-[24px] w-full"
      >
        <rect x="0" y="0" width={encoded.totalModules} height="26" fill="#FFFFFF" />
        {encoded.bars.map((bar, index) => (
          <rect
            key={`${bar.x}-${index}`}
            x={bar.x}
            y="0"
            width={bar.width}
            height="26"
            fill="#000000"
          />
        ))}
      </svg>
      <span className="mt-1 font-mono text-[11px] font-bold leading-none tracking-[0.12em] text-slate-950">
        {encoded.encodedText}
      </span>
    </div>
  );
}

function getWarrantyBadges(repair: RepairTicket): string[] {
  const labels: string[] = [];
  if (repair.warranty90Days) labels.push('Garanzia 90gg');
  if (repair.warrantyPurchase) labels.push('Garanzia acquisto');
  if (repair.warrantyExternalManagement) labels.push('Gestione garanzia ext');
  return labels;
}

export function ReceiptDocumentBody({
  mode = 'accettazione',
  repair,
  settings,
  statuses,
  operators = [],
  currentOperator = null,
  resolvedTechnicianSignature,
}: ReceiptDocumentBodyProps) {
  const isDelivery = mode === 'consegna';
  const totals = calculateRepairTotals(
    repair.costItems,
    repair.vatRate,
    repair.pricesIncludeVat,
    repair.repairDiscount ?? 0
  );
  const billing = calculateRepairBillingSummary(
    repair.costItems,
    repair.repairDiscount,
    repair.depositAmount
  );
  const currentStatus = statuses.find((s) => s.id === repair.statusId)?.label || repair.statusId;
  const activeConditions = getReceiptConditionsForMode(settings, mode);
  const acceptanceDateTime = formatAcceptanceDateTime(repair.createdAt);
  const customerFullName = `${repair.customerLastName} ${repair.customerFirstName}`.trim() || '—';
  const deviceLabel = `${repair.brand} ${repair.model}`.trim() || '—';
  const warrantyLabels = getWarrantyBadges(repair);
  const hasValidSignature = Boolean(
    repair.customerSignature && repair.customerSignature.startsWith('data:image/png;base64,')
  );
  const technicianSignature =
    resolvedTechnicianSignature !== undefined
      ? resolvedTechnicianSignature
      : resolveTechnicianSignatureForReceipt(repair, operators, currentOperator, settings);
  const quoteBaseAmount = repair.costItems.length > 0 ? totals.totalGross : (repair.quoteAmount ?? 0);

  return (
    <>
      {/* ============================================================
          MODE 1: RICEVUTA DI ACCETTAZIONE (A4: COPIA LABORATORIO + COPIA CLIENTE)
         ============================================================ */}
      {!isDelivery ? (
        <div data-testid="acceptance-receipt-a4" className="text-slate-950">
          {/* ---------------- COPIA LABORATORIO ---------------- */}
          {/* Riga 1: Riferimento accettazione + Dati cliente (nello stesso riquadro) */}
          {/* Riga 2: Dati dispositivo (se presente il segno mostrare solo l'immagine del segno) */}
          <section
            data-testid="receipt-lab-copy"
            aria-label="Copia Laboratorio"
            className="print-avoid-break space-y-2 rounded-lg border border-slate-400 bg-white p-3"
          >
            {/* Riga 1: Riferimento accettazione + Dati cliente nello stesso riquadro */}
            <div
              data-testid="lab-copy-row-1"
              className="rounded-md border border-slate-300 bg-slate-50/70 p-2.5"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 print:grid-cols-12">
                {/* Riferimento accettazione */}
                <div data-testid="lab-copy-reference" className="sm:col-span-6 print:col-span-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded bg-slate-950 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                      Copia Laboratorio
                    </span>
                    <span className="text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
                      Riferimento Accettazione
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xl font-extrabold leading-tight text-slate-950">
                        {repair.ticketNumber}
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-slate-900">
                        Data: <strong className="font-bold text-slate-950">{acceptanceDateTime}</strong>
                      </p>
                      <p className="text-[12.5px] font-bold text-slate-950">
                        Stato: {currentStatus}
                      </p>
                    </div>
                    <CompactReceiptBarcode
                      ticketNumber={repair.ticketNumber}
                      widthClass="w-[144px] shrink-0"
                    />
                  </div>
                </div>

                {/* Dati cliente (nello stesso riquadro) */}
                <div
                  data-testid="lab-copy-customer"
                  className="border-t border-slate-300 pt-2 sm:col-span-6 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3 print:col-span-6 print:border-t-0 print:border-l print:pt-0 print:pl-3"
                >
                  <h3 className="text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
                    Dati Cliente
                  </h3>
                  <p className="mt-0.5 text-base font-extrabold leading-snug text-slate-950">
                    {customerFullName}
                  </p>
                  <div className="mt-0.5 space-y-0.5 text-[13px] leading-snug text-slate-900">
                    <p>
                      <span className="font-semibold text-slate-700">Cellulare:</span>{' '}
                      <span className="font-mono font-bold text-slate-950">
                        {repair.customerPhone || '—'}
                      </span>
                      {repair.customerPhone2 && (
                        <span className="font-mono text-slate-900">
                          {' '}
                          · Tel 2: {repair.customerPhone2}
                        </span>
                      )}
                    </p>
                    {repair.customerEmail && (
                      <p className="break-all">
                        <span className="font-semibold text-slate-700">Email:</span>{' '}
                        {repair.customerEmail}
                      </p>
                    )}
                    {repair.customerNotes && (
                      <p className="text-[12.5px] text-slate-900">
                        <span className="font-semibold text-slate-700">Note:</span>{' '}
                        {repair.customerNotes}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Riga 2: Dati dispositivo a tutta larghezza */}
            <div
              data-testid="lab-copy-device"
              className="rounded-md border border-slate-300 bg-slate-50/50 p-2.5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-300 pb-1">
                <h3 className="text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
                  Dati Dispositivo
                </h3>
                {warrantyLabels.length > 0 && (
                  <span className="rounded border border-slate-400 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-950">
                    {warrantyLabels.join(' · ')}
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1 text-[13px] leading-snug text-slate-900">
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
                    <p className="text-base font-extrabold text-slate-950">
                      {repair.deviceType ? `${repair.deviceType} · ` : ''}
                      {deviceLabel}
                    </p>
                    <p className="font-mono text-[13px]">
                      <span className="font-sans font-semibold text-slate-700">
                        IMEI / Seriale:
                      </span>{' '}
                      <span className="font-bold text-slate-950">
                        {repair.imeiOrSerial || '—'}
                      </span>
                    </p>
                    {repair.unlockCodePrivacy ? (
                      <p className="text-[13px]">
                        <span className="font-semibold text-slate-700">PIN / Codice:</span>{' '}
                        <strong className="font-bold text-slate-950">Non fornito (Privacy)</strong>
                      </p>
                    ) : repair.unlockCode ? (
                      <p className="font-mono text-[13px]">
                        <span className="font-sans font-semibold text-slate-700">
                          PIN / Codice:
                        </span>{' '}
                        <strong className="font-bold text-slate-950">{repair.unlockCode}</strong>
                      </p>
                    ) : null}
                  </div>

                  {repair.deliveredAccessories && (
                    <p className="text-[13px]">
                      <span className="font-semibold text-slate-700">Accessori consegnati:</span>{' '}
                      <span className="font-medium text-slate-950">
                        {repair.deliveredAccessories}
                      </span>
                    </p>
                  )}

                  {repair.reportedIssue && (
                    <div className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[13.5px]">
                      <span className="font-bold text-slate-700">Difetto dichiarato:</span>{' '}
                      <span className="font-semibold text-slate-950">{repair.reportedIssue}</span>
                    </div>
                  )}

                  {(repair.entryDate || repair.estimatedDeliveryDate) && (
                    <p className="font-mono text-[12.5px] font-medium text-slate-900">
                      {repair.entryDate ? `Ingresso: ${repair.entryDate}` : ''}
                      {repair.entryDate && repair.estimatedDeliveryDate ? ' · ' : ''}
                      {repair.estimatedDeliveryDate
                        ? `Consegna prevista: ${repair.estimatedDeliveryDate}`
                        : ''}
                    </p>
                  )}
                </div>

                {repair.unlockPattern && repair.unlockPattern.length >= 2 && (
                  <div className="shrink-0">
                    <UnlockPatternThumbnail
                      value={repair.unlockPattern}
                      size={64}
                      variant="print"
                    />
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ---------------- LINEA DI TAGLIO ---------------- */}
          <div
            data-testid="receipt-cut-line"
            className="my-2.5 flex items-center gap-2 text-slate-600 print:my-2"
            aria-hidden="true"
          >
            <div className="h-px flex-1 border-t border-dashed border-slate-500" />
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-widest text-slate-700">
              <Scissors className="h-3.5 w-3.5" />
              <span>Tagliare qui</span>
            </span>
            <div className="h-px flex-1 border-t border-dashed border-slate-500" />
          </div>

          {/* ---------------- COPIA CLIENTE ---------------- */}
          {/* Dati laboratorio, Riferimento accettazione, Dati cliente, Dettaglio preventivo, Stato estetico, Condizioni di accettazione, Firma cliente, Firma tecnico */}
          <section
            data-testid="receipt-customer-copy"
            aria-label="Copia Cliente"
            className="space-y-2.5 rounded-lg border border-slate-400 bg-white p-3.5"
          >
            {/* 1. Dati laboratorio + 2. Riferimento accettazione */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-300 pb-2.5 sm:flex-nowrap print:flex-nowrap">
              {/* 1. Dati laboratorio */}
              <div className="flex min-w-0 flex-1 items-start gap-3">
                {settings.shopLogo && (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-white p-1">
                    <img
                      src={settings.shopLogo}
                      alt={`Logo ${settings.shopName}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-contain"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded border border-slate-950 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-950">
                      Copia Cliente
                    </span>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                      Dati Laboratorio
                    </span>
                  </div>
                  <h1 className="mt-1 text-xl font-extrabold leading-tight tracking-tight text-slate-950">
                    {settings.shopName}
                  </h1>
                  {settings.shopAddress && (
                    <p className="mt-0.5 text-[12.5px] leading-snug text-slate-900">
                      {settings.shopAddress}
                    </p>
                  )}
                  {(settings.shopPhone || settings.shopEmail) && (
                    <p className="text-[12.5px] leading-snug text-slate-900">
                      {settings.shopPhone ? `Tel: ${settings.shopPhone}` : ''}
                      {settings.shopPhone && settings.shopEmail ? ' · ' : ''}
                      {settings.shopEmail ? `Email: ${settings.shopEmail}` : ''}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-x-3 text-[12.5px] leading-snug text-slate-900">
                    {settings.shopVatNumber && (
                      <span className="font-mono font-medium">P.IVA: {settings.shopVatNumber}</span>
                    )}
                    {settings.shopOpeningHours && (
                      <span>Orario: {settings.shopOpeningHours}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. Riferimento accettazione */}
              <div className="shrink-0 text-right">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                  Riferimento Accettazione
                </p>
                <p className="mt-0.5 font-mono text-xl font-extrabold leading-tight text-slate-950">
                  {repair.ticketNumber}
                </p>
                <div className="mt-1 flex justify-end">
                  <CompactReceiptBarcode ticketNumber={repair.ticketNumber} widthClass="w-[144px]" />
                </div>
                <p className="mt-1 text-[12.5px] text-slate-900">
                  Data: <strong className="font-semibold text-slate-950">{acceptanceDateTime}</strong>
                </p>
                <p className="text-[12.5px] font-bold text-slate-950">Stato: {currentStatus}</p>
                {warrantyLabels.length > 0 && (
                  <p className="mt-0.5 text-[11.5px] font-bold text-slate-900">
                    {warrantyLabels.join(' · ')}
                  </p>
                )}
              </div>
            </div>

            {/* 3. Dati cliente */}
            <div className="print-avoid-break rounded-md border border-slate-300 p-2.5">
              <h3 className="text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
                Dati Cliente e Dispositivo
              </h3>
              <div className="mt-1 grid grid-cols-1 gap-x-4 gap-y-0.5 text-[13px] leading-snug text-slate-900 sm:grid-cols-2 print:grid-cols-2">
                <p className="text-[14px] font-extrabold text-slate-950">{customerFullName}</p>
                <p>
                  <span className="font-semibold text-slate-700">Cellulare:</span>{' '}
                  <span className="font-mono font-bold text-slate-950">
                    {repair.customerPhone || '—'}
                  </span>
                  {repair.customerPhone2 ? ` · Tel 2: ${repair.customerPhone2}` : ''}
                </p>
                <p>
                  <span className="font-semibold text-slate-700">Dispositivo:</span>{' '}
                  <strong className="font-bold text-slate-950">
                    {repair.deviceType ? `${repair.deviceType} · ` : ''}
                    {deviceLabel}
                  </strong>
                </p>
                <p className="font-mono">
                  <span className="font-sans font-semibold text-slate-700">IMEI / Seriale:</span>{' '}
                  <strong className="font-bold text-slate-950">{repair.imeiOrSerial || '—'}</strong>
                </p>
                {repair.customerEmail && (
                  <p>
                    <span className="font-semibold text-slate-700">Email:</span>{' '}
                    {repair.customerEmail}
                  </p>
                )}
                {repair.estimatedDeliveryDate && (
                  <p className="font-mono text-[13px] text-slate-950">
                    <span className="font-sans font-semibold text-slate-700">
                      Consegna prevista:
                    </span>{' '}
                    <strong>{repair.estimatedDeliveryDate}</strong>
                  </p>
                )}
                {repair.customerNotes && (
                  <p className="sm:col-span-2 print:col-span-2 text-[12.5px] text-slate-900">
                    <span className="font-semibold text-slate-700">Note:</span>{' '}
                    {repair.customerNotes}
                  </p>
                )}
              </div>
            </div>

            {/* 4. Dettaglio preventivo */}
            <div className="print-avoid-break rounded-md border border-slate-300 p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
                  Dettaglio Preventivo
                </h3>
                {repair.reportedIssue && (
                  <span className="text-[12.5px] text-slate-800">
                    Intervento / Difetto:{' '}
                    <strong className="font-bold text-slate-950">{repair.reportedIssue}</strong>
                  </span>
                )}
              </div>

              {repair.costItems.length > 0 ? (
                <>
                  <table className="mt-1.5 w-full border-collapse text-left text-[13px] text-slate-950">
                    <thead>
                      <tr className="border-b border-slate-400 text-[12px] font-bold text-slate-800">
                        <th className="py-1 pr-2">Descrizione</th>
                        <th className="py-1 px-2 text-right">Q.tà</th>
                        <th className="py-1 px-2 text-right">Prezzo</th>
                        <th className="py-1 px-2 text-right">Sconto</th>
                        <th className="py-1 pl-2 text-right">Subtotale</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {repair.costItems.map((item) => (
                        <tr key={item.id}>
                          <td className="py-1 pr-2 font-semibold text-slate-950">
                            {item.description || '—'}
                          </td>
                          <td className="py-1 px-2 text-right font-mono tabular-nums">
                            {item.quantity}
                          </td>
                          <td className="py-1 px-2 text-right font-mono tabular-nums">
                            {formatEuro(item.unitPrice)}
                          </td>
                          <td className="py-1 px-2 text-right font-mono tabular-nums text-slate-800">
                            {item.discount && item.discount > 0
                              ? `-${formatEuro(item.discount)}`
                              : '—'}
                          </td>
                          <td className="py-1 pl-2 text-right font-mono font-bold tabular-nums text-slate-950">
                            {formatEuro(calculateCostItemSubtotal(item))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="mt-2 flex justify-end">
                    <div className="w-80 space-y-0.5 border-t border-slate-400 pt-1.5 text-[13px]">
                      <div className="flex justify-between text-slate-800">
                        <span>Imponibile</span>
                        <span className="font-mono tabular-nums">
                          {formatEuro(totals.subtotalNet)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-800">
                        <span>IVA ({repair.vatRate}%)</span>
                        <span className="font-mono tabular-nums">
                          {formatEuro(totals.vatAmount)}
                        </span>
                      </div>
                      {billing.globalDiscount > 0 && (
                        <div className="flex justify-between text-slate-800">
                          <span>Sconto</span>
                          <span className="font-mono tabular-nums">
                            -{formatEuro(billing.globalDiscount)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between border-t border-slate-400 pt-1 text-[15px] font-extrabold text-slate-950">
                        <span>
                          Totale preventivo IVA inclusa
                          {repair.quoteConfirmed ? ' (Confermato)' : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatEuro(totals.totalGross)}
                        </span>
                      </div>
                      {typeof repair.depositAmount === 'number' && repair.depositAmount > 0 && (
                        <>
                          <div className="flex justify-between text-slate-800">
                            <span>Acconto versato</span>
                            <span className="font-mono tabular-nums">
                              -{formatEuro(repair.depositAmount)}
                            </span>
                          </div>
                          <div className="flex justify-between border-t border-slate-300 pt-1 text-[14px] font-bold text-slate-950">
                            <span>Residuo da saldare</span>
                            <span className="font-mono tabular-nums">
                              {formatEuro(Math.max(0, quoteBaseAmount - repair.depositAmount))}
                            </span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-3 rounded bg-slate-100/80 px-3 py-2 text-[13.5px]">
                  <div>
                    <span className="font-bold text-slate-950">
                      Importo preventivo{repair.quoteConfirmed ? ' (Confermato)' : ''}
                    </span>
                    <span className="ml-2 font-mono text-base font-extrabold tabular-nums text-slate-950">
                      {formatEuro(repair.quoteAmount ?? 0)}
                    </span>
                  </div>
                  {typeof repair.depositAmount === 'number' && repair.depositAmount > 0 && (
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="text-slate-900">
                        Acconto versato:{' '}
                        <strong className="font-mono font-bold tabular-nums text-slate-950">
                          {formatEuro(repair.depositAmount)}
                        </strong>
                      </span>
                      <span className="font-bold text-slate-950">
                        Residuo da saldare:{' '}
                        <strong className="font-mono font-extrabold tabular-nums text-slate-950">
                          {formatEuro(Math.max(0, (repair.quoteAmount ?? 0) - repair.depositAmount))}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 5. Stato estetico */}
            <div className="print-avoid-break space-y-1 rounded-md border border-slate-300 p-2.5">
              <h3 className="text-[11.5px] font-extrabold uppercase tracking-wider text-slate-800">
                Stato Estetico all’Accettazione
              </h3>
              <p className="whitespace-pre-line text-[13px] leading-snug text-slate-950">
                {getEffectiveAestheticNotes(repair).trim() || 'Nessuna nota estetica segnalata.'}
              </p>
              {repair.aestheticPhotos && repair.aestheticPhotos.length > 0 && (
                <p className="text-[12px] font-semibold text-slate-700">
                  Foto stato estetico allegate alla scheda: {repair.aestheticPhotos.length}
                </p>
              )}
            </div>

            {/* 6. Condizioni di accettazione */}
            {activeConditions.length > 0 && (
              <div
                data-testid="receipt-conditions-block"
                className="space-y-1 rounded-md border border-slate-300 bg-slate-50/70 p-2.5"
              >
                <h3 className="text-[11.5px] font-extrabold uppercase tracking-wider text-slate-900">
                  Condizioni di Accettazione
                </h3>
                <ol className="space-y-1 text-[11.5px] leading-snug text-slate-900">
                  {activeConditions.map((cond, idx) => (
                    <li key={cond.id} className="whitespace-pre-line">
                      <span className="font-bold text-slate-950">
                        {idx + 1}. {cond.title ? `${cond.title}: ` : ''}
                      </span>
                      <span>{cond.text}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* 7. Firma cliente & 8. Firma tecnico */}
            <div className="print-avoid-break grid grid-cols-2 gap-8 border-t border-slate-400 pt-3 text-[13px] text-slate-900">
              <div>
                <p className="font-bold text-slate-950">Firma Cliente</p>
                <div className="mt-1 flex h-14 items-end">
                  {hasValidSignature && (
                    <img
                      src={repair.customerSignature}
                      alt="Firma del cliente"
                      className="h-14 max-w-full object-contain object-left"
                    />
                  )}
                </div>
                <div className="border-b border-slate-500" />
              </div>
              <div>
                <p className="font-bold text-slate-950">Firma Tecnico</p>
                <div className="mt-1 flex h-14 items-end">
                  {technicianSignature && (
                    <img
                      src={technicianSignature.signatureDataUrl}
                      alt={`Firma del tecnico ${technicianSignature.technicianName}`}
                      data-testid="receipt-technician-signature"
                      className="h-14 max-w-full object-contain object-left"
                    />
                  )}
                </div>
                <div className="border-b border-slate-500" />
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* ============================================================
           MODE 2: RICEVUTA DI CONSEGNA (ottimizzata per alta leggibilità su A4)
           ============================================================ */
        <div data-testid="delivery-receipt-a4" className="space-y-4 text-slate-950">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-400 pb-3.5 sm:flex-nowrap print:flex-nowrap">
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              {settings.shopLogo && (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-300 bg-white p-1">
                  <img
                    src={settings.shopLogo}
                    alt={`Logo ${settings.shopName}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-950">
                  {settings.shopName}
                </h1>
                {settings.shopAddress && (
                  <p className="mt-0.5 text-[13.5px] leading-snug text-slate-900">
                    {settings.shopAddress}
                  </p>
                )}
                {(settings.shopPhone || settings.shopEmail) && (
                  <p className="text-[13.5px] leading-snug text-slate-900">
                    {settings.shopPhone ? `Tel: ${settings.shopPhone}` : ''}
                    {settings.shopPhone && settings.shopEmail ? ' · ' : ''}
                    {settings.shopEmail ? `Email: ${settings.shopEmail}` : ''}
                  </p>
                )}
                {settings.shopVatNumber && (
                  <p className="font-mono text-[13px] font-medium text-slate-900">
                    P.IVA: {settings.shopVatNumber}
                  </p>
                )}
                {settings.shopOpeningHours && (
                  <p className="mt-0.5 text-[13px] leading-snug text-slate-900">
                    Orario: {settings.shopOpeningHours}
                  </p>
                )}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                Ricevuta di Consegna Riparazione
              </p>
              <p className="mt-0.5 font-mono text-2xl font-extrabold text-slate-950">
                {repair.ticketNumber}
              </p>
              <p className="mt-1 text-[13px] text-slate-900">
                Consegna: <strong className="font-semibold">{new Date().toLocaleString('it-IT')}</strong>
              </p>
              <p className="text-[13.5px] font-bold text-slate-950">Stato: {currentStatus}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 print:grid-cols-2">
            <div className="rounded-lg border border-slate-300 p-3.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                Dati Cliente
              </h3>
              <p className="mt-1 text-base font-extrabold text-slate-950">{customerFullName}</p>
              <p className="mt-1 text-[13.5px] text-slate-900">
                <span className="font-semibold text-slate-700">Cellulare:</span>{' '}
                <span className="font-mono font-bold text-slate-950">
                  {repair.customerPhone || '—'}
                </span>
              </p>
              {repair.customerPhone2 && (
                <p className="text-[13.5px] text-slate-900">
                  <span className="font-semibold text-slate-700">Telefono 2:</span>{' '}
                  {repair.customerPhone2}
                </p>
              )}
              <p className="text-[13.5px] text-slate-900">
                <span className="font-semibold text-slate-700">Email:</span>{' '}
                {repair.customerEmail || '—'}
              </p>
              {repair.customerNotes && (
                <p className="mt-1 text-[13px] text-slate-900">
                  <span className="font-semibold text-slate-700">Note:</span> {repair.customerNotes}
                </p>
              )}
            </div>

            <div className="rounded-lg border border-slate-300 p-3.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                Dati Dispositivo
              </h3>
              {repair.deviceType && (
                <p className="mt-1 text-[13px] font-semibold text-slate-800">
                  Tipologia: {repair.deviceType}
                </p>
              )}
              <p className="mt-0.5 text-base font-extrabold text-slate-950">{deviceLabel}</p>
              <p className="mt-1 font-mono text-[13.5px] text-slate-950">
                <span className="font-sans font-semibold text-slate-700">IMEI / Seriale:</span>{' '}
                <strong>{repair.imeiOrSerial || '—'}</strong>
              </p>
              {repair.deliveredAccessories && (
                <p className="text-[13.5px] text-slate-900">
                  <span className="font-semibold text-slate-700">Accessori consegnati:</span>{' '}
                  {repair.deliveredAccessories}
                </p>
              )}
              {repair.reportedIssue && (
                <p className="text-[13.5px] text-slate-900">
                  <span className="font-semibold text-slate-700">Difetto dichiarato:</span>{' '}
                  <strong className="font-semibold text-slate-950">{repair.reportedIssue}</strong>
                </p>
              )}
              {(repair.entryDate || repair.estimatedDeliveryDate) && (
                <p className="mt-1 font-mono text-[13px] text-slate-900">
                  {repair.entryDate ? `Ingresso: ${repair.entryDate}` : ''}
                  {repair.entryDate && repair.estimatedDeliveryDate ? ' · ' : ''}
                  {repair.estimatedDeliveryDate
                    ? `Consegna prevista: ${repair.estimatedDeliveryDate}`
                    : ''}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5 rounded-lg border border-slate-300 p-3.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
              Riparazione Eseguita e Note Tecniche
            </h3>
            <p className="whitespace-pre-line text-[13.5px] leading-snug text-slate-950">
              {repair.repairNotes?.trim() || 'Intervento completato e collaudato.'}
            </p>
          </div>

          <div>
            <h3 className="mb-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-800">
              Ricambi Utilizzati e Intervento
            </h3>
            <table className="w-full border-collapse text-left text-[14px] text-slate-950">
              <thead>
                <tr className="border-b border-slate-400 text-[12.5px] font-bold text-slate-800">
                  <th className="py-1.5 pr-3">Descrizione</th>
                  <th className="py-1.5 px-3 text-right">Q.tà</th>
                  <th className="py-1.5 px-3 text-right">Prezzo</th>
                  <th className="py-1.5 px-3 text-right">Sconto</th>
                  <th className="py-1.5 pl-3 text-right">Subtotale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {repair.costItems.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-3 text-center text-[13px] text-slate-700">
                      Nessun ricambio o voce di costo inserita.
                    </td>
                  </tr>
                ) : (
                  repair.costItems.map((item) => (
                    <tr key={item.id}>
                      <td className="py-1.5 pr-3 font-semibold text-slate-950">
                        {item.description || '—'}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                        {formatEuro(item.unitPrice)}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono tabular-nums text-slate-800">
                        {item.discount && item.discount > 0 ? `-${formatEuro(item.discount)}` : '—'}
                      </td>
                      <td className="py-1.5 pl-3 text-right font-mono font-bold tabular-nums text-slate-950">
                        {formatEuro(calculateCostItemSubtotal(item))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <div className="mt-3 flex justify-end">
              <div className="w-80 space-y-1 border-t border-slate-400 pt-2.5 text-[14px]">
                <div className="flex justify-between text-slate-800">
                  <span>Subtotale ricambi</span>
                  <span className="font-mono tabular-nums">
                    {formatEuro(billing.itemsSubtotal)}
                  </span>
                </div>
                {billing.globalDiscount > 0 && (
                  <div className="flex justify-between text-slate-800">
                    <span>Sconto</span>
                    <span className="font-mono tabular-nums">
                      -{formatEuro(billing.globalDiscount)}
                    </span>
                  </div>
                )}
                {billing.depositAmount > 0 && (
                  <div className="flex justify-between text-slate-800">
                    <span>Acconto versato</span>
                    <span className="font-mono tabular-nums">
                      -{formatEuro(billing.depositAmount)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-400 pt-1.5 text-lg font-extrabold text-slate-950">
                  <span>Totale da pagare</span>
                  <span className="font-mono tabular-nums">
                    {formatEuro(billing.totalToPay)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {activeConditions.length > 0 && (
            <div
              data-testid="receipt-conditions-block"
              className="space-y-1.5 rounded-lg border border-slate-300 bg-slate-50/70 p-3.5"
            >
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                Condizioni di Riparazione, Garanzia e Privacy
              </h3>
              <ol className="space-y-1 text-[12.5px] leading-snug text-slate-900">
                {activeConditions.map((cond, idx) => (
                  <li key={cond.id} className="whitespace-pre-line">
                    <span className="font-bold text-slate-950">
                      {idx + 1}. {cond.title ? `${cond.title}: ` : ''}
                    </span>
                    <span>{cond.text}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="print-avoid-break grid grid-cols-2 gap-8 border-t border-slate-400 pt-5 text-[13.5px] text-slate-900">
            <div>
              <p className="font-bold text-slate-950">
                Firma Cliente (Conferma ritiro e collaudo)
              </p>
              {hasValidSignature ? (
                <div className="mt-2">
                  <img
                    src={repair.customerSignature}
                    alt="Firma del cliente"
                    className="h-16 max-w-full object-contain object-left"
                  />
                  <div className="border-b border-slate-500" />
                </div>
              ) : (
                <div className="mt-10 border-b border-slate-500" />
              )}
            </div>
            <div>
              <p className="font-bold text-slate-950">Firma Tecnico / Centro Assistenza</p>
              {technicianSignature ? (
                <div className="mt-2">
                  <img
                    src={technicianSignature.signatureDataUrl}
                    alt={`Firma del tecnico ${technicianSignature.technicianName}`}
                    data-testid="delivery-technician-signature"
                    className="h-16 max-w-full object-contain object-left"
                  />
                  <div className="border-b border-slate-500" />
                </div>
              ) : (
                <div className="mt-10 border-b border-slate-500" />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function PrintReceiptOverlay({
  open,
  mode = 'accettazione',
  repair,
  settings,
  statuses,
  operators = [],
  currentOperator = null,
  onClose,
}: PrintReceiptOverlayProps) {
  const receiptRawRef = useRef<HTMLDivElement | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printBlocked, setPrintBlocked] = useState(false);
  const [standalonePrintUrl, setStandalonePrintUrl] = useState<string | null>(null);
  const [creatingPrintSession, setCreatingPrintSession] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [autoFitA4, setAutoFitA4] = useState(true);
  const [previewZoom, setPreviewZoom] = useState<PrintPreviewZoom>('fit');
  const [fitMetrics, setFitMetrics] = useState<A4FitMetrics | null>(null);
  const embeddedInIframe = useMemo(() => isRunningInsideIframe(), []);

  const handleMetricsChange = useCallback((next: A4FitMetrics) => {
    setFitMetrics(next);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.body.classList.add('printing-receipt-active');
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('printing-receipt-active');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !repair.id) {
      setStandalonePrintUrl(null);
      setPrintBlocked(false);
      return;
    }
    let active = true;
    setCreatingPrintSession(true);
    setPrintBlocked(false);
    api
      .createPrintSession(repair.id, mode)
      .then((session) => {
        if (!active) return;
        const url = `${window.location.origin}/?printToken=${encodeURIComponent(session.token)}`;
        setStandalonePrintUrl(url);
      })
      .catch(() => {
        if (!active) return;
        setStandalonePrintUrl(null);
      })
      .finally(() => {
        if (active) setCreatingPrintSession(false);
      });

    return () => {
      active = false;
    };
  }, [open, repair.id, repair.updatedAt, mode]);

  if (!open) return null;

  const isDelivery = mode === 'consegna';
  const documentTitle = `${
    isDelivery ? 'Ricevuta di Consegna' : 'Ricevuta di Accettazione'
  } ${repair.ticketNumber} - ${settings.shopName}`;

  const effectiveStandaloneUrl = standalonePrintUrl
    ? `${standalonePrintUrl}&autoFit=${autoFitA4 ? '1' : '0'}`
    : null;

  const scalePercent = Math.round((autoFitA4 ? (fitMetrics?.scale ?? 1) : 1) * 100);

  const handlePrintNow = async () => {
    if (printing) return;
    setPrinting(true);
    setPrintBlocked(false);
    try {
      const targetEl = receiptRawRef.current;
      if (targetEl) {
        const result = await printElementViaSystemPrinter(targetEl, documentTitle, {
          autoFitA4,
        });
        if (result === 'printed') {
          return;
        }
      }

      // Secondary attempt via window.print() (protected by body.printing-receipt-active CSS)
      let beforePrintFired = false;
      const onBeforePrint = () => {
        beforePrintFired = true;
      };
      window.addEventListener('beforeprint', onBeforePrint, { once: true });
      const startedAt = performance.now();
      window.focus();
      window.print();
      const elapsedMs = performance.now() - startedAt;
      await new Promise<void>((resolve) => setTimeout(resolve, 160));
      window.removeEventListener('beforeprint', onBeforePrint);

      if (!beforePrintFired && elapsedMs < 60) {
        setPrintBlocked(true);
      }
    } finally {
      setPrinting(false);
    }
  };

  const overlayContent = (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/65 p-3 sm:p-6 print-receipt-portal print-only-container"
      role="dialog"
      aria-modal="true"
      aria-label={
        isDelivery
          ? 'Anteprima di stampa ricevuta di consegna'
          : 'Anteprima di stampa ricevuta di accettazione A4'
      }
    >
      <div
        className={`mx-auto rounded-xl bg-white p-4 shadow-2xl sm:p-6 print-only-container ${
          showPrintPreview ? 'max-w-[940px]' : 'max-w-[222mm]'
        }`}
      >
        {/* Top Toolbar (hidden when printing) */}
        <div className="mb-4 space-y-3 border-b border-slate-200 pb-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isDelivery
                  ? 'Ricevuta di Consegna (A4)'
                  : 'Ricevuta di Accettazione (A4)'}
              </h2>
              <p className="text-xs text-slate-600">
                {isDelivery
                  ? 'Caratteri ad alta leggibilità · Adattamento automatico su 1 foglio A4'
                  : 'Formato A4 · Copia Laboratorio (sopra) + Copia Cliente (sotto) · Adattamento automatico a 1 foglio'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Toggle Mostra anteprima di stampa */}
              <button
                type="button"
                data-testid="toggle-print-preview-btn"
                onClick={() => setShowPrintPreview((prev) => !prev)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors ${
                  showPrintPreview
                    ? 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                {showPrintPreview ? (
                  <>
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                    <span>Chiudi anteprima di stampa</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    <span>Mostra anteprima di stampa</span>
                  </>
                )}
              </button>

              {embeddedInIframe && effectiveStandaloneUrl ? (
                <a
                  href={effectiveStandaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="print-receipt-now-btn"
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  <span>Stampa ora</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled={printing || (embeddedInIframe && creatingPrintSession)}
                  data-testid="print-receipt-now-btn"
                  onClick={() => void handlePrintNow()}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {printing || (embeddedInIframe && creatingPrintSession) ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Printer className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{printing ? 'Avvio stampa...' : 'Stampa ora'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                aria-label="Chiudi finestra stampa"
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Secondary print options bar: A4 auto-fit toggle + preview zoom controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                role="switch"
                aria-checked={autoFitA4}
                data-testid="toggle-a4-autofit-btn"
                onClick={() => setAutoFitA4((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold transition-colors ${
                  autoFitA4
                    ? 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Check
                  className={`h-3.5 w-3.5 ${autoFitA4 ? 'opacity-100' : 'opacity-30'}`}
                  aria-hidden="true"
                />
                <span>Adatta automaticamente a 1 foglio A4</span>
              </button>

              <span
                data-testid="a4-scale-status"
                className="inline-flex items-center gap-1 font-medium text-slate-700"
              >
                <Maximize2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {autoFitA4
                  ? `Foglio A4 (1 di 1) · Scala ${scalePercent}%`
                  : 'Scala originale 100% (senza adattamento automatico)'}
              </span>
            </div>

            {showPrintPreview && (
              <div className="flex items-center gap-1" role="group" aria-label="Zoom anteprima A4">
                <span className="mr-1 text-slate-500">Zoom foglio:</span>
                {(
                  [
                    { id: 'fit', label: 'Adatta' },
                    { id: 0.85, label: '85%' },
                    { id: 1, label: '100%' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={String(opt.id)}
                    type="button"
                    onClick={() => setPreviewZoom(opt.id)}
                    className={`rounded-md border px-2 py-1 text-xs font-semibold ${
                      previewZoom === opt.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {printBlocked && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 no-print"
          >
            <span>
              La finestra di stampa è bloccata in questo riquadro: apri il foglio A4 in una nuova
              scheda per avviare subito la stampa sulla stampante predefinita.
            </span>
            {effectiveStandaloneUrl && (
              <a
                href={effectiveStandaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Apri e stampa ora</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        <A4AutoFitSheet
          autoFit={autoFitA4}
          showPrintPreview={showPrintPreview}
          previewZoom={previewZoom}
          rawContentRef={receiptRawRef}
          onMetricsChange={handleMetricsChange}
        >
          <ReceiptDocumentBody
            mode={mode}
            repair={repair}
            settings={settings}
            statuses={statuses}
            operators={operators}
            currentOperator={currentOperator}
          />
        </A4AutoFitSheet>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(overlayContent, document.body);
  }
  return overlayContent;
}
