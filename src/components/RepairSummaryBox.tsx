import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Images,
  Lock,
  Paperclip,
  PenTool,
  ShieldCheck,
  Smartphone,
  Wrench,
} from 'lucide-react';
import {
  calculateCostItemSubtotal,
  formatAcceptanceDateTime,
  formatEuro,
  getEffectiveAestheticNotes,
  getRepairQuoteDecision,
  type RepairBillingSummary,
} from '../../shared/logic';
import type { RepairTicket, ShopSettings, SparePart } from '../../shared/types';
import { StatusIcon } from '../utils/icons';

interface RepairSummaryBoxProps {
  draft: RepairTicket;
  settings: ShopSettings;
  repairBilling: RepairBillingSummary;
  linkedSpares: SparePart[];
  onJumpToBox?: (box: 1 | 2 | 3 | 4 | 5 | 6) => void;
}

function formatIsoDateItalian(isoDate?: string): string {
  const clean = (isoDate || '').trim();
  if (!clean) return '—';
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = Date.parse(clean);
  if (!Number.isFinite(parsed)) return clean;
  return new Date(parsed).toLocaleDateString('it-IT', { timeZone: 'Europe/Rome' });
}

function formatSignatureDateTime(iso?: string): string {
  if (!iso) return '';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '';
  return new Date(parsed).toLocaleString('it-IT', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SummaryField({
  label,
  value,
  mono = false,
  highlightClass = '',
  fullWidth = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  highlightClass?: string;
  fullWidth?: boolean;
}) {
  const clean = value.trim();
  const isEmpty = !clean || clean === '—';
  return (
    <div className={fullWidth ? 'col-span-2 min-w-0' : 'min-w-0'}>
      <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </dt>
      <dd
        className={`mt-0.5 break-words text-xs leading-snug ${
          mono ? 'font-mono tabular-nums' : ''
        } ${
          isEmpty
            ? 'text-slate-400 dark:text-slate-500'
            : highlightClass || 'font-medium text-slate-900 dark:text-slate-100'
        }`}
      >
        {isEmpty ? '—' : clean}
      </dd>
    </div>
  );
}

const SPARE_STATUS_LABEL: Record<SparePart['status'], string> = {
  da_ordinare: 'Da ordinare',
  ordinato: 'Ordinato',
  disponibile: 'Disponibile',
  non_disponibile: 'Non disponibile',
  consegnato: 'Consegnato',
};

export function RepairSummaryBox({
  draft,
  settings,
  repairBilling,
  linkedSpares,
  onJumpToBox,
}: RepairSummaryBoxProps) {
  const currentStatus =
    settings.statuses.find((s) => s.id === draft.statusId) ?? settings.statuses[0];
  const rawStatusColor = (currentStatus?.color || '').trim();
  const statusColor = /^#[0-9a-fA-F]{6}$/.test(rawStatusColor)
    ? rawStatusColor
    : /^#[0-9a-fA-F]{3}$/.test(rawStatusColor)
      ? `#${rawStatusColor[1]}${rawStatusColor[1]}${rawStatusColor[2]}${rawStatusColor[2]}${rawStatusColor[3]}${rawStatusColor[3]}`
      : '#2563EB';
  const summaryCardClass =
    'rounded-xl border bg-white/75 dark:bg-slate-900/70 p-3.5 transition-colors';
  const summaryCardStyle = { borderColor: `${statusColor}38` };

  const customerFullName = `${draft.customerLastName || ''} ${draft.customerFirstName || ''}`.trim();
  const acceptanceDateTime = formatAcceptanceDateTime(draft.createdAt);
  const trimmedPin = (draft.unlockCode || '').trim();
  const unlockPattern = (draft.unlockPattern ?? []).filter((n) => Number.isInteger(n) && n >= 1 && n <= 9);
  const aestheticNotes = getEffectiveAestheticNotes(draft);
  const aestheticPhotos = draft.aestheticPhotos ?? [];
  const quoteDecision = getRepairQuoteDecision(draft);
  const costItems = draft.costItems ?? [];
  const attachments = draft.attachments ?? [];

  const activeWarranties: string[] = [];
  if (draft.warranty90Days) activeWarranties.push('Garanzia 90 giorni');
  if (draft.warrantyPurchase) activeWarranties.push('Garanzia acquisto');
  if (draft.warrantyExternalManagement) activeWarranties.push('Gestione garanzia esterna');

  const renderCardHeader = (code: string, title: string, targetBox: 1 | 2 | 3 | 4 | 5 | 6) => (
    <div
      className="flex items-center justify-between gap-2 border-b pb-2 mb-2.5"
      style={{ borderColor: `${statusColor}28` }}
    >
      <div className="flex items-baseline gap-1.5 min-w-0">
        <span
          className="font-mono text-xs font-bold tabular-nums"
          style={{ color: statusColor }}
        >
          {code}
        </span>
        <h4 className="truncate text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100">
          {title}
        </h4>
      </div>
      {onJumpToBox && (
        <button
          type="button"
          onClick={() => onJumpToBox(targetBox)}
          title={`Apri riquadro ${code} ${title}`}
          className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-semibold text-[var(--app-accent)] transition-colors hover:bg-[var(--app-accent-soft)]"
        >
          <span>Modifica</span>
          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );

  return (
    <section
      id="repair-panel-7"
      role="tabpanel"
      aria-labelledby="repair-tab-7"
      data-box-section="7"
      data-testid="repair-summary-box"
      data-status-color={statusColor}
      className="flex flex-col"
    >
      {/* Panel Header */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"
        style={{ borderColor: `${statusColor}38` }}
      >
        <div className="flex items-baseline gap-2.5 min-w-0">
          <span
            className="font-mono text-sm font-bold tabular-nums"
            style={{ color: statusColor }}
          >
            07
          </span>
          <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
            /
          </span>
          <h3
            id="box-7-heading"
            className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
          >
            Scheda sintetica
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            data-preserve-surface="true"
            className="inline-flex items-center gap-1 rounded-md border bg-white/80 dark:bg-slate-900/80 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300"
            style={{ borderColor: `${statusColor}38` }}
          >
            <ClipboardList className="h-3.5 w-3.5" style={{ color: statusColor }} aria-hidden="true" />
            <span>Solo consultazione · Aggiornata in tempo reale</span>
          </span>

          {currentStatus && (
            <span
              data-preserve-surface="true"
              className="inline-flex items-center gap-1 rounded-md border bg-white/90 dark:bg-slate-900/90 px-2 py-0.5 text-[11px] font-semibold"
              style={{
                borderColor: `${statusColor}55`,
                backgroundImage: `linear-gradient(${statusColor}1c, ${statusColor}1c)`,
                color: statusColor,
              }}
            >
              <StatusIcon iconName={currentStatus.icon} className="h-3 w-3" />
              <span>{currentStatus.label}</span>
            </span>
          )}

          {draft.urgent && (
            <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
              <BellRing className="h-3 w-3" aria-hidden="true" />
              <span>Sollecito attivo</span>
            </span>
          )}
        </div>
      </div>

      {/* Compact 2-column grid of all 6 riquadri */}
      <div className="mt-4 grid grid-cols-1 gap-3 xl:grid-cols-2">
        {/* 01 · Accettazione e dati cliente */}
        <div
          data-testid="summary-card-1"
          data-preserve-surface="true"
          style={summaryCardStyle}
          className={summaryCardClass}
        >
          {renderCardHeader('01', 'Accettazione e dati cliente', 1)}
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <SummaryField
              label="Scheda N."
              value={draft.ticketNumber || '—'}
              mono
              highlightClass="font-bold text-slate-900 dark:text-slate-100"
            />
            <SummaryField label="Data accettazione" value={acceptanceDateTime || '—'} mono />
            <SummaryField
              label="Cliente"
              value={customerFullName || '—'}
              highlightClass="font-bold text-slate-900 dark:text-slate-100"
            />
            <SummaryField label="Cellulare" value={draft.customerPhone || '—'} mono />
            {(draft.customerPhone2 || '').trim() && (
              <SummaryField label="2° Recapito" value={draft.customerPhone2 || ''} mono />
            )}
            <SummaryField label="Email" value={draft.customerEmail || '—'} />
            <SummaryField label="Operatore" value={draft.assignedOperator || '—'} />
            {(draft.customerNotes || '').trim() && (
              <SummaryField
                label="Note cliente"
                value={draft.customerNotes || ''}
                fullWidth
              />
            )}
          </dl>
        </div>

        {/* 02 · Dati del dispositivo */}
        <div
          data-testid="summary-card-2"
          data-preserve-surface="true"
          style={summaryCardStyle}
          className={summaryCardClass}
        >
          {renderCardHeader('02', 'Dati del dispositivo', 2)}
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <SummaryField label="Tipologia" value={draft.deviceType || '—'} />
            <SummaryField
              label="Marca e Modello"
              value={`${draft.brand || ''} ${draft.model || ''}`.trim() || '—'}
              highlightClass="font-bold text-slate-900 dark:text-slate-100"
            />
            <SummaryField label="IMEI / Seriale" value={draft.imeiOrSerial || '—'} mono />
            <div className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Sblocco / PIN
              </dt>
              <dd className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                {draft.unlockCodePrivacy ? (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span>Privacy (non fornito)</span>
                  </span>
                ) : trimmedPin || unlockPattern.length >= 2 ? (
                  <>
                    {trimmedPin && (
                      <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        PIN: {trimmedPin}
                      </span>
                    )}
                    {unlockPattern.length >= 2 && (
                      <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        Segno: {unlockPattern.join('→')}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">—</span>
                )}
              </dd>
            </div>
            <SummaryField
              label="Accessori consegnati"
              value={draft.deliveredAccessories || 'Nessuno'}
              fullWidth
            />
            <div className="col-span-2 min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Condizioni estetiche / Segni o rotture
              </dt>
              <dd className="mt-0.5 text-xs leading-snug text-slate-800 dark:text-slate-200">
                {aestheticNotes ? (
                  <span className="inline-flex items-start gap-1 text-amber-800 dark:text-amber-300 font-medium">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="break-words">{aestheticNotes}</span>
                  </span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">
                    Nessun segno o rottura segnalata
                  </span>
                )}
                {aestheticPhotos.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded bg-slate-200/80 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                      <Images className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {aestheticPhotos.length}{' '}
                        {aestheticPhotos.length === 1 ? 'foto' : 'foto'}
                      </span>
                    </span>
                    {aestheticPhotos.slice(0, 4).map((photo) => (
                      <img
                        key={photo.id}
                        src={photo.dataUrl}
                        alt={photo.name || 'Foto dispositivo'}
                        className="h-8 w-8 rounded border border-slate-200 dark:border-slate-700 object-cover"
                      />
                    ))}
                  </div>
                )}
              </dd>
            </div>
          </dl>
        </div>

        {/* 03 · Descrizione del guasto */}
        <div
          data-testid="summary-card-3"
          data-preserve-surface="true"
          style={summaryCardStyle}
          className={summaryCardClass}
        >
          {renderCardHeader('03', 'Descrizione del guasto', 3)}
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
            <div className="col-span-2 min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Difetto / Guasto segnalato
              </dt>
              <dd className="mt-1 whitespace-pre-wrap break-words rounded-r-md border-l-2 border-[var(--app-accent)]/60 bg-slate-100/75 dark:bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                {(draft.reportedIssue || '').trim() || (
                  <span className="font-normal text-slate-400 dark:text-slate-500">
                    Nessuna descrizione inserita
                  </span>
                )}
              </dd>
            </div>

            <SummaryField
              label="Consegna prevista"
              value={formatIsoDateItalian(draft.estimatedDeliveryDate)}
              mono
            />

            {(draft.quoteDescription || '').trim() && (
              <SummaryField
                label="Descrizione preventivo"
                value={draft.quoteDescription || ''}
                fullWidth
              />
            )}

            <div className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Preventivo
              </dt>
              <dd className="mt-0.5 flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                  {typeof draft.quoteAmount === 'number' && draft.quoteAmount > 0
                    ? formatEuro(draft.quoteAmount)
                    : '—'}
                </span>
                {quoteDecision === 'accepted' && (
                  <span className="rounded bg-emerald-100 dark:bg-emerald-950/60 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    Accettato
                  </span>
                )}
                {quoteDecision === 'rejected' && (
                  <span className="rounded bg-red-100 dark:bg-red-950/60 px-1.5 py-0.5 text-[10px] font-bold text-red-700 dark:text-red-300">
                    Rifiutato
                  </span>
                )}
              </dd>
            </div>

            <SummaryField
              label="Acconto versato"
              value={
                typeof draft.depositAmount === 'number' && draft.depositAmount > 0
                  ? formatEuro(draft.depositAmount)
                  : '—'
              }
              mono
            />

            <div className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Garanzia
              </dt>
              <dd className="mt-0.5 flex flex-wrap gap-1">
                {activeWarranties.length > 0 ? (
                  activeWarranties.map((w) => (
                    <span
                      key={w}
                      className="inline-flex items-center gap-1 rounded bg-sky-100 dark:bg-sky-950/60 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 dark:text-sky-300"
                    >
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      <span>{w}</span>
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                )}
              </dd>
            </div>

            {(draft.courtesyDeviceDelivered || draft.courtesyAccessoriesDelivered) && (
              <div className="col-span-2 min-w-0 rounded-lg border border-indigo-200/80 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/35 px-2.5 py-1.5 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-indigo-800 dark:text-indigo-300">
                  <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Cortesia consegnata al cliente</span>
                </div>
                {draft.courtesyDeviceDelivered && (
                  <p className="mt-0.5 text-slate-700 dark:text-slate-200">
                    Dispositivo: {(draft.courtesyDeviceDetails || '').trim() || 'Consegnato'}
                  </p>
                )}
                {draft.courtesyAccessoriesDelivered && (
                  <p className="mt-0.5 text-slate-700 dark:text-slate-200">
                    Accessori: {(draft.courtesyAccessoriesDetails || '').trim() || 'Consegnati'}
                  </p>
                )}
              </div>
            )}

            {(draft.internalNotes || '').trim() && (
              <SummaryField
                label="Note interne"
                value={draft.internalNotes || ''}
                fullWidth
              />
            )}
          </dl>
        </div>

        {/* 04 · Riparazione e ricambi */}
        <div
          data-testid="summary-card-4"
          data-preserve-surface="true"
          style={summaryCardStyle}
          className={summaryCardClass}
        >
          {renderCardHeader('04', 'Riparazione e ricambi', 4)}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                  draft.repairSectionEnabled
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                    : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                <Wrench className="h-3 w-3" aria-hidden="true" />
                <span>
                  {draft.repairSectionEnabled ? 'Riparazione attiva' : 'Riparazione non avviata'}
                </span>
              </span>

              <div className="flex items-baseline gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  Totale da pagare:
                </span>
                <span
                  data-testid="summary-total-to-pay"
                  className="font-mono text-sm font-bold tabular-nums text-emerald-600 dark:text-emerald-400"
                >
                  {costItems.length > 0 ? formatEuro(repairBilling.totalToPay) : '—'}
                </span>
              </div>
            </div>

            {costItems.length > 0 ? (
              <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/60 text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-2 py-1">Voce</th>
                      <th className="px-2 py-1 text-center">Q.tà</th>
                      <th className="px-2 py-1 text-right">Subtot.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {costItems.map((item) => (
                      <tr key={item.id}>
                        <td className="px-2 py-1 font-medium text-slate-800 dark:text-slate-200">
                          {item.description}
                        </td>
                        <td className="px-2 py-1 text-center font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {item.quantity}
                        </td>
                        <td className="px-2 py-1 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {formatEuro(calculateCostItemSubtotal(item))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-0.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 px-2.5 py-1 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                  <span>Subtot. {formatEuro(repairBilling.itemsSubtotal)}</span>
                  {repairBilling.globalDiscount > 0 && (
                    <span>Sconto -{formatEuro(repairBilling.globalDiscount)}</span>
                  )}
                  {repairBilling.depositAmount > 0 && (
                    <span>Acconto -{formatEuro(repairBilling.depositAmount)}</span>
                  )}
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    Da pagare {formatEuro(repairBilling.totalToPay)}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Nessun ricambio o lavorazione inserita.
              </p>
            )}

            {(draft.repairNotes || '').trim() && (
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  Note tecniche di riparazione
                </div>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-800 dark:text-slate-200">
                  {draft.repairNotes}
                </p>
              </div>
            )}

            {(draft.deliveryNotesEnabled || (draft.deliveryNotes || '').trim()) && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 px-2.5 py-1.5 text-xs">
                <span className="font-semibold text-amber-800 dark:text-amber-300">
                  Note per la consegna:{' '}
                </span>
                <span className="text-slate-800 dark:text-slate-200">
                  {(draft.deliveryNotes || '').trim() || 'Avviso attivo'}
                </span>
              </div>
            )}

            {linkedSpares.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                  Ordini ricambi:
                </span>
                {linkedSpares.map((sp) => (
                  <span
                    key={sp.id}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                  >
                    <span>
                      {sp.category} {sp.model}
                    </span>
                    <span className="text-[10px] font-semibold text-[var(--app-accent)]">
                      · {SPARE_STATUS_LABEL[sp.status]}
                    </span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 05 · Firma Cliente */}
        <div
          data-testid="summary-card-5"
          data-preserve-surface="true"
          style={summaryCardStyle}
          className={summaryCardClass}
        >
          {renderCardHeader('05', 'Firma Cliente', 5)}
          {draft.customerSignature ? (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Firma acquisita</span>
                </span>
                {draft.customerSignatureSignedAt && (
                  <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {formatSignatureDateTime(draft.customerSignatureSignedAt)}
                  </p>
                )}
              </div>
              <div
                data-preserve-surface="true"
                className="flex h-12 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1"
              >
                <img
                  src={draft.customerSignature}
                  alt="Anteprima firma cliente"
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <PenTool className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>Firma cliente non ancora acquisita.</span>
            </div>
          )}
        </div>

        {/* 06 · Allegati */}
        <div
          data-testid="summary-card-6"
          data-preserve-surface="true"
          style={summaryCardStyle}
          className={summaryCardClass}
        >
          {renderCardHeader('06', 'Allegati', 6)}
          {attachments.length === 0 && !(draft.attachmentNotes || '').trim() ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>Nessun allegato o nota inserita.</span>
            </div>
          ) : (
            <div className="space-y-2">
              {attachments.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {attachments.map((att) =>
                    att.mimeType?.startsWith('image/') && att.dataUrl ? (
                      <div
                        key={att.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 pr-2 text-[11px]"
                      >
                        <img
                          src={att.dataUrl}
                          alt={att.name}
                          className="h-7 w-7 rounded object-cover"
                        />
                        <span className="max-w-[120px] truncate font-medium text-slate-700 dark:text-slate-200">
                          {att.name}
                        </span>
                      </div>
                    ) : (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
                      >
                        <FileText className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                        <span className="max-w-[140px] truncate">{att.name}</span>
                      </span>
                    )
                  )}
                </div>
              )}

              {(draft.attachmentNotes || '').trim() && (
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                    Note allegati
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-slate-800 dark:text-slate-200">
                    {draft.attachmentNotes}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Subtle live footer timestamp */}
      {draft.updatedAt && (
        <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-slate-600/80 dark:text-slate-400">
          <Clock className="h-3 w-3" aria-hidden="true" />
          <span>Ultimo aggiornamento: {formatAcceptanceDateTime(draft.updatedAt)}</span>
        </div>
      )}
    </section>
  );
}
