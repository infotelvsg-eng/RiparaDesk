import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  ShieldCheck,
} from 'lucide-react';
import { formatSerialKeyInput, isValidSerialFormat } from '../../shared/license';
import type { LicenseGateStatus } from '../../shared/types';
import { api } from '../utils/api';

interface LicenseActivationScreenProps {
  shopName: string;
  licenseStatus: LicenseGateStatus;
  onActivated: (status: LicenseGateStatus) => void;
}

export function LicenseActivationScreen({
  shopName,
  licenseStatus,
  onActivated,
}: LicenseActivationScreenProps) {
  const [serialInput, setSerialInput] = useState('');
  const [stationLabel, setStationLabel] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidSerialFormat(serialInput)) {
      setError('Inserisci un codice seriale completo nel formato RSFT-XXXX-XXXX-XXXX-XXXX.');
      return;
    }
    setSubmitting(true);
    try {
      const nextStatus = await api.activateLicense(
        serialInput,
        stationLabel.trim() || undefined
      );
      if (nextStatus.valid) {
        onActivated(nextStatus);
      } else {
        setError(nextStatus.message || 'Seriale non valido o non attivo.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore attivazione seriale.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyInstallationId = async () => {
    try {
      await navigator.clipboard.writeText(licenseStatus.installationId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const statusTone =
    licenseStatus.reason === 'revoked' || licenseStatus.reason === 'expired'
      ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-red-800 dark:text-red-200'
      : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 dark:bg-slate-950 px-4 py-10 transition-colors">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-sm">
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl">
            <img
              src="/assets/aistudio/Icona_Riparazione_Smartphone_Tecnologia_71c62f10.png"
              alt={`Icona ${shopName || 'RiparaSoft'}`}
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {shopName || 'RiparaSoft'}
            </h1>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Attivazione licenza software tramite codice seriale
            </p>
          </div>
        </div>

        {/* Status Banner */}
        <div className={`mt-5 rounded-lg border px-4 py-3 text-xs leading-relaxed ${statusTone}`}>
          <div className="flex items-center gap-2 font-semibold">
            {licenseStatus.reason === 'missing' ? (
              <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {licenseStatus.reason === 'expired'
                ? 'Licenza scaduta'
                : licenseStatus.reason === 'suspended'
                  ? 'Licenza sospesa'
                  : licenseStatus.reason === 'revoked'
                    ? 'Licenza revocata'
                    : licenseStatus.reason === 'limit_reached'
                      ? 'Limite postazioni raggiunto'
                      : 'Attivazione richiesta per accedere all’app'}
            </span>
          </div>
          <p className="mt-1 opacity-90">
            {licenseStatus.message ||
              'Inserisci il codice seriale personale associato alla tua licenza per sbloccare il gestionale.'}
          </p>
        </div>

        {/* Activation Form */}
        <form onSubmit={handleActivateSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="license-serial-input"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Codice Seriale Licenza
            </label>
            <input
              id="license-serial-input"
              type="text"
              required
              autoFocus
              spellCheck={false}
              autoComplete="off"
              data-preserve-case="true"
              value={serialInput}
              onChange={(e) => setSerialInput(formatSerialKeyInput(e.target.value))}
              placeholder="RSFT-XXXX-XXXX-XXXX-XXXX"
              maxLength={24}
              className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 font-mono text-base font-semibold tracking-wider text-slate-900 dark:text-slate-100 placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
            />
          </div>

          <div>
            <label
              htmlFor="license-station-label"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Nome postazione (opzionale)
            </label>
            <input
              id="license-station-label"
              type="text"
              value={stationLabel}
              onChange={(e) => setStationLabel(e.target.value)}
              placeholder="es. Banco Accettazione Principale"
              maxLength={60}
              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3.5 py-2.5 text-sm font-medium text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Verifica seriale...' : 'Attiva Licenza e Continua'}</span>
          </button>
        </form>

        {/* Installation ID box for customer support */}
        <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-5">
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3 py-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                ID Univoco Postazione
              </div>
              <code className="block truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                {licenseStatus.installationId}
              </code>
            </div>
            <button
              type="button"
              onClick={handleCopyInstallationId}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {copiedId ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  <span>Copiato</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copia ID</span>
                </>
              )}
            </button>
          </div>
          <p className="mt-2.5 text-center text-[11px] text-slate-500 dark:text-slate-400">
            Per ottenere o rinnovare il tuo codice seriale contatta il fornitore del software.
          </p>
        </div>
      </div>
    </div>
  );
}
