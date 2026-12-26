import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crown,
  FileSpreadsheet,
  Loader2,
  LogOut,
  MonitorSmartphone,
  Moon,
  PackageOpen,
  Repeat,
  Settings,
  Sun,
  User,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  computeEffectiveLicenseStatus,
  getLicenseDaysRemaining,
  getLicensePlanLabel,
  LICENSE_STATUS_META,
  maskSerialKey,
} from '../../shared/license';
import type {
  ActiveLicenseSummary,
  AppThemeMode,
  ConnectedStation,
  Operator,
} from '../../shared/types';
import type { DashboardTargetSection } from './DashboardView';
import type { SaveIndicatorState } from './TopBar';

export type SidebarNavItemId = 'dashboard' | DashboardTargetSection;

interface AppSidebarProps {
  shopName: string;
  shopLogo?: string;
  activeItem: SidebarNavItemId;
  counts: {
    activeRepairs: number;
    sparesToOrder: number;
    accessoriesToOrder: number;
    totalOrdersToPlace: number;
    ordersToOrder: number;
    ordersOrdered: number;
    ordersArrived: number;
    upcomingAppointments: number;
    pendingReminders: number;
    usedPurchases: number;
  };
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectItem: (item: SidebarNavItemId) => void;
  themeMode: AppThemeMode;
  onToggleQuickTheme: () => void;
  operator: Operator;
  activeLicense?: ActiveLicenseSummary | null;
  licenseGateSuspended?: boolean;
  onLogout: () => void;
  stations: ConnectedStation[];
  wsConnected: boolean;
  saveState: SaveIndicatorState;
  lastSavedAt?: string;
  onOpenThemeSettings: () => void;
  onOpenCustomers: () => void;
  isCustomersActive?: boolean;
}

interface NavItemConfig {
  id: DashboardTargetSection;
  testId: string;
  label: string;
  icon: typeof Wrench;
  count?: number;
  alertHighlight?: boolean;
  activeClass: string;
  activeIconClass: string;
  activeCountClass: string;
  inactiveIconClass: string;
}

