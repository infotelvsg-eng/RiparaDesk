import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Clock,
  FileSpreadsheet,
  PackageOpen,
  Search,
  ShoppingBag,
  Wrench,
  X,
} from 'lucide-react';
import { filterAndSortRepairs } from '../../shared/logic';
import type { RepairTicket, StatusConfig } from '../../shared/types';

export type DashboardTargetSection =
  | 'riparazioni'
  | 'preventivi'
  | 'appuntamenti'
  | 'ordini'
  | 'ordini_laboratorio'
  | 'ordini_banco';

interface DashboardViewProps {
  shopName: string;
  operatorName: string;
  counts: {
    activeRepairs: number;
    sparesToOrder: number;
    accessoriesToOrder: number;
    totalOrdersToPlace: number;
    upcomingAppointments: number;
  };
  repairs: RepairTicket[];
  statuses: StatusConfig[];
  onNavigate: (section: DashboardTargetSection) => void;
  onOpenRepair: (repairId: string) => void;
  onSearchRepairsInList: (query: string) => void;
}

function formatItalianLiveDate(date: Date): string {
  const formatted = new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return formatted.charAt(0).toLocaleUpperCase('it-IT') + formatted.slice(1);
}

function formatItalianLiveTime(date: Date): string {
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function DashboardView({
  shopName,
  operatorName,
  counts,
  repairs,
  statuses,
  onNavigate,
  onOpenRepair,
  onSearchRepairsInList,
}: DashboardViewProps) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handlePointerDownOutside = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDownOutside);
    return () => document.removeEventListener('mousedown', handlePointerDownOutside);
  }, []);

  const liveDateLabel = useMemo(() => formatItalianLiveDate(now), [now]);
  const liveTimeLabel = useMemo(() => formatItalianLiveTime(now), [now]);

  const statusMap = useMemo(() => {
    const map = new Map<string, StatusConfig>();
    for (const st of statuses) {
      map.set(st.id, st);
    }
    return map;
  }, [statuses]);

  const quickSearchMatches = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return filterAndSortRepairs(repairs, {
      query: searchQuery,
      statusFilter: 'all',
      sortOrder: 'newest',
    });
  }, [repairs, searchQuery]);

  const showDropdown = searchFocused && searchQuery.trim().length > 0;

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setSearchFocused(false);
      return;
    }
    if (e.key === 'Enter' && searchQuery.trim()) {
      e.preventDefault();
      if (quickSearchMatches.length === 1) {
        onOpenRepair(quickSearchMatches[0].id);
      } else {
        onSearchRepairsInList(searchQuery.trim());
      }
    }
  };

  const buttons: {
    id: DashboardTargetSection;
    label: string;
    description: string;
    metricText: string;
    highlightMetricFlash?: boolean;
    actionLabel: string;
    icon: typeof Wrench;
    cardClass: string;
    iconBadgeClass: string;
    titleClass: string;
    footerBorderClass: string;
    metricClass: string;
    actionClass: string;
    onClick: () => void;
  }[] = [
    {
      id: 'riparazioni',
      label: 'Riparazioni',
      description: 'Accettazione dispositivi, schede intervento, stati e rubrica clienti.',
      metricText: `${counts.activeRepairs} ${counts.activeRepairs === 1 ? 'scheda attiva' : 'schede attive'}`,
      actionLabel: 'Apri',
      icon: Wrench,
      cardClass:
        'border-blue-200 dark:border-blue-800/70 bg-blue-50/80 dark:bg-blue-950/35 hover:bg-blue-100/70 dark:hover:bg-blue-950/55 hover:border-blue-500 focus-visible:ring-blue-600',
      iconBadgeClass:
        'border border-blue-200/90 dark:border-blue-700/70 bg-white/95 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400 shadow-xs',
      titleClass: 'text-blue-950 dark:text-blue-100',
      footerBorderClass: 'border-blue-200/70 dark:border-blue-800/60',
      metricClass: 'text-blue-700/80 dark:text-blue-300/80',
      actionClass: 'text-blue-700 dark:text-blue-300',
      onClick: () => onNavigate('riparazioni'),
    },
    {
      id: 'preventivi',
      label: 'Preventivi',
      description: 'Listino ricambi, disponibilità magazzino, ordini e preventivazione.',
      metricText: `${counts.sparesToOrder} ${counts.sparesToOrder === 1 ? 'ricambio da ordinare' : 'ricambi da ordinare'}`,
      highlightMetricFlash: counts.sparesToOrder > 0,
      actionLabel: 'Apri',
      icon: FileSpreadsheet,
      cardClass:
        'border-amber-200 dark:border-amber-800/70 bg-amber-50/85 dark:bg-amber-950/35 hover:bg-amber-100/70 dark:hover:bg-amber-950/55 hover:border-amber-500 focus-visible:ring-amber-600',
      iconBadgeClass:
        'border border-amber-200/90 dark:border-amber-700/70 bg-white/95 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400 shadow-xs',
      titleClass: 'text-amber-950 dark:text-amber-100',
      footerBorderClass: 'border-amber-200/70 dark:border-amber-800/60',
      metricClass: 'text-amber-800/80 dark:text-amber-300/80',
      actionClass: 'text-amber-700 dark:text-amber-300',
      onClick: () => onNavigate('preventivi'),
    },
    {
      id: 'ordini',
      label: 'Ordini ricambi e accessori',
      description: 'Ordini dei ricambi mancanti o utili alla riparazione e accessori ordinati al banco.',
      metricText: `${counts.totalOrdersToPlace} ${counts.totalOrdersToPlace === 1 ? 'ordine da effettuare' : 'ordini da effettuare'}`,
      highlightMetricFlash: counts.totalOrdersToPlace > 0,
      actionLabel: 'Apri',
      icon: PackageOpen,
      cardClass: '',
      iconBadgeClass: '',
      titleClass: '',
      footerBorderClass: '',
      metricClass: '',
      actionClass: '',
      onClick: () => onNavigate('ordini'),
    },
    {
      id: 'appuntamenti',
      label: 'Appuntamenti',
      description: 'Calendario prenotazioni clienti, fasce orarie e Google Calendar.',
      metricText: `${counts.upcomingAppointments} ${counts.upcomingAppointments === 1 ? 'appuntamento attivo' : 'appuntamenti attivi'}`,
      actionLabel: 'Apri',
      icon: CalendarDays,
      cardClass:
        'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/35 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/55 hover:border-emerald-500 focus-visible:ring-emerald-600',
      iconBadgeClass:
        'border border-emerald-200/90 dark:border-emerald-700/70 bg-white/95 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 shadow-xs',
      titleClass: 'text-emerald-950 dark:text-emerald-100',
      footerBorderClass: 'border-emerald-200/70 dark:border-emerald-800/60',
      metricClass: 'text-emerald-800/80 dark:text-emerald-300/80',
      actionClass: 'text-emerald-700 dark:text-emerald-300',
      onClick: () => onNavigate('appuntamenti'),
    },
  ];

  const splitOrderCards = [
    {
      id: 'ordini_laboratorio' as const,
      testId: 'dashboard-card-ordini-laboratorio',
      label: 'Ordini ricambi laboratorio',
      metricText: `${counts.sparesToOrder} ${counts.sparesToOrder === 1 ? 'ricambio da ordinare' : 'ricambi da ordinare'}`,
      highlightMetricFlash: counts.sparesToOrder > 0,
      icon: PackageOpen,
      cardClass:
        'border-violet-200 dark:border-violet-800/70 bg-violet-50/80 dark:bg-violet-950/35 hover:bg-violet-100/70 dark:hover:bg-violet-950/55 hover:border-violet-500 focus-visible:ring-violet-600',
      iconBadgeClass:
        'border border-violet-200/90 dark:border-violet-700/70 bg-white/95 dark:bg-violet-950/80 text-violet-600 dark:text-violet-400 shadow-xs',
      titleClass: 'text-violet-950 dark:text-violet-100',
      footerBorderClass: 'border-violet-200/70 dark:border-violet-800/60',
      metricClass: 'text-violet-800/80 dark:text-violet-300/80',
      actionClass: 'text-violet-700 dark:text-violet-300',
      onClick: () => onNavigate('ordini_laboratorio'),
    },
    {
      id: 'ordini_banco' as const,
      testId: 'dashboard-card-ordini-banco',
      label: 'Ordini ricambi/accessori al banco',
      metricText: `${counts.accessoriesToOrder} ${counts.accessoriesToOrder === 1 ? 'ordine da effettuare' : 'ordini da effettuare'}`,
      highlightMetricFlash: counts.accessoriesToOrder > 0,
      icon: ShoppingBag,
      cardClass:
        'border-fuchsia-200 dark:border-fuchsia-800/70 bg-fuchsia-50/80 dark:bg-fuchsia-950/35 hover:bg-fuchsia-100/70 dark:hover:bg-fuchsia-950/55 hover:border-fuchsia-500 focus-visible:ring-fuchsia-600',
      iconBadgeClass:
        'border border-fuchsia-200/90 dark:border-fuchsia-700/70 bg-white/95 dark:bg-fuchsia-950/80 text-fuchsia-600 dark:text-fuchsia-400 shadow-xs',
      titleClass: 'text-fuchsia-950 dark:text-fuchsia-100',
      footerBorderClass: 'border-fuchsia-200/70 dark:border-fuchsia-800/60',
      metricClass: 'text-fuchsia-800/80 dark:text-fuchsia-300/80',
      actionClass: 'text-fuchsia-700 dark:text-fuchsia-300',
      onClick: () => onNavigate('ordini_banco'),
    },
  ];

  return (
    <div className="flex min-h-[calc(100vh-8.5rem)] w-full flex-col justify-center py-4 sm:py-6">
      <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {shopName} · Operatore {operatorName}
          </p>
          <h1
            id="dashboard-live-datetime"
            data-testid="dashboard-live-datetime"
            aria-live="off"
            className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl"
          >
            <span>{liveDateLabel}</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-xl font-bold tabular-nums text-[var(--app-accent)] sm:text-2xl">
              <Clock className="h-5 w-5 shrink-0 opacity-85" aria-hidden="true" />
              <span>{liveTimeLabel}</span>
            </span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Seleziona un’area operativa o cerca rapidamente una riparazione.
          </p>
        </div>

        {/* Box ricerca rapida riparazione (stesse regole del box Cerca nella Lista Riparazioni) */}
        <div
          ref={searchBoxRef}
          className="relative w-full md:w-[400px] lg:w-[480px] xl:w-[540px] shrink-0"
        >
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-400 dark:text-slate-500"
              aria-hidden="true"
            />
            <input
              id="dashboard-repair-search"
              data-testid="dashboard-repair-search"
              type="text"
              role="searchbox"
              autoComplete="off"
              aria-label="Cerca scheda riparazione per cliente, telefono, numero scheda, barcode, dispositivo o IMEI"
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchFocused(true);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Cerca riparazione: cliente, tel, scheda, barcode, IMEI..."
              className="h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-9 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-xs focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Cancella ricerca rapida"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {showDropdown && (
            <div
              role="listbox"
              aria-label="Risultati ricerca rapida riparazioni"
              data-testid="dashboard-search-results"
              className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl"
            >
              {quickSearchMatches.length === 0 ? (
                <div className="px-4 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  Nessuna riparazione trovata per «{searchQuery.trim()}».
                </div>
              ) : (
                <>
                  <div className="max-h-72 divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto">
                    {quickSearchMatches.slice(0, 6).map((repair) => {
                      const status = statusMap.get(repair.statusId);
                      const customerName =
                        `${repair.customerLastName} ${repair.customerFirstName}`.trim() ||
                        'Cliente non indicato';
                      const deviceLabel =
                        `${repair.brand} ${repair.model}`.trim() || 'Dispositivo non indicato';

                      return (
                        <button
                          key={repair.id}
                          type="button"
                          role="option"
                          aria-selected={false}
                          onClick={() => onOpenRepair(repair.id)}
                          className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/80"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-bold tabular-nums text-[var(--app-accent)]">
                                {repair.ticketNumber}
                              </span>
                              <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {customerName}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                              {deviceLabel}
                              {repair.customerPhone ? ` · ${repair.customerPhone}` : ''}
                              {repair.reportedIssue ? ` · ${repair.reportedIssue}` : ''}
                            </p>
                          </div>
                          {status && (
                            <span
                              className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap"
                              style={{
                                backgroundColor: `${status.color}18`,
                                color: status.color,
                              }}
                            >
                              {status.label}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 px-3.5 py-2">
                    <button
                      type="button"
                      onClick={() => onSearchRepairsInList(searchQuery.trim())}
                      className="flex w-full items-center justify-between text-xs font-semibold text-[var(--app-accent)] hover:underline"
                    >
                      <span>
                        Apri in Lista riparazioni ({quickSearchMatches.length}{' '}
                        {quickSearchMatches.length === 1 ? 'risultato' : 'risultati'})
                      </span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-4"
        role="group"
        aria-label="Menu rapido dashboard"
      >
        {buttons.map((item) => {
          if (item.id === 'ordini') {
            return (
              <div
                key="ordini-split"
                className="flex min-h-[216px] flex-col gap-3"
              >
                {splitOrderCards.map((sub) => {
                  const SubIcon = sub.icon;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      data-testid={sub.testId}
                      onClick={sub.onClick}
                      className={`group flex flex-1 flex-col justify-between rounded-xl border p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 ${sub.cardClass}`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${sub.iconBadgeClass}`}
                        >
                          <SubIcon className="h-5 w-5 stroke-[2.2]" aria-hidden="true" />
                        </span>
                        <h2 className={`text-base font-bold leading-snug tracking-tight ${sub.titleClass}`}>
                          {sub.label}
                        </h2>
                      </div>

                      <div
                        className={`mt-3 flex items-center justify-between gap-2 border-t pt-2.5 text-xs font-semibold ${sub.footerBorderClass}`}
                      >
                        <span
                          data-dashboard-metric={sub.id}
                          className={`truncate font-mono tabular-nums ${
                            sub.highlightMetricFlash ? 'spares-alert-flash font-bold' : sub.metricClass
                          }`}
                        >
                          {sub.metricText}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 transition-transform duration-150 group-hover:translate-x-0.5 whitespace-nowrap shrink-0 ${sub.actionClass}`}
                        >
                          <span>Apri</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          }

          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`group flex min-h-[216px] flex-col justify-between rounded-xl border p-6 text-left transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 ${item.cardClass}`}
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span
                    className={`flex h-12 w-12 items-center justify-center rounded-xl ${item.iconBadgeClass}`}
                  >
                    <Icon className="h-6 w-6 stroke-[2.2]" aria-hidden="true" />
                  </span>
                </div>

                <h2 className={`mt-6 text-xl font-bold tracking-tight ${item.titleClass}`}>
                  {item.label}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-700/90 dark:text-slate-300/90">
                  {item.description}
                </p>
              </div>

              <div
                className={`mt-6 flex items-center justify-between gap-2 border-t pt-4 text-xs font-semibold ${item.footerBorderClass}`}
              >
                <span
                  data-dashboard-metric={item.id}
                  className={`truncate font-mono tabular-nums ${
                    item.highlightMetricFlash ? 'spares-alert-flash font-bold' : item.metricClass
                  }`}
                >
                  {item.metricText}
                </span>
                <span
                  className={`inline-flex items-center gap-1 transition-transform duration-150 group-hover:translate-x-0.5 whitespace-nowrap shrink-0 ${item.actionClass}`}
                >
                  <span>{item.actionLabel}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
