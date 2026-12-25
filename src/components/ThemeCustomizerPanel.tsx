import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Contrast,
  Keyboard,
  Layers,
  LayoutGrid,
  Minus,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Type,
  ZapOff,
} from 'lucide-react';
import {
  DEFAULT_APP_THEME,
  DEFAULT_FOCUS_FIELD_BG_HEX,
  FONT_SCALE_STEP,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  THEME_ACCENT_OPTIONS,
  THEME_BORDER_RADIUS_OPTIONS,
  THEME_CONTRAST_OPTIONS,
  THEME_DENSITY_OPTIONS,
  THEME_ELEVATION_OPTIONS,
  THEME_FONT_FAMILY_OPTIONS,
  THEME_FONT_SCALE_PRESETS,
  THEME_PRESETS,
  computeAccentPalette,
  computeContrastText,
  computeHeaderPalette,
  countCustomThemeOverrides,
  normalizeAppTheme,
  normalizeFontScale,
  resolveFontFamilyStack,
  sanitizeHexColor,
} from '../../shared/theme';
import type { AppThemeConfig } from '../../shared/types';

interface ThemeCustomizerPanelProps {
  theme: AppThemeConfig;
  saving?: boolean;
  onChangeTheme: (next: AppThemeConfig) => void;
}

type CustomizerTab = 'colors' | 'layout' | 'typography' | 'presets';

interface SwatchOption {
  hex: string;
  label: string;
}

interface GraphicColorControlProps {
  id: string;
  label: string;
  description: string;
  value: string;
  fallbackDisplayHex: string;
  swatches: SwatchOption[];
  resetLabel?: string;
  disabled?: boolean;
  onChange: (nextHex: string) => void;
}

