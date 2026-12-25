import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Palette, RotateCcw, Sparkles, Square, Type, X } from 'lucide-react';
import { computeContrastText, sanitizeHexColor } from '../../shared/theme';
import type { ElementColorOverride } from '../../shared/types';
import {
  buildCustomElementStylesCss,
  computeElementStyleKey,
  describeElementInItalian,
  readComputedHexColors,
  resolveInspectableTarget,
} from '../utils/elementStylePicker';

interface ElementColorInspectorProps {
  overrides: Record<string, ElementColorOverride>;
  onSaveOverrides: (next: Record<string, ElementColorOverride>) => Promise<void>;
}

interface SelectedElementState {
  key: string;
  label: string;
  rect: { top: number; left: number; width: number; height: number };
  bgHex: string;
  textHex: string;
  borderHex: string;
  supportsBorder: boolean;
  borderForceSolid: boolean;
  initialComputedBg: string;
  initialComputedText: string;
  initialComputedBorder: string;
}

interface HoveredElementState {
  label: string;
  rect: { top: number; left: number; width: number; height: number };
}

const BG_SWATCHES = [
  '#FFFFFF',
  '#F1F5F9',
  '#DBEAFE',
  '#2563EB',
  '#DCFCE7',
  '#059669',
  '#FEF3C7',
  '#D97706',
  '#FEE2E2',
  '#DC2626',
  '#F3E8FF',
  '#0F172A',
];

const TEXT_SWATCHES = [
  '#0F172A',
  '#334155',
  '#64748B',
  '#FFFFFF',
  '#1D4ED8',
  '#047857',
  '#B45309',
  '#B91C1C',
  '#6D28D9',
  '#0E7490',
  '#FACC15',
  '#000000',
];

const BORDER_SWATCHES = [
  '#CBD5E1',
  '#94A3B8',
  '#475569',
  '#0F172A',
  '#2563EB',
  '#059669',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#0891B2',
  '#F59E0B',
  '#FFFFFF',
];

const STYLE_TAG_ID = 'riparasoft-custom-element-styles';

function clampMenuPosition(
  rect: { top: number; left: number; width: number; height: number },
  supportsBorder: boolean
) {
  const menuW = 328;
  const menuH = supportsBorder ? 536 : 408;
  const margin = 12;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  let left = rect.left;
  if (left + menuW > vw - margin) {
    left = Math.max(margin, vw - menuW - margin);
  }
  if (left < margin) left = margin;

  let top = rect.top + rect.height + 10;
  if (top + menuH > vh - margin) {
    const above = rect.top - menuH - 10;
    top = above >= margin ? above : Math.max(margin, vh - menuH - margin);
  }
  return { top, left };
}

