import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Loader2,
  LogOut,
  MonitorSmartphone,
  PlusCircle,
  Settings,
  Smartphone,
  User,
  Users,
} from 'lucide-react';
import type { ConnectedStation, Operator } from '../../shared/types';

export type SaveIndicatorState = 'idle' | 'saving' | 'saved' | 'error';

export interface TopBarBreadcrumbItem {
  label: string;
  onClick?: () => void;
}

interface TopBarProps {
  shopName: string;
  shopLogo?: string;
  breadcrumbs: TopBarBreadcrumbItem[];
  onGoDashboard: () => void;
  operator: Operator;
  onLogout: () => void;
  stations: ConnectedStation[];
  wsConnected: boolean;
  saveState: SaveIndicatorState;
  lastSavedAt?: string;
  onOpenThemeSettings: () => void;
  onOpenAcceptRepair: () => void;
  isAcceptRepairActive?: boolean;
  onOpenCustomers: () => void;
  isCustomersActive?: boolean;
}

export function TopBar({
  shopName,
  shopLogo,
  breadcrumbs,
  onGoDashboard,
  operator,
  onLogout,
  stations,
  wsConnected,
  saveState,
  lastSavedAt,
  onOpenThemeSettings,
  onOpenAcceptRepair,
  isAcceptRepairActive = false,
  onOpenCustomers,
  isCustomersActive = false,
}: TopBarProps) {
  const [stationsOpen, setStationsOpen] = useState(false);
  const stationsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!stationsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (stationsRef.current && !stationsRef.current.contains(e.target as Node)) {
        setStationsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStationsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [stationsOpen]);

  const onlineCount = Math.max(1, stations.length);

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-6 lg:px-8 transition-colors no-print">
      {/* Left: Brand Logo (Dashboard home) + Breadcrumbs */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onGoDashboard}
          title="Torna alla Dashboard"
          aria-label={`Torna alla Dashboard - ${shopName || 'RiparaDesk'}`}
          className="-ml-1.5 flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
        >
          {shopLogo ? (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-0.5">
              <img
                src={shopLogo}
                alt={`Logo ${shopName || 'Centro Assistenza'}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent)] text-white">
              <Smartphone className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
          <span className="hidden max-w-[150px] truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:inline">
            {shopName || 'RiparaDesk'}
          </span>
        </button>

        {breadcrumbs.length > 0 && (
          <nav aria-label="Percorso" className="flex min-w-0 items-center gap-1.5 text-sm">
            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <span
                  key={`${crumb.label}-${index}`}
                  className={`min-w-0 items-center gap-1.5 ${
                    isLast ? 'flex' : 'hidden md:flex'
                  }`}
                >
                  <span
                    className="text-slate-300 dark:text-slate-700"
                    aria-hidden="true"
                  >
                    /
                  </span>
                  {crumb.onClick && !isLast ? (
                    <button
                      type="button"
                      onClick={crumb.onClick}
                      className="truncate rounded px-1 py-0.5 font-medium text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      {crumb.label}
                    </button>
                  ) : (
                    <span
                      className={`truncate ${
                        isLast
                          ? 'font-semibold text-slate-900 dark:text-slate-100'
                          : 'font-medium text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {crumb.label}
                    </span>
                  )}
                </span>
              );
            })}
          </nav>
        )}
      </div>

      {/* Center: Accetta riparazione (icon + text) & Rubrica clienti (icon) centered between Dashboard text and Postazioni attive */}
      <div
        className="flex flex-1 items-center justify-center gap-2 px-2"
        data-testid="topbar-quick-icons"
        aria-label="Scorciatoie rapide"
      >
        {/* Accetta riparazione (icon + text) */}
        <button
          type="button"
          data-testid="topbar-accept-repair-btn"
          onClick={onOpenAcceptRepair}
          aria-pressed={isAcceptRepairActive}
          title="Accetta riparazione"
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
            isAcceptRepairActive
              ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm hover:bg-emerald-700'
              : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
          }`}
        >
          <PlusCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Accetta riparazione</span>
        </button>

        {/* Rubrica clienti (icon + text) */}
        <button
          type="button"
          data-testid="topbar-customers-btn"
          onClick={onOpenCustomers}
          aria-pressed={isCustomersActive}
          title="Rubrica clienti"
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
            isCustomersActive
              ? 'border-violet-600 bg-violet-600 text-white shadow-sm hover:bg-violet-700'
              : 'border-violet-200 dark:border-violet-800/70 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/60'
          }`}
        >
          <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Rubrica clienti</span>
        </button>
      </div>

      {/* Right: Postazioni attive + Login/Logout + Settings + Autosave */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        {/* Postazioni attive */}
        <div ref={stationsRef} className="relative" data-testid="topbar-active-stations">
          <button
            type="button"
            onClick={() => setStationsOpen((prev) => !prev)}
            aria-expanded={stationsOpen}
            aria-haspopup="true"
            title="Postazioni attive"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <MonitorSmartphone
              className="h-3.5 w-3.5 shrink-0 text-[var(--app-accent)]"
              aria-hidden="true"
            />
            <span className="hidden xl:inline text-slate-500 dark:text-slate-400">
              Postazioni attive
            </span>
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                wsConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
              }`}
              aria-hidden="true"
            />
            <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100">
              {wsConnected ? `${onlineCount} online` : 'Riconnessione'}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                stationsOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {stationsOpen && (
            <div
              role="region"
              aria-label="Elenco postazioni attive"
              className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Postazioni attive
                </span>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {wsConnected ? `${onlineCount} online` : 'Riconnessione'}
                </span>
              </div>
              {stations.length > 0 ? (
                <ul className="mt-2 max-h-44 space-y-1.5 overflow-y-auto text-xs">
                  {stations.map((st) => (
                    <li
                      key={st.clientId}
                      className="flex items-center justify-between gap-2 rounded-md bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5"
                    >
                      <span className="truncate font-medium text-slate-800 dark:text-slate-100">
                        {st.operatorName}
                      </span>
                      <span className="shrink-0 text-[11px] text-slate-500 dark:text-slate-400">
                        {st.role}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {operator.displayName} ({operator.role})
                </p>
              )}
            </div>
          )}
        </div>

        {/* Login / Logout (Operatore corrente + Esci) */}
        <div
          data-testid="topbar-operator-session"
          className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 pl-2.5 pr-1"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <User
              className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400"
              aria-hidden="true"
            />
            <span className="max-w-[110px] truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
              {operator.displayName}
            </span>
            <span className="hidden lg:inline text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
              · {operator.role}
            </span>
          </div>

          <span
            className="h-4 w-px bg-slate-200 dark:bg-slate-700 shrink-0"
            aria-hidden="true"
          />

          <button
            type="button"
            onClick={onLogout}
            aria-label="Esci dalla postazione"
            title="Esci dalla postazione"
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Esci</span>
          </button>
        </div>

        {/* Settings button */}
        <button
          id="topbar-theme-settings-btn"
          type="button"
          onClick={onOpenThemeSettings}
          aria-label="Impostazioni generali"
          title="Impostazioni generali"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-[var(--app-accent)] dark:hover:text-[var(--app-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Save status */}
        <div
          aria-live="polite"
          data-testid="autosave-indicator"
          className="flex items-center gap-1.5 text-xs font-medium whitespace-nowrap"
        >
          {saveState === 'saving' && (
            <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span className="hidden sm:inline">Salvataggio...</span>
            </span>
          )}
          {saveState === 'saved' && (
            <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                Salvato
                {lastSavedAt ? ` · ${lastSavedAt}` : ''}
              </span>
            </span>
          )}
          {saveState === 'error' && (
            <span className="flex items-center gap-1.5 text-red-600 dark:text-red-400">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Errore salvataggio</span>
            </span>
          )}
          {saveState === 'idle' && (
            <span className="hidden text-slate-400 dark:text-slate-500 md:inline">
              Sincronizzato
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
