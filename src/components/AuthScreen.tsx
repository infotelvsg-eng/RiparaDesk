import { useEffect, useState } from 'react';
import { Lock, ShieldCheck, UserCheck } from 'lucide-react';
import type { Operator } from '../../shared/types';
import { api } from '../utils/api';

interface AuthScreenProps {
  needsSetup: boolean;
  shopName: string;
  sessionNotice?: string;
  onAuthenticated: (operator: Operator, token: string) => Promise<void> | void;
}

export function AuthScreen({ needsSetup, shopName, sessionNotice, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'setup' | 'login'>(needsSetup ? 'setup' : 'login');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(needsSetup ? 'setup' : 'login');
  }, [needsSetup]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'setup') {
        const res = await api.setupAdmin({ username, displayName, password });
        await onAuthenticated(res.operator, res.token);
      } else {
        const res = await api.login({ username, password });
        await onAuthenticated(res.operator, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore di autenticazione');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 dark:bg-slate-950 px-4 py-12 transition-colors">
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
        <div className="flex items-center gap-3 border-b border-slate-100 dark:border-slate-800 pb-6">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl">
            <img
              src="/assets/aistudio/Icona_Riparazione_Smartphone_Tecnologia_71c62f10.png"
              alt={`Icona ${shopName || 'RiparaSoft'}`}
              className="h-full w-full object-contain"
            />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {shopName || 'RiparaSoft'}
            </h1>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {mode === 'setup'
                ? 'Configurazione iniziale amministratore postazione'
                : 'Accesso operatori laboratorio e accettazione'}
            </p>
          </div>
        </div>

        {mode === 'setup' && (
          <div className="mt-5 rounded-lg border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--app-accent-soft-text)]">
            <div className="flex items-center gap-2 font-semibold">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Primo avvio del gestionale</span>
            </div>
            <p className="mt-1 opacity-90">
              Crea le credenziali dell’amministratore principale per proteggere l’accesso alle schede e al database locale sul NAS.
            </p>
          </div>
        )}

        {sessionNotice && mode === 'login' && (
          <div
            role="status"
            data-testid="auth-session-notice"
            className="mt-5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-4 py-3 text-xs font-medium text-amber-800 dark:text-amber-200"
          >
            {sessionNotice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === 'setup' && (
            <div>
              <label
                htmlFor="auth-display-name"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Nome e Cognome Operatore
              </label>
              <input
                id="auth-display-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="es. Antonio Mancini"
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-username"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Username Operatore
            </label>
            <input
              id="auth-username"
              type="text"
              required
              autoComplete="username"
              data-preserve-case="true"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={mode === 'setup' ? 'es. admin' : 'Inserisci username'}
              className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={mode === 'setup' ? 6 : 1}
              autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'setup' ? 'Minimo 6 caratteri' : 'Inserisci password'}
              className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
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
            {mode === 'setup' ? (
              <>
                <UserCheck className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Configurazione...' : 'Attiva Amministratore e Accedi'}</span>
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Accesso in corso...' : 'Accedi alla Postazione'}</span>
              </>
            )}
          </button>
        </form>

        {needsSetup && mode === 'login' && (
          <button
            type="button"
            onClick={() => setMode('setup')}
            className="mt-4 w-full text-center text-xs font-medium text-[var(--app-accent)] hover:underline"
          >
            Torna alla configurazione iniziale amministratore
          </button>
        )}
      </div>
    </div>
  );
}
