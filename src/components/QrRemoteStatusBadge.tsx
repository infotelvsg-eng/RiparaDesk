import { Globe, Wifi } from 'lucide-react';
import type { QrRemoteMode } from '../utils/qrSessionUrl';

interface QrRemoteStatusBadgeProps {
  remoteMode: QrRemoteMode | null;
  remoteNotice?: string;
  testId?: string;
  compact?: boolean;
}

export function QrRemoteStatusBadge({
  remoteMode,
  remoteNotice,
  testId,
  compact = false,
}: QrRemoteStatusBadgeProps) {
  if (!remoteMode) return null;

  const isRemoteActive = remoteMode === 'tunnel' || remoteMode === 'public_origin';

  if (isRemoteActive) {
    return (
      <div
        data-testid={testId}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 ${
          compact ? '' : 'mx-auto mt-2'
        }`}
      >
        <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Link remoto attivo · Funziona anche fuori dalla rete Wi-Fi (4G/5G)</span>
      </div>
    );
  }

  return (
    <div
      data-testid={testId}
      className={`rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-left text-[11px] text-amber-900 dark:text-amber-200 ${
        compact ? '' : 'mx-auto mt-2 max-w-md'
      }`}
    >
      <div className="flex items-center gap-1.5 font-semibold">
        <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Solo rete Wi-Fi locale (link remoto non raggiungibile)</span>
      </div>
      {remoteNotice && <p className="mt-0.5 text-[11px] opacity-90">{remoteNotice}</p>}
    </div>
  );
}
