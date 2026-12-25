import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Minus, Plus, RotateCcw, Type, X } from 'lucide-react';
import {
  MAX_REPAIR_LIST_TEXT_PX,
  MIN_REPAIR_LIST_TEXT_PX,
  normalizeRepairsListTextSizes,
} from '../../shared/theme';

interface RepairsListTextSizeInspectorProps {
  sizes: Record<string, number>;
  onSaveSizes: (next: Record<string, number>) => Promise<void>;
}

interface TextGroupTarget {
  key: string;
  label: string;
  rect: { top: number; left: number; width: number; height: number };
  computedPx: number;
}

const STYLE_TAG_ID = 'riparasoft-repairs-text-sizes';
const TEXT_PROXIMITY_PX = 24;
const SIZE_PRESETS = [10, 11, 12, 13, 14, 16, 18, 20];

const TEXT_GROUP_LABELS: Record<string, string> = {
  'table-header': 'Intestazioni tabella',
  'ticket-number': 'Numero scheda',
  'acceptance-date': 'Data accettazione',
  'delivery-date': 'Consegna prevista',
  'status-badge': 'Stato riparazione',
  'customer-name': 'Nome cliente',
  'customer-phone': 'Cellulare',
  'customer-phone2': 'Telefono 2',
  'device-type': 'Tipologia dispositivo',
  'device-brand': 'Marca dispositivo',
  'device-model': 'Modello dispositivo',
  'unlock-badge': 'PIN / Segno',
  'quote-amount': 'Preventivo',
  'total-to-pay': 'Da pagare',
  'info-badges': 'Badge info',
  'action-buttons': 'Pulsanti azioni',
};

function pointToRectDistance(x: number, y: number, rect: DOMRect): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top - y, 0, y - rect.bottom);
  return Math.hypot(dx, dy);
}

function getGroupLabel(key: string): string {
  return TEXT_GROUP_LABELS[key] || key.replace(/-/g, ' ');
}

function readComputedFontSizePx(el: Element): number {
  const raw = Number.parseFloat(window.getComputedStyle(el).fontSize || '12');
  if (!Number.isFinite(raw)) return 12;
  return Math.max(
    MIN_REPAIR_LIST_TEXT_PX,
    Math.min(MAX_REPAIR_LIST_TEXT_PX, Math.round(raw))
  );
}

/**
 * Finds the closest text node inside `[data-repairs-list-scope="true"]` within
 * `maxDistancePx` of the mouse pointer using real rendered text client rects.
 * Returns null if the repairs list is not mounted or the cursor is not near any text.
 */
function findNearbyRepairListTextTarget(
  mouseX: number,
  mouseY: number,
  maxDistancePx = TEXT_PROXIMITY_PX
): TextGroupTarget | null {
  const scopes = document.querySelectorAll<HTMLElement>('[data-repairs-list-scope="true"]');
  if (scopes.length === 0) return null;

  let best: {
    key: string;
    rect: DOMRect;
    element: HTMLElement;
    distance: number;
    area: number;
  } | null = null;

  for (const scope of scopes) {
    const scopeRect = scope.getBoundingClientRect();
    if (scopeRect.width === 0 || scopeRect.height === 0) continue;
    if (pointToRectDistance(mouseX, mouseY, scopeRect) > maxDistancePx) continue;

    const groups = scope.querySelectorAll<HTMLElement>('[data-repair-text-group]');
    for (const groupEl of groups) {
      const key = (groupEl.getAttribute('data-repair-text-group') || '').trim().toLowerCase();
      if (!key) continue;

      const elRect = groupEl.getBoundingClientRect();
      if (elRect.width === 0 && elRect.height === 0) continue;
      if (pointToRectDistance(mouseX, mouseY, elRect) > maxDistancePx) continue;

      const walker = document.createTreeWalker(groupEl, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const text = node.nodeValue;
        if (text && text.trim().length > 0) {
          const parentEl = node.parentElement;
          // Skip text inside a more specific nested group so nested groups are evaluated on their own
          const closestGroup = parentEl?.closest<HTMLElement>('[data-repair-text-group]');
          if (closestGroup === groupEl) {
            const range = document.createRange();
            range.selectNodeContents(node);
            const rects = range.getClientRects();
            for (let i = 0; i < rects.length; i += 1) {
              const r = rects[i];
              if (r.width === 0 && r.height === 0) continue;
              const dist = pointToRectDistance(mouseX, mouseY, r);
              if (dist <= maxDistancePx) {
                const area = r.width * r.height;
                if (
                  !best ||
                  dist < best.distance - 0.5 ||
                  (Math.abs(dist - best.distance) <= 0.5 && area < best.area)
                ) {
                  best = {
                    key,
                    rect: r,
                    element: parentEl || groupEl,
                    distance: dist,
                    area,
                  };
                }
              }
            }
          }
        }
        node = walker.nextNode();
      }
    }
  }

  if (!best) return null;
  return {
    key: best.key,
    label: getGroupLabel(best.key),
    rect: {
      top: best.rect.top,
      left: best.rect.left,
      width: best.rect.width,
      height: best.rect.height,
    },
    computedPx: readComputedFontSizePx(best.element),
  };
}

