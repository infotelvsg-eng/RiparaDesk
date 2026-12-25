import { Menu, Moon, Sun } from 'lucide-react';
import type { AppThemeMode } from '../../shared/types';

export type SaveIndicatorState = 'idle' | 'saving' | 'saved' | 'error';

interface TopBarProps {
  shopName: string;
  shopLogo?: string;
  onGoDashboard: () => void;
  onOpenMobileSidebar: () => void;
  themeMode: AppThemeMode;
  onToggleQuickTheme: () => void;
}

export function TopBar({
  shopName,
  shopLogo,
  onGoDashboard,
  onOpenMobileSidebar,
  themeMode,
  onToggleQuickTheme,
}: TopBarProps) {
  const isDark = themeMode === 'scuro';

  return (
    <header
      data-app-header="true"
      className="sticky top-0 z-30 flex h-[52px] w-full items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 transition-colors lg:hidden no-print"
    >
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          data-testid="topbar-mobile-menu-btn"
          onClick={onOpenMobileSidebar}
          aria-label="Apri menu laterale"
          title="Apri menu laterale"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onGoDashboard}
          title={`Torna alla Panoramica - ${shopName || 'RiparaSoft'}`}
          aria-label={`Torna alla Panoramica - ${shopName || 'RiparaSoft'}`}
          className="flex min-w-0 items-center gap-2 rounded-lg p-1 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
        >
          {shopLogo ? (
            <div
              data-preserve-surface="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 dark:border-slate-700 bg-white p-0.5"
            >
              <img
                src={shopLogo}
                alt={`Logo ${shopName || 'RiparaSoft'}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div
              data-preserve-surface="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-md"
            >
              <img
                src="/assets/aistudio/Icona_Riparazione_Smartphone_Tecnologia_71c62f10.png"
                alt={`Icona ${shopName || 'RiparaSoft'}`}
                className="h-full w-full object-contain"
              />
            </div>
          )}
          <span className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {shopName || 'RiparaSoft'}
          </span>
        </button>
      </div>

      <button
        type="button"
        data-testid="mobile-header-theme-toggle"
        onClick={onToggleQuickTheme}
        aria-pressed={isDark}
        aria-label={isDark ? 'Passa al tema chiaro' : 'Passa al tema scuro'}
        title={isDark ? 'Passa al tema chiaro' : 'Passa al tema scuro'}
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
          isDark
            ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
            : 'border-slate-200 bg-slate-100/90 text-indigo-600 hover:border-slate-300 hover:bg-slate-200/80'
        }`}
      >
        {isDark ? (
          <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
      </button>
    </header>
  );
}
