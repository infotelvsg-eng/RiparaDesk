import { useEffect, useState } from 'react';
import { ArrowUpRight, BellRing, Clock, X } from 'lucide-react';
import {
  getSortedVisibleStatuses,
  type StagnantRepairEntry,
} from '../../shared/logic';
import type { StatusConfig } from '../../shared/types';
import { StatusIcon } from '../utils/icons';

interface StagnantRepairsReminderModalProps {
  open: boolean;
  entries: StagnantRepairEntry[];
  statuses: StatusConfig[];
  onAcknowledgeAll: (entries: StagnantRepairEntry[]) => void;
  onOpenRepair: (entry: StagnantRepairEntry) => void;
  onChangeStatus: (entry: StagnantRepairEntry, nextStatus: StatusConfig) => Promise<void>;
}

function formatItalianDateShort(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function StagnantRepairsReminderModal({
  open,
  entries,
  statuses,
  onAcknowledgeAll,
  onOpenRepair,
  onChangeStatus,
}: StagnantRepairsReminderModalProps) {
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onAcknowledgeAll(entries);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, entries, onAcknowledgeAll]);

  if (!open || entries.length === 0) return null;

  const visibleStatuses = getSortedVisibleStatuses(statuses);

  const handleStatusSelect = async (entry: StagnantRepairEntry, nextStatusId: string) => {
    if (!nextStatusId || nextStatusId === entry.statusId) return;
    const nextStatus = statuses.find((s) => s.id === nextStatusId);
    if (!nextStatus) return;
    setUpdatingId(entry.repairId);
    try {
      await onChangeStatus(entry, nextStatus);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stagnant-reminder-title"
      data-testid="stagnant-repairs-reminder-modal"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-amber-300/80 dark:border-amber-700/80 bg-white dark:bg-slate-900 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-amber-50/90 dark:bg-amber-950/35 px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300">
              <BellRing className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="stagnant-reminder-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Reminder stato fermo ·{' '}
                {entries.length === 1
                  ? '1 riparazione'
                  : `${entries.length} riparazioni`}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {entries.length === 1
                  ? 'Questa scheda è ferma nello stesso stato da almeno 5 giorni. Il sollecito è stato abilitato automaticamente.'
                  : 'Queste schede sono ferme nello stesso stato da almeno 5 giorni. Il sollecito è stato abilitato automaticamente.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Chiudi reminder"
            onClick={() => onAcknowledgeAll(entries)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-amber-100 dark:hover:bg-amber-900/50 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Stagnant repairs list */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          {entries.map((entry) => {
            const { repair, statusConfig, daysInStatus, stage, stageBadgeLabel, statusSinceDateKey } =
              entry;
            const customerName =
              `${repair.customerLastName || ''} ${repair.customerFirstName || ''}`.trim() || '—';
            const deviceLabel =
              [repair.brand, repair.model].filter(Boolean).join(' ').trim() ||
              repair.deviceType ||
              '—';
            const isUpdating = updatingId === repair.id;

            const stageColorClass =
              stage === 'daily'
                ? 'border-red-300 dark:border-red-800 bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                : stage === 'day_8'
                  ? 'border-orange-300 dark:border-orange-800 bg-orange-100 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300'
                  : 'border-amber-300 dark:border-amber-800 bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300';

            return (
              <div
                key={repair.id}
                data-testid={`stagnant-repair-item-${repair.id}`}
                data-stagnant-stage={stage || ''}
                data-stagnant-days={String(daysInStatus)}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/45 p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {repair.ticketNumber}
                      </span>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        {customerName}
                      </span>
                      {repair.customerPhone && (
                        <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          · {repair.customerPhone}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span className="font-medium">{deviceLabel}</span>
                      {repair.reportedIssue && (
                        <span className="truncate max-w-[300px] text-slate-500 dark:text-slate-400">
                          · {repair.reportedIssue}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold ${stageColorClass}`}
                    >
                      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{stageBadgeLabel}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                      <BellRing className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>Sollecito attivo</span>
                    </span>
                  </div>
                </div>

                {/* Status line + quick actions */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-700/70 pt-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {statusConfig && (
                      <span
                        className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          borderColor: `${statusConfig.color}40`,
                          backgroundColor: `${statusConfig.color}16`,
                          color: statusConfig.color,
                        }}
                      >
                        <StatusIcon iconName={statusConfig.icon} className="h-3 w-3" />
                        <span>{statusConfig.label}</span>
                      </span>
                    )}
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Fermo dal{' '}
                      <strong className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {formatItalianDateShort(statusSinceDateKey)}
                      </strong>{' '}
                      ({daysInStatus} {daysInStatus === 1 ? 'giorno' : 'giorni'})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label={`Cambia stato scheda ${repair.ticketNumber}`}
                      data-testid={`stagnant-status-select-${repair.id}`}
                      value={repair.statusId}
                      disabled={isUpdating}
                      onChange={(e) => {
                        void handleStatusSelect(entry, e.target.value);
                      }}
                      className="h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs font-medium text-slate-800 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20 disabled:opacity-50"
                    >
                      {visibleStatuses.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.id === repair.statusId ? `Stato: ${st.label}` : `Sposta → ${st.label}`}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      data-testid={`stagnant-open-repair-${repair.id}`}
                      disabled={isUpdating}
                      onClick={() => onOpenRepair(entry)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-semibold text-[var(--app-accent)] transition-colors hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap disabled:opacity-50"
                    >
                      <span>Apri scheda</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-5 py-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Avviso al 5° giorno (+ sollecito), ripetuto all’8° giorno e ogni giorno dal 9° fino al
            cambio stato.
          </p>
          <button
            type="button"
            data-testid="stagnant-reminder-ack-all-btn"
            onClick={() => onAcknowledgeAll(entries)}
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
          >
            Ho capito, chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