function buildRepairsListTextSizesCss(sizes: Record<string, number>): string {
  const safe = normalizeRepairsListTextSizes(sizes);
  const rules: string[] = [];
  for (const [key, px] of Object.entries(safe)) {
    rules.push(
      `[data-repairs-list-scope="true"] [data-repair-text-group="${key}"],` +
        `[data-repairs-list-scope="true"] [data-repair-text-group="${key}"] span,` +
        `[data-repairs-list-scope="true"] [data-repair-text-group="${key}"] p,` +
        `[data-repairs-list-scope="true"] [data-repair-text-group="${key}"] div,` +
        `[data-repairs-list-scope="true"] [data-repair-text-group="${key}"] button {` +
        `font-size: ${px}px !important; line-height: 1.25 !important;` +
        `}`
    );
  }
  return rules.join('\n');
}

function clampPopoverPosition(rect: { top: number; left: number; width: number; height: number }) {
  const menuW = 304;
  const menuH = 268;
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

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export function RepairsListTextSizeInspector({
  sizes,
  onSaveSizes,
}: RepairsListTextSizeInspectorProps) {
  const [selected, setSelected] = useState<TextGroupTarget | null>(null);
  const [draftPx, setDraftPx] = useState<number>(12);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const normalizedSavedSizes = useMemo(() => normalizeRepairsListTextSizes(sizes), [sizes]);
  const savedCount = Object.keys(normalizedSavedSizes).length;

  const effectiveSizes = useMemo(() => {
    if (!selected) return normalizedSavedSizes;
    return {
      ...normalizedSavedSizes,
      [selected.key]: draftPx,
    };
  }, [normalizedSavedSizes, selected, draftPx]);

  // Inject persisted + live-preview text size CSS rules for Lista riparazioni
  useEffect(() => {
    let styleEl = document.getElementById(STYLE_TAG_ID) as HTMLStyleElement | null;
    const css = buildRepairsListTextSizesCss(effectiveSizes);
    if (!css) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = STYLE_TAG_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css;
  }, [effectiveSizes]);

  useEffect(() => {
    return () => {
      document.getElementById(STYLE_TAG_ID)?.remove();
    };
  }, []);

  const selectTarget = useCallback(
    (target: TextGroupTarget) => {
      const existingPx = normalizedSavedSizes[target.key];
      setSelected(target);
      setDraftPx(existingPx ?? target.computedPx);
    },
    [normalizedSavedSizes]
  );

  // Escape closes the open text size popover
  useEffect(() => {
    if (!selected) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setSelected(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [selected]);

  // Ctrl + Click destro: activates ONLY when mouse cursor is close to a text inside Lista riparazioni
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      const isCtrlRightClick = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey;
      if (!isCtrlRightClick) return;

      const targetEl = e.target as HTMLElement | null;
      if (
        isEditableElement(targetEl) &&
        !targetEl?.closest('[data-text-size-inspector-ui="true"]')
      ) {
        return;
      }

      const nearby = findNearbyRepairListTextTarget(
        e.clientX,
        e.clientY,
        TEXT_PROXIMITY_PX
      );

      if (nearby) {
        e.preventDefault();
        e.stopPropagation();
        selectTarget(nearby);
        return;
      }

      if (selected) {
        setSelected(null);
      }
    };

    window.addEventListener('contextmenu', handleContextMenu, true);
    return () => window.removeEventListener('contextmenu', handleContextMenu, true);
  }, [selected, selectTarget]);

  // While popover is open, clicking another text inside Lista riparazioni switches target cleanly
  useEffect(() => {
    if (!selected) return;

    const handleClickCapture = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-text-size-inspector-ui="true"]')) return;

      const nearby = findNearbyRepairListTextTarget(e.clientX, e.clientY, TEXT_PROXIMITY_PX);
      if (nearby) {
        e.preventDefault();
        e.stopPropagation();
        selectTarget(nearby);
        return;
      }

      setSelected(null);
    };

    window.addEventListener('click', handleClickCapture, true);
    return () => window.removeEventListener('click', handleClickCapture, true);
  }, [selected, selectTarget]);

  const showToast = () => {
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
  };

  const handleSaveCurrent = async () => {
    if (!selected || saving) return;
    setSaving(true);
    try {
      const next: Record<string, number> = {
        ...normalizedSavedSizes,
        [selected.key]: Math.max(
          MIN_REPAIR_LIST_TEXT_PX,
          Math.min(MAX_REPAIR_LIST_TEXT_PX, Math.round(draftPx))
        ),
      };
      await onSaveSizes(next);
      setSelected(null);
      showToast();
    } finally {
      setSaving(false);
    }
  };

  const handleResetCurrent = async () => {
    if (!selected || saving) return;
    setSaving(true);
    try {
      const next = { ...normalizedSavedSizes };
      delete next[selected.key];
      await onSaveSizes(next);
      setSelected(null);
      showToast();
    } finally {
      setSaving(false);
    }
  };

  const handleResetAll = async () => {
    if (saving || savedCount === 0) return;
    setSaving(true);
    try {
      await onSaveSizes({});
      setSelected(null);
      showToast();
    } finally {
      setSaving(false);
    }
  };

  const popoverPos = selected ? clampPopoverPosition(selected.rect) : null;
  const hasSavedOverride = selected ? normalizedSavedSizes[selected.key] !== undefined : false;

  return (
    <>
      {/* Highlight outline over the targeted text */}
      {selected && (
        <div
          aria-hidden="true"
          data-text-size-inspector-ui="true"
          data-color-inspector-ui="true"
          className="pointer-events-none fixed z-[9997] rounded border-2 border-amber-500 bg-amber-400/15 shadow-sm transition-all duration-75"
          style={{
            top: Math.max(0, selected.rect.top - 3),
            left: Math.max(0, selected.rect.left - 4),
            width: selected.rect.width + 8,
            height: selected.rect.height + 6,
          }}
        >
          <span className="absolute -top-6 left-0 inline-flex items-center gap-1 whitespace-nowrap rounded bg-amber-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
            <Type className="h-3 w-3" />
            <span>
              {selected.label} · {draftPx} px
            </span>
          </span>
        </div>
      )}

      {/* Floating text size editor popover */}
      {selected && popoverPos && (
        <div
          role="dialog"
          aria-label="Modifica dimensione testo"
          data-testid="repairs-text-size-popover"
          data-text-size-inspector-ui="true"
          data-color-inspector-ui="true"
          className="fixed z-[9999] w-[304px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-2xl"
          style={{ top: popoverPos.top, left: popoverPos.left }}
        >
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Type className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Dimensione testo
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                {selected.label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              aria-label="Chiudi"
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-3 space-y-3">
            {/* Stepper + numeric display */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Riduci dimensione testo"
                disabled={draftPx <= MIN_REPAIR_LIST_TEXT_PX}
                onClick={() =>
                  setDraftPx((prev) => Math.max(MIN_REPAIR_LIST_TEXT_PX, prev - 1))
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>

              <div className="flex-1 text-center">
                <span
                  data-testid="repairs-text-size-value"
                  className="font-mono text-base font-bold tabular-nums text-slate-900 dark:text-slate-100"
                >
                  {draftPx} px
                </span>
              </div>

              <button
                type="button"
                aria-label="Aumenta dimensione testo"
                disabled={draftPx >= MAX_REPAIR_LIST_TEXT_PX}
                onClick={() =>
                  setDraftPx((prev) => Math.min(MAX_REPAIR_LIST_TEXT_PX, prev + 1))
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Range slider */}
            <div className="space-y-1">
              <input
                type="range"
                aria-label="Dimensione carattere in pixel"
                min={MIN_REPAIR_LIST_TEXT_PX}
                max={MAX_REPAIR_LIST_TEXT_PX}
                step={1}
                value={draftPx}
                onChange={(e) => setDraftPx(Number(e.target.value))}
                className="w-full accent-amber-500 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>{MIN_REPAIR_LIST_TEXT_PX} px</span>
                <span>{MAX_REPAIR_LIST_TEXT_PX} px</span>
              </div>
            </div>

            {/* Quick size presets */}
            <div className="grid grid-cols-4 gap-1.5">
              {SIZE_PRESETS.map((preset) => {
                const active = draftPx === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDraftPx(preset)}
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                      active
                        ? 'border-amber-500 bg-amber-500 text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {preset}px
                  </button>
                );
              })}
            </div>
          </div>

          {/* Actions */}
          <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-2.5">
            <button
              type="button"
              disabled={saving || (!hasSavedOverride && draftPx === selected.computedPx)}
              onClick={() => void handleResetCurrent()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Ripristina</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveCurrent()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{saving ? 'Salvataggio...' : 'Salva'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom floating helper bar while editing */}
      {selected && (
        <div
          data-text-size-inspector-ui="true"
          data-color-inspector-ui="true"
          className="fixed bottom-4 left-1/2 z-[9998] -translate-x-1/2 flex flex-wrap items-center gap-2.5 rounded-xl border border-amber-500/40 bg-slate-900/95 px-3.5 py-2 text-xs text-white shadow-2xl backdrop-blur"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
            <Type className="h-3.5 w-3.5" />
            <span>Modifica dimensione testo (Ctrl + Click destro)</span>
          </span>
          <span className="hidden sm:inline text-slate-300">
            Clicca un altro testo nella lista per regolarlo
          </span>
          {savedCount > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleResetAll()}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Ripristina tutti ({savedCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="inline-flex items-center gap-1 rounded-md bg-slate-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-600"
          >
            <X className="h-3 w-3" />
            <span>Esci (Esc)</span>
          </button>
        </div>
      )}

      {/* Brief confirmation toast */}
      {savedToast && (
        <div
          role="status"
          data-text-size-inspector-ui="true"
          data-color-inspector-ui="true"
          className="fixed bottom-4 right-4 z-[9999] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-lg"
        >
          <Check className="h-3.5 w-3.5" />
          <span>Dimensione testo salvata</span>
        </div>
      )}
    </>
  );
}