export function ElementColorInspector({
  overrides,
  onSaveOverrides,
}: ElementColorInspectorProps) {
  const [toggleActive, setToggleActive] = useState(false);
  const [holdingCombo, setHoldingCombo] = useState(false);
  const [hovered, setHovered] = useState<HoveredElementState | null>(null);
  const [selected, setSelected] = useState<SelectedElementState | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const comboDownRef = useRef(false);
  const otherKeyPressedRef = useRef(false);
  const clickedWhileHoldingRef = useRef(false);

  const isPickModeActive = toggleActive || holdingCombo;

  // Merge saved overrides with live preview for currently selected element
  const effectiveOverrides = useMemo(() => {
    if (!selected) return overrides;
    const next = { ...overrides };
    const cleanBg = sanitizeHexColor(selected.bgHex);
    const cleanText = sanitizeHexColor(selected.textHex);
    const cleanBorder = selected.supportsBorder ? sanitizeHexColor(selected.borderHex) : '';
    if (!cleanBg && !cleanText && !cleanBorder) {
      delete next[selected.key];
    } else {
      next[selected.key] = {
        ...(cleanBg ? { bgHex: cleanBg } : {}),
        ...(cleanText ? { textHex: cleanText } : {}),
        ...(cleanBorder ? { borderHex: cleanBorder } : {}),
        ...(cleanBorder && selected.borderForceSolid ? { borderForceSolid: true } : {}),
        label: selected.label,
      };
    }
    return next;
  }, [overrides, selected]);

  // Inject validated CSS into <head> for instant live preview + persisted styles
  useEffect(() => {
    const cssText = buildCustomElementStylesCss(effectiveOverrides);
    let styleEl = document.getElementById(STYLE_TAG_ID) as HTMLStyleElement | null;
    if (!cssText) {
      if (styleEl) styleEl.textContent = '';
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_TAG_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = cssText;
  }, [effectiveOverrides]);

  // Keyboard listener: Ctrl+Shift tap toggles mode; holding Ctrl+Shift + click picks immediately; Esc closes
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selected) {
          setSelected(null);
          return;
        }
        if (toggleActive) {
          setToggleActive(false);
          setHovered(null);
        }
        return;
      }

      const isModifierKey = event.key === 'Control' || event.key === 'Shift';
      if (event.ctrlKey && event.shiftKey) {
        if (isModifierKey) {
          if (!comboDownRef.current) {
            comboDownRef.current = true;
            otherKeyPressedRef.current = false;
            clickedWhileHoldingRef.current = false;
          }
          setHoldingCombo(true);
        } else {
          // User pressed another key like Ctrl+Shift+I / Ctrl+Shift+R / Ctrl+Shift+Arrow: do not toggle
          otherKeyPressedRef.current = true;
          setHoldingCombo(false);
        }
      } else if (comboDownRef.current && !isModifierKey) {
        otherKeyPressedRef.current = true;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const releasedModifier = event.key === 'Control' || event.key === 'Shift';
      if (releasedModifier) {
        if (
          comboDownRef.current &&
          !otherKeyPressedRef.current &&
          !clickedWhileHoldingRef.current &&
          (!event.ctrlKey || !event.shiftKey)
        ) {
          // Clean Ctrl+Shift tap toggles customization mode
          comboDownRef.current = false;
          setHoldingCombo(false);
          setToggleActive((prev) => {
            const next = !prev;
            if (!next) {
              setHovered(null);
              setSelected(null);
            }
            return next;
          });
          return;
        }
        if (!event.ctrlKey && !event.shiftKey) {
          comboDownRef.current = false;
          otherKeyPressedRef.current = false;
          clickedWhileHoldingRef.current = false;
        }
        if (!event.ctrlKey || !event.shiftKey) {
          setHoldingCombo(false);
          if (!toggleActive) {
            setHovered(null);
          }
        }
      }
    };

    const handleBlur = () => {
      comboDownRef.current = false;
      otherKeyPressedRef.current = false;
      clickedWhileHoldingRef.current = false;
      setHoldingCombo(false);
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [selected, toggleActive]);

  // Pointer hover highlight + click capture when Ctrl+Shift is held or mode is toggled ON
  useEffect(() => {
    if (!isPickModeActive) {
      setHovered(null);
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      if (selected) {
        setHovered(null);
        return;
      }
      const target = resolveInspectableTarget(event.target);
      if (!target) {
        setHovered(null);
        return;
      }
      const r = target.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) {
        setHovered(null);
        return;
      }
      setHovered({
        label: describeElementInItalian(target),
        rect: { top: r.top, left: r.left, width: r.width, height: r.height },
      });
    };

    const handleClickCapture = (event: MouseEvent) => {
      const raw = event.target as Element | null;
      if (raw?.closest('[data-style-editor-ui="true"]')) {
        return;
      }
      const target = resolveInspectableTarget(event.target);
      if (!target) return;

      event.preventDefault();
      event.stopPropagation();

      if (holdingCombo) {
        clickedWhileHoldingRef.current = true;
      }

      const key = computeElementStyleKey(target);
      if (!key) return;

      const label = describeElementInItalian(target);
      const r = target.getBoundingClientRect();
      const existing = overrides[key];
      const computed = readComputedHexColors(target);

      setHovered(null);
      setSavedToast(false);
      setSelected({
        key,
        label,
        rect: { top: r.top, left: r.left, width: r.width, height: r.height },
        bgHex: existing?.bgHex || '',
        textHex: existing?.textHex || '',
        borderHex: existing?.borderHex || '',
        supportsBorder: computed.supportsBorder || Boolean(existing?.borderHex),
        borderForceSolid:
          existing?.borderForceSolid !== undefined
            ? existing.borderForceSolid
            : !computed.hasExistingBorder,
        initialComputedBg: computed.bgHex || '#FFFFFF',
        initialComputedText: computed.textHex || '#0F172A',
        initialComputedBorder: computed.borderHex || '#CBD5E1',
      });
    };

    document.addEventListener('mousemove', handleMouseMove, true);
    document.addEventListener('click', handleClickCapture, true);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove, true);
      document.removeEventListener('click', handleClickCapture, true);
    };
  }, [isPickModeActive, holdingCombo, overrides, selected]);

  const handleSaveSelected = useCallback(async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const next = { ...overrides };
      const cleanBg = sanitizeHexColor(selected.bgHex);
      const cleanText = sanitizeHexColor(selected.textHex);
      const cleanBorder = selected.supportsBorder ? sanitizeHexColor(selected.borderHex) : '';
      if (!cleanBg && !cleanText && !cleanBorder) {
        delete next[selected.key];
      } else {
        next[selected.key] = {
          ...(cleanBg ? { bgHex: cleanBg } : {}),
          ...(cleanText ? { textHex: cleanText } : {}),
          ...(cleanBorder ? { borderHex: cleanBorder } : {}),
          ...(cleanBorder && selected.borderForceSolid ? { borderForceSolid: true } : {}),
          label: selected.label,
        };
      }
      await onSaveOverrides(next);
      setSavedToast(true);
      window.setTimeout(() => {
        setSelected(null);
        setSavedToast(false);
      }, 450);
    } finally {
      setSaving(false);
    }
  }, [overrides, onSaveOverrides, selected]);

  const handleResetSelected = useCallback(async () => {
    if (!selected) return;
    setSaving(true);
    try {
      const next = { ...overrides };
      delete next[selected.key];
      setSelected((prev) => (prev ? { ...prev, bgHex: '', textHex: '', borderHex: '' } : null));
      await onSaveOverrides(next);
      setSelected(null);
    } finally {
      setSaving(false);
    }
  }, [overrides, onSaveOverrides, selected]);

  const handleResetAll = useCallback(async () => {
    setSaving(true);
    try {
      setSelected(null);
      await onSaveOverrides({});
    } finally {
      setSaving(false);
    }
  }, [onSaveOverrides]);

  const overrideCount = Object.keys(overrides).length;
  const menuPos = selected ? clampMenuPosition(selected.rect, selected.supportsBorder) : null;

  return (
    <>
      {/* Subtle hover highlight frame while Ctrl+Maiusc picker is active */}
      {isPickModeActive && hovered && !selected && (
        <div
          data-style-editor-ui="true"
          className="pointer-events-none fixed z-[80] rounded-lg border-2 border-dashed border-blue-500 bg-blue-500/10 transition-all duration-75 no-print"
          style={{
            top: hovered.rect.top - 2,
            left: hovered.rect.left - 2,
            width: hovered.rect.width + 4,
            height: hovered.rect.height + 4,
          }}
        >
          <span className="absolute -top-6 left-0 max-w-xs truncate rounded bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">
            {hovered.label}
          </span>
        </div>
      )}

      {/* Selected object highlight outline while menu is open */}
      {selected && (
        <div
          data-style-editor-ui="true"
          className="pointer-events-none fixed z-[80] rounded-lg border-2 border-blue-600 ring-4 ring-blue-500/20 no-print"
          style={{
            top: selected.rect.top - 2,
            left: selected.rect.left - 2,
            width: selected.rect.width + 4,
            height: selected.rect.height + 4,
          }}
        />
      )}

      {/* Bottom floating bar when Ctrl+Maiusc mode is active */}
      {(isPickModeActive || selected) && (
        <div
          data-style-editor-ui="true"
          data-testid="element-color-mode-bar"
          className="fixed bottom-4 left-1/2 z-[85] -translate-x-1/2 flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-900/95 px-3.5 py-2 text-xs text-white shadow-xl backdrop-blur-sm no-print"
        >
          <span className="inline-flex items-center gap-1.5 font-bold text-blue-300">
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Personalizza colori</span>
          </span>
          <span className="text-slate-300">
            Clicca un oggetto per modificare sfondo, testo e bordo
          </span>
          {overrideCount > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleResetAll()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-600 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Ripristina tutti ({overrideCount})</span>
            </button>
          )}
          <button
            type="button"
            data-testid="element-color-mode-exit"
            onClick={() => {
              setToggleActive(false);
              setHoldingCombo(false);
              setSelected(null);
              setHovered(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
          >
            <X className="h-3 w-3" aria-hidden="true" />
            <span>Esci (Esc)</span>
          </button>
        </div>
      )}

      {/* Floating Color Menu for clicked element */}
      {selected && menuPos && (
        <div
          data-style-editor-ui="true"
          data-testid="element-color-menu"
          role="dialog"
          aria-label="Personalizza sfondo, carattere e bordo"
          className="fixed z-[90] flex max-h-[calc(100vh-24px)] w-[328px] flex-col rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl no-print"
          style={{ top: menuPos.top, left: menuPos.left }}
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--app-accent-soft)] text-[var(--app-accent-soft-text)]">
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                  {selected.label}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {selected.supportsBorder
                    ? 'Cambia sfondo, carattere e bordo'
                    : 'Cambia sfondo e colore carattere'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              aria-label="Chiudi menu colori"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-3.5 overflow-y-auto p-3.5">
            {/* Background Color */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Colore sfondo
                </label>
                {selected.bgHex && (
                  <button
                    type="button"
                    onClick={() => setSelected((prev) => (prev ? { ...prev, bgHex: '' } : null))}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    Predefinito
                  </button>
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Seleziona colore sfondo"
                  data-testid="element-color-bg-picker"
                  value={sanitizeHexColor(selected.bgHex) || selected.initialComputedBg}
                  onChange={(e) =>
                    setSelected((prev) =>
                      prev ? { ...prev, bgHex: e.target.value.toUpperCase() } : null
                    )
                  }
                  className="h-8 w-10 shrink-0 cursor-pointer rounded-md border border-slate-300 dark:border-slate-700 bg-transparent p-0.5"
                />
                <input
                  type="text"
                  data-testid="element-color-bg-hex"
                  data-preserve-case="true"
                  value={selected.bgHex}
                  onChange={(e) =>
                    setSelected((prev) =>
                      prev ? { ...prev, bgHex: e.target.value.toUpperCase() } : null
                    )
                  }
                  placeholder={selected.initialComputedBg}
                  className="h-8 flex-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                />
              </div>
              <div className="mt-2 grid grid-cols-6 gap-1.5">
                {BG_SWATCHES.map((hex) => {
                  const isActive = sanitizeHexColor(selected.bgHex) === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      title={`Sfondo ${hex}`}
                      aria-label={`Imposta sfondo ${hex}`}
                      onClick={() => setSelected((prev) => (prev ? { ...prev, bgHex: hex } : null))}
                      className={`h-6 rounded-md border transition-transform hover:scale-105 ${
                        isActive
                          ? 'border-blue-600 ring-2 ring-blue-500/40'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Text Color */}
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                  <Type className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                  <span>Colore carattere</span>
                </label>
                <div className="flex items-center gap-2">
                  {sanitizeHexColor(selected.bgHex) && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelected((prev) =>
                          prev
                            ? {
                                ...prev,
                                textHex: computeContrastText(prev.bgHex),
                              }
                            : null
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--app-accent)] hover:underline"
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      <span>Auto contrasto</span>
                    </button>
                  )}
                  {selected.textHex && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelected((prev) => (prev ? { ...prev, textHex: '' } : null))
                      }
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Predefinito
                    </button>
                  )}
                </div>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Seleziona colore carattere"
                  data-testid="element-color-text-picker"
                  value={sanitizeHexColor(selected.textHex) || selected.initialComputedText}
                  onChange={(e) =>
                    setSelected((prev) =>
                      prev ? { ...prev, textHex: e.target.value.toUpperCase() } : null
                    )
                  }
                  className="h-8 w-10 shrink-0 cursor-pointer rounded-md border border-slate-300 dark:border-slate-700 bg-transparent p-0.5"
                />
                <input
                  type="text"
                  data-testid="element-color-text-hex"
                  data-preserve-case="true"
                  value={selected.textHex}
                  onChange={(e) =>
                    setSelected((prev) =>
                      prev ? { ...prev, textHex: e.target.value.toUpperCase() } : null
                    )
                  }
                  placeholder={selected.initialComputedText}
                  className="h-8 flex-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                />
              </div>
              <div className="mt-2 grid grid-cols-6 gap-1.5">
                {TEXT_SWATCHES.map((hex) => {
                  const isActive = sanitizeHexColor(selected.textHex) === hex;
                  return (
                    <button
                      key={hex}
                      type="button"
                      title={`Testo ${hex}`}
                      aria-label={`Imposta colore carattere ${hex}`}
                      onClick={() =>
                        setSelected((prev) => (prev ? { ...prev, textHex: hex } : null))
                      }
                      className={`h-6 rounded-md border transition-transform hover:scale-105 ${
                        isActive
                          ? 'border-blue-600 ring-2 ring-blue-500/40'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Border Color (shown where applicable) */}
            {selected.supportsBorder && (
              <div
                data-testid="element-color-border-section"
                className="border-t border-slate-100 dark:border-slate-800 pt-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                    <Square className="h-3.5 w-3.5 text-[var(--app-accent)]" aria-hidden="true" />
                    <span>Colore bordo</span>
                  </label>
                  {selected.borderHex && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelected((prev) => (prev ? { ...prev, borderHex: '' } : null))
                      }
                      className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Predefinito
                    </button>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Seleziona colore bordo"
                    data-testid="element-color-border-picker"
                    value={sanitizeHexColor(selected.borderHex) || selected.initialComputedBorder}
                    onChange={(e) =>
                      setSelected((prev) =>
                        prev ? { ...prev, borderHex: e.target.value.toUpperCase() } : null
                      )
                    }
                    className="h-8 w-10 shrink-0 cursor-pointer rounded-md border border-slate-300 dark:border-slate-700 bg-transparent p-0.5"
                  />
                  <input
                    type="text"
                    data-testid="element-color-border-hex"
                    data-preserve-case="true"
                    value={selected.borderHex}
                    onChange={(e) =>
                      setSelected((prev) =>
                        prev ? { ...prev, borderHex: e.target.value.toUpperCase() } : null
                      )
                    }
                    placeholder={selected.initialComputedBorder}
                    className="h-8 flex-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-[var(--app-accent)] focus:outline-none"
                  />
                </div>
                <div className="mt-2 grid grid-cols-6 gap-1.5">
                  {BORDER_SWATCHES.map((hex) => {
                    const isActive = sanitizeHexColor(selected.borderHex) === hex;
                    return (
                      <button
                        key={hex}
                        type="button"
                        title={`Bordo ${hex}`}
                        aria-label={`Imposta colore bordo ${hex}`}
                        onClick={() =>
                          setSelected((prev) => (prev ? { ...prev, borderHex: hex } : null))
                        }
                        className={`h-6 rounded-md border transition-transform hover:scale-105 ${
                          isActive
                            ? 'border-blue-600 ring-2 ring-blue-500/40'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3.5 py-2.5 rounded-b-xl">
            <button
              type="button"
              data-testid="element-color-reset-btn"
              disabled={saving}
              onClick={() => void handleResetSelected()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ripristina</span>
            </button>

            <button
              type="button"
              data-testid="element-color-save-btn"
              disabled={saving}
              onClick={() => void handleSaveSelected()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--app-accent)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--app-accent-hover)] disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{savedToast ? 'Salvato!' : saving ? 'Salvataggio...' : 'Salva'}</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
