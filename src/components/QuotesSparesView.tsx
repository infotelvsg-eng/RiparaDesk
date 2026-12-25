import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  BatteryCharging,
  Calculator,
  Calendar,
  Camera,
  ChevronDown,
  Clock,
  Columns3,
  Copy,
  Cpu,
  Download,
  Edit2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  GripVertical,
  Layers,
  LayoutGrid,
  PackagePlus,
  PlugZap,
  Plus,
  Power,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Volume2,
  Wifi,
  Wrench,
  X,
} from 'lucide-react';
import {
  calculateAutoQuoteCustomerPrice,
  DEFAULT_DEVICE_BRANDS,
  DEFAULT_QUOTE_COLUMNS,
  DEFAULT_SPARE_CATEGORIES,
  DEFAULT_SPARE_QUALITIES,
  diffItalianCalendarDays,
  filterPresetSuggestions,
  formatEuro,
  getInitialQuotePurchaseFields,
  getItalianDateInputValue,
  getVisiblePresets,
  isAccessoryOrder,
  LABOR_DIFFICULTY_TIERS,
  QUOTE_PURCHASE_VAT_RATE,
  resolveQuotePurchaseVatState,
  normalizeDeviceBrands,
  normalizeDeviceModels,
  normalizeHiddenDeviceBrands,
  normalizeHiddenSpareCategories,
  normalizeHiddenSpareQualities,
  normalizePresetList,
  normalizeQuoteColumns,
  normalizeSpareCategories,
  normalizeSpareQualities,
  type QuoteSpareAvailability,
} from '../../shared/logic';
import type {
  QuoteColumnConfig,
  QuoteColumnKey,
  ShopSettings,
  SparePart,
  SparePartStatus,
} from '../../shared/types';
import {
  buildSparesExportFilename,
  generateSparesListExcel,
  generateSparesListPdf,
} from '../../shared/quotePdf';
import { EuroPriceInput } from './EuroPriceInput';
import { ManagePresetsModal } from './ManagePresetsModal';
import {
  usePresetSuggestionPrompt,
  type PresetListKey,
} from './PresetSuggestionPromptProvider';
import { QuoteWhatsAppModal, type QuoteWhatsAppDraft } from './QuoteWhatsAppModal';
import { WhatsAppIcon } from './WhatsAppCommunicationModal';

interface QuotesSparesViewProps {
  spares: SparePart[];
  settings: ShopSettings;
  onSaveSettings: (settings: ShopSettings) => Promise<void>;
  initialStatusFilter?: SparePartStatus | 'all';
  onSaveSpare: (spare: Partial<SparePart>) => Promise<SparePart>;
  onDeleteSpare: (spare: SparePart) => void;
  onOpenOrders?: () => void;
  externalSearchQuery?: string;
  externalSearchNonce?: number;
  onGoBack?: () => void;
  backTargetLabel?: string;
}

const STATUS_META: Record<SparePartStatus, { label: string; colorClass: string }> = {
  da_ordinare: {
    label: 'Da ordinare',
    colorClass:
      'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300',
  },
  ordinato: {
    label: 'Ordinato',
    colorClass:
      'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300',
  },
  disponibile: {
    label: 'Disponibile',
    colorClass:
      'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300',
  },
  non_disponibile: {
    label: 'Non disponibile',
    colorClass:
      'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 text-red-800 dark:text-red-300',
  },
  consegnato: {
    label: 'Consegnato',
    colorClass:
      'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200',
  },
};

const STATUS_OPTIONS: SparePartStatus[] = [
  'da_ordinare',
  'ordinato',
  'disponibile',
  'non_disponibile',
];

type InlineEditableQuoteField = Exclude<QuoteColumnKey, 'status'>;

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function formatInlineEuroDraft(value?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '';
  return value % 1 === 0 ? String(value) : value.toFixed(2).replace('.', ',');
}

function parseInlineEuroInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/€/g, '').replace(/\s+/g, '');
  if (!cleaned) return 0;
  let normalized = cleaned;
  if (normalized.includes('.') && normalized.includes(',')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  } else {
    normalized = normalized.replace(',', '.');
  }
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return roundMoney(parsed);
}