function GraphicColorControl({
  id,
  label,
  description,
  value,
  fallbackDisplayHex,
  swatches,
  resetLabel = 'Auto',
  disabled = false,
  onChange,
}: GraphicColorControlProps) {
  const [localHex, setLocalHex] = useState<string>(value || fallbackDisplayHex);
  const [textDraft, setTextDraft] = useState<string>(value);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    setLocalHex(value || fallbackDisplayHex);
    setTextDraft(value);
  }, [value, fallbackDisplayHex]);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, []);

  const scheduleCommit = (nextHex: string) => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
    }
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      onChange(nextHex);
    }, 150);
  };

  const handlePickerChange = (raw: string) => {
    const clean = sanitizeHexColor(raw);
    if (!clean) return;
    setLocalHex(clean);
    setTextDraft(clean);
    scheduleCommit(clean);
  };

  const handleTextChange = (raw: string) => {
    setTextDraft(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange('');
      return;
    }
    const clean = sanitizeHexColor(trimmed);
    if (clean) {
      setLocalHex(clean);
      scheduleCommit(clean);
    }
  };

  const handleSwatchClick = (hex: string) => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setLocalHex(hex);
    setTextDraft(hex);
    onChange(hex);
  };

  const handleReset = () => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setLocalHex(fallbackDisplayHex);
    setTextDraft('');
    onChange('');
  };

  return (
    <div
      data-testid={`theme-color-control-${id}`}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <label
            htmlFor={`theme-color-text-${id}`}
            className="block text-xs font-bold text-slate-800 dark:text-slate-100"
          >
            {label}
          </label>
          <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
            {description}
          </p>
        </div>
        {value && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleReset}
            data-testid={`theme-color-reset-${id}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>{resetLabel}</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Native color picker */}
        <label
          title={`Seleziona colore per ${label}`}
          className="relative flex h-8 w-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-slate-300 dark:border-slate-600"
          data-preserve-surface="true"
          style={{ backgroundColor: localHex }}
        >
          <input
            type="color"
            aria-label={`Selettore colore ${label}`}
            data-testid={`theme-color-picker-${id}`}
            disabled={disabled}
            value={localHex}
            onChange={(e) => handlePickerChange(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>

        {/* HEX text input */}
        <input
          id={`theme-color-text-${id}`}
          type="text"
          disabled={disabled}
          value={textDraft}
          onChange={(e) => handleTextChange(e.target.value)}
          placeholder={resetLabel}
          maxLength={7}
          aria-label={`Codice colore HEX ${label}`}
          className="h-8 w-24 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-xs uppercase text-slate-800 dark:text-slate-100 placeholder:normal-case placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:outline-none"
        />

        {/* Quick swatches */}
        <div className="flex flex-wrap items-center gap-1.5">
          {swatches.map((swatch) => {
            const isSelected = value.toUpperCase() === swatch.hex.toUpperCase();
            return (
              <button
                key={swatch.hex}
                type="button"
                disabled={disabled}
                title={`${swatch.label} (${swatch.hex})`}
                aria-label={`${label}: ${swatch.label}`}
                aria-pressed={isSelected}
                data-preserve-surface="true"
                data-swatch-hex={swatch.hex}
                onClick={() => handleSwatchClick(swatch.hex)}
                style={{ backgroundColor: swatch.hex }}
                className={`flex h-6 w-6 items-center justify-center rounded-full border transition-transform hover:scale-110 disabled:opacity-50 ${
                  isSelected
                    ? 'border-[var(--app-accent)] ring-2 ring-[var(--app-accent)] ring-offset-1 dark:ring-offset-slate-900'
                    : 'border-slate-300/90 dark:border-slate-600'
                }`}
              >
                {isSelected && (
                  <Check
                    className="h-3 w-3"
                    style={{ color: computeContrastText(swatch.hex) }}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function ThemeCustomizerPanel({
  theme,
  saving = false,
  onChangeTheme,
}: ThemeCustomizerPanelProps) {
  const current = normalizeAppTheme(theme);
  const [activeTab, setActiveTab] = useState<CustomizerTab>('colors');
  const [sliderScale, setSliderScale] = useState<number>(current.fontScale);

  useEffect(() => {
    setSliderScale(current.fontScale);
  }, [current.fontScale]);

  const customOverrideCount = useMemo(() => countCustomThemeOverrides(current), [current]);

  const effectiveAccentHex = useMemo(() => {
    if (current.customAccentHex) return current.customAccentHex;
    return (
      THEME_ACCENT_OPTIONS.find((a) => a.id === current.accent)?.swatchHex ?? '#2563EB'
    );
  }, [current.customAccentHex, current.accent]);

  const livePreviewStyles = useMemo(() => {
    const isDark = current.mode === 'scuro';
    const pageBg = current.pageBgHex || (isDark ? '#020617' : '#F8FAFC');
    const surfaceBg = current.surfaceBgHex || (isDark ? '#0F172A' : '#FFFFFF');
    const headerPalette = current.headerBgHex
      ? computeHeaderPalette(current.headerBgHex)
      : null;
    const headerBg = headerPalette?.bg || (isDark ? '#0F172A' : '#FFFFFF');
    const headerText = headerPalette?.text || (isDark ? '#F1F5F9' : '#0F172A');
    const headerBorder = headerPalette?.border || (isDark ? '#1E293B' : '#E2E8F0');
    const textColor = current.textColorHex || (isDark ? '#F1F5F9' : '#0F172A');
    const mutedColor =
      current.contrast === 'alto'
        ? isDark
          ? '#CBD5E1'
          : '#334155'
        : isDark
          ? '#94A3B8'
          : '#64748B';
    const borderColor =
      current.borderColorHex ||
      (current.contrast === 'alto'
        ? isDark
          ? '#475569'
          : '#94A3B8'
        : isDark
          ? '#1E293B'
          : '#E2E8F0');
    const focusBg = current.focusFieldBgHex || DEFAULT_FOCUS_FIELD_BG_HEX;
    const focusText = computeContrastText(focusBg);
    const accentPalette = computeAccentPalette(effectiveAccentHex, current.mode);

    const cardRadius =
      current.borderRadius === 'squadrato'
        ? '4px'
        : current.borderRadius === 'arrotondato'
          ? '16px'
          : current.borderRadius === 'pillola'
            ? '20px'
            : '10px';
    const controlRadius =
      current.borderRadius === 'squadrato'
        ? '3px'
        : current.borderRadius === 'arrotondato'
          ? '10px'
          : current.borderRadius === 'pillola'
            ? '16px'
            : '7px';
    const cardShadow =
      current.cardElevation === 'elevato'
        ? isDark
          ? '0 10px 24px -6px rgba(0,0,0,0.6)'
          : '0 8px 20px -6px rgba(15,23,42,0.16)'
        : current.cardElevation === 'morbido'
          ? '0 1px 2px rgba(15,23,42,0.06)'
          : 'none';
    const cardBorderWidth = current.cardElevation === 'contorno' ? '2px' : '1px';
    const cardPadding =
      current.density === 'compatta'
        ? '8px 10px'
        : current.density === 'ampia'
          ? '14px 16px'
          : '11px 13px';

    return {
      pageBg,
      surfaceBg,
      headerBg,
      headerText,
      headerBorder,
      textColor,
      mutedColor,
      borderColor,
      focusBg,
      focusText,
      accentBg: accentPalette?.accent || effectiveAccentHex,
      accentContrast: accentPalette?.accentContrast || '#FFFFFF',
      accentSoft: accentPalette?.accentSoft || '#EFF6FF',
      accentSoftText: accentPalette?.accentSoftText || '#1D4ED8',
      cardRadius,
      controlRadius,
      cardShadow,
      cardBorderWidth,
      cardPadding,
      fontStack: resolveFontFamilyStack(current.fontFamily),
    };
  }, [current, effectiveAccentHex]);

  const isPresetActive = (preset: AppThemeConfig) =>
    preset.mode === current.mode &&
    preset.accent === current.accent &&
    preset.customAccentHex === current.customAccentHex &&
    preset.pageBgHex === current.pageBgHex &&
    preset.surfaceBgHex === current.surfaceBgHex &&
    preset.headerBgHex === current.headerBgHex &&
    preset.borderColorHex === current.borderColorHex &&
    preset.borderRadius === current.borderRadius &&
    preset.cardElevation === current.cardElevation;

  const commitFontScale = (nextValue: number) => {
    const normalized = normalizeFontScale(nextValue);
    setSliderScale(normalized);
    document.documentElement.style.fontSize = `${normalized}%`;
    if (normalized !== current.fontScale) {
      onChangeTheme({ ...current, fontScale: normalized });
    }
  };

  const handleSliderInput = (nextValue: number) => {
    const normalized = normalizeFontScale(nextValue);
    setSliderScale(normalized);
    document.documentElement.style.fontSize = `${normalized}%`;
  };

  const updatePartial = (patch: Partial<AppThemeConfig>) => {
    onChangeTheme(normalizeAppTheme({ ...current, ...patch }));
  };

  const tabs: { id: CustomizerTab; label: string; icon: typeof Palette }[] = [
    { id: 'colors', label: 'Colori e Superfici', icon: Palette },
    { id: 'layout', label: 'Forme e Layout', icon: LayoutGrid },
    { id: 'typography', label: 'Tipografia', icon: Type },
    { id: 'presets', label: 'Temi Predefiniti', icon: Sparkles },
  ];

  const isDarkMode = current.mode === 'scuro';

  const pageSwatches: SwatchOption[] = isDarkMode
    ? [
        { hex: '#020617', label: 'Notte Profonda' },
        { hex: '#0B1120', label: 'Blu Grafite' },
        { hex: '#111827', label: 'Antracite' },
        { hex: '#091412', label: 'Verde Notte' },
        { hex: '#18141A', label: 'Prugna Scuro' },
      ]
    : [
        { hex: '#F8FAFC', label: 'Ghiaccio' },
        { hex: '#F1F5F9', label: 'Ardesia Chiaro' },
        { hex: '#F7F4EE', label: 'Carta Calda' },
        { hex: '#F0FDF4', label: 'Menta Tenue' },
        { hex: '#EFF6FF', label: 'Azzurro Tenue' },
      ];

  const surfaceSwatches: SwatchOption[] = isDarkMode
    ? [
        { hex: '#0F172A', label: 'Blu Notte' },
        { hex: '#1E293B', label: 'Ardesia' },
        { hex: '#18181B', label: 'Grafite' },
        { hex: '#14201C', label: 'Foresta' },
        { hex: '#1C1917', label: 'Pietra Scura' },
      ]
    : [
        { hex: '#FFFFFF', label: 'Bianco Puro' },
        { hex: '#FFFDF9', label: 'Avorio' },
        { hex: '#F8FAFC', label: 'Perla' },
        { hex: '#F5F7FA', label: 'Grigio Seta' },
        { hex: '#F7FEE7', label: 'Lime Tenue' },
      ];

  const headerSwatches: SwatchOption[] = [
    { hex: '#FFFFFF', label: 'Bianco' },
    { hex: '#0F172A', label: 'Blu Scuro' },
    { hex: '#1E1B4B', label: 'Indaco Notte' },
    { hex: '#064E3B', label: 'Verde Studio' },
    { hex: '#292524', label: 'Antracite Caldo' },
    { hex: effectiveAccentHex, label: 'Colore Accento' },
  ];

  const textSwatches: SwatchOption[] = isDarkMode
    ? [
        { hex: '#F8FAFC', label: 'Bianco Ghiaccio' },
        { hex: '#E2E8F0', label: 'Grigio Chiaro' },
        { hex: '#FEF3C7', label: 'Ambra Chiaro' },
        { hex: '#D1FAE5', label: 'Menta Chiara' },
      ]
    : [
        { hex: '#0F172A', label: 'Inchiostro Scuro' },
        { hex: '#1E293B', label: 'Ardesia' },
        { hex: '#1C1917', label: 'Grafite Calda' },
        { hex: '#1E3A8A', label: 'Blu Tecnico' },
      ];

  const borderSwatches: SwatchOption[] = isDarkMode
    ? [
        { hex: '#1E293B', label: 'Sottile Scuro' },
        { hex: '#334155', label: 'Medio' },
        { hex: '#475569', label: 'Marcato' },
        { hex: '#1D4ED8', label: 'Blu Accento' },
      ]
    : [
        { hex: '#E2E8F0', label: 'Leggero' },
        { hex: '#CBD5E1', label: 'Medio' },
        { hex: '#94A3B8', label: 'Marcato' },
        { hex: '#E7E0D4', label: 'Sabbia' },
      ];

  const focusSwatches: SwatchOption[] = [
    { hex: '#FEF9C3', label: 'Giallo Chiaro (Predefinito)' },
    { hex: '#FEF08A', label: 'Giallo Vivido' },
    { hex: '#E0F2FE', label: 'Azzurro Ghiaccio' },
    { hex: '#DCFCE7', label: 'Verde Menta' },
    { hex: '#FFEDD5', label: 'Pesca Chiaro' },
    { hex: '#F3E8FF', label: 'Lavanda' },
  ];

  return (
    <div className="space-y-4" data-testid="theme-customizer-panel">
      {/* Top Bar: Summary + Reset + Compact Live Preview */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Personalizzazione grafica completa
              </h4>
              {customOverrideCount > 0 && (
                <span
                  data-testid="theme-overrides-badge"
                  className="rounded-md border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--app-accent-soft-text)]"
                >
                  {customOverrideCount}{' '}
                  {customOverrideCount === 1 ? 'personalizzazione' : 'personalizzazioni'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Personalizza colori, superfici, barra superiore, bordi, rilievo, densità e tipografia dell’intera app.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            data-testid="theme-reset-all-btn"
            onClick={() => onChangeTheme(DEFAULT_APP_THEME)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ripristina predefinito</span>
          </button>
        </div>

        {/* Keyboard Shortcuts Reminder */}
        <div
          data-testid="theme-shortcuts-hint"
          className="flex items-start gap-2.5 rounded-lg border border-sky-200/80 dark:border-sky-900/70 bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2.5 text-xs text-slate-700 dark:text-slate-200"
        >
          <Keyboard
            className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400"
            aria-hidden="true"
          />
          <div className="space-y-1 leading-relaxed">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Scorciatoie rapide di personalizzazione
            </p>
            <p>
              Premi{' '}
              <kbd className="rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100 shadow-2xs">
                Ctrl + Maiusc
              </kbd>{' '}
              per abilitare la <strong>modifica dei colori</strong> degli elementi dell’interfaccia.
            </p>
            <p>
              Usa{' '}
              <kbd className="rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-800 dark:text-slate-100 shadow-2xs">
                Ctrl + Click destro
              </kbd>{' '}
              per abilitare la <strong>modifica della dimensione del testo</strong> nella{' '}
              <strong>Lista riparazioni</strong> posizionando il mouse vicino al testo da modificare.
            </p>
          </div>
        </div>

        {/* Interactive Live Mini-App Preview */}
        <div
          data-testid="theme-live-preview"
          data-preserve-surface="true"
          className="overflow-hidden border"
          style={{
            backgroundColor: livePreviewStyles.pageBg,
            borderColor: livePreviewStyles.borderColor,
            borderRadius: livePreviewStyles.cardRadius,
            fontFamily: livePreviewStyles.fontStack,
          }}
        >
          {/* Mini Header */}
          <div
            data-preserve-surface="true"
            className="flex items-center justify-between px-3 py-2 border-b"
            style={{
              backgroundColor: livePreviewStyles.headerBg,
              borderBottomColor: livePreviewStyles.headerBorder,
              color: livePreviewStyles.headerText,
            }}
          >
            <div className="flex items-center gap-2">
              <span
                data-preserve-surface="true"
                className="inline-flex h-5 w-5 items-center justify-center text-[10px] font-bold"
                style={{
                  backgroundColor: livePreviewStyles.accentBg,
                  color: livePreviewStyles.accentContrast,
                  borderRadius: livePreviewStyles.controlRadius,
                }}
              >
                R
              </span>
              <span className="text-xs font-bold tracking-tight">Anteprima dal vivo</span>
            </div>
            <span
              data-preserve-surface="true"
              className="px-2 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: livePreviewStyles.accentBg,
                color: livePreviewStyles.accentContrast,
                borderRadius: livePreviewStyles.controlRadius,
              }}
            >
              + Accetta
            </span>
          </div>

          {/* Mini Content Area */}
          <div className="p-2.5 grid grid-cols-1 gap-2 sm:grid-cols-12">
            <div
              data-preserve-surface="true"
              className="sm:col-span-7 flex items-center justify-between gap-2"
              style={{
                backgroundColor: livePreviewStyles.surfaceBg,
                border: `${livePreviewStyles.cardBorderWidth} solid ${livePreviewStyles.borderColor}`,
                borderRadius: livePreviewStyles.cardRadius,
                boxShadow: livePreviewStyles.cardShadow,
                padding: livePreviewStyles.cardPadding,
              }}
            >
              <div className="min-w-0">
                <p
                  className="truncate text-xs font-bold"
                  style={{ color: livePreviewStyles.textColor }}
                >
                  1-2026 · Rossi Mario
                </p>
                <p
                  className="truncate text-[11px]"
                  style={{ color: livePreviewStyles.mutedColor }}
                >
                  iPhone 15 Pro · Sostituzione display
                </p>
              </div>
              <span
                data-preserve-surface="true"
                className="shrink-0 px-2 py-1 text-[10px] font-bold"
                style={{
                  backgroundColor: livePreviewStyles.accentSoft,
                  color: livePreviewStyles.accentSoftText,
                  borderRadius: livePreviewStyles.controlRadius,
                }}
              >
                In Lavorazione
              </span>
            </div>

            <div
              data-preserve-surface="true"
              className="sm:col-span-5 flex flex-col justify-center gap-1"
              style={{
                backgroundColor: livePreviewStyles.surfaceBg,
                border: `${livePreviewStyles.cardBorderWidth} solid ${livePreviewStyles.borderColor}`,
                borderRadius: livePreviewStyles.cardRadius,
                boxShadow: livePreviewStyles.cardShadow,
                padding: livePreviewStyles.cardPadding,
              }}
            >
              <span
                className="text-[10px] font-semibold"
                style={{ color: livePreviewStyles.mutedColor }}
              >
                Campo attivo (focus)
              </span>
              <div
                data-preserve-surface="true"
                className="px-2 py-1 text-[11px] font-medium"
                style={{
                  backgroundColor: livePreviewStyles.focusBg,
                  color: livePreviewStyles.focusText,
                  border: `1.5px solid ${livePreviewStyles.accentBg}`,
                  borderRadius: livePreviewStyles.controlRadius,
                }}
              >
                Inserimento attivo...
              </div>
            </div>
          </div>
        </div>

        {/* Category Sub-Tabs */}
        <div
          role="tablist"
          aria-label="Categorie personalizzazione aspetto"
          className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 rounded-xl bg-slate-100 dark:bg-slate-800 p-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`theme-subtab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-[var(--app-accent)] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: COLORI E SUPERFICI */}
      {activeTab === 'colors' && (
        <div
          data-testid="theme-section-mode-appearance"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-5"
        >
          {/* Modalità Chiaro / Scuro */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Modalità Base
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => updatePartial({ mode: 'chiaro' })}
                  className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                    current.mode === 'chiaro'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Sun className="h-4 w-4 text-amber-500" aria-hidden="true" />
                  <span>Chiaro</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => updatePartial({ mode: 'scuro' })}
                  className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg text-xs font-semibold transition-colors ${
                    current.mode === 'scuro'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Moon className="h-4 w-4 text-blue-400" aria-hidden="true" />
                  <span>Scuro</span>
                </button>
              </div>
            </div>

            {/* Colore Principale libero + Preset */}
            <div className="lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <Palette className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                  Colore Principale e Pulsanti
                </span>
                {current.customAccentHex && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => updatePartial({ customAccentHex: '' })}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Usa preset
                  </button>
                )}
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {THEME_ACCENT_OPTIONS.map((opt) => {
                  const active = !current.customAccentHex && current.accent === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={saving}
                      onClick={() => updatePartial({ accent: opt.id, customAccentHex: '' })}
                      aria-pressed={active}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-all ${
                        active
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-slate-900 dark:text-white ring-2 ring-[var(--app-accent)]/25'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <span
                        data-preserve-surface="true"
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                        style={{ backgroundColor: opt.swatchHex }}
                      >
                        {active && <Check className="h-3 w-3" aria-hidden="true" />}
                      </span>
                      <span className="truncate">{opt.label.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Accent Free Color Picker */}
              <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Colore accento personalizzato:
                </span>
                <label
                  data-preserve-surface="true"
                  className="relative flex h-7 w-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-slate-300 dark:border-slate-600"
                  style={{ backgroundColor: effectiveAccentHex }}
                >
                  <input
                    type="color"
                    aria-label="Seleziona colore accento personalizzato"
                    data-testid="theme-custom-accent-picker"
                    disabled={saving}
                    value={effectiveAccentHex}
                    onChange={(e) => {
                      const clean = sanitizeHexColor(e.target.value);
                      if (clean) updatePartial({ customAccentHex: clean });
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
                <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {current.customAccentHex || 'Preset attivo'}
                </span>
              </div>
            </div>
          </div>

          {/* Element-by-element Color Customizers */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h5 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  Colori dettagliati degli elementi grafici
                </h5>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Personalizza singolarmente sfondo, schede, barra superiore, testi, bordi e campo attivo.
                </p>
              </div>
              {(current.pageBgHex ||
                current.surfaceBgHex ||
                current.headerBgHex ||
                current.textColorHex ||
                current.borderColorHex ||
                current.focusFieldBgHex) && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    updatePartial({
                      pageBgHex: '',
                      surfaceBgHex: '',
                      headerBgHex: '',
                      textColorHex: '',
                      borderColorHex: '',
                      focusFieldBgHex: '',
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Ripristina solo colori</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <GraphicColorControl
                id="pageBg"
                label="Sfondo applicazione"
                description="Colore di fondo dell'area di lavoro"
                value={current.pageBgHex}
                fallbackDisplayHex={isDarkMode ? '#020617' : '#F8FAFC'}
                swatches={pageSwatches}
                disabled={saving}
                onChange={(hex) => updatePartial({ pageBgHex: hex })}
              />
              <GraphicColorControl
                id="surfaceBg"
                label="Schede, pannelli e tabelle"
                description="Sfondo dei contenitori e dei riquadri"
                value={current.surfaceBgHex}
                fallbackDisplayHex={isDarkMode ? '#0F172A' : '#FFFFFF'}
                swatches={surfaceSwatches}
                disabled={saving}
                onChange={(hex) => updatePartial({ surfaceBgHex: hex })}
              />
              <GraphicColorControl
                id="headerBg"
                label="Barra superiore (Header)"
                description="Sfondo barra in alto con testo adattivo automatico"
                value={current.headerBgHex}
                fallbackDisplayHex={isDarkMode ? '#0F172A' : '#FFFFFF'}
                swatches={headerSwatches}
                disabled={saving}
                onChange={(hex) => updatePartial({ headerBgHex: hex })}
              />
              <GraphicColorControl
                id="textColor"
                label="Testo principale"
                description="Colore dei titoli e dei dati principali"
                value={current.textColorHex}
                fallbackDisplayHex={isDarkMode ? '#F1F5F9' : '#0F172A'}
                swatches={textSwatches}
                disabled={saving}
                onChange={(hex) => updatePartial({ textColorHex: hex })}
              />
              <GraphicColorControl
                id="borderColor"
                label="Bordi e divisori"
                description="Linee di separazione di riquadri e tabelle"
                value={current.borderColorHex}
                fallbackDisplayHex={isDarkMode ? '#1E293B' : '#E2E8F0'}
                swatches={borderSwatches}
                disabled={saving}
                onChange={(hex) => updatePartial({ borderColorHex: hex })}
              />
              <GraphicColorControl
                id="focusFieldBg"
                label="Campo attivo per inserimento"
                description="Evidenziazione dei campi in cui stai digitando"
                value={current.focusFieldBgHex}
                fallbackDisplayHex={DEFAULT_FOCUS_FIELD_BG_HEX}
                swatches={focusSwatches}
                resetLabel="Giallo"
                disabled={saving}
                onChange={(hex) => updatePartial({ focusFieldBgHex: hex })}
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FORME E LAYOUT */}
      {activeTab === 'layout' && (
        <div
          data-testid="theme-section-layout"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-5"
        >
          {/* Arrotondamento bordi */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
              <div>
                <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Arrotondamento bordi
                </h5>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Modifica la forma degli angoli di pulsanti, campi, schede e popup in tutta l’app.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {THEME_BORDER_RADIUS_OPTIONS.map((opt) => {
                const active = current.borderRadius === opt.id;
                const sampleRadius =
                  opt.id === 'squadrato'
                    ? '3px'
                    : opt.id === 'arrotondato'
                      ? '14px'
                      : opt.id === 'pillola'
                        ? '20px'
                        : '8px';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    aria-pressed={active}
                    data-testid={`theme-radius-${opt.id}`}
                    onClick={() => updatePartial({ borderRadius: opt.id })}
                    className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] ring-2 ring-[var(--app-accent)]/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <span
                      data-preserve-surface="true"
                      className="block h-6 w-12 border-2 border-[var(--app-accent)] bg-white dark:bg-slate-900"
                      style={{ borderRadius: sampleRadius }}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {opt.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Stile schede e rilievo */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
              <div>
                <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Stile schede e rilievo
                </h5>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Scegli tra superfici piatte, ombre morbide, rilievo marcato o bordi definiti.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {THEME_ELEVATION_OPTIONS.map((opt) => {
                const active = current.cardElevation === opt.id;
                const sampleBoxStyle =
                  opt.id === 'elevato'
                    ? { boxShadow: '0 8px 16px -4px rgba(15,23,42,0.22)', borderWidth: '1px' }
                    : opt.id === 'contorno'
                      ? { boxShadow: 'none', borderWidth: '2px' }
                      : opt.id === 'piatto'
                        ? { boxShadow: 'none', borderWidth: '1px' }
                        : { boxShadow: '0 2px 4px rgba(15,23,42,0.08)', borderWidth: '1px' };
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    aria-pressed={active}
                    data-testid={`theme-elevation-${opt.id}`}
                    onClick={() => updatePartial({ cardElevation: opt.id })}
                    className={`flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] ring-2 ring-[var(--app-accent)]/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <span
                      data-preserve-surface="true"
                      className="block h-6 w-12 rounded-md border-slate-400 dark:border-slate-500 bg-white dark:bg-slate-900"
                      style={sampleBoxStyle}
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {opt.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {opt.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Densità interfaccia */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <LayoutGrid className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
              <div>
                <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Densità interfaccia e tabelle
                </h5>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Controlla l’altezza di barra superiore, margini e righe delle liste.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {THEME_DENSITY_OPTIONS.map((opt) => {
                const active = current.density === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    aria-pressed={active}
                    data-testid={`theme-density-${opt.id}`}
                    onClick={() => updatePartial({ density: opt.id })}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-all ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] ring-2 ring-[var(--app-accent)]/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {opt.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {opt.description}
                      </p>
                    </div>
                    {active && (
                      <Check
                        className="h-4 w-4 shrink-0 text-[var(--app-accent)]"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Contrasto & Riduzione animazioni */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <Contrast className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Contrasto e leggibilità
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {THEME_CONTRAST_OPTIONS.map((opt) => {
                  const active = current.contrast === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={saving}
                      aria-pressed={active}
                      data-testid={`theme-contrast-${opt.id}`}
                      onClick={() => updatePartial({ contrast: opt.id })}
                      className={`rounded-lg border px-3 py-2 text-left transition-all ${
                        active
                          ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-slate-900 dark:text-white ring-2 ring-[var(--app-accent)]/20'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <p className="text-xs font-bold">{opt.label}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {opt.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <ZapOff className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Animazioni ed effetti
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={!current.reducedMotion}
                  data-testid="theme-motion-active"
                  onClick={() => updatePartial({ reducedMotion: false })}
                  className={`rounded-lg border px-3 py-2 text-left transition-all ${
                    !current.reducedMotion
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-slate-900 dark:text-white ring-2 ring-[var(--app-accent)]/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <p className="text-xs font-bold">Attive</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Transizioni e segnali fluidi
                  </p>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  aria-pressed={current.reducedMotion}
                  data-testid="theme-motion-reduced"
                  onClick={() => updatePartial({ reducedMotion: true })}
                  className={`rounded-lg border px-3 py-2 text-left transition-all ${
                    current.reducedMotion
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-slate-900 dark:text-white ring-2 ring-[var(--app-accent)]/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <p className="text-xs font-bold">Ridotte</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Interfaccia statica istantanea
                  </p>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TIPOGRAFIA */}
      {activeTab === 'typography' && (
        <div
          data-testid="theme-section-font-size"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-5"
        >
          {/* Famiglia carattere */}
          <div className="space-y-2.5">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Famiglia carattere
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Scegli lo stile tipografico utilizzato in menu, tabelle e schede.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {THEME_FONT_FAMILY_OPTIONS.map((opt) => {
                const active = current.fontFamily === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    aria-pressed={active}
                    data-testid={`theme-font-family-${opt.id}`}
                    onClick={() => updatePartial({ fontFamily: opt.id })}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] ring-2 ring-[var(--app-accent)]/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className="text-xs font-bold text-slate-900 dark:text-slate-100"
                        style={{ fontFamily: opt.cssStack }}
                      >
                        {opt.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {opt.description}
                      </p>
                    </div>
                    <span
                      className="shrink-0 text-sm font-bold text-slate-600 dark:text-slate-300"
                      style={{ fontFamily: opt.cssStack }}
                      aria-hidden="true"
                    >
                      Aa 123
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dimensione dei caratteri */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                  <Type className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Dimensione dei caratteri
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Regola la grandezza del testo in tutto il gestionale mantenendo le proporzioni visive.
                  </p>
                </div>
              </div>
              <span
                data-testid="font-scale-badge"
                className="rounded-lg border border-[var(--app-accent-soft-border)] bg-[var(--app-accent-soft)] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[var(--app-accent-soft-text)]"
              >
                {sliderScale}%
              </span>
            </div>

            {/* Stepper + Slider */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={saving || sliderScale <= MIN_FONT_SCALE}
                aria-label="Riduci dimensione caratteri"
                onClick={() => commitFontScale(sliderScale - FONT_SCALE_STEP)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="flex-1 space-y-1">
                <input
                  id="theme-font-scale-slider"
                  data-testid="font-scale-slider"
                  type="range"
                  min={MIN_FONT_SCALE}
                  max={MAX_FONT_SCALE}
                  step={FONT_SCALE_STEP}
                  disabled={saving}
                  aria-label="Dimensione dei caratteri in percentuale"
                  value={sliderScale}
                  onChange={(e) => handleSliderInput(Number(e.target.value))}
                  onMouseUp={() => commitFontScale(sliderScale)}
                  onTouchEnd={() => commitFontScale(sliderScale)}
                  onKeyUp={() => commitFontScale(sliderScale)}
                  className="h-2 w-full cursor-pointer accent-[var(--app-accent)]"
                />
                <div className="flex justify-between font-mono text-[10px] tabular-nums text-slate-400 dark:text-slate-500">
                  <span>{MIN_FONT_SCALE}%</span>
                  <span>100%</span>
                  <span>{MAX_FONT_SCALE}%</span>
                </div>
              </div>

              <button
                type="button"
                disabled={saving || sliderScale >= MAX_FONT_SCALE}
                aria-label="Aumenta dimensione caratteri"
                onClick={() => commitFontScale(sliderScale + FONT_SCALE_STEP)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Preset rapidi */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {THEME_FONT_SCALE_PRESETS.map((opt) => {
                const active = sliderScale === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={saving}
                    data-font-preset={opt.value}
                    aria-pressed={active}
                    onClick={() => commitFontScale(opt.value)}
                    className={`flex flex-col items-center justify-center rounded-lg border px-3 py-2 text-center transition-all ${
                      active
                        ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)] ring-2 ring-[var(--app-accent)]/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <span className="text-xs font-bold">{opt.label}</span>
                    <span className="font-mono text-[11px] tabular-nums opacity-80">
                      {opt.value}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TEMI PREDEFINITI */}
      {activeTab === 'presets' && (
        <div
          data-testid="theme-section-presets"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
        >
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Temi Predefiniti
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Applica subito una combinazione completa di colori, superfici e stile mantenendo la dimensione caratteri scelta.
            </p>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {THEME_PRESETS.map((preset) => {
              const active = isPresetActive(preset.config);
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={saving}
                  data-testid={`theme-preset-${preset.id}`}
                  onClick={() =>
                    onChangeTheme({ ...preset.config, fontScale: current.fontScale })
                  }
                  className={`group flex flex-col rounded-xl border p-3 text-left transition-all ${
                    active
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] ring-2 ring-[var(--app-accent)]/25'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  {/* Mini Theme Preview Swatch */}
                  <div
                    data-preserve-surface="true"
                    className="flex h-14 w-full flex-col overflow-hidden rounded-lg border border-slate-200/80 dark:border-slate-700"
                    style={{ backgroundColor: preset.previewBg }}
                    aria-hidden="true"
                  >
                    <div
                      data-preserve-surface="true"
                      className="flex h-4 w-full items-center justify-between border-b border-black/10 px-2"
                      style={{ backgroundColor: preset.previewSidebar }}
                    >
                      <span
                        data-preserve-surface="true"
                        className="block h-1.5 w-8 rounded-sm bg-white/40"
                      />
                      <span
                        data-preserve-surface="true"
                        className="block h-2 w-4 rounded-sm"
                        style={{ backgroundColor: preset.previewAccent }}
                      />
                    </div>
                    <div className="flex flex-1 items-center gap-1.5 p-2">
                      <span
                        data-preserve-surface="true"
                        className="block h-full flex-1 rounded border border-black/10"
                        style={{ backgroundColor: preset.previewCard }}
                      />
                      <span
                        data-preserve-surface="true"
                        className="block h-full w-10 rounded border border-black/10"
                        style={{ backgroundColor: preset.previewCard }}
                      />
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {preset.name}
                    </span>
                    {active && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-[var(--app-accent)]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
