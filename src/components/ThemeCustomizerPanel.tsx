import { useEffect, useState } from 'react';
import { Check, Minus, Moon, Palette, Plus, RotateCcw, Sun, Type } from 'lucide-react';
import {
  DEFAULT_APP_THEME,
  FONT_SCALE_STEP,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  THEME_ACCENT_OPTIONS,
  THEME_FONT_SCALE_PRESETS,
  THEME_PRESETS,
  normalizeAppTheme,
  normalizeFontScale,
} from '../../shared/theme';
import type { AppThemeConfig } from '../../shared/types';

interface ThemeCustomizerPanelProps {
  theme: AppThemeConfig;
  saving?: boolean;
  onChangeTheme: (next: AppThemeConfig) => void;
}

export function ThemeCustomizerPanel({
  theme,
  saving = false,
  onChangeTheme,
}: ThemeCustomizerPanelProps) {
  const current = normalizeAppTheme(theme);
  const [sliderScale, setSliderScale] = useState<number>(current.fontScale);

  useEffect(() => {
    setSliderScale(current.fontScale);
  }, [current.fontScale]);

  const isPresetActive = (preset: AppThemeConfig) =>
    preset.mode === current.mode && preset.accent === current.accent;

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

  return (
    <div className="space-y-5" data-testid="theme-customizer-panel">
      {/* 1. Modalità e Aspetto (spostato in alto) */}
      <div
        data-testid="theme-section-mode-appearance"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Modalità e Aspetto
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scegli la modalità chiara o scura e il colore principale dell’interfaccia.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => onChangeTheme(DEFAULT_APP_THEME)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ripristina predefinito</span>
          </button>
        </div>

        {/* Chiaro / Scuro */}
        <div className="max-w-sm">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Modalità Colore
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => onChangeTheme({ ...current, mode: 'chiaro' })}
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
              onClick={() => onChangeTheme({ ...current, mode: 'scuro' })}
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

        {/* Colore Principale e Pulsanti */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-[var(--app-accent)]" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Colore Principale e Pulsanti
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-6">
            {THEME_ACCENT_OPTIONS.map((opt) => {
              const active = current.accent === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={saving}
                  onClick={() => onChangeTheme({ ...current, accent: opt.id })}
                  aria-pressed={active}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-all ${
                    active
                      ? 'border-[var(--app-accent)] bg-[var(--app-accent-soft)] text-slate-900 dark:text-white ring-2 ring-[var(--app-accent)]/25'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <span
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
        </div>
      </div>

      {/* 2. Dimensione dei caratteri */}
      <div
        data-testid="theme-section-font-size"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4"
      >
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
                <span className="font-mono text-[11px] tabular-nums opacity-80">{opt.value}%</span>
              </button>
            );
          })}
        </div>

        {/* Anteprima rapida */}
        <div className="rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 px-3.5 py-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
            Anteprima testo
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Scheda 1-2026 · Rossi Mario · Sostituzione display OLED
          </p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            I testi di dashboard, liste, schede e pulsanti si adattano automaticamente in proporzione.
          </p>
        </div>
      </div>

      {/* 3. Temi Predefiniti */}
      <div
        data-testid="theme-section-presets"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
      >
        <div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Temi Predefiniti
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Seleziona una combinazione cromatica pronta all’uso mantenendo la dimensione caratteri scelta.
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
                  className="flex h-14 w-full overflow-hidden rounded-lg border border-slate-200/80 dark:border-slate-700"
                  style={{ backgroundColor: preset.previewBg }}
                  aria-hidden="true"
                >
                  <div
                    className="w-7 shrink-0 border-r border-black/10 p-1.5 flex flex-col gap-1"
                    style={{ backgroundColor: preset.previewSidebar }}
                  >
                    <span
                      className="block h-2 w-full rounded-sm"
                      style={{ backgroundColor: preset.previewAccent }}
                    />
                    <span className="block h-1 w-3/4 rounded-sm bg-white/30" />
                    <span className="block h-1 w-2/3 rounded-sm bg-white/20" />
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-2">
                    <div className="flex items-center justify-between">
                      <span
                        className="block h-1.5 w-12 rounded-sm"
                        style={{
                          backgroundColor:
                            preset.config.mode === 'scuro' ? '#94A3B8' : '#334155',
                        }}
                      />
                      <span
                        className="block h-2.5 w-6 rounded-sm"
                        style={{ backgroundColor: preset.previewAccent }}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <span
                        className="block h-4 rounded border border-black/10"
                        style={{ backgroundColor: preset.previewCard }}
                      />
                      <span
                        className="block h-4 rounded border border-black/10"
                        style={{ backgroundColor: preset.previewCard }}
                      />
                    </div>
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
    </div>
  );
}