function normalizeCategoryKey(value?: string): string {
  return (value || '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('it-IT');
}

function CategoryTypeIcon({
  category,
  className = 'h-3.5 w-3.5 shrink-0',
}: {
  category: string;
  className?: string;
}) {
  const key = normalizeCategoryKey(category);
  if (
    key.includes('SCHERMO') ||
    key.includes('DISPLAY') ||
    key.includes('LCD') ||
    key.includes('OLED') ||
    key.includes('TOUCH') ||
    key.includes('VETRO')
  ) {
    return <Smartphone className={className} aria-hidden="true" />;
  }
  if (key.includes('BATTERIA')) {
    return <BatteryCharging className={className} aria-hidden="true" />;
  }
  if (
    key.includes('CONNETTORE') ||
    key.includes('RICARICA') ||
    key.includes('USB') ||
    key.includes('PORTA') ||
    key.includes('CAVO')
  ) {
    return <PlugZap className={className} aria-hidden="true" />;
  }
  if (key.includes('FOTOCAMERA') || key.includes('CAMERA') || key.includes('LENTE')) {
    return <Camera className={className} aria-hidden="true" />;
  }
  if (
    key.includes('SCOCCA') ||
    key.includes('BACKCOVER') ||
    key.includes('FRAME') ||
    key.includes('COVER') ||
    key.includes('CHASSIS')
  ) {
    return <Layers className={className} aria-hidden="true" />;
  }
  if (
    key.includes('ALTOPARLANTE') ||
    key.includes('MICROFONO') ||
    key.includes('AUDIO') ||
    key.includes('SPEAKER') ||
    key.includes('EARPIECE')
  ) {
    return <Volume2 className={className} aria-hidden="true" />;
  }
  if (key.includes('TASTO') || key.includes('POWER') || key.includes('PULSANTE')) {
    return <Power className={className} aria-hidden="true" />;
  }
  if (
    key.includes('SCHEDA') ||
    key.includes('MADRE') ||
    key.includes('CHIP') ||
    key.includes('CPU') ||
    key.includes('IC')
  ) {
    return <Cpu className={className} aria-hidden="true" />;
  }
  if (key.includes('WIFI') || key.includes('ANTENNA') || key.includes('SEGNALE')) {
    return <Wifi className={className} aria-hidden="true" />;
  }
  return <Wrench className={className} aria-hidden="true" />;
}

interface CustomizableSuggestionFieldProps {
  id: string;
  label: string;
  required?: boolean;
  value: string;
  placeholder: string;
  allSuggestions: string[];
  visibleQuickPicks: string[];
  customizeLabel: string;
  customizeTestId: string;
  renderItemIcon?: (item: string) => ReactNode;
  presetKey?: PresetListKey;
  onChange: (nextValue: string) => void;
  onOpenCustomize: () => void;
}

function CustomizableSuggestionField({
  id,
  label,
  required = false,
  value,
  placeholder,
  allSuggestions,
  visibleQuickPicks,
  customizeLabel,
  customizeTestId,
  renderItemIcon,
  presetKey,
  onChange,
  onOpenCustomize,
}: CustomizableSuggestionFieldProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const focusValueRef = useRef(value);
  const { promptAddPresetIfMissing } = usePresetSuggestionPrompt();

  const normalizedValue = normalizeCategoryKey(value);

  const matches = useMemo(
    () => filterPresetSuggestions(allSuggestions, value),
    [allSuggestions, value]
  );

  const showDropdown = dropdownOpen && matches.length > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          {label}
          {required && <span className="ml-0.5 text-red-600 dark:text-red-400">*</span>}
        </label>
        <button
          type="button"
          data-testid={customizeTestId}
          onClick={onOpenCustomize}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-[var(--app-accent)] hover:bg-[var(--app-accent-soft)] whitespace-nowrap"
        >
          <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
          <span>{customizeLabel}</span>
        </button>
      </div>

      <div className="relative">
        <input
          id={id}
          type="text"
          required={required}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={`${id}-listbox`}
          value={value}
          placeholder={placeholder}
          onFocus={() => {
            focusValueRef.current = value;
            setDropdownOpen(true);
            setActiveIndex(-1);
          }}
          onBlur={() => {
            setDropdownOpen(false);
            setActiveIndex(-1);
            if (
              presetKey &&
              value.trim() &&
              value.trim() !== focusValueRef.current.trim()
            ) {
              promptAddPresetIfMissing({
                key: presetKey,
                value,
                existingSuggestions: allSuggestions,
              });
            }
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setDropdownOpen(true);
            setActiveIndex(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (!dropdownOpen) {
                setDropdownOpen(true);
                setActiveIndex(matches.length > 0 ? 0 : -1);
              } else if (matches.length > 0) {
                setActiveIndex((prev) => (prev < matches.length - 1 ? prev + 1 : 0));
              }
            } else if (e.key === 'ArrowUp' && showDropdown) {
              e.preventDefault();
              setActiveIndex((prev) => (prev > 0 ? prev - 1 : matches.length - 1));
            } else if (e.key === 'Enter' && showDropdown && activeIndex >= 0) {
              const chosen = matches[activeIndex];
              if (chosen) {
                e.preventDefault();
                onChange(chosen);
                setDropdownOpen(false);
                setActiveIndex(-1);
              }
            } else if (e.key === 'Escape' && dropdownOpen) {
              e.preventDefault();
              setDropdownOpen(false);
              setActiveIndex(-1);
            }
          }}
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
        />

        {showDropdown && (
          <ul
            id={`${id}-listbox`}
            role="listbox"
            className="absolute left-0 right-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 shadow-lg"
          >
            {matches.map((item, idx) => {
              const isHighlighted = idx === activeIndex;
              const isSelected = normalizedValue === item;
              return (
                <li
                  key={item}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(item);
                    setDropdownOpen(false);
                    setActiveIndex(-1);
                  }}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isHighlighted
                      ? 'bg-[var(--app-accent)] text-white'
                      : isSelected
                        ? 'bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {renderItemIcon?.(item)}
                  <span className="truncate">{item}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {visibleQuickPicks.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {visibleQuickPicks.map((item) => {
            const isSelected = normalizedValue === item;
            return (
              <button
                key={item}
                type="button"
                onClick={() => onChange(item)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                  isSelected
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {renderItemIcon?.(item)}
                <span>{item}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface QuickCalcComboFieldProps {
  id: string;
  testId: string;
  label: string;
  value: string;
  placeholder: string;
  suggestions: string[];
  renderItemIcon?: (item: string) => ReactNode;
  presetKey?: PresetListKey;
  onChange: (nextValue: string) => void;
}

function QuickCalcComboField({
  id,
  testId,
  label,
  value,
  placeholder,
  suggestions,
  renderItemIcon,
  presetKey,
  onChange,
}: QuickCalcComboFieldProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showAllMenu, setShowAllMenu] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const focusValueRef = useRef(value);
  const { promptAddPresetIfMissing } = usePresetSuggestionPrompt();

  const normalizedValue = value.trim().toLocaleLowerCase('it-IT');

  const matches = useMemo(() => {
    if (showAllMenu || !normalizedValue) return suggestions;
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const item of suggestions) {
      const lower = item.toLocaleLowerCase('it-IT');
      if (lower.startsWith(normalizedValue)) {
        startsWith.push(item);
      } else if (lower.includes(normalizedValue)) {
        contains.push(item);
      }
    }
    return [...startsWith, ...contains];
  }, [suggestions, normalizedValue, showAllMenu]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
        setShowAllMenu(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [dropdownOpen]);

  const showDropdown = dropdownOpen && matches.length > 0;

  return (
    <div ref={containerRef} className="min-w-0">
      <div className="flex h-5 items-center justify-between gap-1.5">
        <label
          htmlFor={id}
          className="block truncate text-xs font-semibold leading-none text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
        {value.trim() !== '' && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              focusValueRef.current = '';
              onChange('');
              setShowAllMenu(true);
              setActiveIndex(-1);
            }}
            className="rounded px-1.5 py-0.5 text-[11px] font-semibold leading-none text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 whitespace-nowrap"
          >
            Pulisci
          </button>
        )}
      </div>

      <div className="relative mt-1">
        <input
          ref={inputRef}
          id={id}
          data-testid={testId}
          type="text"
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={`${id}-listbox`}
          value={value}
          placeholder={placeholder}
          onFocus={() => {
            focusValueRef.current = value;
            setDropdownOpen(true);
            setShowAllMenu(!value.trim());
            setActiveIndex(-1);
          }}
          onBlur={() => {
            setDropdownOpen(false);
            setShowAllMenu(false);
            setActiveIndex(-1);
            if (
              presetKey &&
              value.trim() &&
              value.trim() !== focusValueRef.current.trim()
            ) {
              promptAddPresetIfMissing({
                key: presetKey,
                value,
                existingSuggestions: suggestions,
              });
            }
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setDropdownOpen(true);
            setShowAllMenu(false);
            setActiveIndex(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (!dropdownOpen) {
                setDropdownOpen(true);
                setShowAllMenu(!value.trim());
                setActiveIndex(matches.length > 0 ? 0 : -1);
              } else if (matches.length > 0) {
                setActiveIndex((prev) => (prev < matches.length - 1 ? prev + 1 : 0));
              }
            } else if (e.key === 'ArrowUp' && showDropdown) {
              e.preventDefault();
              setActiveIndex((prev) => (prev > 0 ? prev - 1 : matches.length - 1));
            } else if (e.key === 'Enter' && showDropdown && activeIndex >= 0) {
              const chosen = matches[activeIndex];
              if (chosen) {
                e.preventDefault();
                focusValueRef.current = chosen;
                onChange(chosen);
                setDropdownOpen(false);
                setShowAllMenu(false);
                setActiveIndex(-1);
              }
            } else if (e.key === 'Enter') {
              if (dropdownOpen) {
                setDropdownOpen(false);
                setShowAllMenu(false);
                setActiveIndex(-1);
              }
              if (
                presetKey &&
                value.trim() &&
                value.trim() !== focusValueRef.current.trim()
              ) {
                e.preventDefault();
                focusValueRef.current = value;
                promptAddPresetIfMissing({
                  key: presetKey,
                  value,
                  existingSuggestions: suggestions,
                });
              }
            } else if (e.key === 'Escape' && dropdownOpen) {
              e.preventDefault();
              setDropdownOpen(false);
              setShowAllMenu(false);
              setActiveIndex(-1);
            }
          }}
          className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 pl-3 pr-8 text-sm font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
        />

        {suggestions.length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Apri menu ${label}`}
            data-testid={`${testId}-menu-toggle`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (dropdownOpen && showAllMenu) {
                setDropdownOpen(false);
                setShowAllMenu(false);
                setActiveIndex(-1);
              } else {
                setDropdownOpen(true);
                setShowAllMenu(true);
                setActiveIndex(-1);
                inputRef.current?.focus();
              }
            }}
            className="absolute right-1 top-1/2 flex h-8 w-7 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform ${showDropdown ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        )}

        {showDropdown && (
          <ul
            id={`${id}-listbox`}
            role="listbox"
            className="absolute left-0 right-0 top-full z-40 mt-1 max-h-52 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 shadow-xl"
          >
            {matches.map((item, idx) => {
              const isHighlighted = idx === activeIndex;
              const isSelected = normalizedValue !== '' && item.toLocaleLowerCase('it-IT') === normalizedValue;
              return (
                <li
                  key={item}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    focusValueRef.current = item;
                    onChange(item);
                    setDropdownOpen(false);
                    setShowAllMenu(false);
                    setActiveIndex(-1);
                  }}
                  className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isHighlighted
                      ? 'bg-[var(--app-accent)] text-white'
                      : isSelected
                        ? 'bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                        : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {renderItemIcon?.(item)}
                  <span className="truncate">{item}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

interface QuickCalcLaborFieldProps {
  id: string;
  rowIndex: number;
  value: number;
  onChange: (nextCost: number) => void;
}

function QuickCalcLaborField({
  id,
  rowIndex,
  value,
  onChange,
}: QuickCalcLaborFieldProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isFirst = rowIndex === 0;

  const matchedTier = useMemo(
    () => LABOR_DIFFICULTY_TIERS.find((t) => roundMoney(t.cost) === roundMoney(value)) ?? null,
    [value]
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative min-w-0">
      <div className="flex h-5 items-center justify-between gap-1">
        <label
          htmlFor={id}
          className="inline-flex min-w-0 items-center gap-1 text-xs font-semibold leading-none text-slate-700 dark:text-slate-300"
        >
          <Clock className="h-3 w-3 shrink-0 text-[var(--app-accent)]" aria-hidden="true" />
          <span className="truncate">Difficoltà / Tempo</span>
        </label>
      </div>

      <button
        id={id}
        type="button"
        data-testid={
          isFirst ? 'quick-calc-labor-trigger' : `quick-calc-labor-trigger-${rowIndex}`
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        title={
          matchedTier
            ? `${matchedTier.level} (${matchedTier.timeLabel}) — Manodopera ${matchedTier.cost} € · Clicca per modificare`
            : `Manodopera personalizzata: ${formatEuro(value)} · Clicca per modificare`
        }
        className={`mt-1 flex h-10 w-full items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left transition-colors ${
          open
            ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]/70 text-slate-900 dark:text-slate-100 ring-2 ring-[var(--app-accent)]/15'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:border-[var(--app-accent)]'
        }`}
      >
        <div className="min-w-0 leading-tight">
          <div className="flex items-baseline gap-1">
            <span className="font-mono text-xs font-bold tabular-nums text-[var(--app-accent)]">
              {matchedTier ? `${matchedTier.cost} €` : formatEuro(value)}
            </span>
            <span className="truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              {matchedTier ? matchedTier.level : 'Libero'}
            </span>
          </div>
          <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
            {matchedTier ? matchedTier.timeLabel : 'Importo manuale'}
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Seleziona difficoltà o inserisci manodopera"
          data-testid={
            isFirst ? 'quick-calc-labor-popover' : `quick-calc-labor-popover-${rowIndex}`
          }
          className="absolute right-0 top-full z-40 mt-1.5 w-[21rem] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xl space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <Clock className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
              <span>Difficoltà / Tempo (Manodopera)</span>
            </span>
            <button
              type="button"
              aria-label="Chiudi opzioni manodopera"
              onClick={() => setOpen(false)}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {LABOR_DIFFICULTY_TIERS.map((tier) => {
              const isActive = roundMoney(value) === tier.cost;
              return (
                <button
                  key={tier.cost}
                  type="button"
                  data-testid={
                    isFirst
                      ? `quick-calc-tier-${tier.cost}`
                      : `quick-calc-row-${rowIndex}-tier-${tier.cost}`
                  }
                  aria-pressed={isActive}
                  onClick={() => {
                    onChange(tier.cost);
                    setOpen(false);
                  }}
                  title={`${tier.level} (${tier.timeLabel}) — Manodopera ${tier.cost} €`}
                  className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-2 text-center transition-colors ${
                    isActive
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white shadow-xs'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 hover:border-[var(--app-accent)]/60 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="font-mono text-xs font-bold leading-tight">{tier.cost} €</span>
                  <span
                    className={`mt-0.5 text-[10px] font-medium leading-tight truncate max-w-full ${
                      isActive ? 'text-white/95' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tier.level}
                  </span>
                  <span
                    className={`text-[9.5px] leading-tight truncate max-w-full ${
                      isActive ? 'text-white/80' : 'text-slate-400 dark:text-slate-400'
                    }`}
                  >
                    {tier.timeLabel}
                  </span>
                </button>
              );
            })}

            {/* Campo libero inserimento subito dopo 120 € */}
            <div
              className={`col-span-4 mt-1 rounded-lg border p-2.5 transition-colors ${
                !matchedTier
                  ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]/50'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50'
              }`}
            >
              <label
                htmlFor={`${id}-custom-labor`}
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
              >
                Libero inserimento (€) — oltre 120 € o importo personalizzato
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <EuroPriceInput
                  id={`${id}-custom-labor`}
                  data-testid={
                    isFirst
                      ? 'quick-calc-custom-labor-input'
                      : `quick-calc-row-${rowIndex}-custom-labor-input`
                  }
                  placeholder="Es. 140,00"
                  value={value}
                  onValueChange={(val) => onChange(val)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setOpen(false);
                    }
                  }}
                  className="h-9 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                />
                <button
                  type="button"
                  data-testid={
                    isFirst
                      ? 'quick-calc-custom-labor-apply'
                      : `quick-calc-row-${rowIndex}-custom-labor-apply`
                  }
                  onClick={() => setOpen(false)}
                  className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)]"
                >
                  Applica
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function QuotesSparesView({
  spares,
  settings,
  onSaveSettings,
  initialStatusFilter = 'all',
  onSaveSpare,
  onDeleteSpare,
  externalSearchQuery,
  externalSearchNonce = 0,
  onGoBack,
  backTargetLabel = '',
}: QuotesSparesViewProps) {
  const { promptAddPresetIfMissing } = usePresetSuggestionPrompt();
  const [query, setQuery] = useState(externalSearchQuery ?? '');
  const [statusFilter, setStatusFilter] = useState<SparePartStatus | 'all'>(initialStatusFilter);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [editing, setEditing] = useState<Partial<SparePart> | null>(null);
  const [purchaseExclVatInput, setPurchaseExclVatInput] = useState<number>(0);
  const [purchaseInclVatInput, setPurchaseInclVatInput] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [justDuplicatedId, setJustDuplicatedId] = useState<string | null>(null);
  const [activeCell, setActiveCell] = useState<{
    id: string;
    field: InlineEditableQuoteField;
  } | null>(null);
  const [inlineDraft, setInlineDraft] = useState<string>('');
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null);
  const skipBlurCellKeyRef = useRef<string | null>(null);
  const inlineDraftRef = useRef<string>('');
  const pendingRowPatchesRef = useRef<Map<string, Partial<SparePart>>>(new Map());
  const [formError, setFormError] = useState('');
  const [rowError, setRowError] = useState('');

  const [manageModal, setManageModal] = useState<'category' | 'brand' | 'quality' | null>(null);
  const [showColumnsModal, setShowColumnsModal] = useState(false);
  const [columnsSaving, setColumnsSaving] = useState(false);
  const [columnsError, setColumnsError] = useState('');
  const [draggedColumnKey, setDraggedColumnKey] = useState<QuoteColumnKey | null>(null);
  const [dragOverColumnKey, setDragOverColumnKey] = useState<QuoteColumnKey | null>(null);

  const [showCalculator, setShowCalculator] = useState(false);
  const [calcRows, setCalcRows] = useState<
    Array<{
      id: string;
      brand: string;
      model: string;
      category: string;
      quality: string;
      purchaseExclVat: number;
      purchaseInclVat: number;
      laborCost: number;
      availability: QuoteSpareAvailability | '';
      expectedArrivalDate: string;
    }>
  >(() => [
    {
      id: 'qcalc_initial_1',
      brand: '',
      model: '',
      category: '',
      quality: '',
      purchaseExclVat: 0,
      purchaseInclVat: 0,
      laborCost: 60,
      availability: '',
      expectedArrivalDate: '',
    },
  ]);
  const [calcError, setCalcError] = useState('');
  const [whatsappQuoteDraft, setWhatsappQuoteDraft] = useState<QuoteWhatsAppDraft | null>(null);
  const [selectedSpareIds, setSelectedSpareIds] = useState<Set<string>>(() => new Set());
  const [sortConfig, setSortConfig] = useState<{
    field: 'brand' | 'model' | 'quality';
    direction: 'asc' | 'desc';
  } | null>(null);
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportScope, setExportScope] = useState<'all' | 'selected'>('all');
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    if (externalSearchNonce > 0) {
      setQuery(externalSearchQuery ?? '');
      setStatusFilter('all');
      setCategoryFilter('all');
    }
  }, [externalSearchQuery, externalSearchNonce]);

  useEffect(() => {
    if (!showColumnsModal) {
      setColumnsError('');
      setDraggedColumnKey(null);
      setDragOverColumnKey(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowColumnsModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showColumnsModal]);

  const quoteColumns = useMemo(
    () => normalizeQuoteColumns(settings.quoteColumns),
    [settings.quoteColumns]
  );

  const visibleQuoteColumns = useMemo(
    () => quoteColumns.filter((col) => col.visible),
    [quoteColumns]
  );

  const commitQuoteColumns = async (nextColumns: QuoteColumnConfig[]) => {
    setColumnsSaving(true);
    setColumnsError('');
    try {
      const normalized = normalizeQuoteColumns(
        nextColumns.map((col, idx) => ({ ...col, order: idx }))
      );
      await onSaveSettings({
        ...settings,
        quoteColumns: normalized,
      });
    } catch (err) {
      setColumnsError(
        err instanceof Error ? err.message : 'Errore nel salvataggio della configurazione colonne'
      );
    } finally {
      setColumnsSaving(false);
    }
  };

  const handleMoveQuoteColumn = (key: QuoteColumnKey, dir: -1 | 1) => {
    const idx = quoteColumns.findIndex((c) => c.key === key);
    if (idx === -1) return;
    const target = idx + dir;
    if (target < 0 || target >= quoteColumns.length) return;
    const next = [...quoteColumns];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    void commitQuoteColumns(next);
  };

  const handleDropQuoteColumn = (targetKey: QuoteColumnKey) => {
    if (!draggedColumnKey || draggedColumnKey === targetKey) {
      setDraggedColumnKey(null);
      setDragOverColumnKey(null);
      return;
    }
    const fromIdx = quoteColumns.findIndex((c) => c.key === draggedColumnKey);
    const toIdx = quoteColumns.findIndex((c) => c.key === targetKey);
    setDraggedColumnKey(null);
    setDragOverColumnKey(null);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...quoteColumns];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    void commitQuoteColumns(next);
  };

  const handleToggleQuoteColumnVisible = (key: QuoteColumnKey) => {
    const targetCol = quoteColumns.find((c) => c.key === key);
    if (!targetCol) return;
    if (targetCol.visible && visibleQuoteColumns.length <= 1) {
      setColumnsError('Deve rimanere visibile almeno una colonna nella tabella.');
      return;
    }
    const next = quoteColumns.map((c) => (c.key === key ? { ...c, visible: !c.visible } : c));
    void commitQuoteColumns(next);
  };

  const handleSetAllQuoteColumnsVisible = (visible: boolean) => {
    if (quoteColumns.length === 0) return;
    const next = visible
      ? quoteColumns.map((c) => ({ ...c, visible: true }))
      : quoteColumns.map((c, idx) => ({ ...c, visible: idx === 0 }));
    void commitQuoteColumns(next);
  };

  const handleResetQuoteColumns = () => {
    void commitQuoteColumns(DEFAULT_QUOTE_COLUMNS.map((c) => ({ ...c })));
  };

  const repairSpares = useMemo(
    () => spares.filter((sp) => !isAccessoryOrder(sp)),
    [spares]
  );

  // Customizable Tipologia list
  const allSavedCategories = useMemo(
    () => normalizeSpareCategories(settings.spareCategories),
    [settings.spareCategories]
  );
  const hiddenCategories = useMemo(
    () => normalizeHiddenSpareCategories(settings.hiddenSpareCategories, allSavedCategories),
    [settings.hiddenSpareCategories, allSavedCategories]
  );
  const visibleCategories = useMemo(
    () => getVisiblePresets(allSavedCategories, hiddenCategories),
    [allSavedCategories, hiddenCategories]
  );
  const allCategorySuggestions = useMemo(
    () =>
      normalizePresetList(
        [...allSavedCategories, ...repairSpares.map((sp) => sp.category)],
        DEFAULT_SPARE_CATEGORIES
      ),
    [allSavedCategories, repairSpares]
  );

  // Quick-filter categories list (all visible presets + any category used on saved quotes)
  const quickFilterCategories = useMemo(() => {
    const usedCategories = repairSpares.map((sp) => sp.category);
    return normalizePresetList([...visibleCategories, ...usedCategories], DEFAULT_SPARE_CATEGORIES);
  }, [visibleCategories, repairSpares]);

  // Count per category (respecting current status filter)
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const sp of repairSpares) {
      if (statusFilter !== 'all' && sp.status !== statusFilter) continue;
      const key = normalizeCategoryKey(sp.category);
      if (!key) continue;
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }, [repairSpares, statusFilter]);

  const totalMatchingStatusCount = useMemo(
    () =>
      statusFilter === 'all'
        ? repairSpares.length
        : repairSpares.filter((sp) => sp.status === statusFilter).length,
    [repairSpares, statusFilter]
  );

  // Customizable Marca list (merged with every brand already inserted in Preventivi)
  const allSavedBrands = useMemo(
    () => normalizeDeviceBrands(settings.deviceBrands),
    [settings.deviceBrands]
  );
  const hiddenBrands = useMemo(
    () => normalizeHiddenDeviceBrands(settings.hiddenDeviceBrands, allSavedBrands),
    [settings.hiddenDeviceBrands, allSavedBrands]
  );
  const visibleBrands = useMemo(
    () => getVisiblePresets(allSavedBrands, hiddenBrands),
    [allSavedBrands, hiddenBrands]
  );
  const allBrandSuggestions = useMemo(
    () =>
      normalizePresetList(
        [...allSavedBrands, ...repairSpares.map((sp) => sp.brand)],
        DEFAULT_DEVICE_BRANDS
      ),
    [allSavedBrands, repairSpares]
  );

  // Customizable Qualità list
  const allSavedQualities = useMemo(
    () => normalizeSpareQualities(settings.spareQualities),
    [settings.spareQualities]
  );
  const hiddenQualities = useMemo(
    () => normalizeHiddenSpareQualities(settings.hiddenSpareQualities, allSavedQualities),
    [settings.hiddenSpareQualities, allSavedQualities]
  );
  const visibleQualities = useMemo(
    () => getVisiblePresets(allSavedQualities, hiddenQualities),
    [allSavedQualities, hiddenQualities]
  );
  const allQualitySuggestions = useMemo(
    () =>
      normalizePresetList(
        [...allSavedQualities, ...repairSpares.map((sp) => sp.quality)],
        DEFAULT_SPARE_QUALITIES
      ),
    [allSavedQualities, repairSpares]
  );

  // Saved custom models from settings + models derived from saved quotes
  const savedDeviceModels = useMemo(
    () => normalizeDeviceModels(settings.deviceModels),
    [settings.deviceModels]
  );

  // Saved models list (all + grouped by brand) for quick calculator combobox suggestions
  const { allModelSuggestions, modelsByBrand } = useMemo(() => {
    const allSeen = new Map<string, string>();
    const byBrand = new Map<string, Map<string, string>>();
    for (const model of savedDeviceModels) {
      const modelKey = model.toLocaleLowerCase('it-IT');
      if (!allSeen.has(modelKey)) allSeen.set(modelKey, model);
    }
    for (const sp of repairSpares) {
      const model = (sp.model || '').trim().replace(/\s+/g, ' ');
      if (!model) continue;
      const modelKey = model.toLocaleLowerCase('it-IT');
      if (!allSeen.has(modelKey)) allSeen.set(modelKey, model);

      const brandKey = normalizeCategoryKey(sp.brand);
      if (brandKey) {
        let map = byBrand.get(brandKey);
        if (!map) {
          map = new Map<string, string>();
          byBrand.set(brandKey, map);
        }
        if (!map.has(modelKey)) map.set(modelKey, model);
      }
    }
    const sortIt = (list: string[]) =>
      list.sort((a, b) => a.localeCompare(b, 'it', { sensitivity: 'base', numeric: true }));
    const grouped: Record<string, string[]> = {};
    for (const [bKey, mMap] of byBrand.entries()) {
      for (const customModel of savedDeviceModels) {
        const key = customModel.toLocaleLowerCase('it-IT');
        if (!mMap.has(key)) mMap.set(key, customModel);
      }
      grouped[bKey] = sortIt(Array.from(mMap.values()));
    }
    return {
      allModelSuggestions: sortIt(Array.from(allSeen.values())),
      modelsByBrand: grouped,
    };
  }, [repairSpares, savedDeviceModels]);

  const getModelSuggestionsForBrand = (brand: string): string[] => {
    const bKey = normalizeCategoryKey(brand);
    if (bKey && modelsByBrand[bKey] && modelsByBrand[bKey].length > 0) {
      return modelsByBrand[bKey];
    }
    return allModelSuggestions;
  };

  const handleToggleColumnSort = (field: 'brand' | 'model' | 'quality') => {
    setSortConfig((prev) => {
      if (prev && prev.field === field) {
        return { field, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      return { field, direction: 'asc' };
    });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = repairSpares.filter((sp) => {
      if (statusFilter !== 'all' && sp.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && normalizeCategoryKey(sp.category) !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return `${sp.category} ${sp.brand} ${sp.model} ${sp.quality} ${sp.supplier || ''}`
        .toLowerCase()
        .includes(q);
    });

    if (!sortConfig) return list;

    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    const compareText = (a: string, b: string) =>
      a.localeCompare(b, 'it', { sensitivity: 'base', numeric: true });

    return [...list].sort((a, b) => {
      const aPrimary = (a[sortConfig.field] || '').trim();
      const bPrimary = (b[sortConfig.field] || '').trim();
      if (!aPrimary && bPrimary) return 1;
      if (aPrimary && !bPrimary) return -1;
      const primaryCmp = compareText(aPrimary, bPrimary);
      if (primaryCmp !== 0) return primaryCmp * dir;

      const brandCmp = compareText((a.brand || '').trim(), (b.brand || '').trim());
      if (brandCmp !== 0) return brandCmp;
      const modelCmp = compareText((a.model || '').trim(), (b.model || '').trim());
      if (modelCmp !== 0) return modelCmp;
      return compareText((a.quality || '').trim(), (b.quality || '').trim());
    });
  }, [repairSpares, query, statusFilter, categoryFilter, sortConfig]);

  const handleSaveCategoriesList = async (nextItems: string[], nextHidden: string[]) => {
    await onSaveSettings({
      ...settings,
      spareCategories: nextItems,
      hiddenSpareCategories: nextHidden,
    });
  };

  const handleSaveBrandsList = async (nextItems: string[], nextHidden: string[]) => {
    await onSaveSettings({
      ...settings,
      deviceBrands: nextItems,
      hiddenDeviceBrands: nextHidden,
    });
  };

  const handleSaveQualitiesList = async (nextItems: string[], nextHidden: string[]) => {
    await onSaveSettings({
      ...settings,
      spareQualities: nextItems,
      hiddenSpareQualities: nextHidden,
    });
  };

  const openQuoteEditor = (nextEditing: Partial<SparePart>) => {
    setFormError('');
    const initialFields = getInitialQuotePurchaseFields(nextEditing);
    setPurchaseExclVatInput(initialFields.exclAmount);
    setPurchaseInclVatInput(initialFields.inclAmount);
    setEditing(nextEditing);
  };

  const purchaseVatState = useMemo(
    () => resolveQuotePurchaseVatState(purchaseExclVatInput, purchaseInclVatInput),
    [purchaseExclVatInput, purchaseInclVatInput]
  );

  const handlePurchaseExclVatChange = (rawExcl: number) => {
    const nextExcl = Number.isFinite(rawExcl) ? roundMoney(Math.max(0, rawExcl)) : 0;
    const nextIncl = nextExcl > 0 ? 0 : purchaseInclVatInput;
    setPurchaseExclVatInput(nextExcl);
    if (nextExcl > 0) {
      setPurchaseInclVatInput(0);
    }
    const nextVatState = resolveQuotePurchaseVatState(nextExcl, nextIncl);
    setEditing((prev) => {
      if (!prev) return prev;
      const currentLabor =
        typeof prev.laborCost === 'number' && Number.isFinite(prev.laborCost)
          ? Math.max(0, prev.laborCost)
          : 0;
      const auto = calculateAutoQuoteCustomerPrice(
        nextVatState.effectivePurchasePrice,
        currentLabor
      );
      return {
        ...prev,
        purchasePrice: nextVatState.effectivePurchasePrice,
        purchasePriceVatMode: nextVatState.activeField ?? undefined,
        purchasePriceExclVat:
          nextVatState.activeField === 'excl' ? nextVatState.exclAmount : undefined,
        price: auto.customerPrice,
      };
    });
  };

  const handlePurchaseInclVatChange = (rawIncl: number) => {
    const nextIncl = Number.isFinite(rawIncl) ? roundMoney(Math.max(0, rawIncl)) : 0;
    const nextExcl = nextIncl > 0 ? 0 : purchaseExclVatInput;
    setPurchaseInclVatInput(nextIncl);
    if (nextIncl > 0) {
      setPurchaseExclVatInput(0);
    }
    const nextVatState = resolveQuotePurchaseVatState(nextExcl, nextIncl);
    setEditing((prev) => {
      if (!prev) return prev;
      const currentLabor =
        typeof prev.laborCost === 'number' && Number.isFinite(prev.laborCost)
          ? Math.max(0, prev.laborCost)
          : 0;
      const auto = calculateAutoQuoteCustomerPrice(
        nextVatState.effectivePurchasePrice,
        currentLabor
      );
      return {
        ...prev,
        purchasePrice: nextVatState.effectivePurchasePrice,
        purchasePriceVatMode: nextVatState.activeField ?? undefined,
        purchasePriceExclVat: undefined,
        price: auto.customerPrice,
      };
    });
  };

  const applyLaborCostValue = (nextLaborRaw: number) => {
    const nextLabor = Number.isFinite(nextLaborRaw) ? roundMoney(Math.max(0, nextLaborRaw)) : 0;
    setEditing((prev) => {
      if (!prev) return prev;
      const currentPurchase = purchaseVatState.effectivePurchasePrice;
      const auto = calculateAutoQuoteCustomerPrice(currentPurchase, nextLabor);
      return {
        ...prev,
        laborCost: nextLabor,
        price: auto.customerPrice,
      };
    });
  };

  const handleLaborCostChange = (nextLabor: number) => {
    applyLaborCostValue(Number.isFinite(nextLabor) ? nextLabor : 0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const cleanedCategory = (editing.category || '').trim().replace(/\s+/g, ' ');
    const cleanedBrand = (editing.brand || '').trim().replace(/\s+/g, ' ');
    const cleanedModel = (editing.model || '').trim().replace(/\s+/g, ' ');
    const cleanedQuality = (editing.quality || '').trim().replace(/\s+/g, ' ');

    if (!cleanedBrand || !cleanedModel) {
      setFormError('Inserisci almeno Marca e Modello per salvare il preventivo.');
      return;
    }

    setFormError('');
    setSaving(true);
    try {
      const resolvedCategory =
        cleanedCategory || visibleCategories[0] || allSavedCategories[0] || 'SCHERMO';
      const resolvedQuality =
        cleanedQuality || visibleQualities[0] || allSavedQualities[0] || 'ORIGINALE';

      const safePurchase = purchaseVatState.effectivePurchasePrice;
      const safeLabor =
        typeof editing.laborCost === 'number' && Number.isFinite(editing.laborCost)
          ? roundMoney(Math.max(0, editing.laborCost))
          : 0;
      const safePrice =
        typeof editing.price === 'number' && Number.isFinite(editing.price)
          ? roundMoney(Math.max(0, editing.price))
          : calculateAutoQuoteCustomerPrice(safePurchase, safeLabor).customerPrice;

      await onSaveSpare({
        ...editing,
        category: resolvedCategory,
        brand: cleanedBrand,
        model: cleanedModel,
        quality: resolvedQuality,
        purchasePrice: safePurchase,
        purchasePriceVatMode: purchaseVatState.activeField ?? undefined,
        purchasePriceExclVat:
          purchaseVatState.activeField === 'excl' ? purchaseVatState.exclAmount : undefined,
        laborCost: safeLabor,
        price: safePrice,
        itemType: 'ricambio',
      });

      // Ask via confirmation popup if any newly entered brand, category, or quality should be saved for future suggestions
      promptAddPresetIfMissing({
        key: 'spareCategories',
        value: resolvedCategory,
        existingSuggestions: allCategorySuggestions,
      });
      promptAddPresetIfMissing({
        key: 'deviceBrands',
        value: cleanedBrand,
        existingSuggestions: allBrandSuggestions,
      });
      promptAddPresetIfMissing({
        key: 'spareQualities',
        value: resolvedQuality,
        existingSuggestions: allQualitySuggestions,
      });

      setEditing(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Impossibile salvare il preventivo');
    } finally {
      setSaving(false);
    }
  };

  const handleRowStatusChange = async (spare: SparePart, nextStatus: SparePartStatus) => {
    if (nextStatus === spare.status) return;
    setRowError('');
    setUpdatingStatusId(spare.id);
    try {
      await onSaveSpare({ ...spare, itemType: 'ricambio', status: nextStatus });
    } catch (err) {
      setRowError(err instanceof Error ? err.message : 'Impossibile aggiornare lo stato');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const editableVisibleColumns = useMemo(
    () =>
      visibleQuoteColumns.filter(
        (col): col is QuoteColumnConfig & { key: InlineEditableQuoteField } =>
          col.key !== 'status'
      ),
    [visibleQuoteColumns]
  );

  const setDraftValue = (val: string) => {
    inlineDraftRef.current = val;
    setInlineDraft(val);
  };

  const getEffectiveSpare = (spare: SparePart): SparePart => {
    const pending = pendingRowPatchesRef.current.get(spare.id);
    return pending ? { ...spare, ...pending } : spare;
  };

  const getInlineInitialDraft = (spare: SparePart, field: InlineEditableQuoteField): string => {
    const effective = getEffectiveSpare(spare);
    switch (field) {
      case 'category':
        return effective.category || '';
      case 'brand':
        return effective.brand || '';
      case 'model':
        return effective.model || '';
      case 'quality':
        return effective.quality || '';
      case 'supplier':
        return effective.supplier || '';
      case 'purchasePrice':
        return formatInlineEuroDraft(effective.purchasePrice);
      case 'laborCost':
        return formatInlineEuroDraft(effective.laborCost);
      case 'price':
        return effective.price > 0 ? formatInlineEuroDraft(effective.price) : '0';
    }
  };

  const startInlineEdit = (spare: SparePart, field: InlineEditableQuoteField) => {
    if (activeCell && activeCell.id === spare.id && activeCell.field === field) return;
    setRowError('');
    if (activeCell) {
      const prevSpare = repairSpares.find((item) => item.id === activeCell.id);
      const prevKey = `${activeCell.id}:${activeCell.field}`;
      skipBlurCellKeyRef.current = prevKey;
      if (prevSpare) {
        void commitInlineEdit(prevSpare, activeCell.field, inlineDraftRef.current, {
          spare,
          field,
        });
        return;
      }
    }
    skipBlurCellKeyRef.current = null;
    setActiveCell({ id: spare.id, field });
    setDraftValue(getInlineInitialDraft(spare, field));
  };

  const cancelInlineEdit = () => {
    if (activeCell) {
      skipBlurCellKeyRef.current = `${activeCell.id}:${activeCell.field}`;
    }
    setActiveCell(null);
    setDraftValue('');
  };

  const commitInlineEdit = async (
    spare: SparePart,
    field: InlineEditableQuoteField,
    draftValue: string,
    nextTarget?: { spare: SparePart; field: InlineEditableQuoteField } | null
  ) => {
    const effectiveSpare = getEffectiveSpare(spare);
    let fieldPatch: Partial<SparePart> | null = null;
    let presetUpdateField: 'category' | 'brand' | 'quality' | null = null;
    let presetUpdateValue = '';

    if (
      field === 'category' ||
      field === 'brand' ||
      field === 'model' ||
      field === 'quality' ||
      field === 'supplier'
    ) {
      const cleaned = draftValue.trim().replace(/\s+/g, ' ');
      const prevValue = (effectiveSpare[field] || '').trim();
      if ((field === 'category' || field === 'brand' || field === 'model') && !cleaned) {
        setRowError(
          field === 'category'
            ? 'La tipologia non può essere vuota.'
            : field === 'brand'
              ? 'La marca non può essere vuota.'
              : 'Il modello non può essere vuoto.'
        );
      } else {
        const nextText =
          field === 'quality'
            ? cleaned || visibleQualities[0] || allSavedQualities[0] || 'ORIGINALE'
            : cleaned;
        if (nextText !== prevValue) {
          fieldPatch = { [field]: nextText };
          if (field === 'category' || field === 'brand' || field === 'quality') {
            presetUpdateField = field;
            presetUpdateValue = nextText;
          }
        }
      }
    } else {
      const parsed = parseInlineEuroInput(draftValue);
      if (parsed === null) {
        setRowError('Inserisci un importo numerico valido (es. 45 o 45,50).');
      } else {
        const currentPurchase =
          typeof effectiveSpare.purchasePrice === 'number' &&
          Number.isFinite(effectiveSpare.purchasePrice)
            ? roundMoney(Math.max(0, effectiveSpare.purchasePrice))
            : 0;
        const currentLabor =
          typeof effectiveSpare.laborCost === 'number' && Number.isFinite(effectiveSpare.laborCost)
            ? roundMoney(Math.max(0, effectiveSpare.laborCost))
            : 0;
        const currentPrice =
          typeof effectiveSpare.price === 'number' && Number.isFinite(effectiveSpare.price)
            ? roundMoney(Math.max(0, effectiveSpare.price))
            : 0;

        if (field === 'purchasePrice') {
          if (parsed !== currentPurchase) {
            const nextPrice =
              parsed > 0 || currentLabor > 0
                ? calculateAutoQuoteCustomerPrice(parsed, currentLabor).customerPrice
                : currentPrice;
            fieldPatch = {
              purchasePrice: parsed,
              purchasePriceVatMode: parsed > 0 ? 'incl' : undefined,
              purchasePriceExclVat: undefined,
              price: nextPrice,
            };
          }
        } else if (field === 'laborCost') {
          if (parsed !== currentLabor) {
            const nextPrice =
              currentPurchase > 0 || parsed > 0
                ? calculateAutoQuoteCustomerPrice(currentPurchase, parsed).customerPrice
                : currentPrice;
            fieldPatch = {
              laborCost: parsed,
              price: nextPrice,
            };
          }
        } else {
          if (parsed !== currentPrice) {
            fieldPatch = { price: parsed };
          }
        }
      }
    }

    if (fieldPatch) {
      const prevPending = pendingRowPatchesRef.current.get(spare.id) || {};
      pendingRowPatchesRef.current.set(spare.id, { ...prevPending, ...fieldPatch });
    }

    if (nextTarget) {
      setActiveCell({ id: nextTarget.spare.id, field: nextTarget.field });
      setDraftValue(getInlineInitialDraft(nextTarget.spare, nextTarget.field));
    } else {
      setActiveCell((curr) =>
        curr && curr.id === spare.id && curr.field === field ? null : curr
      );
    }

    if (!fieldPatch) return;

    const mergedPatch = pendingRowPatchesRef.current.get(spare.id) || fieldPatch;
    const updatedPayload: Partial<SparePart> = {
      ...effectiveSpare,
      ...mergedPatch,
      itemType: 'ricambio',
    };

    const cellKey = `${spare.id}:${field}`;
    setRowError('');
    setSavingCellKey(cellKey);
    try {
      await onSaveSpare(updatedPayload);
      if (pendingRowPatchesRef.current.get(spare.id) === mergedPatch) {
        pendingRowPatchesRef.current.delete(spare.id);
      }
      if (presetUpdateField && presetUpdateValue) {
        if (presetUpdateField === 'category') {
          promptAddPresetIfMissing({
            key: 'spareCategories',
            value: presetUpdateValue,
            existingSuggestions: allCategorySuggestions,
          });
        } else if (presetUpdateField === 'brand') {
          promptAddPresetIfMissing({
            key: 'deviceBrands',
            value: presetUpdateValue,
            existingSuggestions: allBrandSuggestions,
          });
        } else if (presetUpdateField === 'quality') {
          promptAddPresetIfMissing({
            key: 'spareQualities',
            value: presetUpdateValue,
            existingSuggestions: allQualitySuggestions,
          });
        }
      }
    } catch (err) {
      pendingRowPatchesRef.current.delete(spare.id);
      setRowError(err instanceof Error ? err.message : 'Impossibile salvare la modifica');
    } finally {
      setSavingCellKey((curr) => (curr === cellKey ? null : curr));
    }
  };

  const handleInlineKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    spare: SparePart,
    field: InlineEditableQuoteField,
    rowIndex: number
  ) => {
    const cellKey = `${spare.id}:${field}`;
    if (e.key === 'Escape') {
      e.preventDefault();
      cancelInlineEdit();
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      skipBlurCellKeyRef.current = cellKey;
      const nextRowIndex = e.shiftKey ? rowIndex - 1 : rowIndex + 1;
      const nextSpare = filtered[nextRowIndex];
      void commitInlineEdit(
        spare,
        field,
        inlineDraftRef.current,
        nextSpare ? { spare: nextSpare, field } : null
      );
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      skipBlurCellKeyRef.current = cellKey;
      const colIdx = editableVisibleColumns.findIndex((c) => c.key === field);
      if (colIdx < 0) {
        void commitInlineEdit(spare, field, inlineDraftRef.current, null);
        return;
      }
      let nextColIdx = e.shiftKey ? colIdx - 1 : colIdx + 1;
      let nextRowIdx = rowIndex;
      if (nextColIdx >= editableVisibleColumns.length) {
        nextColIdx = 0;
        nextRowIdx = rowIndex + 1;
      } else if (nextColIdx < 0) {
        nextColIdx = editableVisibleColumns.length - 1;
        nextRowIdx = rowIndex - 1;
      }
      const nextSpare = filtered[nextRowIdx];
      const nextCol = editableVisibleColumns[nextColIdx];
      void commitInlineEdit(
        spare,
        field,
        inlineDraftRef.current,
        nextSpare && nextCol ? { spare: nextSpare, field: nextCol.key } : null
      );
    }
  };

  const handleDuplicateSpare = async (spare: SparePart) => {
    setRowError('');
    setDuplicatingId(spare.id);
    try {
      const created = await onSaveSpare({
        itemType: 'ricambio',
        category: spare.category,
        brand: spare.brand,
        model: spare.model,
        quality: spare.quality,
        purchasePrice: spare.purchasePrice,
        purchasePriceVatMode: spare.purchasePriceVatMode,
        purchasePriceExclVat: spare.purchasePriceExclVat,
        laborCost: spare.laborCost,
        price: spare.price,
        quantity: spare.quantity,
        supplier: spare.supplier,
        status: spare.status,
        notes: spare.notes,
      });
      setJustDuplicatedId(created.id);
      window.setTimeout(() => {
        setJustDuplicatedId((curr) => (curr === created.id ? null : curr));
      }, 2600);
      const focusField =
        editableVisibleColumns.find((c) => c.key === 'model')?.key ??
        editableVisibleColumns[0]?.key;
      if (focusField) {
        skipBlurCellKeyRef.current = null;
        setActiveCell({ id: created.id, field: focusField });
        setDraftValue(getInlineInitialDraft(created, focusField));
      }
    } catch (err) {
      setRowError(err instanceof Error ? err.message : 'Impossibile duplicare il preventivo');
    } finally {
      setDuplicatingId(null);
    }
  };

  const editingAutoPricing = useMemo(() => {
    if (!editing) {
      return calculateAutoQuoteCustomerPrice(0, 0);
    }
    const purchase =
      typeof editing.purchasePrice === 'number' && Number.isFinite(editing.purchasePrice)
        ? Math.max(0, editing.purchasePrice)
        : 0;
    const labor =
      typeof editing.laborCost === 'number' && Number.isFinite(editing.laborCost)
        ? Math.max(0, editing.laborCost)
        : 0;
    return calculateAutoQuoteCustomerPrice(purchase, labor);
  }, [editing]);

  const quickCalcItems = useMemo(() => {
    return calcRows.map((row) => {
      const vatState = resolveQuotePurchaseVatState(row.purchaseExclVat, row.purchaseInclVat);
      const pricing = calculateAutoQuoteCustomerPrice(vatState.effectivePurchasePrice, row.laborCost);
      return { row, vatState, pricing };
    });
  }, [calcRows]);

  const quickCalcTotalCustomerPrice = useMemo(
    () =>
      roundMoney(
        quickCalcItems.reduce((sum, item) => sum + item.pricing.customerPrice, 0)
      ),
    [quickCalcItems]
  );

  const quickCalcTotalPurchase = useMemo(
    () =>
      roundMoney(
        quickCalcItems.reduce((sum, item) => sum + item.pricing.purchasePrice, 0)
      ),
    [quickCalcItems]
  );

  const quickCalcTotalLabor = useMemo(
    () =>
      roundMoney(
        quickCalcItems.reduce((sum, item) => sum + item.pricing.laborCost, 0)
      ),
    [quickCalcItems]
  );

  const handleCalcRowFieldChange = (
    rowId: string,
    field: 'brand' | 'model' | 'category' | 'quality',
    value: string
  ) => {
    setCalcError('');
    setCalcRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, [field]: value } : row))
    );
  };

  const formatCalcRowSummaryLabel = (
    row: { brand: string; model: string; category: string; quality: string },
    idx: number
  ): string => {
    const parts = [
      row.category.trim(),
      [row.brand.trim(), row.model.trim()].filter(Boolean).join(' '),
      row.quality.trim(),
    ].filter(Boolean);
    return parts.join(' · ') || `Ricambio #${idx + 1}`;
  };

  const handleCalcRowPurchaseExclVatChange = (rowId: string, rawExcl: number) => {
    const nextExcl = Number.isFinite(rawExcl) ? roundMoney(Math.max(0, rawExcl)) : 0;
    setCalcError('');
    setCalcRows((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              purchaseExclVat: nextExcl,
              purchaseInclVat: nextExcl > 0 ? 0 : row.purchaseInclVat,
            }
          : row
      )
    );
  };

  const handleCalcRowPurchaseInclVatChange = (rowId: string, rawIncl: number) => {
    const nextIncl = Number.isFinite(rawIncl) ? roundMoney(Math.max(0, rawIncl)) : 0;
    setCalcError('');
    setCalcRows((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              purchaseInclVat: nextIncl,
              purchaseExclVat: nextIncl > 0 ? 0 : row.purchaseExclVat,
            }
          : row
      )
    );
  };

  const handleCalcRowLaborCostChange = (rowId: string, rawLaborCost: number) => {
    const laborCost = Number.isFinite(rawLaborCost) ? roundMoney(Math.max(0, rawLaborCost)) : 0;
    setCalcError('');
    setCalcRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, laborCost } : row))
    );
  };

  const handleCalcRowAvailabilityToggle = (
    rowId: string,
    target: QuoteSpareAvailability
  ) => {
    setCalcError('');
    setCalcRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const nextAvailability: QuoteSpareAvailability | '' =
          row.availability === target ? '' : target;
        return {
          ...row,
          availability: nextAvailability,
          expectedArrivalDate:
            nextAvailability === 'da_ordinare' ? row.expectedArrivalDate : '',
        };
      })
    );
  };

  const handleCalcRowArrivalDateChange = (rowId: string, expectedArrivalDate: string) => {
    setCalcError('');
    setCalcRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        return {
          ...row,
          expectedArrivalDate,
          availability: expectedArrivalDate.trim() ? 'da_ordinare' : row.availability,
        };
      })
    );
  };

  const handleAddCalcRow = () => {
    setCalcError('');
    setCalcRows((prev) => [
      ...prev,
      {
        id: `qcalc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        brand: '',
        model: '',
        category: '',
        quality: '',
        purchaseExclVat: 0,
        purchaseInclVat: 0,
        laborCost: 60,
        availability: '',
        expectedArrivalDate: '',
      },
    ]);
  };

  const handleDuplicateFirstCalcRow = () => {
    setCalcError('');
    setCalcRows((prev) => {
      const first = prev[0];
      return [
        ...prev,
        {
          id: `qcalc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          brand: first?.brand ?? '',
          model: first?.model ?? '',
          category: first?.category ?? '',
          quality: '',
          purchaseExclVat: 0,
          purchaseInclVat: 0,
          laborCost: first?.laborCost ?? 60,
          availability: '',
          expectedArrivalDate: '',
        },
      ];
    });
  };

  const handleRemoveCalcRow = (rowId: string) => {
    setCalcError('');
    setCalcRows((prev) => (prev.length <= 1 ? prev : prev.filter((row) => row.id !== rowId)));
  };

  const handleResetCalcRows = () => {
    setCalcError('');
    setCalcRows([
      {
        id: `qcalc_${Date.now()}`,
        brand: '',
        model: '',
        category: '',
        quality: '',
        purchaseExclVat: 0,
        purchaseInclVat: 0,
        laborCost: 60,
        availability: '',
        expectedArrivalDate: '',
      },
    ]);
  };

  const handleOpenCalcWhatsApp = () => {
    const validItems = quickCalcItems
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => item.pricing.customerPrice > 0);

    if (validItems.length === 0) {
      setCalcError(
        'Inserisci almeno un costo ricambio o manodopera nel calcolatore per inviare il preventivo su WhatsApp.'
      );
      return;
    }

    setCalcError('');
    const lineItems = validItems.map(({ item, idx }) => {
      const brand = item.row.brand.trim();
      const model = item.row.model.trim();
      const category = item.row.category.trim();
      const quality = item.row.quality.trim();
      const hasDetails = Boolean(brand || model || category || quality);
      return {
        id: item.row.id,
        category: category || (hasDetails ? 'Ricambio' : `Ricambio / Intervento ${idx + 1}`),
        brand,
        model,
        quality,
        quantity: 1,
        unitPrice: item.pricing.customerPrice,
        ...(item.row.availability ? { availability: item.row.availability } : {}),
        ...(item.row.availability === 'da_ordinare' && item.row.expectedArrivalDate.trim()
          ? { expectedArrivalDate: item.row.expectedArrivalDate.trim() }
          : {}),
      };
    });
    const first = lineItems[0];
    const totalPrice = roundMoney(
      lineItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
    );

    setWhatsappQuoteDraft({
      category: first.category,
      brand: first.brand,
      model: first.model,
      quality: first.quality,
      customerPrice: totalPrice,
      items: lineItems,
    });
  };

  // Prune deleted IDs from selection set
  useEffect(() => {
    setSelectedSpareIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(repairSpares.map((s) => s.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [repairSpares]);

  // Close settings/tools dropdown on outside click or Escape
  useEffect(() => {
    if (!showSettingsMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (settingsMenuRef.current && !settingsMenuRef.current.contains(e.target as Node)) {
        setShowSettingsMenu(false);
        setShowExportMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSettingsMenu(false);
        setShowExportMenu(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showSettingsMenu]);

  const selectedSpares = useMemo(
    () => repairSpares.filter((sp) => selectedSpareIds.has(sp.id)),
    [repairSpares, selectedSpareIds]
  );

  const visibleSelectedCount = useMemo(
    () => filtered.reduce((acc, sp) => acc + (selectedSpareIds.has(sp.id) ? 1 : 0), 0),
    [filtered, selectedSpareIds]
  );

  const allVisibleSelected = filtered.length > 0 && visibleSelectedCount === filtered.length;
  const someVisibleSelected = visibleSelectedCount > 0 && visibleSelectedCount < filtered.length;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleSelectSpare = (id: string) => {
    setRowError('');
    setSelectedSpareIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setRowError('');
    setSelectedSpareIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const sp of filtered) next.delete(sp.id);
      } else {
        for (const sp of filtered) next.add(sp.id);
      }
      return next;
    });
  };

  const handleOpenSendSelectedQuote = () => {
    if (selectedSpares.length === 0) {
      setRowError(
        'Seleziona almeno un ricambio dalla colonna di selezione per creare e inviare il preventivo su WhatsApp.'
      );
      return;
    }
    setRowError('');
    const first = selectedSpares[0];
    const totalPrice = roundMoney(
      selectedSpares.reduce((sum, sp) => sum + (Number.isFinite(sp.price) ? Math.max(0, sp.price) : 0), 0)
    );
    setWhatsappQuoteDraft({
      category: first.category || 'Ricambio',
      brand: first.brand || '',
      model: first.model || '',
      quality: first.quality || 'Standard',
      customerPrice: totalPrice,
      items: selectedSpares.map((sp) => ({
        id: sp.id,
        category: sp.category || 'Ricambio',
        brand: sp.brand || '',
        model: sp.model || '',
        quality: sp.quality || 'Standard',
        quantity: 1,
        unitPrice: Number.isFinite(sp.price) ? roundMoney(Math.max(0, sp.price)) : 0,
      })),
    });
  };

  const handleExportList = (format: 'pdf' | 'excel') => {
    const scopeToUse: 'all' | 'selected' =
      exportScope === 'selected' && selectedSpares.length > 0 ? 'selected' : 'all';
    const itemsToExport = scopeToUse === 'selected' ? selectedSpares : filtered;

    if (itemsToExport.length === 0) {
      setRowError('Nessun ricambio disponibile da esportare con questa selezione.');
      setShowExportMenu(false);
      setShowSettingsMenu(false);
      return;
    }

    setRowError('');
    const filename = buildSparesExportFilename(format, scopeToUse);

    if (format === 'pdf') {
      const bytes = generateSparesListPdf({
        spares: itemsToExport,
        scopeLabel:
          scopeToUse === 'selected'
            ? `Ricambi selezionati (${itemsToExport.length})`
            : `Intera lista preventivi (${itemsToExport.length})`,
        shop: {
          shopName: settings.shopName,
          shopAddress: settings.shopAddress,
          shopPhone: settings.shopPhone,
          shopEmail: settings.shopEmail,
          shopVatNumber: settings.shopVatNumber,
          shopOpeningHours: settings.shopOpeningHours,
        },
      });
      const buf = new ArrayBuffer(bytes.byteLength);
      new Uint8Array(buf).set(bytes);
      const blob = new Blob([buf], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } else {
      const xml = generateSparesListExcel(
        itemsToExport,
        scopeToUse === 'selected' ? 'Preventivi Selezionati' : 'Preventivi'
      );
      const blob = new Blob(['\uFEFF', xml], { type: 'application/vnd.ms-excel;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    setShowExportMenu(false);
    setShowSettingsMenu(false);
  };

  return (
    <div className="space-y-4">
      {/* Always-visible top 2 rows: Search/Toolbar + Tipologia quick-filter bar */}
      <div
        data-testid="quotes-sticky-header"
        className="sticky top-[var(--app-topbar-h)] z-20 -mx-3 -mt-3 space-y-2.5 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/95 dark:bg-slate-950/95 px-3 pt-3 pb-2.5 backdrop-blur-sm sm:-mx-4 sm:-mt-3.5 sm:px-4 sm:pt-3.5 lg:-mx-5 lg:px-5 no-print"
      >
        {/* Row 1: Search, status filter & New Quote toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex min-w-[220px] flex-1 flex-wrap items-center gap-3">
            {onGoBack && (
              <button
                type="button"
                data-testid="quotes-back-btn"
                onClick={onGoBack}
                title={backTargetLabel ? `Torna a ${backTargetLabel}` : 'Torna allo step precedente'}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3 text-xs font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Indietro</span>
              </button>
            )}
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              Preventivi
            </h1>
            <div className="relative flex-1 min-w-[220px]">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Cerca preventivo"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cerca per tipologia, marca, modello, qualità o fornitore..."
                className="h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[var(--app-accent)] focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
              />
            </div>

            <button
              type="button"
              data-testid="new-quote-btn"
              onClick={() => {
                openQuoteEditor({
                  category:
                    categoryFilter !== 'all'
                      ? categoryFilter
                      : visibleCategories[0] || allSavedCategories[0] || 'SCHERMO',
                  brand: '',
                  model: '',
                  quality: visibleQualities[0] || allSavedQualities[0] || 'ORIGINALE',
                  purchasePrice: 0,
                  laborCost: 60,
                  price: calculateAutoQuoteCustomerPrice(0, 60).customerPrice,
                  quantity: 1,
                  status: 'disponibile',
                  supplier: '',
                });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 px-3.5 text-sm font-semibold text-amber-800 dark:text-amber-200 transition-colors hover:bg-amber-100/80 dark:hover:bg-amber-950/70 whitespace-nowrap"
            >
              <PackagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nuovo Ricambio</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="toggle-quote-calculator-btn"
              aria-expanded={showCalculator}
              onClick={() => {
                setShowCalculator((prev) => {
                  if (!prev) window.scrollTo({ top: 0, behavior: 'smooth' });
                  return !prev;
                });
              }}
              title="Calcolo automatico prezzo al cliente (ricambio + manodopera arrotondato alla decina - 1)"
              className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold whitespace-nowrap transition-colors ${
                showCalculator
                  ? 'border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600'
                  : 'border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-950/70'
              }`}
            >
              <Calculator className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Preventivo al banco</span>
            </button>

            <button
              type="button"
              data-testid="send-selected-quote-wa-btn"
              disabled={selectedSpares.length === 0}
              onClick={handleOpenSendSelectedQuote}
              title={
                selectedSpares.length > 0
                  ? `Invia preventivo su WhatsApp con ${selectedSpares.length} ricambi selezionati`
                  : 'Seleziona almeno un ricambio dalla colonna di selezione per abilitare Invia Preventivo'
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 px-3 text-sm font-semibold text-emerald-800 dark:text-emerald-200 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60 whitespace-nowrap disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:opacity-70 dark:disabled:border-slate-800 dark:disabled:bg-slate-800/60 dark:disabled:text-slate-500"
            >
              <WhatsAppIcon
                className={`h-4 w-4 shrink-0 ${
                  selectedSpares.length > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              />
              <span>
                Invia Preventivo{selectedSpares.length > 0 ? ` (${selectedSpares.length})` : ''}
              </span>
            </button>

            <select
              aria-label="Filtra preventivi per stato"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as SparePartStatus | 'all')}
              className="h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">Tutti gli stati ({repairSpares.length})</option>
              <option value="da_ordinare">Da ordinare</option>
              <option value="ordinato">Ordinato</option>
              <option value="disponibile">Disponibile</option>
              <option value="non_disponibile">Non disponibile</option>
            </select>

            <div ref={settingsMenuRef} className="relative">
              <button
                type="button"
                data-testid="quotes-settings-menu-btn"
                aria-label="Impostazioni lista preventivi"
                aria-expanded={showSettingsMenu}
                aria-haspopup="menu"
                onClick={() => {
                  setShowSettingsMenu((prev) => {
                    if (prev) {
                      setShowExportMenu(false);
                    }
                    return !prev;
                  });
                }}
                title="Impostazioni lista (Colonne ed Esporta lista)"
                className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${
                  showSettingsMenu
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                    : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </button>

              {showSettingsMenu && (
                <div
                  role="menu"
                  data-testid="quotes-settings-menu"
                  className="absolute right-0 top-full z-40 mt-1.5 w-80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xl space-y-3"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Impostazioni lista
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="customize-quote-columns-btn"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        setShowExportMenu(false);
                        setShowColumnsModal(true);
                      }}
                      title="Personalizza posizione e visibilità delle colonne"
                      className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 p-3 text-center transition-colors hover:border-[var(--app-accent)] hover:bg-[var(--app-accent-soft)]/50"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[var(--app-accent)] shadow-2xs">
                        <Columns3 className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Colonne
                      </span>
                      <span className="text-[10px] leading-tight text-slate-500 dark:text-slate-400">
                        Ordine e visibilità
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="export-quotes-list-btn"
                      aria-expanded={showExportMenu}
                      onClick={() => {
                        setShowExportMenu((prev) => {
                          if (!prev) {
                            setExportScope(selectedSpares.length > 0 ? 'selected' : 'all');
                          }
                          return !prev;
                        });
                      }}
                      title="Esporta l'intera lista o i ricambi selezionati in PDF o Excel"
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-center transition-colors ${
                        showExportMenu
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 hover:border-[var(--app-accent)] hover:bg-[var(--app-accent-soft)]/50'
                      }`}
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[var(--app-accent)] shadow-2xs">
                        <Download className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Esporta lista
                      </span>
                      <span className="text-[10px] leading-tight text-slate-500 dark:text-slate-400">
                        PDF o Excel
                      </span>
                    </button>
                  </div>

                  {showExportMenu && (
                    <div
                      data-testid="export-quotes-menu"
                      className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-3"
                    >
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Cosa esportare
                        </p>
                        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            data-testid="export-scope-all-btn"
                            onClick={() => setExportScope('all')}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                              exportScope === 'all'
                                ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            Intera lista ({filtered.length})
                          </button>
                          <button
                            type="button"
                            data-testid="export-scope-selected-btn"
                            disabled={selectedSpares.length === 0}
                            onClick={() => setExportScope('selected')}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                              exportScope === 'selected' && selectedSpares.length > 0
                                ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            Selezionati ({selectedSpares.length})
                          </button>
                        </div>
                      </div>

                      <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5 space-y-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                          Formato file
                        </p>
                        <button
                          type="button"
                          data-testid="export-quotes-pdf-btn"
                          onClick={() => handleExportList('pdf')}
                          className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
                        >
                          <FileText className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                          <span>Esporta in PDF (.pdf)</span>
                        </button>
                        <button
                          type="button"
                          data-testid="export-quotes-excel-btn"
                          onClick={() => handleExportList('excel')}
                          className="flex w-full items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors hover:bg-slate-50 dark:hover:bg-slate-700"
                        >
                          <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          <span>Esporta in Excel (.xls)</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Quick filter bar by Tipologia with category icons */}
        <div
          data-testid="quotes-category-quick-filter"
          role="group"
          aria-label="Filtro rapido per tipologia"
          className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2.5"
        >
          <button
            type="button"
            data-testid="category-filter-all"
            aria-pressed={categoryFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              categoryFilter === 'all'
                ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white shadow-xs'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Tutte</span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${
                categoryFilter === 'all'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              {totalMatchingStatusCount}
            </span>
          </button>

          {quickFilterCategories.map((cat) => {
            const isActive = categoryFilter === cat;
            const count = categoryCounts[cat] ?? 0;
            return (
              <button
                key={cat}
                type="button"
                data-testid={`category-filter-${cat}`}
                aria-pressed={isActive}
                onClick={() => setCategoryFilter(isActive ? 'all' : cat)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  isActive
                    ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <CategoryTypeIcon
                  category={cat}
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isActive ? 'text-white' : 'text-[var(--app-accent)]'
                  }`}
                />
                <span>{cat}</span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Standalone Quick Customer Price Calculator (supports multiple spare items + direct WhatsApp send) */}
      {showCalculator && (
        <div
          data-testid="quote-price-calculator-panel"
          className="rounded-xl border border-[var(--app-accent-soft-border)] bg-white dark:bg-slate-900 p-4 space-y-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                <Calculator className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Preventivo al banco
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Prezzo di acquisto + manodopera (difficoltà/tempo), arrotondato alla decina - 1 (es. 25 + 60 = 85 → 89 €). Puoi aggiungere più ricambi e inviare il riepilogo su WhatsApp.
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Chiudi calcolatore prezzo"
              onClick={() => setShowCalculator(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {calcError && (
            <div
              role="alert"
              data-testid="quick-calc-error"
              className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {calcError}
            </div>
          )}

          <div className="space-y-3.5">
            {/* Full-width multi-spare calculation rows: all 7 fields aligned in row 1 */}
            <div className="space-y-3">
              {quickCalcItems.map(({ row, vatState, pricing }, idx) => {
                const isFirst = idx === 0;
                const isMulti = quickCalcItems.length > 1;
                return (
                  <div
                    key={row.id}
                    data-testid={`quick-calc-row-${idx}`}
                    className={
                      isMulti
                        ? 'rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3 space-y-2.5'
                        : 'space-y-2'
                    }
                  >
                    {isMulti && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/80 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center rounded bg-slate-200/80 dark:bg-slate-700 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            Ricambio #{idx + 1}
                          </span>
                          <span
                            data-testid={`quick-calc-row-price-${idx}`}
                            className="font-mono text-xs font-bold tabular-nums text-[var(--app-accent)]"
                          >
                            {formatEuro(pricing.customerPrice)}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            ({formatEuro(pricing.purchasePrice)} + {formatEuro(pricing.laborCost)})
                          </span>
                        </div>
                        <button
                          type="button"
                          data-testid={`quick-calc-remove-row-btn-${idx}`}
                          onClick={() => handleRemoveCalcRow(row.id)}
                          aria-label={`Rimuovi ricambio #${idx + 1}`}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Rimuovi</span>
                        </button>
                      </div>
                    )}

                    {/* Single first row: Marca, Modello, Tipologia ricambio, Qualità, Acquisto IVA esclusa, Acquisto IVA inclusa, Difficoltà/Tempo */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1.1fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,1.15fr)]">
                      <QuickCalcComboField
                        id={isFirst ? 'quick-calc-brand' : `quick-calc-brand-${idx}`}
                        testId={
                          isFirst ? 'quick-calc-brand-input' : `quick-calc-brand-input-${idx}`
                        }
                        label="Marca"
                        value={row.brand}
                        placeholder="APPLE, SAMSUNG..."
                        suggestions={allBrandSuggestions}
                        presetKey="deviceBrands"
                        onChange={(val) => handleCalcRowFieldChange(row.id, 'brand', val)}
                      />

                      <QuickCalcComboField
                        id={isFirst ? 'quick-calc-model' : `quick-calc-model-${idx}`}
                        testId={
                          isFirst ? 'quick-calc-model-input' : `quick-calc-model-input-${idx}`
                        }
                        label="Modello"
                        value={row.model}
                        placeholder="iPhone 15 Pro..."
                        suggestions={getModelSuggestionsForBrand(row.brand)}
                        presetKey="deviceModels"
                        onChange={(val) => handleCalcRowFieldChange(row.id, 'model', val)}
                      />

                      <QuickCalcComboField
                        id={isFirst ? 'quick-calc-category' : `quick-calc-category-${idx}`}
                        testId={
                          isFirst ? 'quick-calc-category-input' : `quick-calc-category-input-${idx}`
                        }
                        label="Tipologia ricambio"
                        value={row.category}
                        placeholder="SCHERMO, BATTERIA..."
                        suggestions={allCategorySuggestions}
                        presetKey="spareCategories"
                        renderItemIcon={(item) => (
                          <CategoryTypeIcon category={item} className="h-3.5 w-3.5 shrink-0" />
                        )}
                        onChange={(val) => handleCalcRowFieldChange(row.id, 'category', val)}
                      />

                      <QuickCalcComboField
                        id={isFirst ? 'quick-calc-quality' : `quick-calc-quality-${idx}`}
                        testId={
                          isFirst ? 'quick-calc-quality-input' : `quick-calc-quality-input-${idx}`
                        }
                        label="Qualità"
                        value={row.quality}
                        placeholder="ORIGINALE, OEM..."
                        suggestions={allQualitySuggestions}
                        presetKey="spareQualities"
                        onChange={(val) => handleCalcRowFieldChange(row.id, 'quality', val)}
                      />

                      {/* Acquisto IVA esclusa */}
                      <div className="min-w-0">
                        <div className="flex h-5 items-center justify-between gap-1">
                          <label
                            htmlFor={isFirst ? 'quick-calc-purchase-excl' : `quick-calc-purchase-excl-${idx}`}
                            className={`block truncate text-xs font-semibold leading-none ${
                              vatState.exclDisabled
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            Acquisto IVA escl. (€)
                          </label>
                          {vatState.activeField === 'excl' && (
                            <button
                              type="button"
                              data-testid={
                                isFirst
                                  ? 'quick-calc-clear-excl-btn'
                                  : `quick-calc-clear-excl-btn-${idx}`
                              }
                              onClick={() => handleCalcRowPurchaseExclVatChange(row.id, 0)}
                              className="rounded px-1 py-0.5 text-[10.5px] font-semibold leading-none text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 whitespace-nowrap"
                            >
                              Azzera
                            </button>
                          )}
                        </div>
                        <EuroPriceInput
                          id={isFirst ? 'quick-calc-purchase-excl' : `quick-calc-purchase-excl-${idx}`}
                          data-testid={
                            isFirst
                              ? 'quick-calc-purchase-excl-input'
                              : `quick-calc-purchase-excl-input-${idx}`
                          }
                          placeholder="0,00"
                          disabled={vatState.exclDisabled}
                          value={row.purchaseExclVat}
                          onValueChange={(val) => handleCalcRowPurchaseExclVatChange(row.id, val)}
                          className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:border-slate-800 dark:disabled:bg-slate-900/60 dark:disabled:text-slate-500"
                        />
                        {vatState.activeField === 'excl' ? (
                          <p
                            data-testid={
                              isFirst
                                ? 'quick-calc-purchase-excl-calc'
                                : `quick-calc-purchase-excl-calc-${idx}`
                            }
                            className="mt-1 truncate text-[10.5px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums"
                            title={`+${QUOTE_PURCHASE_VAT_RATE}% IVA → ${formatEuro(vatState.effectivePurchasePrice)} (+${formatEuro(vatState.addedVatAmount)})`}
                          >
                            +{QUOTE_PURCHASE_VAT_RATE}% → {formatEuro(vatState.effectivePurchasePrice)}
                          </p>
                        ) : vatState.exclDisabled ? (
                          <p className="mt-1 truncate text-[10.5px] text-slate-400 dark:text-slate-500">
                            IVA incl. attiva
                          </p>
                        ) : (
                          <p className="mt-1 truncate text-[10.5px] text-slate-500 dark:text-slate-400">
                            +{QUOTE_PURCHASE_VAT_RATE}% IVA auto
                          </p>
                        )}
                      </div>

                      {/* Acquisto IVA inclusa */}
                      <div className="min-w-0">
                        <div className="flex h-5 items-center justify-between gap-1">
                          <label
                            htmlFor={isFirst ? 'quick-calc-purchase-incl' : `quick-calc-purchase-incl-${idx}`}
                            className={`block truncate text-xs font-semibold leading-none ${
                              vatState.inclDisabled
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            Acquisto IVA incl. (€)
                          </label>
                          {vatState.activeField === 'incl' && (
                            <button
                              type="button"
                              data-testid={
                                isFirst
                                  ? 'quick-calc-clear-incl-btn'
                                  : `quick-calc-clear-incl-btn-${idx}`
                              }
                              onClick={() => handleCalcRowPurchaseInclVatChange(row.id, 0)}
                              className="rounded px-1 py-0.5 text-[10.5px] font-semibold leading-none text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 whitespace-nowrap"
                            >
                              Azzera
                            </button>
                          )}
                        </div>
                        <EuroPriceInput
                          id={isFirst ? 'quick-calc-purchase-incl' : `quick-calc-purchase-incl-${idx}`}
                          data-testid={
                            isFirst
                              ? 'quick-calc-purchase-incl-input'
                              : `quick-calc-purchase-incl-input-${idx}`
                          }
                          placeholder="0,00"
                          disabled={vatState.inclDisabled}
                          value={row.purchaseInclVat}
                          onValueChange={(val) => handleCalcRowPurchaseInclVatChange(row.id, val)}
                          className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:border-slate-800 dark:disabled:bg-slate-900/60 dark:disabled:text-slate-500"
                        />
                        {vatState.inclDisabled ? (
                          <p className="mt-1 truncate text-[10.5px] text-slate-400 dark:text-slate-500">
                            IVA escl. attiva
                          </p>
                        ) : vatState.activeField === 'incl' ? (
                          <p
                            data-testid={
                              isFirst
                                ? 'quick-calc-purchase-incl-active'
                                : `quick-calc-purchase-incl-active-${idx}`
                            }
                            className="mt-1 truncate text-[10.5px] font-mono font-semibold text-[var(--app-accent)] tabular-nums"
                          >
                            IVA inclusa applicata
                          </p>
                        ) : (
                          <p className="mt-1 truncate text-[10.5px] text-slate-500 dark:text-slate-400">
                            Già ivato
                          </p>
                        )}
                      </div>

                      {/* Difficoltà / Tempo impiegato (tasto base compatto + riquadro opzioni + campo libero dopo 120€) */}
                      <QuickCalcLaborField
                        id={isFirst ? 'quick-calc-labor' : `quick-calc-labor-${idx}`}
                        rowIndex={idx}
                        value={row.laborCost}
                        onChange={(cost) => handleCalcRowLaborCostChange(row.id, cost)}
                      />
                    </div>

                    {/* Seconda riga allineata a sinistra sotto Marca: disponibilità ricambio + data arrivo prevista */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-0.5">
                      <label
                        className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors select-none ${
                          row.availability === 'disponibile'
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          data-testid={
                            isFirst
                              ? 'quick-calc-available-checkbox'
                              : `quick-calc-available-checkbox-${idx}`
                          }
                          checked={row.availability === 'disponibile'}
                          onChange={() =>
                            handleCalcRowAvailabilityToggle(row.id, 'disponibile')
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 accent-emerald-600"
                        />
                        <span>Ricambio disponibile</span>
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors select-none ${
                            row.availability === 'da_ordinare'
                              ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/70'
                          }`}
                        >
                          <input
                            type="checkbox"
                            data-testid={
                              isFirst
                                ? 'quick-calc-to-order-checkbox'
                                : `quick-calc-to-order-checkbox-${idx}`
                            }
                            checked={row.availability === 'da_ordinare'}
                            onChange={() =>
                              handleCalcRowAvailabilityToggle(row.id, 'da_ordinare')
                            }
                            className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 accent-amber-600"
                          />
                          <span>Ricambio da ordinare</span>
                        </label>

                        <div className="inline-flex items-center gap-1.5">
                          <label
                            htmlFor={
                              isFirst
                                ? 'quick-calc-arrival-date'
                                : `quick-calc-arrival-date-${idx}`
                            }
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${
                              row.availability === 'da_ordinare'
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Arrivo previsto:</span>
                          </label>
                          <input
                            id={
                              isFirst
                                ? 'quick-calc-arrival-date'
                                : `quick-calc-arrival-date-${idx}`
                            }
                            data-testid={
                              isFirst
                                ? 'quick-calc-arrival-date-input'
                                : `quick-calc-arrival-date-input-${idx}`
                            }
                            type="date"
                            value={row.expectedArrivalDate}
                            onChange={(e) =>
                              handleCalcRowArrivalDateChange(row.id, e.target.value)
                            }
                            className={`h-8 rounded-lg border px-2 font-mono text-xs font-medium tabular-nums focus:outline-none focus:ring-2 ${
                              row.availability === 'da_ordinare'
                                ? 'border-amber-400 dark:border-amber-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-amber-500 focus:ring-amber-500/20'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 focus:border-[var(--app-accent)] focus:ring-[var(--app-accent)]/15'
                            }`}
                          />
                          {row.availability === 'da_ordinare' &&
                            /^\d{4}-\d{2}-\d{2}$/.test(row.expectedArrivalDate) &&
                            (() => {
                              const diff = diffItalianCalendarDays(
                                getItalianDateInputValue(new Date()),
                                row.expectedArrivalDate
                              );
                              const etaText =
                                diff === 0
                                  ? 'oggi'
                                  : diff === 1
                                    ? 'in 1 giorno'
                                    : diff > 1
                                      ? `in ${diff} giorni`
                                      : '';
                              if (!etaText) return null;
                              return (
                                <span
                                  data-testid={
                                    isFirst
                                      ? 'quick-calc-arrival-eta'
                                      : `quick-calc-arrival-eta-${idx}`
                                  }
                                  className="rounded-md bg-amber-100 dark:bg-amber-950/70 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap"
                                >
                                  {etaText}
                                </span>
                              );
                            })()}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom actions & live customer price summary bar */}
            <div className="flex flex-col gap-3 border-t border-slate-200/80 dark:border-slate-800 pt-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="quick-calc-send-whatsapp-btn"
                  onClick={handleOpenCalcWhatsApp}
                  title="Invia su WhatsApp il preventivo generato da Preventivo al banco (con PDF e opzione sconto)"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-emerald-500/70 dark:border-emerald-600/80 bg-emerald-50/70 dark:bg-emerald-950/35 px-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/60 transition-colors whitespace-nowrap"
                >
                  <WhatsAppIcon className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {quickCalcItems.length > 1
                      ? `Invia Preventivo (${quickCalcItems.length})`
                      : 'Invia Preventivo'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="quick-calc-duplicate-first-row-btn"
                  onClick={handleDuplicateFirstCalcRow}
                  title="Duplica il primo rigo precompilando Marca, Modello, Tipologia ricambio e Difficoltà"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>Duplica</span>
                </button>

                <button
                  type="button"
                  data-testid="quick-calc-add-row-btn"
                  onClick={handleAddCalcRow}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>Aggiungi ricambio</span>
                </button>

                {(quickCalcItems.length > 1 ||
                  calcRows.some(
                    (r) =>
                      r.brand.trim() !== '' ||
                      r.model.trim() !== '' ||
                      r.category.trim() !== '' ||
                      r.quality.trim() !== '' ||
                      r.purchaseExclVat > 0 ||
                      r.purchaseInclVat > 0 ||
                      r.laborCost !== 60 ||
                      r.availability !== '' ||
                      r.expectedArrivalDate !== ''
                  )) && (
                  <button
                    type="button"
                    data-testid="quick-calc-reset-all-btn"
                    onClick={handleResetCalcRows}
                    className="inline-flex h-9 items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200 transition-colors whitespace-nowrap"
                  >
                    <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>Azzera calcolatore</span>
                  </button>
                )}
              </div>

              {/* Right summary card */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)]/50 px-3.5 py-2.5 lg:min-w-[340px]">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                      {quickCalcItems.length > 1 ? 'Totale cliente' : 'Prezzo cliente'}
                    </span>
                    <span
                      data-testid="quick-calc-customer-price"
                      className="font-mono text-xl font-extrabold tabular-nums text-[var(--app-accent)]"
                    >
                      {formatEuro(quickCalcTotalCustomerPrice)}
                    </span>
                  </div>

                  {quickCalcItems.length === 1 ? (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="font-mono tabular-nums">
                        {formatEuro(quickCalcItems[0].pricing.purchasePrice)} +{' '}
                        {formatEuro(quickCalcItems[0].pricing.laborCost)} ={' '}
                        {formatEuro(quickCalcItems[0].pricing.rawTotal)}
                      </span>
                      {quickCalcItems[0].pricing.rawTotal > 0 && (
                        <span className="font-mono font-semibold tabular-nums">
                          {quickCalcItems[0].pricing.roundingDelta > 0
                            ? `(+${formatEuro(quickCalcItems[0].pricing.roundingDelta)})`
                            : quickCalcItems[0].pricing.roundingDelta < 0
                              ? `(${formatEuro(quickCalcItems[0].pricing.roundingDelta)})`
                              : '(esatto)'}
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="max-h-24 space-y-0.5 overflow-y-auto pr-0.5">
                        {quickCalcItems.map(({ row, pricing }, idx) => (
                          <div
                            key={row.id}
                            className="flex items-center justify-between gap-3 text-[11px]"
                          >
                            <span className="truncate text-slate-700 dark:text-slate-300">
                              {formatCalcRowSummaryLabel(row, idx)}
                            </span>
                            <span className="shrink-0 font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                              {formatEuro(pricing.customerPrice)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <p className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Acq. {formatEuro(quickCalcTotalPurchase)} + Man. {formatEuro(quickCalcTotalLabor)}
                      </p>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  data-testid="quick-calc-create-quote-btn"
                  onClick={() => {
                    const first = quickCalcItems[0];
                    if (!first) return;
                    openQuoteEditor({
                      category:
                        first.row.category.trim() ||
                        (categoryFilter !== 'all'
                          ? categoryFilter
                          : visibleCategories[0] || allSavedCategories[0] || 'SCHERMO'),
                      brand: first.row.brand.trim(),
                      model: first.row.model.trim(),
                      quality:
                        first.row.quality.trim() ||
                        visibleQualities[0] ||
                        allSavedQualities[0] ||
                        'ORIGINALE',
                      purchasePrice: first.pricing.purchasePrice,
                      purchasePriceVatMode: first.vatState.activeField ?? undefined,
                      purchasePriceExclVat:
                        first.vatState.activeField === 'excl'
                          ? first.vatState.exclAmount
                          : undefined,
                      laborCost: first.pricing.laborCost,
                      price: first.pricing.customerPrice,
                      quantity: 1,
                      status: 'disponibile',
                      supplier: '',
                    });
                  }}
                  className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-md bg-[var(--app-accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] whitespace-nowrap"
                >
                  <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Usa in Nuovo Ricambio</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {rowError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-4 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
        >
          {rowError}
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSubmit}
          data-testid="quote-spare-form"
          className="rounded-xl border border-[var(--app-accent-soft-border)] bg-white dark:bg-slate-900 p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editing.id ? 'Modifica Ricambio' : 'Nuovo Ricambio'}
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Se inserisci nuove marche, tipologie o qualità potrai aggiungerle ai suggerimenti rapidi.
            </span>
          </div>

          {/* Row 1: Customizable Tipologia, Marca, Qualità */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <CustomizableSuggestionField
              id="sp-cat"
              label="Tipologia"
              required
              value={editing.category || ''}
              placeholder="es. SCHERMO, BATTERIA..."
              allSuggestions={allCategorySuggestions}
              visibleQuickPicks={visibleCategories}
              customizeLabel="Personalizza"
              customizeTestId="customize-spare-categories-btn"
              presetKey="spareCategories"
              renderItemIcon={(item) => <CategoryTypeIcon category={item} className="h-3.5 w-3.5 shrink-0" />}
              onChange={(nextValue) => setEditing((p) => ({ ...p, category: nextValue }))}
              onOpenCustomize={() => setManageModal('category')}
            />

            <CustomizableSuggestionField
              id="sp-brand"
              label="Marca"
              required
              value={editing.brand || ''}
              placeholder="es. APPLE, SAMSUNG..."
              allSuggestions={allBrandSuggestions}
              visibleQuickPicks={visibleBrands}
              customizeLabel="Personalizza"
              customizeTestId="customize-spare-brands-btn"
              presetKey="deviceBrands"
              onChange={(nextValue) => setEditing((p) => ({ ...p, brand: nextValue }))}
              onOpenCustomize={() => setManageModal('brand')}
            />

            <CustomizableSuggestionField
              id="sp-qual"
              label="Qualità"
              value={editing.quality || ''}
              placeholder="es. ORIGINALE, OEM, INCELL..."
              allSuggestions={allQualitySuggestions}
              visibleQuickPicks={visibleQualities}
              customizeLabel="Personalizza"
              customizeTestId="customize-spare-qualities-btn"
              presetKey="spareQualities"
              onChange={(nextValue) => setEditing((p) => ({ ...p, quality: nextValue }))}
              onOpenCustomize={() => setManageModal('quality')}
            />
          </div>

          {/* Row 2: Modello, Fornitore, Stato */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 border-t border-slate-100 dark:border-slate-800 pt-4">
            <div>
              <label
                htmlFor="sp-model"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Modello <span className="text-red-600 dark:text-red-400">*</span>
              </label>
              <input
                id="sp-model"
                type="text"
                required
                value={editing.model || ''}
                onChange={(e) => setEditing((p) => ({ ...p, model: e.target.value }))}
                placeholder="es. iPhone 15 Pro"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
              />
            </div>

            <div>
              <label
                htmlFor="sp-supplier"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Fornitore
              </label>
              <input
                id="sp-supplier"
                type="text"
                value={editing.supplier || ''}
                onChange={(e) => setEditing((p) => ({ ...p, supplier: e.target.value }))}
                placeholder="es. EuroRicambi"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
              />
            </div>

            <div>
              <label
                htmlFor="sp-status"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Stato
              </label>
              <select
                id="sp-status"
                value={editing.status || 'disponibile'}
                onChange={(e) =>
                  setEditing((p) => ({ ...p, status: e.target.value as SparePartStatus }))
                }
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 3: Prezzo di acquisto + Difficoltà/Tempo (Manodopera 60-120 €) -> Prezzo al cliente arrotondato alla decina - 1 */}
          <div className="space-y-3.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>Difficoltà / Tempo impiegato — Manodopera rapida</span>
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Arrotondamento automatico alla decina - 1 (es. 25 + 60 = 85 → 89 €)
                </span>
              </div>
              <div
                role="group"
                aria-label="Seleziona manodopera per difficoltà e tempo impiegato"
                className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7"
              >
                {LABOR_DIFFICULTY_TIERS.map((tier) => {
                  const isSelected = roundMoney(editing.laborCost ?? 0) === tier.cost;
                  return (
                    <button
                      key={tier.cost}
                      type="button"
                      data-testid={`sp-labor-tier-${tier.cost}`}
                      aria-pressed={isSelected}
                      onClick={() => applyLaborCostValue(tier.cost)}
                      className={`flex flex-col items-center justify-center rounded-lg border px-2 py-1.5 text-center transition-colors ${
                        isSelected
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span className="font-mono text-xs font-bold leading-tight">{tier.cost} €</span>
                      <span
                        className={`mt-0.5 text-[10px] font-medium leading-tight ${
                          isSelected ? 'text-white/95' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tier.level}
                      </span>
                      <span
                        className={`text-[10px] leading-tight ${
                          isSelected ? 'text-white/80' : 'text-slate-400 dark:text-slate-400'
                        }`}
                      >
                        {tier.timeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 border-t border-slate-200/70 dark:border-slate-700/70 pt-3">
              <div>
                <div className="flex h-5 items-center justify-between gap-2">
                  <label
                    htmlFor="sp-purchase-price"
                    className={`block text-xs font-semibold leading-none ${
                      purchaseVatState.exclDisabled
                        ? 'text-slate-400 dark:text-slate-500'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Acquisto IVA esclusa (€)
                  </label>
                  {purchaseVatState.activeField === 'excl' && (
                    <button
                      type="button"
                      data-testid="sp-clear-purchase-excl-btn"
                      onClick={() => handlePurchaseExclVatChange(0)}
                      className="rounded px-1.5 py-0.5 text-[11px] font-semibold leading-none text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 whitespace-nowrap"
                    >
                      Azzera
                    </button>
                  )}
                </div>
                <EuroPriceInput
                  id="sp-purchase-price"
                  data-testid="sp-purchase-excl-vat-input"
                  placeholder="0,00"
                  disabled={purchaseVatState.exclDisabled}
                  value={purchaseExclVatInput}
                  onValueChange={handlePurchaseExclVatChange}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:border-slate-800 dark:disabled:bg-slate-900/60 dark:disabled:text-slate-500"
                />
                {purchaseVatState.activeField === 'excl' ? (
                  <p
                    data-testid="sp-purchase-excl-vat-calc"
                    className="mt-1 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums"
                  >
                    +{QUOTE_PURCHASE_VAT_RATE}% IVA → {formatEuro(purchaseVatState.effectivePurchasePrice)}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      (+{formatEuro(purchaseVatState.addedVatAmount)})
                    </span>
                  </p>
                ) : purchaseVatState.exclDisabled ? (
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    Non utilizzabile (IVA inclusa attiva)
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Calcolo automatico +{QUOTE_PURCHASE_VAT_RATE}% IVA
                  </p>
                )}
              </div>

              <div>
                <div className="flex h-5 items-center justify-between gap-2">
                  <label
                    htmlFor="sp-purchase-price-incl"
                    className={`block text-xs font-semibold leading-none ${
                      purchaseVatState.inclDisabled
                        ? 'text-slate-400 dark:text-slate-500'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    Acquisto IVA inclusa (€)
                  </label>
                  {purchaseVatState.activeField === 'incl' && (
                    <button
                      type="button"
                      data-testid="sp-clear-purchase-incl-btn"
                      onClick={() => handlePurchaseInclVatChange(0)}
                      className="rounded px-1.5 py-0.5 text-[11px] font-semibold leading-none text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100 whitespace-nowrap"
                    >
                      Azzera
                    </button>
                  )}
                </div>
                <EuroPriceInput
                  id="sp-purchase-price-incl"
                  data-testid="sp-purchase-incl-vat-input"
                  placeholder="0,00"
                  disabled={purchaseVatState.inclDisabled}
                  value={purchaseInclVatInput}
                  onValueChange={handlePurchaseInclVatChange}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 dark:disabled:border-slate-800 dark:disabled:bg-slate-900/60 dark:disabled:text-slate-500"
                />
                {purchaseVatState.inclDisabled ? (
                  <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                    Non utilizzabile (IVA esclusa attiva)
                  </p>
                ) : purchaseVatState.activeField === 'incl' ? (
                  <p
                    data-testid="sp-purchase-incl-vat-active"
                    className="mt-1 text-[11px] font-mono font-semibold text-[var(--app-accent)] tabular-nums"
                  >
                    Valore IVA inclusa applicato
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Importo già comprensivo di IVA
                  </p>
                )}
              </div>

              <div>
                <div className="flex h-5 items-center justify-between gap-2">
                  <label
                    htmlFor="sp-labor-cost"
                    className="block text-xs font-semibold leading-none text-slate-700 dark:text-slate-300"
                  >
                    Manodopera (€)
                  </label>
                </div>
                <EuroPriceInput
                  id="sp-labor-cost"
                  data-testid="sp-labor-cost-input"
                  placeholder="60,00"
                  value={editing.laborCost}
                  onValueChange={handleLaborCostChange}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                />
              </div>

              <div>
                <div className="flex h-5 items-center justify-between gap-2">
                  <label
                    htmlFor="sp-price"
                    className="block text-xs font-semibold leading-none text-slate-700 dark:text-slate-300"
                  >
                    Prezzo finale cliente (€)
                  </label>
                  {editingAutoPricing.rawTotal > 0 &&
                    roundMoney(editing.price ?? 0) !== editingAutoPricing.customerPrice && (
                      <button
                        type="button"
                        data-testid="sp-apply-sum-btn"
                        onClick={() =>
                          setEditing((p) =>
                            p ? { ...p, price: editingAutoPricing.customerPrice } : p
                          )
                        }
                        className="rounded px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--app-accent)] hover:bg-[var(--app-accent-soft)] whitespace-nowrap"
                      >
                        Applica calcolo ({formatEuro(editingAutoPricing.customerPrice)})
                      </button>
                    )}
                </div>
                <EuroPriceInput
                  id="sp-price"
                  data-testid="sp-final-price-input"
                  placeholder="0,00"
                  value={editing.price}
                  onValueChange={(amount) =>
                    setEditing((p) => ({
                      ...p,
                      price: roundMoney(Math.max(0, amount)),
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-[var(--app-accent-soft-border)] bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                />
                {editingAutoPricing.rawTotal > 0 && (
                  <p
                    data-testid="sp-auto-pricing-summary"
                    className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums"
                  >
                    Somma {formatEuro(editingAutoPricing.rawTotal)} → decina - 1:{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {formatEuro(editingAutoPricing.customerPrice)}
                    </span>{' '}
                    (
                    {editingAutoPricing.roundingDelta > 0
                      ? `+${formatEuro(editingAutoPricing.roundingDelta)}`
                      : editingAutoPricing.roundingDelta < 0
                        ? formatEuro(editingAutoPricing.roundingDelta)
                        : '0,00 €'}
                    )
                  </p>
                )}
              </div>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              data-testid="quote-send-whatsapp-btn"
              onClick={() => {
                const resolvedCategory =
                  (editing.category || '').trim() ||
                  visibleCategories[0] ||
                  allSavedCategories[0] ||
                  'SCHERMO';
                const resolvedQuality =
                  (editing.quality || '').trim() ||
                  visibleQualities[0] ||
                  allSavedQualities[0] ||
                  'ORIGINALE';
                const safePrice =
                  typeof editing.price === 'number' && Number.isFinite(editing.price)
                    ? roundMoney(Math.max(0, editing.price))
                    : editingAutoPricing.customerPrice;
                setWhatsappQuoteDraft({
                  category: resolvedCategory,
                  brand: (editing.brand || '').trim(),
                  model: (editing.model || '').trim(),
                  quality: resolvedQuality,
                  customerPrice: safePrice,
                  customerName: editing.customerName,
                  customerPhone: editing.customerPhone,
                });
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
            >
              <WhatsAppIcon className="h-4 w-4 shrink-0" />
              <span>Invia preventivo WhatsApp</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFormError('');
                  setEditing(null);
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Annulla
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-60"
              >
                {saving ? 'Salvataggio...' : 'Salva Preventivo'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table
            data-testid="quotes-table"
            className="w-full border-collapse text-left text-sm"
          >
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="w-10 border-r border-slate-200/80 dark:border-slate-800 px-3 py-3 text-center">
                  <input
                    ref={selectAllCheckboxRef}
                    type="checkbox"
                    data-testid="select-all-quotes-checkbox"
                    aria-label="Seleziona tutti i ricambi visibili"
                    checked={allVisibleSelected}
                    disabled={filtered.length === 0}
                    onChange={toggleSelectAllVisible}
                    className="h-4 w-4 cursor-pointer rounded border-slate-300 text-emerald-600 accent-emerald-600 focus:ring-emerald-500 disabled:opacity-40"
                  />
                </th>
                {visibleQuoteColumns.map((col) => {
                  const isSortable =
                    col.key === 'brand' || col.key === 'model' || col.key === 'quality';
                  const isActiveSort = isSortable && sortConfig?.field === col.key;
                  const sortDirection = isActiveSort ? sortConfig.direction : null;
                  return (
                    <th
                      key={col.key}
                      data-quote-col={col.key}
                      aria-sort={
                        isSortable
                          ? sortDirection === 'asc'
                            ? 'ascending'
                            : sortDirection === 'desc'
                              ? 'descending'
                              : 'none'
                          : undefined
                      }
                      className="px-4 py-3 text-center whitespace-nowrap"
                    >
                      {isSortable ? (
                        <button
                          type="button"
                          data-testid={`quote-sort-${col.key}`}
                          onClick={() => handleToggleColumnSort(col.key as 'brand' | 'model' | 'quality')}
                          title={
                            sortDirection === 'asc'
                              ? `Ordina ${col.label} dalla Z alla A`
                              : `Ordina ${col.label} dalla A alla Z`
                          }
                          className={`group inline-flex items-center justify-center gap-1.5 rounded-md px-1 py-0.5 transition-colors hover:text-[var(--app-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                            isActiveSort
                              ? 'text-[var(--app-accent)] font-bold'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <span>{col.label}</span>
                          {sortDirection === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : sortDirection === 'desc' ? (
                            <ArrowDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <ArrowUpDown
                              className="h-3.5 w-3.5 shrink-0 opacity-45 group-hover:opacity-100 transition-opacity"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      ) : (
                        col.label
                      )}
                    </th>
                  );
                })}
                <th className="px-4 py-3 text-center whitespace-nowrap">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleQuoteColumns.length + 2}
                    className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Nessun preventivo trovato con i filtri selezionati.
                  </td>
                </tr>
              ) : (
                filtered.map((sp, rowIndex) => {
                  const meta = STATUS_META[sp.status] ?? STATUS_META.disponibile;
                  const isUpdatingRow = updatingStatusId === sp.id;
                  const isDuplicatingRow = duplicatingId === sp.id;
                  const isJustDuplicated = justDuplicatedId === sp.id;
                  const isSelectedRow = selectedSpareIds.has(sp.id);
                  const hasPurchase =
                    typeof sp.purchasePrice === 'number' &&
                    Number.isFinite(sp.purchasePrice) &&
                    sp.purchasePrice > 0;
                  const hasLabor =
                    typeof sp.laborCost === 'number' &&
                    Number.isFinite(sp.laborCost) &&
                    sp.laborCost > 0;

                  const renderInlineEditableCell = (
                    field: InlineEditableQuoteField,
                    options: {
                      alignRight?: boolean;
                      isNumeric?: boolean;
                      datalistId?: string;
                      ariaLabel: string;
                      displayContent: ReactNode;
                      displayClassName?: string;
                      placeholder?: string;
                    }
                  ) => {
                    const cellKey = `${sp.id}:${field}`;
                    const isEditingThisCell =
                      activeCell?.id === sp.id && activeCell?.field === field;
                    const isSavingThisCell = savingCellKey === cellKey;

                    if (isEditingThisCell) {
                      return (
                        <td
                          key={field}
                          data-testid={`quote-cell-${sp.id}-${field}`}
                          data-inline-editing="true"
                          className={`border-r border-slate-100 dark:border-slate-800/80 bg-[var(--app-accent-soft)]/35 p-1.5 ring-2 ring-inset ring-[var(--app-accent)] ${
                            options.alignRight ? 'text-right' : ''
                          }`}
                        >
                          <input
                            type="text"
                            inputMode={options.isNumeric ? 'decimal' : 'text'}
                            list={options.datalistId}
                            data-testid={`quote-inline-input-${sp.id}-${field}`}
                            aria-label={options.ariaLabel}
                            autoFocus
                            value={inlineDraft}
                            placeholder={options.placeholder}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => setDraftValue(e.target.value)}
                            onKeyDown={(e) => handleInlineKeyDown(e, sp, field, rowIndex)}
                            onBlur={() => {
                              if (skipBlurCellKeyRef.current === cellKey) {
                                skipBlurCellKeyRef.current = null;
                                return;
                              }
                              void commitInlineEdit(sp, field, inlineDraftRef.current, null);
                            }}
                            className={`h-8 w-full rounded border border-transparent bg-white dark:bg-slate-900 px-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none ${
                              options.alignRight
                                ? 'min-w-[82px] text-right font-mono font-semibold tabular-nums'
                                : field === 'model'
                                  ? 'min-w-[145px] font-medium'
                                  : 'min-w-[105px] font-medium'
                            }`}
                          />
                        </td>
                      );
                    }

                    return (
                      <td
                        key={field}
                        data-testid={`quote-cell-${sp.id}-${field}`}
                        onMouseDown={(e) => {
                          if (activeCell && (activeCell.id !== sp.id || activeCell.field !== field)) {
                            e.preventDefault();
                            startInlineEdit(sp, field);
                          }
                        }}
                        onClick={() => startInlineEdit(sp, field)}
                        title="Clicca per modificare (Invio salva, Tab cella successiva, Esc annulla)"
                        className={`border-r border-slate-100 dark:border-slate-800/80 px-3 py-2.5 cursor-text transition-colors hover:bg-slate-100/80 dark:hover:bg-slate-800/80 ${
                          options.alignRight ? 'text-right' : ''
                        } ${isSavingThisCell ? 'opacity-60' : ''} ${options.displayClassName || ''}`}
                      >
                        {options.displayContent}
                      </td>
                    );
                  };

                  const renderColumnCell = (key: QuoteColumnKey) => {
                    switch (key) {
                      case 'category':
                        return renderInlineEditableCell('category', {
                          datalistId: 'quote-inline-categories',
                          ariaLabel: `Modifica tipologia ${sp.brand} ${sp.model}`,
                          displayClassName: 'font-medium text-slate-900 dark:text-slate-100',
                          displayContent: (
                            <span className="inline-flex items-center gap-2">
                              <CategoryTypeIcon
                                category={sp.category}
                                className="h-4 w-4 shrink-0 text-[var(--app-accent)]"
                              />
                              <span>{sp.category}</span>
                            </span>
                          ),
                        });
                      case 'brand':
                        return renderInlineEditableCell('brand', {
                          datalistId: 'quote-inline-brands',
                          ariaLabel: `Modifica marca ${sp.brand} ${sp.model}`,
                          displayClassName: 'text-slate-800 dark:text-slate-200',
                          displayContent: <span>{sp.brand}</span>,
                        });
                      case 'model':
                        return renderInlineEditableCell('model', {
                          ariaLabel: `Modifica modello ${sp.brand} ${sp.model}`,
                          displayClassName: 'font-medium text-slate-900 dark:text-slate-100',
                          displayContent: <span>{sp.model}</span>,
                        });
                      case 'quality':
                        return renderInlineEditableCell('quality', {
                          datalistId: 'quote-inline-qualities',
                          ariaLabel: `Modifica qualità ${sp.brand} ${sp.model}`,
                          displayClassName: 'text-xs text-slate-600 dark:text-slate-400',
                          displayContent: <span>{sp.quality}</span>,
                        });
                      case 'supplier':
                        return renderInlineEditableCell('supplier', {
                          ariaLabel: `Modifica fornitore ${sp.brand} ${sp.model}`,
                          placeholder: 'Fornitore',
                          displayClassName: 'text-xs text-slate-600 dark:text-slate-300',
                          displayContent: <span>{sp.supplier?.trim() || '—'}</span>,
                        });
                      case 'purchasePrice':
                        return renderInlineEditableCell('purchasePrice', {
                          alignRight: true,
                          isNumeric: true,
                          placeholder: '0,00',
                          ariaLabel: `Modifica prezzo di acquisto ${sp.brand} ${sp.model}`,
                          displayClassName:
                            'font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300',
                          displayContent: (
                            <span>{hasPurchase ? formatEuro(sp.purchasePrice!) : '—'}</span>
                          ),
                        });
                      case 'laborCost':
                        return renderInlineEditableCell('laborCost', {
                          alignRight: true,
                          isNumeric: true,
                          placeholder: '0,00',
                          ariaLabel: `Modifica manodopera ${sp.brand} ${sp.model}`,
                          displayClassName:
                            'font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300',
                          displayContent: (
                            <span>{hasLabor ? formatEuro(sp.laborCost!) : '—'}</span>
                          ),
                        });
                      case 'price':
                        return renderInlineEditableCell('price', {
                          alignRight: true,
                          isNumeric: true,
                          placeholder: '0,00',
                          ariaLabel: `Modifica prezzo cliente ${sp.brand} ${sp.model}`,
                          displayClassName:
                            'font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100',
                          displayContent: <span>{formatEuro(sp.price)}</span>,
                        });
                      case 'status':
                        return (
                          <td
                            key={key}
                            className="border-r border-slate-100 dark:border-slate-800/80 px-3 py-2.5"
                          >
                            <select
                              data-testid={`spare-status-select-${sp.id}`}
                              aria-label={`Stato preventivo ${sp.brand} ${sp.model}`}
                              value={sp.status}
                              disabled={isUpdatingRow}
                              onChange={(e) =>
                                void handleRowStatusChange(sp, e.target.value as SparePartStatus)
                              }
                              className={`rounded-md border px-2 py-1 text-xs font-semibold cursor-pointer focus:border-[var(--app-accent)] focus:outline-none disabled:opacity-60 ${meta.colorClass}`}
                            >
                              {STATUS_OPTIONS.map((st) => (
                                <option
                                  key={st}
                                  value={st}
                                  className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                                >
                                  {STATUS_META[st].label}
                                </option>
                              ))}
                              {sp.status === 'consegnato' && (
                                <option
                                  value="consegnato"
                                  className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
                                >
                                  {STATUS_META.consegnato.label}
                                </option>
                              )}
                            </select>
                          </td>
                        );
                    }
                  };

                  return (
                    <tr
                      key={sp.id}
                      data-testid={`quote-row-${sp.id}`}
                      data-selected={isSelectedRow ? 'true' : 'false'}
                      className={`transition-colors ${
                        isJustDuplicated
                          ? 'bg-[var(--app-accent-soft)]/50'
                          : isSelectedRow
                            ? 'bg-emerald-50/45 dark:bg-emerald-950/20 hover:bg-emerald-50/75 dark:hover:bg-emerald-950/30'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td
                        className="w-10 border-r border-slate-100 dark:border-slate-800/80 px-3 py-2.5 text-center"
                        onClick={(e) => {
                          e.stopPropagation();
                          if ((e.target as HTMLElement).tagName !== 'INPUT') {
                            toggleSelectSpare(sp.id);
                          }
                        }}
                      >
                        <input
                          type="checkbox"
                          data-testid={`select-quote-checkbox-${sp.id}`}
                          aria-label={`Seleziona ${sp.brand} ${sp.model}`}
                          checked={isSelectedRow}
                          onChange={() => toggleSelectSpare(sp.id)}
                          className="h-4 w-4 cursor-pointer rounded border-slate-300 text-emerald-600 accent-emerald-600 focus:ring-emerald-500"
                        />
                      </td>
                      {visibleQuoteColumns.map((col) => renderColumnCell(col.key))}
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            data-testid={`duplicate-spare-${sp.id}`}
                            disabled={isDuplicatingRow}
                            onClick={() => void handleDuplicateSpare(sp)}
                            aria-label={`Duplica preventivo ${sp.brand} ${sp.model}`}
                            title="Duplica riga"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{isDuplicatingRow ? 'Duplico...' : 'Duplica'}</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`edit-spare-${sp.id}`}
                            onClick={() => {
                              openQuoteEditor(sp);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            aria-label={`Modifica preventivo ${sp.brand} ${sp.model}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Modifica</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSpare(sp)}
                            aria-label={`Elimina preventivo ${sp.brand} ${sp.model}`}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60 whitespace-nowrap"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Elimina</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <datalist id="quote-inline-categories">
            {allCategorySuggestions.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
          <datalist id="quote-inline-brands">
            {allBrandSuggestions.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
          <datalist id="quote-inline-qualities">
            {allQualitySuggestions.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
      </div>

      {/* Customizable Columns Modal (Order + Visibility) */}
      {showColumnsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quote-columns-modal-title"
          data-testid="quote-columns-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px] no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowColumnsModal(false);
          }}
        >
          <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                  <Columns3 className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3
                    id="quote-columns-modal-title"
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Personalizza colonne Preventivi
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Riordina le colonne con le frecce o trascinandole e scegli quali mostrare in tabella.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Chiudi personalizzazione colonne"
                onClick={() => setShowColumnsModal(false)}
                className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {columnsError && (
              <div
                role="alert"
                className="mx-5 mt-3 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-300"
              >
                {columnsError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-5 py-3.5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Ordine colonne (da sinistra a destra)</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono tabular-nums mr-1">
                    Visibili: {visibleQuoteColumns.length} / {quoteColumns.length}
                  </span>
                  <button
                    type="button"
                    data-testid="quote-cols-show-all-btn"
                    disabled={columnsSaving || visibleQuoteColumns.length === quoteColumns.length}
                    onClick={() => handleSetAllQuoteColumnsVisible(true)}
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/80 dark:bg-emerald-950/40 px-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    <span>Mostra tutte</span>
                  </button>
                  <button
                    type="button"
                    data-testid="quote-cols-hide-all-btn"
                    disabled={columnsSaving || visibleQuoteColumns.length <= 1}
                    title="Nascondi tutte le altre colonne (mantiene visibile almeno la prima colonna)"
                    onClick={() => handleSetAllQuoteColumnsVisible(false)}
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-700 dark:hover:text-slate-100 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    <EyeOff className="h-3 w-3" aria-hidden="true" />
                    <span>Nascondi tutte</span>
                  </button>
                </div>
              </div>

              <ul className="space-y-1.5">
                {quoteColumns.map((col, idx) => {
                  const isDragged = draggedColumnKey === col.key;
                  const isDragOver = dragOverColumnKey === col.key && draggedColumnKey !== col.key;
                  return (
                    <li
                      key={col.key}
                      data-testid={`quote-col-item-${col.key}`}
                      draggable={!columnsSaving}
                      onDragStart={() => setDraggedColumnKey(col.key)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverColumnKey !== col.key) setDragOverColumnKey(col.key);
                      }}
                      onDragLeave={() => {
                        if (dragOverColumnKey === col.key) setDragOverColumnKey(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleDropQuoteColumn(col.key);
                      }}
                      onDragEnd={() => {
                        setDraggedColumnKey(null);
                        setDragOverColumnKey(null);
                      }}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                        isDragOver
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)]'
                          : isDragged
                            ? 'border-dashed border-slate-300 dark:border-slate-600 opacity-60'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <GripVertical
                          className="h-4 w-4 shrink-0 cursor-grab text-slate-400 active:cursor-grabbing"
                          aria-hidden="true"
                        />
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={columnsSaving || idx === 0}
                            data-testid={`move-quote-col-up-${col.key}`}
                            aria-label={`Sposta prima colonna ${col.label}`}
                            onClick={() => handleMoveQuoteColumn(col.key, -1)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={columnsSaving || idx === quoteColumns.length - 1}
                            data-testid={`move-quote-col-down-${col.key}`}
                            aria-label={`Sposta dopo colonna ${col.label}`}
                            onClick={() => handleMoveQuoteColumn(col.key, 1)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <span
                          className={`truncate text-xs font-semibold ${
                            col.visible
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-slate-400 dark:text-slate-500 line-through'
                          }`}
                        >
                          {col.label}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={columnsSaving}
                        data-testid={`toggle-quote-col-visible-${col.key}`}
                        aria-pressed={col.visible}
                        aria-label={
                          col.visible
                            ? `Nascondi colonna ${col.label}`
                            : `Mostra colonna ${col.label}`
                        }
                        onClick={() => handleToggleQuoteColumnVisible(col.key)}
                        className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          col.visible
                            ? 'border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/70'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {col.visible ? (
                          <>
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            <span>Visibile</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3" aria-hidden="true" />
                            <span>Nascosta</span>
                          </>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-5 py-3">
              <button
                type="button"
                disabled={columnsSaving}
                data-testid="reset-quote-cols-btn"
                onClick={handleResetQuoteColumns}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ripristina predefinite</span>
              </button>

              <button
                type="button"
                onClick={() => setShowColumnsModal(false)}
                className="inline-flex h-8 items-center rounded-lg bg-[var(--app-accent)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--app-accent-hover)]"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customizable lists modals */}
      <ManagePresetsModal
        open={manageModal === 'category'}
        title="Personalizza elenco tipologie"
        description="Aggiungi, rinomina, mostra o nascondi le tipologie di ricambio disponibili nei preventivi."
        itemLabelSingular="tipologia"
        listHeading="Tipologie salvate"
        inputPlaceholder="Es. VETRO POSTERIORE, TOUCH ID..."
        inputId="new-spare-category-input"
        items={allSavedCategories}
        hiddenItems={hiddenCategories}
        defaultItems={DEFAULT_SPARE_CATEGORIES}
        onSave={handleSaveCategoriesList}
        onClose={() => setManageModal(null)}
      />

      <ManagePresetsModal
        open={manageModal === 'brand'}
        title="Personalizza elenco marche"
        description="Gestisci le marche suggerite nei preventivi e nella scheda riparazione. Le nuove marche inserite vengono aggiunte automaticamente."
        itemLabelSingular="marca"
        listHeading="Marche salvate"
        inputPlaceholder="Es. TCL, VIVO, FAIRPHONE..."
        inputId="new-spare-brand-input"
        items={allSavedBrands}
        hiddenItems={hiddenBrands}
        defaultItems={DEFAULT_DEVICE_BRANDS}
        onSave={handleSaveBrandsList}
        onClose={() => setManageModal(null)}
      />

      <ManagePresetsModal
        open={manageModal === 'quality'}
        title="Personalizza elenco qualità"
        description="Aggiungi, rinomina, mostra o nascondi i livelli di qualità disponibili nei preventivi."
        itemLabelSingular="qualità"
        listHeading="Qualità salvate"
        inputPlaceholder="Es. SERVICE PACK, OLED SOFT, INCELL..."
        inputId="new-spare-quality-input"
        items={allSavedQualities}
        hiddenItems={hiddenQualities}
        defaultItems={DEFAULT_SPARE_QUALITIES}
        onSave={handleSaveQualitiesList}
        onClose={() => setManageModal(null)}
      />

      <QuoteWhatsAppModal
        open={Boolean(whatsappQuoteDraft)}
        quote={whatsappQuoteDraft}
        settings={settings}
        onClose={() => setWhatsappQuoteDraft(null)}
      />
    </div>
  );
}
