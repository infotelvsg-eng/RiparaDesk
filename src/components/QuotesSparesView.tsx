import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BatteryCharging,
  Calculator,
  Camera,
  Clock,
  Columns3,
  Cpu,
  Edit2,
  Eye,
  EyeOff,
  GripVertical,
  Layers,
  LayoutGrid,
  PackagePlus,
  PlugZap,
  Power,
  RotateCcw,
  Search,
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
  filterPresetSuggestions,
  formatEuro,
  getVisiblePresets,
  isAccessoryOrder,
  LABOR_DIFFICULTY_TIERS,
  normalizeDeviceBrands,
  normalizeHiddenDeviceBrands,
  normalizeHiddenSpareCategories,
  normalizeHiddenSpareQualities,
  normalizePresetList,
  normalizeQuoteColumns,
  normalizeSpareCategories,
  normalizeSpareQualities,
} from '../../shared/logic';
import type {
  QuoteColumnConfig,
  QuoteColumnKey,
  ShopSettings,
  SparePart,
  SparePartStatus,
} from '../../shared/types';
import { EuroPriceInput } from './EuroPriceInput';
import { ManagePresetsModal } from './ManagePresetsModal';

interface QuotesSparesViewProps {
  spares: SparePart[];
  settings: ShopSettings;
  onSaveSettings: (settings: ShopSettings) => Promise<void>;
  initialStatusFilter?: SparePartStatus | 'all';
  onSaveSpare: (spare: Partial<SparePart>) => Promise<SparePart>;
  onDeleteSpare: (spare: SparePart) => void;
  onOpenOrders?: () => void;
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

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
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
  onChange,
  onOpenCustomize,
}: CustomizableSuggestionFieldProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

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
            setDropdownOpen(true);
            setActiveIndex(-1);
          }}
          onBlur={() => {
            setDropdownOpen(false);
            setActiveIndex(-1);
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

export function QuotesSparesView({
  spares,
  settings,
  onSaveSettings,
  initialStatusFilter = 'all',
  onSaveSpare,
  onDeleteSpare,
  onOpenOrders,
}: QuotesSparesViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<SparePartStatus | 'all'>(initialStatusFilter);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [editing, setEditing] = useState<Partial<SparePart> | null>(null);
  const [saving, setSaving] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [rowError, setRowError] = useState('');

  const [manageModal, setManageModal] = useState<'category' | 'brand' | 'quality' | null>(null);
  const [showColumnsModal, setShowColumnsModal] = useState(false);
  const [columnsSaving, setColumnsSaving] = useState(false);
  const [columnsError, setColumnsError] = useState('');
  const [draggedColumnKey, setDraggedColumnKey] = useState<QuoteColumnKey | null>(null);
  const [dragOverColumnKey, setDragOverColumnKey] = useState<QuoteColumnKey | null>(null);

  const [showCalculator, setShowCalculator] = useState(false);
  const [calcPurchaseAmount, setCalcPurchaseAmount] = useState<number>(0);
  const [calcLaborCost, setCalcLaborCost] = useState<number>(60);

  useEffect(() => {
    setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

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

  const pendingToOrderCount = useMemo(
    () => repairSpares.filter((sp) => sp.status === 'da_ordinare').length,
    [repairSpares]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return repairSpares.filter((sp) => {
      if (statusFilter !== 'all' && sp.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && normalizeCategoryKey(sp.category) !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return `${sp.category} ${sp.brand} ${sp.model} ${sp.quality} ${sp.supplier || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [repairSpares, query, statusFilter, categoryFilter]);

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

  const handlePurchasePriceChange = (rawPurchase: number) => {
    const nextPurchase = Number.isFinite(rawPurchase) ? roundMoney(Math.max(0, rawPurchase)) : 0;
    setEditing((prev) => {
      if (!prev) return prev;
      const currentLabor =
        typeof prev.laborCost === 'number' && Number.isFinite(prev.laborCost)
          ? Math.max(0, prev.laborCost)
          : 0;
      const auto = calculateAutoQuoteCustomerPrice(nextPurchase, currentLabor);
      return {
        ...prev,
        purchasePrice: nextPurchase,
        price: auto.customerPrice,
      };
    });
  };

  const applyLaborCostValue = (nextLaborRaw: number) => {
    const nextLabor = Number.isFinite(nextLaborRaw) ? roundMoney(Math.max(0, nextLaborRaw)) : 0;
    setEditing((prev) => {
      if (!prev) return prev;
      const currentPurchase =
        typeof prev.purchasePrice === 'number' && Number.isFinite(prev.purchasePrice)
          ? Math.max(0, prev.purchasePrice)
          : 0;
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

      const safePurchase =
        typeof editing.purchasePrice === 'number' && Number.isFinite(editing.purchasePrice)
          ? roundMoney(Math.max(0, editing.purchasePrice))
          : 0;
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
        laborCost: safeLabor,
        price: safePrice,
        itemType: 'ricambio',
      });

      // Automatically remember newly entered brand, category, or quality so it is immediately suggested next time
      const upperCategory = normalizeCategoryKey(resolvedCategory);
      const upperBrand = normalizeCategoryKey(cleanedBrand);
      const upperQuality = normalizeCategoryKey(resolvedQuality);

      const needsBrandAdd = Boolean(upperBrand) && !allSavedBrands.includes(upperBrand);
      const needsCategoryAdd = Boolean(upperCategory) && !allSavedCategories.includes(upperCategory);
      const needsQualityAdd = Boolean(upperQuality) && !allSavedQualities.includes(upperQuality);

      if (needsBrandAdd || needsCategoryAdd || needsQualityAdd) {
        try {
          await onSaveSettings({
            ...settings,
            deviceBrands: needsBrandAdd ? [...allSavedBrands, upperBrand] : allSavedBrands,
            hiddenDeviceBrands: needsBrandAdd
              ? hiddenBrands.filter((b) => b !== upperBrand)
              : hiddenBrands,
            spareCategories: needsCategoryAdd
              ? [...allSavedCategories, upperCategory]
              : allSavedCategories,
            hiddenSpareCategories: needsCategoryAdd
              ? hiddenCategories.filter((c) => c !== upperCategory)
              : hiddenCategories,
            spareQualities: needsQualityAdd
              ? [...allSavedQualities, upperQuality]
              : allSavedQualities,
            hiddenSpareQualities: needsQualityAdd
              ? hiddenQualities.filter((q) => q !== upperQuality)
              : hiddenQualities,
          });
        } catch {
          // Saving the spare already succeeded; ignore non-critical preset sync error
        }
      }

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

  const quickCalcResult = useMemo(() => {
    const safePurchase = Number.isFinite(calcPurchaseAmount) ? Math.max(0, calcPurchaseAmount) : 0;
    return calculateAutoQuoteCustomerPrice(safePurchase, calcLaborCost);
  }, [calcPurchaseAmount, calcLaborCost]);

  const showPendingBanner = Boolean(onOpenOrders && pendingToOrderCount > 0);

  return (
    <div className="space-y-4">
      {showPendingBanner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/35 px-4 py-3">
          <div className="text-sm text-amber-950 dark:text-amber-100">
            <span className="font-mono font-bold tabular-nums">{pendingToOrderCount}</span>{' '}
            {pendingToOrderCount === 1
              ? 'ricambio è segnato «Da ordinare» e sincronizzato nella coda ordini.'
              : 'ricambi sono segnati «Da ordinare» e sincronizzati nella coda ordini.'}
          </div>
          <button
            type="button"
            onClick={onOpenOrders}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-amber-900 dark:text-amber-200 hover:bg-amber-100/70 dark:hover:bg-amber-950 whitespace-nowrap"
          >
            <span>Gestisci in Ordini ricambi e accessori</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Always-visible top 2 rows: Search/Toolbar + Tipologia quick-filter bar */}
      <div
        data-testid="quotes-sticky-header"
        className={`sticky top-16 z-20 -mx-4 space-y-2.5 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/95 dark:bg-slate-950/95 px-4 pb-3 backdrop-blur-sm sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 no-print ${
          showPendingBanner ? 'pt-2.5' : '-mt-4 pt-4 sm:-mt-5 sm:pt-5'
        }`}
      >
        {/* Row 1: Search, status filter & New Quote toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex min-w-[220px] flex-1 flex-wrap items-center gap-3">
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium whitespace-nowrap transition-colors ${
                showCalculator
                  ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <Calculator className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
              <span>Calcola prezzo</span>
            </button>

            <button
              type="button"
              data-testid="customize-quote-columns-btn"
              onClick={() => setShowColumnsModal(true)}
              title="Personalizza posizione e visibilità delle colonne"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Columns3 className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
              <span>Colonne</span>
            </button>

            <button
              type="button"
              data-testid="new-quote-btn"
              onClick={() => {
                setFormError('');
                setEditing({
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
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--app-accent-hover)] whitespace-nowrap"
            >
              <PackagePlus className="h-4 w-4" aria-hidden="true" />
              <span>Nuovo Preventivo</span>
            </button>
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

      {/* Standalone Quick Customer Price Calculator */}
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
                  Calcolo automatico prezzo al cliente
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Prezzo di acquisto + manodopera (difficoltà/tempo), arrotondato per eccesso o per difetto alla decina - 1 (es. 25 + 60 = 85 → 89 €).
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

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-3">
              <label
                htmlFor="quick-calc-purchase"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Prezzo di acquisto ricambio (€)
              </label>
              <EuroPriceInput
                id="quick-calc-purchase"
                data-testid="quick-calc-purchase-input"
                placeholder="0,00"
                value={calcPurchaseAmount}
                onValueChange={setCalcPurchaseAmount}
                className="mt-1 h-10 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
              />
            </div>

            <div className="lg:col-span-6">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Clock className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                <span>Difficoltà / Tempo impiegato (Manodopera)</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                {LABOR_DIFFICULTY_TIERS.map((tier) => {
                  const isActive = calcLaborCost === tier.cost;
                  return (
                    <button
                      key={tier.cost}
                      type="button"
                      data-testid={`quick-calc-tier-${tier.cost}`}
                      aria-pressed={isActive}
                      onClick={() => setCalcLaborCost(tier.cost)}
                      title={`${tier.level} (${tier.timeLabel}) — Manodopera ${tier.cost} €`}
                      className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 text-center transition-colors ${
                        isActive
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-white shadow-xs'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="font-mono text-xs font-bold leading-tight">{tier.cost} €</span>
                      <span
                        className={`mt-0.5 text-[10px] leading-tight truncate max-w-full ${
                          isActive ? 'text-white/90' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {tier.timeLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-3 flex flex-col justify-between gap-2 rounded-lg border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)]/50 px-3.5 py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                  Prezzo cliente
                </span>
                <span
                  data-testid="quick-calc-customer-price"
                  className="font-mono text-xl font-extrabold tabular-nums text-[var(--app-accent)]"
                >
                  {formatEuro(quickCalcResult.customerPrice)}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                <span className="font-mono tabular-nums">
                  {formatEuro(quickCalcResult.purchasePrice)} + {formatEuro(quickCalcResult.laborCost)} ={' '}
                  {formatEuro(quickCalcResult.rawTotal)}
                </span>
                {quickCalcResult.rawTotal > 0 && (
                  <span className="font-mono font-semibold tabular-nums">
                    {quickCalcResult.roundingDelta > 0
                      ? `+${formatEuro(quickCalcResult.roundingDelta)}`
                      : quickCalcResult.roundingDelta < 0
                        ? formatEuro(quickCalcResult.roundingDelta)
                        : 'esatto'}
                  </span>
                )}
              </div>
              <button
                type="button"
                data-testid="quick-calc-create-quote-btn"
                onClick={() => {
                  setFormError('');
                  setEditing({
                    category:
                      categoryFilter !== 'all'
                        ? categoryFilter
                        : visibleCategories[0] || allSavedCategories[0] || 'SCHERMO',
                    brand: '',
                    model: '',
                    quality: visibleQualities[0] || allSavedQualities[0] || 'ORIGINALE',
                    purchasePrice: quickCalcResult.purchasePrice,
                    laborCost: quickCalcResult.laborCost,
                    price: quickCalcResult.customerPrice,
                    quantity: 1,
                    status: 'disponibile',
                    supplier: '',
                  });
                }}
                className="mt-0.5 inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-[var(--app-accent)] px-3 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)]"
              >
                <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Usa in Nuovo Preventivo</span>
              </button>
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
              {editing.id ? 'Modifica Preventivo' : 'Nuovo Preventivo'}
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Le nuove marche, tipologie e qualità vengono salvate nei suggerimenti rapidi.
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 border-t border-slate-200/70 dark:border-slate-700/70 pt-3">
              <div>
                <label
                  htmlFor="sp-purchase-price"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Prezzo di acquisto (€)
                </label>
                <EuroPriceInput
                  id="sp-purchase-price"
                  data-testid="sp-purchase-price-input"
                  placeholder="0,00"
                  value={editing.purchasePrice}
                  onValueChange={handlePurchasePriceChange}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--app-accent)]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="sp-labor-cost"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Manodopera (€)
                </label>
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
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="sp-price"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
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
                        className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-[var(--app-accent)] hover:bg-[var(--app-accent-soft)] whitespace-nowrap"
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

          <div className="flex justify-end gap-2">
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
                {visibleQuoteColumns.map((col) => {
                  const isNumeric =
                    col.key === 'purchasePrice' || col.key === 'laborCost' || col.key === 'price';
                  return (
                    <th
                      key={col.key}
                      data-quote-col={col.key}
                      className={`px-4 py-3 whitespace-nowrap ${isNumeric ? 'text-right' : ''}`}
                    >
                      {col.label}
                    </th>
                  );
                })}
                <th className="px-4 py-3 text-right whitespace-nowrap">Azioni</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleQuoteColumns.length + 1}
                    className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Nessun preventivo trovato con i filtri selezionati.
                  </td>
                </tr>
              ) : (
                filtered.map((sp) => {
                  const meta = STATUS_META[sp.status] ?? STATUS_META.disponibile;
                  const isUpdatingRow = updatingStatusId === sp.id;
                  const hasPurchase =
                    typeof sp.purchasePrice === 'number' &&
                    Number.isFinite(sp.purchasePrice) &&
                    sp.purchasePrice > 0;
                  const hasLabor =
                    typeof sp.laborCost === 'number' &&
                    Number.isFinite(sp.laborCost) &&
                    sp.laborCost > 0;

                  const renderColumnCell = (key: QuoteColumnKey) => {
                    switch (key) {
                      case 'category':
                        return (
                          <td
                            key={key}
                            className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100"
                          >
                            <span className="inline-flex items-center gap-2">
                              <CategoryTypeIcon
                                category={sp.category}
                                className="h-4 w-4 shrink-0 text-[var(--app-accent)]"
                              />
                              <span>{sp.category}</span>
                            </span>
                          </td>
                        );
                      case 'brand':
                        return (
                          <td key={key} className="px-4 py-3 text-slate-800 dark:text-slate-200">
                            {sp.brand}
                          </td>
                        );
                      case 'model':
                        return (
                          <td
                            key={key}
                            className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100"
                          >
                            {sp.model}
                          </td>
                        );
                      case 'quality':
                        return (
                          <td
                            key={key}
                            className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400"
                          >
                            {sp.quality}
                          </td>
                        );
                      case 'supplier':
                        return (
                          <td
                            key={key}
                            className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300"
                          >
                            {sp.supplier?.trim() || '—'}
                          </td>
                        );
                      case 'purchasePrice':
                        return (
                          <td
                            key={key}
                            className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300"
                          >
                            {hasPurchase ? formatEuro(sp.purchasePrice!) : '—'}
                          </td>
                        );
                      case 'laborCost':
                        return (
                          <td
                            key={key}
                            className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300"
                          >
                            {hasLabor ? formatEuro(sp.laborCost!) : '—'}
                          </td>
                        );
                      case 'price':
                        return (
                          <td
                            key={key}
                            className="px-4 py-3 text-right font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100"
                          >
                            {formatEuro(sp.price)}
                          </td>
                        );
                      case 'status':
                        return (
                          <td key={key} className="px-4 py-3">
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
                    <tr key={sp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      {visibleQuoteColumns.map((col) => renderColumnCell(col.key))}
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setFormError('');
                              setEditing(sp);
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            aria-label={`Modifica preventivo ${sp.brand} ${sp.model}`}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Modifica</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSpare(sp)}
                            aria-label={`Elimina preventivo ${sp.brand} ${sp.model}`}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 dark:border-red-800 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/60"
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
              <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <span>Ordine colonne (da sinistra a destra)</span>
                <span className="font-mono tabular-nums">
                  Visibili: {visibleQuoteColumns.length} / {quoteColumns.length}
                </span>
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
    </div>
  );
}
