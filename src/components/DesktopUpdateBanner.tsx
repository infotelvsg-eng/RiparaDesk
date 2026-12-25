import { useEffect, useState } from 'react';
import { Download, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import { getDesktopBridge, type DesktopUpdateStatus } from '../utils/desktopBridge';

export function DesktopUpdateBanner() {
  const [status, setStatus] = useState<DesktopUpdateStatus | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;

    let active = true;
    void bridge
      .getInfo()
      .then((info) => {
        if (active) setStatus(info.updateStatus);
      })
      .catch(() => {});

    const unsubscribe = bridge.onUpdateStatus((next) => {
      if (active) setStatus(next);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (!status) return null;
  const shouldShow =
    status.state === 'available' ||
    status.state === 'downloading' ||
    status.state === 'downloaded';

  if (!shouldShow) return null;
  if (
    status.state === 'available' &&
    status.availableVersion &&
    dismissedVersion === status.availableVersion
  ) {
    return null;
  }

  const handleDownload = async () => {
    const bridge = getDesktopBridge();
    if (!bridge || actionBusy) return;
    setActionBusy(true);
    try {
      await bridge.downloadUpdate();
    } finally {
      setActionBusy(false);
    }
  };

  const handleInstall = async () => {
    const bridge = getDesktopBridge();
    if (!bridge || actionBusy) return;
    setActionBusy(true);
    try {
      await bridge.installUpdate();
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div
      role="status"
      data-testid="desktop-update-banner"
      className="no-print border-b border-blue-200 dark:border-blue-900/70 bg-blue-50/95 dark:bg-blue-950/60 px-4 py-2 text-xs text-blue-950 dark:text-blue-100"
    >
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <div className="min-w-0">
            {status.state === 'available' && (
              <span className="font-semibold">
                È disponibile RiparaDesk {status.availableVersion} (attuale: {status.currentVersion}).
              </span>
            )}
            {status.state === 'downloading' && (
              <span className="font-semibold">
                Download aggiornamento {status.availableVersion ?? ''} in corso: {status.progressPercent ?? 0}%
              </span>
            )}
            {status.state === 'downloaded' && (
              <span className="font-semibold">
                Aggiornamento {status.availableVersion} pronto per l’installazione. I dati e le schede restano al sicuro.
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {status.state === 'downloading' && (
            <div className="h-2 w-28 overflow-hidden rounded-full bg-blue-200 dark:bg-blue-900">
              <div
                className="h-full bg-blue-600 dark:bg-blue-400 transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(0, status.progressPercent ?? 0))}%` }}
              />
            </div>
          )}

          {status.state === 'available' && (
            <>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleDownload()}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {actionBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Scarica aggiornamento</span>
              </button>
              <button
                type="button"
                aria-label="Ricorda più tardi"
                onClick={() => setDismissedVersion(status.availableVersion ?? 'dismissed')}
                className="rounded-md p-1 text-blue-700 hover:bg-blue-100 dark:text-blue-300 dark:hover:bg-blue-900/60"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}

          {status.state === 'downloaded' && (
            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleInstall()}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {actionBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Riavvia e installa</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
