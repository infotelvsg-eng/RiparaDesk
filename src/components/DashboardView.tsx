import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  CalendarDays,
  Clock,
  ExternalLink,
  Heart,
  HeartHandshake,
  PackageOpen,
  PlusCircle,
  Repeat,
  ShoppingBag,
  Smartphone,
  Smile,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  formatAcceptanceDateTime,
  formatEuro,
  getDailyTeamQuote,
  getRepairListAmounts,
  isAccessoryOrder,
  type DailyTeamQuoteTheme,
  type UniversalSearchResult,
} from '../../shared/logic';
import type {
  Appointment,
  Customer,
  CustomerFieldConfig,
  Reminder,
  RepairTicket,
  SparePart,
  StatusConfig,
} from '../../shared/types';
import { GlobalSearchBar } from './GlobalSearchBar';

export type DashboardTargetSection =
  | 'riparazioni'
  | 'preventivi'
  | 'appuntamenti'
  | 'promemoria'
  | 'ordini'
  | 'ordini_laboratorio'
  | 'ordini_banco'
  | 'usato'
  | 'usato_valutazione'
  | 'usato_acquisto';

interface DashboardViewProps {
  shopName: string;
  operatorName: string;
  counts: {
    activeRepairs: number;
    sparesToOrder: number;
    accessoriesToOrder: number;
    totalOrdersToPlace: number;
    upcomingAppointments: number;
    pendingReminders: number;
    usedPurchases: number;
  };
  usedValuationLinksCount?: number;
  repairs: RepairTicket[];
  customers: Customer[];
  spares: SparePart[];
  appointments: Appointment[];
  reminders: Reminder[];
  statuses: StatusConfig[];
  customerFields?: CustomerFieldConfig[];
  onNavigate: (section: DashboardTargetSection) => void;
  onOpenRepair: (repairId: string) => void;
  onStartNewAcceptance: () => void;
  onStartQuickRepair: () => void;
  onSelectSearchResult: (result: UniversalSearchResult) => void;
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

function formatShortIsoDate(iso?: string): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso;
  return `${m[3]}/${m[2]}`;
}

