import { History, RefreshCw } from 'lucide-react';
import { formatAcceptanceDateTime, isAllowedOperationLogType } from '../../shared/logic';
import type { OperationLogEntry } from '../../shared/types';
import { WhatsAppIcon } from './WhatsAppCommunicationModal';

interface OperationHistorySectionProps {
  entries: OperationLogEntry[];
  embeddedInSheet?: boolean;
}

export function OperationHistorySection({
  entries,
  embeddedInSheet = false,
}: OperationHistorySectionProps) {
  const filteredEntries = entries.filter((entry) => isAllowedOperationLogType(entry.type));

  const content = (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3.5">
        <div className="flex items-center gap-2.5">
          <History className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
          <h3
            id="history-heading"
            className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100"
          >
            Cronologia operazioni
          </h3>
          <span className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
            {filteredEntries.length}
          </span>
        </div>

        <span className="text-xs text-slate-500 dark:text-slate-400">
          Solo cambi stato e messaggi WhatsApp
        </span>
      </div>

      <div className="mt-4">
        {filteredEntries.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Nessun cambio stato o messaggio WhatsApp ancora registrato per questa scheda.
          </p>
        ) : (
          <div className="max-h-[420px] overflow-y-auto pr-1">
            <ol className="relative ml-4 space-y-3 border-l-2 border-slate-200 dark:border-slate-800 pl-6 py-1">
              {filteredEntries.map((entry) => {
                const isWhatsApp = entry.type === 'whatsapp';
                const badgeBg = isWhatsApp
                  ? 'bg-emerald-100 dark:bg-emerald-950/60'
                  : 'bg-blue-100 dark:bg-blue-950/60';
                const badgeText = isWhatsApp
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-blue-700 dark:text-blue-300';
                const badgeLabel = isWhatsApp ? 'WhatsApp' : 'Stato';

                return (
                  <li key={entry.id} data-operation-log-item={entry.type} className="relative">
                    <span
                      className={`absolute -left-[35px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-white dark:ring-slate-900 ${badgeBg} ${badgeText}`}
                    >
                      {isWhatsApp ? (
                        <WhatsAppIcon className="h-3 w-3" />
                      ) : (
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      )}
                    </span>

                    <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${badgeBg} ${badgeText}`}
                          >
                            {badgeLabel}
                          </span>
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {entry.title}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          {formatAcceptanceDateTime(entry.timestamp)} · {entry.operatorName}
                        </span>
                      </div>
                      {entry.details && (
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 break-words">
                          {entry.details}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </>
  );

  if (embeddedInSheet) {
    return (
      <section
        data-testid="operation-history-section"
        aria-labelledby="history-heading"
        className="flex flex-col"
      >
        {content}
      </section>
    );
  }

  return (
    <section
      data-testid="operation-history-section"
      aria-labelledby="history-heading"
      className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6"
    >
      {content}
    </section>
  );
}