export function AppSidebar({
  shopName,
  shopLogo,
  activeItem,
  counts,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onSelectItem,
  themeMode,
  onToggleQuickTheme,
  operator,
  activeLicense,
  licenseGateSuspended = false,
  onLogout,
  stations,
  wsConnected,
  saveState,
  lastSavedAt,
  onOpenThemeSettings,
  onOpenCustomers,
  isCustomersActive = false,
}: AppSidebarProps) {
  const [stationsOpen, setStationsOpen] = useState(false);
  const [licenseOpen, setLicenseOpen] = useState(false);

  useEffect(() => {
    if (!stationsOpen && !licenseOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        e.target instanceof Element &&
        (e.target.closest('[data-testid="topbar-active-stations"]') ||
          e.target.closest('[data-testid="sidebar-active-license"]'))
      ) {
        return;
      }
      setStationsOpen(false);
      setLicenseOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStationsOpen(false);
        setLicenseOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [stationsOpen, licenseOpen]);

  const isDark = themeMode === 'scuro';
  const onlineCount = Math.max(1, stations.length);

  const licenseInfo = activeLicense
    ? (() => {
        const planLabel = getLicensePlanLabel(activeLicense.plan);
        const maskedSerial = maskSerialKey(activeLicense.serialKey);
        const effStatus = computeEffectiveLicenseStatus(activeLicense);
        const statusMeta = LICENSE_STATUS_META[effStatus];
        const daysRemaining = getLicenseDaysRemaining(activeLicense.expiresAt);
        const formatIsoDate = (iso?: string) => {
          const raw = (iso || '').slice(0, 10);
          return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw.split('-').reverse().join('/') : '';
        };
        const expiryFormatted = formatIsoDate(activeLicense.expiresAt);
        const activatedFormatted = formatIsoDate(activeLicense.activatedAt);
        const holderLabel = activeLicense.customerCompany?.trim()
          ? `${activeLicense.customerName} · ${activeLicense.customerCompany.trim()}`
          : activeLicense.customerName;
        const expiryCompact = expiryFormatted
          ? daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 30
            ? `Scad. ${expiryFormatted} (${daysRemaining}g)`
            : `Scad. ${expiryFormatted}`
          : 'A vita';
        const tooltip = [
          `Licenza ${planLabel} (${statusMeta.label})`,
          `Intestatario: ${holderLabel}`,
          `Seriale: ${maskedSerial}`,
          expiryFormatted
            ? `Scadenza: ${expiryFormatted}${
                daysRemaining !== null && daysRemaining >= 0 ? ` (${daysRemaining} giorni)` : ''
              }`
            : 'Durata: Licenza a vita',
          `Postazioni: ${activeLicense.activeInstallations}/${activeLicense.maxActivations}`,
        ].join(' · ');

        return {
          planLabel,
          maskedSerial,
          statusMeta,
          daysRemaining,
          expiryFormatted,
          activatedFormatted,
          holderLabel,
          expiryCompact,
          tooltip,
        };
      })()
    : null;

  const navItems: NavItemConfig[] = [
    {
      id: 'riparazioni',
      testId: 'dashboard-card-riparazioni',
      label: 'Riparazioni',
      icon: Wrench,
      count: counts.activeRepairs,
      activeClass:
        'bg-blue-600 text-white shadow-md shadow-blue-600/35 ring-1 ring-blue-300/50',
      activeIconClass: 'bg-white/20 text-white',
      activeCountClass: 'bg-white/20 text-white',
      inactiveIconClass: 'text-blue-600 dark:text-blue-400',
    },
    {
      id: 'preventivi',
      testId: 'dashboard-card-preventivi',
      label: 'Preventivi',
      icon: FileSpreadsheet,
      count: counts.sparesToOrder,
      alertHighlight: counts.sparesToOrder > 0,
      activeClass:
        'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/35 ring-1 ring-amber-200/70',
      activeIconClass: 'bg-slate-950/15 text-slate-950',
      activeCountClass: 'bg-slate-950/15 text-slate-950',
      inactiveIconClass: 'text-amber-600 dark:text-amber-400',
    },
    {
      id: 'ordini',
      testId: 'dashboard-card-ordini',
      label: 'Ordini',
      icon: PackageOpen,
      count: counts.ordersToOrder,
      alertHighlight: counts.ordersToOrder > 0,
      activeClass:
        'bg-violet-600 text-white shadow-md shadow-violet-600/35 ring-1 ring-violet-300/50',
      activeIconClass: 'bg-white/20 text-white',
      activeCountClass: 'bg-white/20 text-white',
      inactiveIconClass: 'text-violet-600 dark:text-violet-400',
    },
    {
      id: 'appuntamenti',
      testId: 'dashboard-card-appuntamenti',
      label: 'Appuntamenti',
      icon: CalendarDays,
      count: counts.upcomingAppointments,
      activeClass:
        'bg-emerald-600 text-white shadow-md shadow-emerald-600/35 ring-1 ring-emerald-300/50',
      activeIconClass: 'bg-white/20 text-white',
      activeCountClass: 'bg-white/20 text-white',
      inactiveIconClass: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      id: 'promemoria',
      testId: 'dashboard-card-promemoria',
      label: 'Promemoria',
      icon: BellRing,
      count: counts.pendingReminders,
      alertHighlight: counts.pendingReminders > 0,
      activeClass:
        'bg-cyan-600 text-white shadow-md shadow-cyan-600/35 ring-1 ring-cyan-300/50',
      activeIconClass: 'bg-white/20 text-white',
      activeCountClass: 'bg-white/20 text-white',
      inactiveIconClass: 'text-cyan-600 dark:text-cyan-400',
    },
    {
      id: 'usato',
      testId: 'sidebar-card-usato',
      label: 'Usato',
      icon: Repeat,
      count: counts.usedPurchases,
      activeClass:
        'bg-teal-600 text-white shadow-md shadow-teal-600/35 ring-1 ring-teal-300/50',
      activeIconClass: 'bg-white/20 text-white',
      activeCountClass: 'bg-white/20 text-white',
      inactiveIconClass: 'text-teal-600 dark:text-teal-400',
    },
  ];

  const handleSelect = (id: SidebarNavItemId) => {
    onSelectItem(id);
    onCloseMobile();
  };

  const renderSidebarInner = (isDrawer: boolean) => {
    const isCollapsed = !isDrawer && collapsed;
    const isDashboardActive = activeItem === 'dashboard';

    return (
      <div
        data-testid="app-sidebar-surface"
        className="flex h-full flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 transition-colors"
      >
        {/* Top Brand Row: RiparaSoft + Quick Light/Dark icon directly next to the brand text */}
        <div
          className={`shrink-0 border-b border-slate-200 dark:border-slate-800 px-2 ${
            isCollapsed
              ? 'flex flex-col items-center gap-1.5 py-2'
              : 'flex h-[52px] items-center justify-between gap-1.5'
          }`}
        >
          <button
            type="button"
            data-testid="sidebar-brand-home"
            data-active={isDashboardActive ? 'true' : 'false'}
            aria-current={isDashboardActive ? 'page' : undefined}
            onClick={() => handleSelect('dashboard')}
            title={`Panoramica - ${shopName || 'RiparaSoft'}`}
            aria-label={`Torna alla Panoramica - ${shopName || 'RiparaSoft'}`}
            className={`flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
              isCollapsed ? 'justify-center' : 'flex-1'
            } ${
              isDashboardActive
                ? 'bg-[var(--app-accent)] text-white shadow-sm ring-1 ring-white/20'
                : 'text-slate-900 dark:text-slate-100 hover:bg-slate-900/5 dark:hover:bg-white/8'
            }`}
          >
            {shopLogo ? (
              <div
                data-preserve-surface="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-0.5"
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
                className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-lg"
              >
                <img
                  src="/assets/aistudio/Icona_Riparazione_Smartphone_Tecnologia_71c62f10.png"
                  alt={`Icona ${shopName || 'RiparaSoft'}`}
                  className="h-full w-full object-contain"
                />
              </div>
            )}
            {!isCollapsed && (
              <span
                className={`truncate text-sm font-bold tracking-tight ${
                  isDashboardActive ? 'text-white' : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {shopName || 'RiparaSoft'}
              </span>
            )}
          </button>

          {/* Icon-only Quick Light / Dark theme switch — directly next to RiparaSoft */}
          <button
            type="button"
            data-testid="topbar-quick-theme-toggle"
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

          {isDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Chiudi menu laterale"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-900/5 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Navigation list */}
        <nav
          aria-label="Menu principale gestionale"
          data-testid="app-sidebar-nav"
          className="flex-1 space-y-1 overflow-y-auto px-2 py-2.5"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeItem === item.id;
            const isOrdersItem = item.id === 'ordini';

            return (
              <button
                key={item.id}
                type="button"
                data-testid={item.testId}
                data-sidebar-item={item.id}
                data-active={isActive ? 'true' : 'false'}
                aria-current={isActive ? 'page' : undefined}
                title={
                  isCollapsed
                    ? isOrdersItem
                      ? `Ordini · Da ordinare: ${counts.ordersToOrder} · Ordinati: ${counts.ordersOrdered} · Arrivati: ${counts.ordersArrived}`
                      : `${item.label}${typeof item.count === 'number' ? ` (${item.count})` : ''}`
                    : undefined
                }
                onClick={() => handleSelect(item.id)}
                className={`group relative flex h-11 w-full items-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                  isCollapsed
                    ? 'justify-center px-1.5 py-2'
                    : isOrdersItem
                      ? 'justify-between gap-1.5 px-2 py-1'
                      : 'justify-between gap-2 px-2 py-2'
                } ${
                  isActive
                    ? item.activeClass
                    : 'text-slate-800 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/8'
                }`}
              >
                <div className={`flex min-w-0 items-center ${isOrdersItem ? 'gap-1.5' : 'gap-2'}`}>
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors ${
                      isActive ? item.activeIconClass : item.inactiveIconClass
                    }`}
                  >
                    <Icon className="h-4 w-4 stroke-[2.2]" aria-hidden="true" />
                  </span>

                  {!isCollapsed && (
                    <span
                      className={`truncate text-[13px] leading-tight whitespace-nowrap ${
                        isActive ? 'font-bold' : 'font-medium opacity-90 group-hover:opacity-100'
                      }`}
                    >
                      {item.label}
                    </span>
                  )}
                </div>

                {!isCollapsed && isOrdersItem && (
                  <div
                    data-testid="sidebar-orders-breakdown"
                    className="flex shrink-0 flex-col justify-center gap-[1px] text-[9.5px] leading-[11px]"
                  >
                    <div
                      data-sidebar-orders-count="da_ordinare"
                      className={`flex items-center justify-between gap-1.5 whitespace-nowrap ${
                        isActive
                          ? 'text-white/95'
                          : counts.ordersToOrder > 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className="font-medium">Da ordinare</span>
                      <span className="font-mono font-bold tabular-nums">
                        {counts.ordersToOrder}
                      </span>
                    </div>
                    <div
                      data-sidebar-orders-count="ordinati"
                      className={`flex items-center justify-between gap-1.5 whitespace-nowrap ${
                        isActive
                          ? 'text-white/95'
                          : counts.ordersOrdered > 0
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className="font-medium">Ordinati</span>
                      <span className="font-mono font-bold tabular-nums">
                        {counts.ordersOrdered}
                      </span>
                    </div>
                    <div
                      data-sidebar-orders-count="arrivati"
                      className={`flex items-center justify-between gap-1.5 whitespace-nowrap ${
                        isActive
                          ? 'text-white/95'
                          : counts.ordersArrived > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span className="font-medium">Arrivati</span>
                      <span className="font-mono font-bold tabular-nums">
                        {counts.ordersArrived}
                      </span>
                    </div>
                  </div>
                )}

                {!isCollapsed && !isOrdersItem && typeof item.count === 'number' && (
                  <span
                    data-sidebar-count={item.id}
                    className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums leading-none ${
                      isActive
                        ? item.activeCountClass
                        : item.alertHighlight
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-slate-900/[0.06] text-slate-600 dark:bg-white/10 dark:text-slate-300'
                    }`}
                  >
                    {item.count}
                  </span>
                )}

                {isCollapsed && typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`absolute right-1 top-1 min-w-[15px] rounded-full px-1 text-center font-mono text-[9px] font-bold tabular-nums leading-[14px] ${
                      isActive
                        ? 'bg-white text-slate-900'
                        : item.alertHighlight
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100'
                    }`}
                  >
                    {item.count > 99 ? '99+' : item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom utility stack — ordered from bottom up:
            1 (bottom-most): Icona impostazioni (+ Rubrica, sync indicator, comprimi barra)
            2: Amministratore + Esci
            3: Licenza in uso (gold)
            4: Online / Postazioni attive */}
        <div
          data-testid="sidebar-bottom-utilities"
          className="shrink-0 space-y-1.5 border-t border-slate-200 dark:border-slate-800 p-2"
        >
          {/* 4th from bottom: Online / Postazioni attive */}
          <div className="relative w-full" data-testid="topbar-active-stations">
            <button
              type="button"
              onClick={() => {
                setLicenseOpen(false);
                setStationsOpen((prev) => !prev);
              }}
              aria-expanded={stationsOpen}
              aria-haspopup="true"
              title={`Postazioni attive · ${wsConnected ? `${onlineCount} online` : 'Riconnessione'}`}
              className={`inline-flex h-8 w-full items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                isCollapsed ? 'justify-center px-1' : 'justify-between gap-1.5 px-2'
              }`}
            >
              {isCollapsed ? (
                <span className="relative flex items-center justify-center">
                  <MonitorSmartphone
                    className="h-4 w-4 text-[var(--app-accent)]"
                    aria-hidden="true"
                  />
                  <span
                    className={`absolute -right-1 -top-1 h-2 w-2 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                      wsConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                    }`}
                    aria-hidden="true"
                  />
                </span>
              ) : (
                <>
                  <span className="flex min-w-0 items-center gap-1.5">
                    <MonitorSmartphone
                      className="h-3.5 w-3.5 shrink-0 text-[var(--app-accent)]"
                      aria-hidden="true"
                    />
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        wsConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                      {wsConnected ? `${onlineCount} online` : 'Riconnessione'}
                    </span>
                  </span>
                  <ChevronUp
                    className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
                      stationsOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </>
              )}
            </button>

            {stationsOpen && (
              <div
                role="region"
                aria-label="Elenco postazioni attive"
                className="absolute bottom-full left-0 z-50 mb-1.5 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xl lg:bottom-0 lg:left-full lg:mb-0 lg:ml-2 lg:w-64"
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

          {/* 3rd from bottom: Licenza in uso (Gold) */}
          {activeLicense && licenseInfo ? (
            <div className="relative w-full" data-testid="sidebar-active-license">
              <button
                type="button"
                data-preserve-surface="true"
                onClick={() => {
                  setStationsOpen(false);
                  setLicenseOpen((prev) => !prev);
                }}
                aria-expanded={licenseOpen}
                aria-haspopup="true"
                aria-label={`Informazioni licenza in uso: ${licenseInfo.planLabel}`}
                title={licenseInfo.tooltip}
                className={`w-full rounded-lg border border-amber-400/80 dark:border-amber-500/55 bg-gradient-to-br from-amber-50 via-yellow-50/95 to-amber-100/90 dark:from-amber-950/75 dark:via-yellow-950/50 dark:to-amber-900/55 text-left text-amber-950 dark:text-amber-100 shadow-xs transition-colors hover:border-amber-500 dark:hover:border-amber-400 ${
                  isCollapsed
                    ? 'flex h-8 items-center justify-center px-1'
                    : 'flex flex-col gap-0.5 px-2 py-1.5'
                }`}
              >
                {isCollapsed ? (
                  <Crown
                    className="h-4 w-4 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex min-w-0 items-center gap-1">
                        <Crown
                          className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                        <span className="truncate text-[10.5px] font-bold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                          {licenseInfo.planLabel}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-amber-800/90 dark:text-amber-300/90">
                        {activeLicense.activeInstallations}/{activeLicense.maxActivations} PC
                      </span>
                    </div>

                    <div className="truncate text-[11px] font-semibold leading-tight text-amber-950 dark:text-amber-50">
                      {licenseInfo.holderLabel}
                    </div>

                    <div className="flex items-center justify-between gap-1 text-[10px] leading-tight text-amber-800 dark:text-amber-300">
                      <span className="truncate font-mono">{licenseInfo.maskedSerial}</span>
                      <span className="shrink-0 font-medium whitespace-nowrap">
                        {licenseInfo.expiryCompact}
                      </span>
                    </div>
                  </>
                )}
              </button>

              {licenseOpen && (
                <div
                  role="region"
                  aria-label="Dettagli licenza in uso"
                  data-preserve-surface="true"
                  className="absolute bottom-full left-0 z-50 mb-1.5 w-64 rounded-xl border border-amber-400/80 dark:border-amber-500/50 bg-gradient-to-br from-amber-50 via-white to-yellow-50/90 dark:from-slate-900 dark:via-amber-950/40 dark:to-slate-900 p-3 shadow-xl lg:bottom-0 lg:left-full lg:mb-0 lg:ml-2 lg:w-72"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 dark:border-amber-800/60 pb-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-amber-950 dark:text-amber-100">
                      <Crown
                        className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      <span>Licenza in uso</span>
                    </span>
                    <span className="rounded-md border border-amber-300/90 dark:border-amber-600/60 bg-amber-100/90 dark:bg-amber-900/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 dark:text-amber-200">
                      {licenseInfo.statusMeta.label}
                    </span>
                  </div>

                  <dl className="mt-2.5 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <dt className="shrink-0 text-amber-800/80 dark:text-amber-300/80">Piano</dt>
                      <dd className="text-right font-semibold text-amber-950 dark:text-amber-50">
                        {licenseInfo.planLabel}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <dt className="shrink-0 text-amber-800/80 dark:text-amber-300/80">
                        Intestatario
                      </dt>
                      <dd className="text-right font-semibold text-amber-950 dark:text-amber-50">
                        {activeLicense.customerName}
                      </dd>
                    </div>
                    {activeLicense.customerCompany?.trim() && (
                      <div className="flex items-start justify-between gap-2">
                        <dt className="shrink-0 text-amber-800/80 dark:text-amber-300/80">
                          Azienda
                        </dt>
                        <dd className="text-right font-medium text-amber-950 dark:text-amber-100">
                          {activeLicense.customerCompany.trim()}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <dt className="shrink-0 text-amber-800/80 dark:text-amber-300/80">Seriale</dt>
                      <dd className="text-right font-mono text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                        {licenseInfo.maskedSerial}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <dt className="shrink-0 text-amber-800/80 dark:text-amber-300/80">
                        Scadenza
                      </dt>
                      <dd className="text-right font-medium text-amber-950 dark:text-amber-100">
                        {licenseInfo.expiryFormatted ? (
                          <>
                            {licenseInfo.expiryFormatted}
                            {licenseInfo.daysRemaining !== null && licenseInfo.daysRemaining >= 0 && (
                              <span className="ml-1 text-[11px] text-amber-700 dark:text-amber-300">
                                ({licenseInfo.daysRemaining}g)
                              </span>
                            )}
                          </>
                        ) : (
                          'Licenza a vita'
                        )}
                      </dd>
                    </div>
                    {licenseInfo.activatedFormatted && (
                      <div className="flex items-start justify-between gap-2">
                        <dt className="shrink-0 text-amber-800/80 dark:text-amber-300/80">
                          Attivata il
                        </dt>
                        <dd className="text-right font-mono text-[11px] text-amber-900 dark:text-amber-200">
                          {licenseInfo.activatedFormatted}
                        </dd>
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <dt className="shrink-0 text-amber-800/80 dark:text-amber-300/80">
                        Postazioni
                      </dt>
                      <dd className="text-right font-mono font-semibold tabular-nums text-amber-950 dark:text-amber-50">
                        {activeLicense.activeInstallations} / {activeLicense.maxActivations}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}
            </div>
          ) : licenseGateSuspended ? (
            <div
              data-testid="sidebar-active-license"
              data-preserve-surface="true"
              title="Licenza: verifica seriale sospesa in modalità progettazione"
              className={`w-full rounded-lg border border-amber-400/80 dark:border-amber-500/55 bg-gradient-to-br from-amber-50 via-yellow-50/95 to-amber-100/90 dark:from-amber-950/75 dark:via-yellow-950/50 dark:to-amber-900/55 text-amber-950 dark:text-amber-100 shadow-xs ${
                isCollapsed
                  ? 'flex h-8 items-center justify-center px-1'
                  : 'flex flex-col gap-0.5 px-2 py-1.5'
              }`}
            >
              {isCollapsed ? (
                <Crown
                  className="h-4 w-4 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-1">
                    <span className="flex min-w-0 items-center gap-1">
                      <Crown
                        className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      <span className="truncate text-[10.5px] font-bold uppercase tracking-wide text-amber-900 dark:text-amber-200">
                        Licenza
                      </span>
                    </span>
                    <span className="shrink-0 text-[9.5px] font-semibold text-amber-800/90 dark:text-amber-300/90">
                      Sospesa
                    </span>
                  </div>
                  <div className="truncate text-[10.5px] font-medium leading-tight text-amber-900/90 dark:text-amber-200/90">
                    Modalità progettazione
                  </div>
                </>
              )}
            </div>
          ) : null}

          {/* 2nd from bottom: Amministratore + Esci */}
          <div
            data-testid="topbar-operator-session"
            className={`flex h-8 w-full items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 ${
              isCollapsed ? 'justify-center px-1' : 'justify-between gap-1 pl-2 pr-1'
            }`}
          >
            {isCollapsed ? (
              <button
                type="button"
                onClick={onLogout}
                aria-label={`${operator.displayName} — Esci dalla postazione`}
                title={`${operator.displayName} (${operator.role}) — Esci`}
                className="inline-flex h-6 w-full items-center justify-center rounded text-slate-600 dark:text-slate-300 transition-colors hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 dark:hover:text-red-400"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <>
                <div className="flex min-w-0 items-center gap-1.5">
                  <User
                    className="h-3.5 w-3.5 shrink-0 text-slate-500 dark:text-slate-400"
                    aria-hidden="true"
                  />
                  <span
                    className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100"
                    title={`${operator.displayName} · ${operator.role}`}
                  >
                    {operator.displayName}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Esci dalla postazione"
                  title="Esci dalla postazione"
                  className="inline-flex h-6 shrink-0 items-center gap-1 rounded px-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Esci</span>
                </button>
              </>
            )}
          </div>

          {/* 1st from bottom (bottom-most): Icona impostazioni (+ Rubrica clienti, sync indicator, comprimi barra) */}
          <div
            data-testid="sidebar-bottom-actions"
            className={`flex items-center gap-1.5 pt-0.5 ${
              isCollapsed ? 'flex-col' : 'justify-between'
            }`}
          >
            <div className={`flex items-center gap-1.5 ${isCollapsed ? 'flex-col w-full' : ''}`}>
              {/* Icona impostazioni */}
              <button
                id="topbar-theme-settings-btn"
                data-testid="sidebar-settings-btn"
                type="button"
                onClick={() => {
                  onOpenThemeSettings();
                  onCloseMobile();
                }}
                aria-label="Impostazioni generali"
                title="Impostazioni generali"
                className={`flex h-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-[var(--app-accent)] dark:hover:text-[var(--app-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                  isCollapsed ? 'w-full' : 'w-8'
                }`}
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </button>

              {/* Rubrica clienti */}
              <button
                type="button"
                data-testid="topbar-customers-btn"
                onClick={() => {
                  onOpenCustomers();
                  onCloseMobile();
                }}
                aria-pressed={isCustomersActive}
                aria-label="Rubrica clienti"
                title="Rubrica clienti"
                className={`inline-flex h-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                  isCollapsed ? 'w-full' : 'w-8'
                } ${
                  isCustomersActive
                    ? 'border-violet-600 bg-violet-600 text-white shadow-sm hover:bg-violet-700'
                    : 'border-violet-200 dark:border-violet-800/70 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/60'
                }`}
              >
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            </div>

            {/* Compact auto-save status (expanded only) */}
            {!isCollapsed && (
              <div
                aria-live="polite"
                data-testid="autosave-indicator"
                className="flex min-w-0 flex-1 items-center justify-center gap-1 text-[11px] font-medium whitespace-nowrap overflow-hidden"
              >
                {saveState === 'saving' && (
                  <span className="flex items-center gap-1 truncate text-amber-700 dark:text-amber-400">
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
                    <span className="truncate">Salvo...</span>
                  </span>
                )}
                {saveState === 'saved' && (
                  <span
                    className="flex items-center gap-1 truncate text-emerald-700 dark:text-emerald-400"
                    title={lastSavedAt ? `Salvato · ${lastSavedAt}` : 'Salvato'}
                  >
                    <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{lastSavedAt || 'Salvato'}</span>
                  </span>
                )}
                {saveState === 'error' && (
                  <span className="flex items-center gap-1 truncate text-red-600 dark:text-red-400">
                    <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">Errore</span>
                  </span>
                )}
                {saveState === 'idle' && (
                  <span className="truncate text-[10px] text-slate-400 dark:text-slate-500">
                    Sincr.
                  </span>
                )}
              </div>
            )}

            {/* Desktop collapse / expand toggle */}
            {!isDrawer && (
              <button
                type="button"
                data-testid="sidebar-collapse-btn"
                onClick={onToggleCollapse}
                aria-label={collapsed ? 'Espandi barra laterale' : 'Comprimi barra laterale'}
                title={collapsed ? 'Espandi barra laterale' : 'Comprimi barra laterale'}
                className={`flex h-8 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 transition-colors hover:bg-slate-900/5 dark:hover:bg-white/8 hover:text-slate-900 dark:hover:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                  isCollapsed ? 'w-full' : 'w-8'
                }`}
              >
                {isCollapsed ? (
                  <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop persistent left sidebar */}
      <aside
        data-testid="app-sidebar"
        aria-label="Barra laterale navigazione"
        className={`hidden shrink-0 lg:sticky lg:top-0 lg:z-30 lg:block lg:h-screen no-print transition-[width] duration-150 ${
          collapsed ? 'lg:w-[60px]' : 'lg:w-[208px]'
        }`}
      >
        {renderSidebarInner(false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Menu laterale"
        >
          <div
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-[256px] max-w-[84vw] shadow-2xl">
            {renderSidebarInner(true)}
          </div>
        </div>
      )}
    </>
  );
}