export function DashboardView({
  shopName,
  operatorName,
  counts,
  usedValuationLinksCount = 3,
  repairs,
  customers,
  spares,
  appointments,
  reminders,
  statuses,
  customerFields,
  onNavigate,
  onOpenRepair,
  onStartNewAcceptance,
  onStartQuickRepair,
  onSelectSearchResult,
  onSearchRepairsInList,
}: DashboardViewProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const liveDateLabel = useMemo(() => formatItalianLiveDate(now), [now]);
  const liveTimeLabel = useMemo(() => formatItalianLiveTime(now), [now]);
  const dailyQuote = useMemo(() => getDailyTeamQuote(now), [liveDateLabel]);

  const quoteThemeMeta: Record<
    DailyTeamQuoteTheme,
    { Icon: typeof Sparkles; accentClass: string }
  > = {
    Simpatico: {
      Icon: Smile,
      accentClass: 'text-amber-600 dark:text-amber-400',
    },
    Motivazionale: {
      Icon: Sparkles,
      accentClass: 'text-[var(--app-accent)]',
    },
    Empatico: {
      Icon: HeartHandshake,
      accentClass: 'text-emerald-600 dark:text-emerald-400',
    },
    Emotivo: {
      Icon: Heart,
      accentClass: 'text-rose-500 dark:text-rose-400',
    },
  };
  const QuoteThemeIcon = quoteThemeMeta[dailyQuote.theme].Icon;
  const quoteThemeAccentClass = quoteThemeMeta[dailyQuote.theme].accentClass;

  const statusMap = useMemo(
    () => new Map(statuses.map((s) => [s.id, s])),
    [statuses]
  );

  const suggestedActiveRepairs = useMemo(() => {
    return [...repairs]
      .filter((r) => r.statusId !== 'consegnato')
      .sort((a, b) => {
        const cmp = (a.createdAt || '').localeCompare(b.createdAt || '');
        if (cmp !== 0) return cmp;
        return (a.ticketNumber || '').localeCompare(b.ticketNumber || '');
      })
      .slice(0, 12);
  }, [repairs]);

  const pendingOrders = useMemo(() => {
    return [...spares]
      .filter((s) => s.status === 'da_ordinare')
      .sort((a, b) => (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || ''))
      .slice(0, 6);
  }, [spares]);

  const activeAppointments = useMemo(() => {
    return [...appointments]
      .filter((a) => a.status !== 'annullato' && a.status !== 'completato')
      .sort((a, b) => `${a.date} ${a.timeSlot}`.localeCompare(`${b.date} ${b.timeSlot}`))
      .slice(0, 5);
  }, [appointments]);

  const activeReminders = useMemo(() => {
    return [...reminders]
      .filter((r) => r.status !== 'completato')
      .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))
      .slice(0, 5);
  }, [reminders]);

  const kpiItems: Array<{
    id: DashboardTargetSection;
    label: string;
    value: number;
    accentText: string;
    flash?: boolean;
  }> = [
    {
      id: 'riparazioni',
      label: 'Riparazioni attive',
      value: counts.activeRepairs,
      accentText: 'text-blue-600 dark:text-blue-400',
    },
    {
      id: 'ordini',
      label: 'Ordini',
      value: counts.totalOrdersToPlace,
      accentText: 'text-violet-600 dark:text-violet-400',
      flash: counts.totalOrdersToPlace > 0,
    },
    {
      id: 'appuntamenti',
      label: 'Appuntamenti',
      value: counts.upcomingAppointments,
      accentText: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      id: 'promemoria',
      label: 'Promemoria',
      value: counts.pendingReminders,
      accentText: 'text-cyan-600 dark:text-cyan-400',
      flash: counts.pendingReminders > 0,
    },
  ];

  return (
    <div data-testid="dashboard-overview" className="w-full space-y-3">
      {/* Compact Header Strip with Live Date/Time + Daily Team Quote */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <div className="min-w-0 shrink-0">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {shopName} · {operatorName} · {customers.length} clienti in rubrica
          </p>
          <h1
            id="dashboard-live-datetime"
            data-testid="dashboard-live-datetime"
            aria-live="off"
            className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-xl"
          >
            <span>{liveDateLabel}</span>
            <span className="inline-flex items-center gap-1 font-mono text-base font-bold tabular-nums text-[var(--app-accent)] sm:text-lg">
              <Clock className="h-4 w-4 shrink-0 opacity-85" aria-hidden="true" />
              <span>{liveTimeLabel}</span>
            </span>
          </h1>
        </div>

        <div
          data-testid="dashboard-daily-quote"
          data-quote-theme={dailyQuote.theme}
          data-quote-date={dailyQuote.dateKey}
          className="flex min-w-0 flex-1 items-start gap-2.5 rounded-r-lg border-l-2 border-[var(--app-accent)] bg-slate-50/85 dark:bg-slate-800/55 px-3.5 py-2 lg:max-w-[58%]"
        >
          <QuoteThemeIcon
            className={`mt-0.5 h-4 w-4 shrink-0 ${quoteThemeAccentClass}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Frase del giorno · <span className={quoteThemeAccentClass}>{dailyQuote.theme}</span>
            </p>
            <p className="mt-0.5 text-xs font-medium italic leading-snug text-slate-700 dark:text-slate-200 sm:text-[13px]">
              «{dailyQuote.text}»
            </p>
          </div>
        </div>
      </div>

      {/* Compact single-row KPI strip (hairline separated, zero pill clutter) */}
      <div
        data-testid="dashboard-kpi-strip"
        className="grid grid-cols-2 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:grid-cols-4 sm:divide-x sm:divide-y-0"
      >
        {kpiItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
          >
            <span className="truncate text-xs font-medium text-slate-600 dark:text-slate-400">
              {item.label}
            </span>
            <span
              className={`font-mono text-lg font-bold tabular-nums leading-none ${
                item.flash ? 'spares-alert-flash' : item.accentText
              }`}
            >
              {item.value}
            </span>
          </button>
        ))}
      </div>

      {/* High-Density 2-Column Live Operational Data */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        {/* Left: Active Repairs Table */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 xl:col-span-8">
          <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
            <div className="flex items-center gap-2 shrink-0">
              <Wrench className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Riparazioni suggerite
              </h2>
              <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                · {counts.activeRepairs}
              </span>
            </div>
            <div
              data-testid="dashboard-repairs-header-actions"
              className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
            >
              <div className="min-w-[160px] flex-1 basis-[180px]">
                <GlobalSearchBar
                  repairs={repairs}
                  customers={customers}
                  spares={spares}
                  appointments={appointments}
                  reminders={reminders}
                  statuses={statuses}
                  customerFields={customerFields}
                  onSelectSearchResult={onSelectSearchResult}
                  onSearchRepairsInList={onSearchRepairsInList}
                  dropdownPlacement="bottom-left"
                  placeholder="Cerca ovunque..."
                  inputId="dashboard-inline-global-search"
                  compact
                />
              </div>
              <button
                type="button"
                data-testid="dashboard-repairs-new-acceptance-btn"
                onClick={onStartNewAcceptance}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
              >
                <PlusCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Riparazione completa</span>
              </button>
              <button
                type="button"
                data-testid="dashboard-quick-repair-btn"
                onClick={onStartQuickRepair}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
              >
                <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Riparazione veloce</span>
              </button>
            </div>
          </div>

          {suggestedActiveRepairs.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              Nessuna riparazione attiva al momento. Clicca «Riparazione completa» per registrare la prima scheda.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-b-xl">
              <table
                data-testid="dashboard-recent-repairs-table"
                className="w-full table-fixed border-collapse text-left text-xs"
              >
                <colgroup>
                  <col className="w-[15%]" />
                  <col className="w-[17%]" />
                  <col className="w-[19%]" />
                  <col className="w-[24%]" />
                  <col className="w-[13%]" />
                  <col className="w-[12%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="px-2.5 py-2 whitespace-nowrap">Scheda</th>
                    <th className="px-2.5 py-2 whitespace-nowrap">Cliente</th>
                    <th className="px-2.5 py-2 whitespace-nowrap">Dispositivo</th>
                    <th className="px-2.5 py-2">Difetto</th>
                    <th className="px-2.5 py-2 whitespace-nowrap">Stato</th>
                    <th className="px-2.5 py-2 text-right whitespace-nowrap">Preventivo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {suggestedActiveRepairs.map((ticket) => {
                    const status = statusMap.get(ticket.statusId);
                    const customerName = `${ticket.customerLastName} ${ticket.customerFirstName}`.trim() || '—';
                    const deviceLabel = `${ticket.brand} ${ticket.model}`.trim() || ticket.deviceType || '—';
                    const { quoteAmount } = getRepairListAmounts(ticket);
                    return (
                      <tr
                        key={ticket.id}
                        onClick={() => onOpenRepair(ticket.id)}
                        className="cursor-pointer transition-colors hover:bg-blue-50/50 dark:hover:bg-blue-950/25"
                      >
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          <div className="truncate font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {ticket.ticketNumber}
                          </div>
                          <div className="font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                            {formatAcceptanceDateTime(ticket.createdAt).split(',')[0]}
                          </div>
                        </td>
                        <td className="truncate px-2.5 py-2 font-semibold text-slate-800 dark:text-slate-100">
                          {customerName}
                        </td>
                        <td className="truncate px-2.5 py-2 text-slate-700 dark:text-slate-300">
                          {deviceLabel}
                        </td>
                        <td className="truncate px-2.5 py-2 text-slate-600 dark:text-slate-400">
                          {ticket.reportedIssue || '—'}
                        </td>
                        <td className="truncate px-2.5 py-2 whitespace-nowrap">
                          <span
                            className="inline-flex items-center text-[11px] font-semibold"
                            style={{ color: status?.color || '#2563eb' }}
                          >
                            {status?.label || ticket.statusId}
                          </span>
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {quoteAmount !== null && quoteAmount > 0 ? formatEuro(quoteAmount) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right: Usato + Pending Orders + Appointments & Reminders */}
        <div className="space-y-3 xl:col-span-4">
          {/* Usato */}
          <section
            data-testid="dashboard-card-usato"
            className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => onNavigate('usato')}
                className="flex items-center gap-2 text-left group cursor-pointer"
              >
                <Repeat className="h-4 w-4 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
                  Usato
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  · {counts.usedPurchases}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('usato')}
                className="text-xs font-semibold text-[var(--app-accent)] hover:underline whitespace-nowrap cursor-pointer"
              >
                Apri
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              <button
                type="button"
                onClick={() => onNavigate('usato_valutazione')}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                      Valutazione usato
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {usedValuationLinksCount}{' '}
                      {usedValuationLinksCount === 1 ? 'portale configurato' : 'portali configurati'}
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('usato_acquisto')}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Smartphone className="h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                      Acquisto usato
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      Caricamento dati, documenti e pagamento
                    </p>
                  </div>
                </div>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Ordini da effettuare */}
          <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <PackageOpen className="h-4 w-4 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Ordini da effettuare
                </h2>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                  · {counts.totalOrdersToPlace}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('ordini')}
                className="text-xs font-semibold text-[var(--app-accent)] hover:underline whitespace-nowrap"
              >
                Gestisci
              </button>
            </div>

            {pendingOrders.length === 0 ? (
              <p className="px-3.5 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                Nessun ricambio o accessorio da ordinare.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {pendingOrders.map((item) => {
                  const accessory = isAccessoryOrder(item);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(accessory ? 'ordini_banco' : 'ordini_laboratorio')
                        }
                        className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                            {accessory
                              ? item.model || item.notes || item.category
                              : `${item.category} ${item.brand} ${item.model}`.trim()}
                          </p>
                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {accessory ? 'Ordine al banco' : 'Laboratorio'}
                            {item.customerName ? ` · ${item.customerName}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0">
                          {accessory ? (
                            <ShoppingBag className="h-3.5 w-3.5 text-fuchsia-500" aria-hidden="true" />
                          ) : (
                            <PackageOpen className="h-3.5 w-3.5 text-violet-500" aria-hidden="true" />
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Appuntamenti e Promemoria */}
          <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Appuntamenti e Promemoria
                </h2>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigate('appuntamenti')}
                  className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  Agenda
                </button>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  /
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('promemoria')}
                  className="font-semibold text-cyan-600 dark:text-cyan-400 hover:underline"
                >
                  Note
                </button>
              </div>
            </div>

            {activeAppointments.length === 0 && activeReminders.length === 0 ? (
              <p className="px-3.5 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                Nessun appuntamento o promemoria attivo.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {activeAppointments.map((app) => (
                  <li key={`app-${app.id}`}>
                    <button
                      type="button"
                      onClick={() => onNavigate('appuntamenti')}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {app.customerName || 'Appuntamento'}
                        </p>
                        <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {app.deviceModel || app.reason || 'Intervento programmato'}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {formatShortIsoDate(app.date)} · {app.timeSlot || '--:--'}
                      </span>
                    </button>
                  </li>
                ))}
                {activeReminders.map((rem) => (
                  <li key={`rem-${rem.id}`}>
                    <button
                      type="button"
                      onClick={() => onNavigate('promemoria')}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {rem.activity || rem.customerName || 'Promemoria'}
                        </p>
                        {rem.customerName && (
                          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {rem.customerName}
                            {rem.date ? ` · ${formatShortIsoDate(rem.date)}` : ''}
                          </p>
                        )}
                      </div>
                      <BellRing className="h-3.5 w-3.5 shrink-0 text-cyan-500" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
