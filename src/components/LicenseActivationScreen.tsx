import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { formatSerialKeyInput, isValidSerialFormat } from '../../shared/license';
import type { LicenseGateStatus } from '../../shared/types';
import { api } from '../utils/api';
import { LicenseManagementPanel } from './LicenseManagementPanel';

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

  // Vendor / Admin serial management modal state (token kept strictly in React memory)
  const [vendorModalOpen, setVendorModalOpen] = useState(false);
  const [vendorToken, setVendorToken] = useState<string | null>(null);
  const [vendorDisplayName, setVendorDisplayName] = useState('');
  const [vendorAuthTab, setVendorAuthTab] = useState<'master' | 'admin' | 'setup'>(() => {
    if (licenseStatus.vendorPasscodeConfigured) return 'master';
    if (!licenseStatus.hasOperators) return 'setup';
    return 'admin';
  });

  const [masterPasscode, setMasterPasscode] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [setupDisplayName, setSetupDisplayName] = useState('');
  const [vendorAuthError, setVendorAuthError] = useState('');
  const [vendorAuthBusy, setVendorAuthBusy] = useState(false);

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

  const handleVendorAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVendorAuthError('');
    setVendorAuthBusy(true);
    try {
      let res: { token: string; displayName: string; mode: 'master' | 'admin' };
      if (vendorAuthTab === 'master') {
        res = await api.vendorLicenseAuth({ masterPasscode });
      } else if (vendorAuthTab === 'setup') {
        res = await api.vendorLicenseAuth({
          setupAdmin: {
            displayName: setupDisplayName.trim(),
            username: adminUsername.trim(),
            password: adminPassword,
          },
        });
      } else {
        res = await api.vendorLicenseAuth({
          username: adminUsername.trim(),
          password: adminPassword,
        });
      }
      setVendorToken(res.token);
      setVendorDisplayName(res.displayName);
      setMasterPasscode('');
      setAdminPassword('');
    } catch (err) {
      setVendorAuthError(
        err instanceof Error ? err.message : 'Credenziali gestore licenze non valide.'
      );
    } finally {
      setVendorAuthBusy(false);
    }
  };

  const closeVendorModal = () => {
    setVendorModalOpen(false);
    setVendorToken(null);
    setVendorDisplayName('');
    setVendorAuthError('');
    setMasterPasscode('');
    setAdminPassword('');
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

        {/* Installation ID & Vendor Console link */}
        <div className="mt-6 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-5">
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

          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Sei il titolare o il venditore del software?</span>
            <button
              type="button"
              onClick={() => setVendorModalOpen(true)}
              className="inline-flex items-center gap-1 font-semibold text-[var(--app-accent)] hover:underline"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Area Venditore / Gestione Seriali</span>
            </button>
          </div>
        </div>
      </div>

      {/* Vendor / Admin Serial Management Modal */}
      {vendorModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-6 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Area Venditore e Gestione Seriali"
        >
          <div
            className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shadow-2xl ${
              vendorToken ? 'max-w-5xl' : 'max-w-md'
            }`}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--app-accent-soft)] text-[var(--app-accent)]">
                  <KeyRound className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Area Venditore — Gestione Licenze e Seriali
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {vendorToken
                      ? `Autenticato come ${vendorDisplayName}`
                      : 'Accedi per generare, associare o attivare seriali clienti'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {vendorToken && (
                  <button
                    type="button"
                    onClick={() => {
                      setVendorToken(null);
                      setVendorDisplayName('');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Esci</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeVendorModal}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Chiudi finestra"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="overflow-y-auto p-5">
              {!vendorToken ? (
                <div className="space-y-4">
                  {/* Auth mode switcher */}
                  {(licenseStatus.vendorPasscodeConfigured || !licenseStatus.hasOperators) && (
                    <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-1 text-xs">
                      {licenseStatus.vendorPasscodeConfigured && (
                        <button
                          type="button"
                          onClick={() => {
                            setVendorAuthTab('master');
                            setVendorAuthError('');
                          }}
                          className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                            vendorAuthTab === 'master'
                              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          Codice Master
                        </button>
                      )}
                      {!licenseStatus.hasOperators && !licenseStatus.vendorPasscodeConfigured && (
                        <button
                          type="button"
                          onClick={() => {
                            setVendorAuthTab('setup');
                            setVendorAuthError('');
                          }}
                          className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                            vendorAuthTab === 'setup'
                              ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          Primo Amministratore
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setVendorAuthTab('admin');
                          setVendorAuthError('');
                        }}
                        className={`rounded-md px-3 py-1.5 font-semibold transition-colors ${
                          vendorAuthTab === 'admin'
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        Login Admin
                      </button>
                    </div>
                  )}

                  {vendorAuthTab === 'setup' && (
                    <div className="rounded-lg border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-3.5 py-2.5 text-xs text-[var(--app-accent-soft-text)]">
                      Prima installazione: crea l’account Amministratore per accedere subito alla console di generazione seriali e attivare questa copia.
                    </div>
                  )}

                  <form onSubmit={handleVendorAuthSubmit} className="space-y-3.5">
                    {vendorAuthTab === 'master' ? (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Master Passcode Venditore
                        </label>
                        <input
                          type="password"
                          required
                          autoFocus
                          value={masterPasscode}
                          onChange={(e) => setMasterPasscode(e.target.value)}
                          placeholder="Inserisci LICENSE_MASTER_PASSCODE"
                          className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                        />
                      </div>
                    ) : (
                      <>
                        {vendorAuthTab === 'setup' && (
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                              Nome e Cognome Amministratore
                            </label>
                            <input
                              type="text"
                              required
                              autoFocus
                              value={setupDisplayName}
                              onChange={(e) => setSetupDisplayName(e.target.value)}
                              placeholder="es. Titolare Negozio"
                              className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                            />
                          </div>
                        )}
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Username Amministratore
                          </label>
                          <input
                            type="text"
                            required
                            autoFocus={vendorAuthTab === 'admin'}
                            data-preserve-case="true"
                            value={adminUsername}
                            onChange={(e) => setAdminUsername(e.target.value)}
                            placeholder="es. admin"
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Password Amministratore
                          </label>
                          <input
                            type="password"
                            required
                            minLength={vendorAuthTab === 'setup' ? 6 : 1}
                            value={adminPassword}
                            onChange={(e) => setAdminPassword(e.target.value)}
                            placeholder={
                              vendorAuthTab === 'setup'
                                ? 'Minimo 6 caratteri'
                                : 'Inserisci password'
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                          />
                        </div>
                      </>
                    )}

                    {vendorAuthError && (
                      <div
                        role="alert"
                        className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
                      >
                        {vendorAuthError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={vendorAuthBusy}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
                    >
                      {vendorAuthTab === 'setup' ? (
                        <UserCheck className="h-4 w-4" />
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                      <span>
                        {vendorAuthBusy
                          ? 'Verifica...'
                          : vendorAuthTab === 'setup'
                            ? 'Crea Amministratore e Apri Console'
                            : 'Accedi alla Gestione Seriali'}
                      </span>
                    </button>
                  </form>
                </div>
              ) : (
                <LicenseManagementPanel
                  isAdmin
                  shopName={shopName}
                  vendorToken={vendorToken}
                  initialStatus={licenseStatus}
                  onLicenseStatusChanged={(nextStatus) => {
                    if (nextStatus.valid) {
                      onActivated(nextStatus);
                    }
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
