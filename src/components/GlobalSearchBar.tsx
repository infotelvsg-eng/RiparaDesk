import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  BookUser,
  CalendarDays,
  FileSpreadsheet,
  PackageOpen,
  Search,
  ShoppingBag,
  Wrench,
  X,
} from 'lucide-react';
import {
  DASHBOARD_SEARCH_MIN_CHARS,
  searchAllWorkspaceData,
  type UniversalSearchCategory,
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

interface GlobalSearchBarProps {
  repairs: RepairTicket[];
  customers: Customer[];
  spares: SparePart[];
  appointments: Appointment[];
  reminders: Reminder[];
  statuses: StatusConfig[];
  customerFields?: CustomerFieldConfig[];
  onSelectSearchResult: (result: UniversalSearchResult) => void;
  onSearchRepairsInList: (query: string) => void;
  dropdownPlacement?: 'bottom-right' | 'bottom-left' | 'sidebar-right';
  placeholder?: string;
  inputId?: string;
  compact?: boolean;
}

const SEARCH_CATEGORY_ORDER: UniversalSearchCategory[] = [
  'riparazioni',
  'clienti',
  'ordini_laboratorio',
  'ordini_banco',
  'preventivi',
  'appuntamenti',
  'promemoria',
];

const SEARCH_CATEGORY_META: Record<
  UniversalSearchCategory,
  {
    shortLabel: string;
    chipLabel: string;
    icon: typeof Wrench;
    badgeClass: string;
    iconBgClass: string;
  }
> = {
  riparazioni: {
    shortLabel: 'Riparazioni',
    chipLabel: 'Riparazione',
    icon: Wrench,
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    iconBgClass: 'bg-blue-100 text-blue-700 dark:bg-blue-950/80 dark:text-blue-300',
  },
  clienti: {
    shortLabel: 'Rubrica',
    chipLabel: 'Rubrica clienti',
    icon: BookUser,
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    iconBgClass: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300',
  },
  ordini_laboratorio: {
    shortLabel: 'Ordini lab',
    chipLabel: 'Ordine laboratorio',
    icon: PackageOpen,
    badgeClass:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
    iconBgClass: 'bg-violet-100 text-violet-700 dark:bg-violet-950/80 dark:text-violet-300',
  },
  ordini_banco: {
    shortLabel: 'Ordini banco',
    chipLabel: 'Ordine al banco',
    icon: ShoppingBag,
    badgeClass:
      'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:border-fuchsia-800',
    iconBgClass: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-950/80 dark:text-fuchsia-300',
  },
  preventivi: {
    shortLabel: 'Preventivi',
    chipLabel: 'Preventivo / Listino',
    icon: FileSpreadsheet,
    badgeClass:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    iconBgClass: 'bg-amber-100 text-amber-700 dark:bg-amber-950/80 dark:text-amber-300',
  },
  appuntamenti: {
    shortLabel: 'Appuntamenti',
    chipLabel: 'Appuntamento',
    icon: CalendarDays,
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    iconBgClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300',
  },
  promemoria: {
    shortLabel: 'Promemoria',
    chipLabel: 'Promemoria',
    icon: BellRing,
    badgeClass:
      'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800',
    iconBgClass: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950/80 dark:text-cyan-300',
  },
};

export function GlobalSearchBar({
  repairs,
  customers,
  spares,
  appointments,
  reminders,
  statuses,
  customerFields,
  onSelectSearchResult,
  onSearchRepairsInList,
  dropdownPlacement = 'bottom-right',
  placeholder = 'Cerca ovunque (min. 3 car.): schede, IMEI, clienti, ordini, preventivi...',
  inputId = 'dashboard-repair-search',
  compact = false,
}: GlobalSearchBarProps) {
  const isSidebarPlacement = dropdownPlacement === 'sidebar-right';
  const isCompactPadding = isSidebarPlacement || compact;
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<
    UniversalSearchCategory | 'all'
  >('all');
  const [activeResultIndex, setActiveResultIndex] = useState(0);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDownOutside = (event: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDownOutside);
    return () => document.removeEventListener('mousedown', handlePointerDownOutside);
  }, []);

  const trimmedSearchQuery = searchQuery.trim();
  const isSearchReady = trimmedSearchQuery.length >= DASHBOARD_SEARCH_MIN_CHARS;

  const universalSearch = useMemo(
    () =>
      searchAllWorkspaceData(
        {
          repairs,
          customers,
          spares,
          appointments,
          reminders,
          statuses,
          customerFields,
        },
        isSearchReady ? trimmedSearchQuery : ''
      ),
    [
      repairs,
      customers,
      spares,
      appointments,
      reminders,
      statuses,
      customerFields,
      isSearchReady,
      trimmedSearchQuery,
    ]
  );

  useEffect(() => {
    if (
      activeCategoryFilter !== 'all' &&
      universalSearch.countsByCategory[activeCategoryFilter] === 0
    ) {
      setActiveCategoryFilter('all');
    }
    setActiveResultIndex(0);
  }, [searchQuery, activeCategoryFilter, universalSearch.countsByCategory]);

  const visibleResults = useMemo(() => {
    const list =
      activeCategoryFilter === 'all'
        ? universalSearch.results
        : universalSearch.results.filter((r) => r.category === activeCategoryFilter);
    return list.slice(0, 16);
  }, [universalSearch.results, activeCategoryFilter]);

  const matchedCategories = useMemo(
    () => SEARCH_CATEGORY_ORDER.filter((cat) => universalSearch.countsByCategory[cat] > 0),
    [universalSearch.countsByCategory]
  );

  const showDropdown = searchFocused && isSearchReady;

  const handleSelectResult = (item: UniversalSearchResult) => {
    setSearchFocused(false);
    onSelectSearchResult(item);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setSearchFocused(false);
      return;
    }
    if (!isSearchReady) {
      if (e.key === 'Enter') {
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'ArrowDown' && visibleResults.length > 0) {
      e.preventDefault();
      setSearchFocused(true);
      setActiveResultIndex((prev) => (prev + 1) % visibleResults.length);
      return;
    }
    if (e.key === 'ArrowUp' && visibleResults.length > 0) {
      e.preventDefault();
      setSearchFocused(true);
      setActiveResultIndex((prev) => (prev - 1 + visibleResults.length) % visibleResults.length);
      return;
    }
    if (e.key === 'Enter' && isSearchReady) {
      e.preventDefault();
      if (visibleResults.length > 0) {
        const chosen = visibleResults[activeResultIndex] ?? visibleResults[0];
        handleSelectResult(chosen);
      } else {
        setSearchFocused(false);
        onSearchRepairsInList(trimmedSearchQuery);
      }
    }
  };

  return (
    <div
      ref={searchBoxRef}
      data-testid="dashboard-search-container"
      className="relative w-full"
    >
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500"
          aria-hidden="true"
        />
        <input
          id={inputId}
          data-testid={inputId}
          type="text"
          role="searchbox"
          autoComplete="off"
          aria-label="Cerca ovunque in schede, clienti, preventivi, ordini, appuntamenti e promemoria"
          value={searchQuery}
          onFocus={() => setSearchFocused(true)}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setSearchFocused(true);
          }}
          onKeyDown={handleSearchKeyDown}
          placeholder={placeholder}
          className={`h-8 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-800/80 pl-8 ${
            trimmedSearchQuery.length > 0
              ? isSearchReady
                ? 'pr-14'
                : isCompactPadding
                  ? 'pr-16'
                  : 'pr-32'
              : 'pr-3'
          } text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors focus:border-[var(--app-accent)] focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/20`}
        />
        {trimmedSearchQuery.length > 0 && (
          <div className="absolute right-1.5 flex items-center gap-1">
            {isSearchReady ? (
              <span
                data-testid="dashboard-search-total-badge"
                className="rounded bg-slate-200/80 dark:bg-slate-700 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-slate-700 dark:text-slate-200"
              >
                {universalSearch.totalCount}
              </span>
            ) : (
              <span
                data-testid="dashboard-search-min-chars-hint"
                className="rounded bg-slate-200/80 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-300 whitespace-nowrap"
              >
                {isCompactPadding ? `${DASHBOARD_SEARCH_MIN_CHARS}+` : `Min. ${DASHBOARD_SEARCH_MIN_CHARS} car.`}
              </span>
            )}
            <button
              type="button"
              aria-label="Cancella ricerca globale"
              onClick={() => {
                setSearchQuery('');
                setActiveCategoryFilter('all');
              }}
              className="inline-flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {showDropdown && (
        <div
          role="listbox"
          aria-label="Risultati ricerca globale"
          data-testid="dashboard-search-results"
          className={`absolute z-50 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl ${
            isSidebarPlacement
              ? 'bottom-full left-0 mb-1.5 w-[min(90vw,540px)] lg:bottom-0 lg:left-full lg:mb-0 lg:ml-2 lg:w-[min(calc(100vw-250px),620px)]'
              : dropdownPlacement === 'bottom-left'
                ? 'left-0 top-full mt-1.5 w-[min(92vw,520px)]'
                : 'right-0 top-full mt-1.5 w-[min(92vw,640px)]'
          }`}
        >
          {universalSearch.totalCount === 0 ? (
            <div className="px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
              Nessun dato trovato in schede, preventivi, ordini, appuntamenti, promemoria o rubrica
              per «{searchQuery.trim()}».
            </div>
          ) : (
            <>
              <div
                data-testid="dashboard-search-category-tabs"
                className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-3 py-2"
              >
                <button
                  type="button"
                  data-testid="dashboard-search-tab-all"
                  onClick={() => {
                    setActiveCategoryFilter('all');
                    setActiveResultIndex(0);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    activeCategoryFilter === 'all'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <span>Tutti</span>
                  <span className="font-mono tabular-nums opacity-80">
                    {universalSearch.totalCount}
                  </span>
                </button>

                {matchedCategories.map((cat) => {
                  const meta = SEARCH_CATEGORY_META[cat];
                  const CatIcon = meta.icon;
                  const isActive = activeCategoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      data-testid={`dashboard-search-tab-${cat}`}
                      onClick={() => {
                        setActiveCategoryFilter(cat);
                        setActiveResultIndex(0);
                      }}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        isActive
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                          : `${meta.badgeClass} hover:opacity-90`
                      }`}
                    >
                      <CatIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{meta.shortLabel}</span>
                      <span className="font-mono tabular-nums opacity-85">
                        {universalSearch.countsByCategory[cat]}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="max-h-[360px] divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto">
                {visibleResults.map((item, idx) => {
                  const meta = SEARCH_CATEGORY_META[item.category];
                  const ItemIcon = meta.icon;
                  const isHighlighted = idx === activeResultIndex;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isHighlighted}
                      data-testid="dashboard-search-item"
                      data-search-category={item.category}
                      onMouseEnter={() => setActiveResultIndex(idx)}
                      onClick={() => handleSelectResult(item)}
                      className={`flex w-full items-start gap-3 px-3.5 py-2 text-left transition-colors ${
                        isHighlighted
                          ? 'bg-slate-100/90 dark:bg-slate-800/90'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${meta.iconBgClass}`}
                      >
                        <ItemIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${meta.badgeClass}`}
                            >
                              {meta.chipLabel}
                            </span>
                            <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </span>
                          </div>

                          {item.badgeLabel && (
                            <span
                              className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                              style={
                                item.badgeColor
                                  ? {
                                      backgroundColor: `${item.badgeColor}18`,
                                      color: item.badgeColor,
                                    }
                                  : undefined
                              }
                            >
                              {item.badgeLabel}
                            </span>
                          )}
                        </div>

                        {item.subtitle && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-400">
                            {item.subtitle}
                          </p>
                        )}

                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                            Trovato in {item.matchedField}:
                          </span>
                          <span className="truncate font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {item.matchedSnippet}
                          </span>
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/50 px-3.5 py-2 text-xs">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {universalSearch.totalCount}{' '}
                  {universalSearch.totalCount === 1 ? 'risultato' : 'risultati'} in{' '}
                  {matchedCategories.length}{' '}
                  {matchedCategories.length === 1 ? 'area' : 'aree'} · ↑↓ e Invio per aprire
                </span>

                {universalSearch.countsByCategory.riparazioni > 0 && (
                  <button
                    type="button"
                    data-testid="dashboard-search-open-repairs-list"
                    onClick={() => {
                      setSearchFocused(false);
                      onSearchRepairsInList(searchQuery.trim());
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-[var(--app-accent)] hover:underline"
                  >
                    <span>
                      Apri in Lista riparazioni ({universalSearch.countsByCategory.riparazioni})
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
