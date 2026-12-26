import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  PauseCircle,
  PlayCircle,
  Shield,
  X,
} from 'lucide-react';
import type { LicenseGateStatus } from '../../shared/types';
import { api } from '../utils/api';
import { LicenseManagementPanel } from './LicenseManagementPanel';

interface HiddenLicenseConsoleModalProps {
  shopName: string;
  licenseStatus: LicenseGateStatus | null;
  onLicenseStatusChanged: (status: LicenseGateStatus) => void;
}

/**
 * Hidden embedded license management console accessible ONLY via Ctrl+Shift+Alt+L
 * and authenticated strictly with the programmer's superuser credentials.
 * Renders nothing in the DOM when closed and exposes zero UI affordances to buyers.
 */
export function HiddenLicenseConsoleModal({
  shopName,
  licenseStatus,
  onLicenseStatusChanged,
}: HiddenLicenseConsoleModalProps) {
  const [open, setOpen] = useState(false);
  const [liveStatus, setLiveStatus] = useState<LicenseGateStatus | null>(licenseStatus);

  // Superuser session token held strictly in React memory (never persisted to browser storage)
  const [superuserToken, setSuperuserToken] = useState<string | null>(null);
  const [superuserUsername, setSuperuserUsername] = useState('');
  const [envLocked, setEnvLocked] = useState(false);

  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Optional password rotation panel inside authenticated console
  const [showPasswordPanel, setShowPasswordPanel] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [newPwdConfirm, setNewPwdConfirm] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [pwdSuccess, setPwdSuccess] = useState('');
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState('');

  useEffect(() => {
    setLiveStatus(licenseStatus);
  }, [licenseStatus]);

  const closeAndClearSession = useCallback(() => {
    setOpen(false);
    setSuperuserToken(null);
    setSuperuserUsername('');
    setEnvLocked(false);
    setUsernameInput('');
    setPasswordInput('');
    setConfirmPasswordInput('');
    setAuthError('');
    setShowPasswordPanel(false);
    setCurrentPwd('');
    setNewPwd('');
    setNewPwdConfirm('');
    setPwdError('');
    setPwdSuccess('');
  }, []);

  // Global hidden hotkey: Ctrl + Shift + Alt + L
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const key = typeof e.key === 'string' ? e.key.toLowerCase() : '';
      const isLKey = e.code === 'KeyL' || key === 'l';
      if (e.ctrlKey && e.shiftKey && e.altKey && !e.metaKey && isLKey) {
        e.preventDefault();
        e.stopPropagation();
        setOpen((prev) => {
          if (prev) {
            return true;
          }
          api
            .getLicenseStatus()
            .then((st) => setLiveStatus(st))
            .catch(() => {
              // keep current status snapshot
            });
          return true;
        });
        return;
      }
      if (e.key === 'Escape' && open) {
        e.preventDefault();
        closeAndClearSession();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, closeAndClearSession]);

  if (!open) {
    return null;
  }

  const isSetupMode = liveStatus ? !liveStatus.superuserConfigured : false;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (isSetupMode) {
      if (passwordInput.length < 8) {
        setAuthError('La password deve contenere almeno 8 caratteri.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError('Le password inserite non coincidono.');
        return;
      }
    }
    setAuthBusy(true);
    try {
      const res = await api.superuserLicenseAuth({
        username: usernameInput.trim(),
        password: passwordInput,
        ...(isSetupMode ? { setup: true } : {}),
      });
      setSuperuserToken(res.token);
      setSuperuserUsername(res.username);
      setEnvLocked(res.envLocked);
      setPasswordInput('');
      setConfirmPasswordInput('');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Credenziali non valide.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!superuserToken) return;
    setPwdError('');
    setPwdSuccess('');
    if (newPwd.length < 8) {
      setPwdError('La nuova password deve contenere almeno 8 caratteri.');
      return;
    }
    if (newPwd !== newPwdConfirm) {
      setPwdError('La conferma password non coincide.');
      return;
    }
    setPwdBusy(true);
    try {
      await api.changeSuperuserLicensePassword(
        { currentPassword: currentPwd, newPassword: newPwd },
        superuserToken
      );
      setCurrentPwd('');
      setNewPwd('');
      setNewPwdConfirm('');
      setPwdSuccess('Password superuser aggiornata con successo.');
      setTimeout(() => {
        setPwdSuccess('');
        setShowPasswordPanel(false);
      }, 2200);
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'Errore aggiornamento password.');
    } finally {
      setPwdBusy(false);
    }
  };

  const handleToggleGate = async () => {
    if (!superuserToken || gateBusy) return;
    setGateBusy(true);
    setGateError('');
    try {
      const nextSuspended = !Boolean(liveStatus?.gateSuspended);
      const nextStatus = await api.setLicenseGateSuspended(nextSuspended, superuserToken);
      setLiveStatus(nextStatus);
      onLicenseStatusChanged(nextStatus);
    } catch (err) {
      setGateError(
        err instanceof Error ? err.message : 'Errore aggiornamento blocco seriale.'
      );
    } finally {
      setGateBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/75 p-3 sm:p-6 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Console Gestione Licenze Programmatore"
    >
      <div
        className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shadow-2xl ${
          superuserToken ? 'max-w-5xl' : 'max-w-md'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 dark:bg-slate-800 text-white">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Console Gestione Licenze
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {superuserToken
                  ? `Sessione programmatore attiva (${superuserUsername})`
                  : 'Area riservata esclusivamente al programmatore'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {superuserToken && !envLocked && (
              <button
                type="button"
                onClick={() => {
                  setShowPasswordPanel((v) => !v);
                  setPwdError('');
                  setPwdSuccess('');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Cambia password</span>
              </button>
            )}
            {superuserToken && (
              <button
                type="button"
                onClick={() => {
                  setSuperuserToken(null);
                  setSuperuserUsername('');
                  setShowPasswordPanel(false);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Esci</span>
              </button>
            )}
            <button
              type="button"
              onClick={closeAndClearSession}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label="Chiudi console licenze"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5">
          {!superuserToken ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {isSetupMode && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                  Prima configurazione su questa installazione: imposta la password dell’account programmatore per bloccare e attivare la console licenze.
                </div>
              )}

              <div>
                <label
                  htmlFor="license-su-username"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Nome utente
                </label>
                <input
                  id="license-su-username"
                  type="text"
                  required
                  autoFocus
                  autoComplete="off"
                  data-preserve-case="true"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="Inserisci nome utente"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
                />
              </div>

              <div>
                <label
                  htmlFor="license-su-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  {isSetupMode ? 'Nuova Password (minimo 8 caratteri)' : 'Password'}
                </label>
                <input
                  id="license-su-password"
                  type="password"
                  required
                  autoComplete="off"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Inserisci password"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
                />
              </div>

              {isSetupMode && (
                <div>
                  <label
                    htmlFor="license-su-password-confirm"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Conferma Password
                  </label>
                  <input
                    id="license-su-password-confirm"
                    type="password"
                    required
                    autoComplete="off"
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    placeholder="Ripeti password"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
                  />
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 dark:bg-[var(--app-accent)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>
                  {authBusy
                    ? 'Verifica in corso...'
                    : isSetupMode
                      ? 'Salva Credenziali e Apri Console'
                      : 'Accedi alla Console Licenze'}
                </span>
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              {showPasswordPanel && !envLocked && (
                <form
                  onSubmit={handleChangePassword}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Aggiorna password superuser
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowPasswordPanel(false)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <input
                      type="password"
                      required
                      value={currentPwd}
                      onChange={(e) => setCurrentPwd(e.target.value)}
                      placeholder="Password attuale"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPwd}
                      onChange={(e) => setNewPwd(e.target.value)}
                      placeholder="Nuova password (min. 8 car.)"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPwdConfirm}
                      onChange={(e) => setNewPwdConfirm(e.target.value)}
                      placeholder="Conferma nuova password"
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  {pwdError && (
                    <div className="text-xs font-medium text-red-600 dark:text-red-400">
                      {pwdError}
                    </div>
                  )}
                  {pwdSuccess && (
                    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{pwdSuccess}</span>
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={pwdBusy}
                      className="rounded-lg bg-[var(--app-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
                    >
                      {pwdBusy ? 'Aggiornamento...' : 'Salva nuova password'}
                    </button>
                  </div>
                </form>
              )}

              {/* Startup serial gate toggle (programmer superuser only) */}
              <div
                className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                  liveStatus?.gateSuspended
                    ? 'border-amber-300 dark:border-amber-700/70 bg-amber-50/90 dark:bg-amber-950/35'
                    : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/25'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                    <span>Richiesta seriale all’avvio:</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                        liveStatus?.gateSuspended
                          ? 'bg-amber-200/80 dark:bg-amber-900/70 text-amber-950 dark:text-amber-200'
                          : 'bg-emerald-200/80 dark:bg-emerald-900/70 text-emerald-950 dark:text-emerald-200'
                      }`}
                    >
                      {liveStatus?.gateSuspended ? 'Sospesa (Progettazione)' : 'Attiva'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {liveStatus?.gateSuspended
                      ? 'L’accesso all’app è momentaneamente libero senza seriale. Riattiva il blocco prima della distribuzione.'
                      : 'L’app richiede un codice seriale valido prima di consentire l’accesso agli utenti.'}
                  </p>
                  {gateError && (
                    <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
                      {gateError}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={gateBusy}
                  onClick={handleToggleGate}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    liveStatus?.gateSuspended
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'border border-amber-400 dark:border-amber-600 bg-amber-100 dark:bg-amber-900/50 text-amber-950 dark:text-amber-100 hover:bg-amber-200 dark:hover:bg-amber-900/80'
                  }`}
                >
                  {liveStatus?.gateSuspended ? (
                    <>
                      <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{gateBusy ? 'Aggiornamento...' : 'Riattiva blocco seriale'}</span>
                    </>
                  ) : (
                    <>
                      <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{gateBusy ? 'Aggiornamento...' : 'Sospendi blocco seriale'}</span>
                    </>
                  )}
                </button>
              </div>

              <LicenseManagementPanel
                isAdmin
                shopName={shopName}
                vendorToken={superuserToken}
                initialStatus={liveStatus}
                onLicenseStatusChanged={(nextStatus) => {
                  setLiveStatus(nextStatus);
                  onLicenseStatusChanged(nextStatus);
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
