import {
  normalizeElementColorOverrides,
  sanitizeElementStyleSelector,
  sanitizeHexColor,
} from '../../shared/theme';
import type { ElementColorOverride } from '../../shared/types';

const DYNAMIC_ID_PATTERNS = [/^:r/, /^rep_/, /^cust_/, /^sp_/, /^apt_/, /^rem_/, /\d{8,}/];
const ICON_TAGS = new Set(['svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'g']);

function escapeAttrValue(value: string): string {
  return value.replace(/["\\]/g, '').trim();
}

function isStableId(id: string): boolean {
  if (!id || id.length > 64) return false;
  if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id)) return false;
  return !DYNAMIC_ID_PATTERNS.some((re) => re.test(id));
}

function isStableAttrValue(val: string): boolean {
  if (!val || val.length > 80) return false;
  if (DYNAMIC_ID_PATTERNS.some((re) => re.test(val))) return false;
  return /^[a-zA-Z0-9_.: -]+$/.test(val);
}

/**
 * Resolves the clicked DOM node to the most meaningful interactive or structural HTMLElement,
 * ignoring the color editor's own overlay UI.
 */
export function resolveInspectableTarget(rawTarget: EventTarget | null): HTMLElement | null {
  if (!rawTarget || !(rawTarget instanceof Element)) return null;
  if (rawTarget.closest('[data-style-editor-ui="true"]')) return null;

  let node: Element | null = rawTarget;

  // Walk out of SVG graphic primitives to their containing element
  while (node && ICON_TAGS.has(node.tagName.toLowerCase())) {
    node = node.parentElement;
  }
  if (!node || !(node instanceof HTMLElement)) return null;

  // If user clicked a text span/small/strong inside a button or link, target the button/link
  const interactiveAncestor = node.closest('button, a, [role="tab"], [role="button"]');
  if (
    interactiveAncestor instanceof HTMLElement &&
    !interactiveAncestor.closest('[data-style-editor-ui="true"]')
  ) {
    return interactiveAncestor;
  }

  const tag = node.tagName.toLowerCase();
  if (tag === 'html' || tag === 'body') return null;
  return node;
}

/**
 * Generates a deterministic, safe CSS selector for an element so custom colors
 * persist reliably across reloads and re-renders.
 */
export function computeElementStyleKey(el: HTMLElement): string {
  const testId = el.getAttribute('data-testid');
  if (testId && isStableAttrValue(testId)) {
    const candidate = `[data-testid="${escapeAttrValue(testId)}"]`;
    const safe = sanitizeElementStyleSelector(candidate);
    if (safe) return safe;
  }

  const settingsNav = el.getAttribute('data-settings-nav');
  if (settingsNav && isStableAttrValue(settingsNav)) {
    const candidate = `[data-settings-nav="${escapeAttrValue(settingsNav)}"]`;
    const safe = sanitizeElementStyleSelector(candidate);
    if (safe) return safe;
  }

  if (el.id && isStableId(el.id)) {
    const safe = sanitizeElementStyleSelector(`#${el.id}`);
    if (safe) return safe;
  }

  const segments: string[] = [];
  let current: HTMLElement | null = el;
  let depth = 0;

  while (current && depth < 7) {
    const tag = current.tagName.toLowerCase();
    if (tag === 'html' || tag === 'body') break;

    const curTestId = current.getAttribute('data-testid');
    if (curTestId && isStableAttrValue(curTestId)) {
      segments.unshift(`[data-testid="${escapeAttrValue(curTestId)}"]`);
      break;
    }

    if (current.id && isStableId(current.id)) {
      segments.unshift(`#${current.id}`);
      break;
    }

    if (current.getAttribute('data-app-shell') === 'true') {
      segments.unshift('[data-app-shell="true"]');
      break;
    }

    const parent: HTMLElement | null = current.parentElement;
    if (!parent) {
      segments.unshift(tag);
      break;
    }

    const sameTagSiblings = Array.from(parent.children).filter(
      (child) => child.tagName.toLowerCase() === tag
    );
    if (sameTagSiblings.length === 1) {
      segments.unshift(tag);
    } else {
      const idx = sameTagSiblings.indexOf(current) + 1;
      segments.unshift(`${tag}:nth-of-type(${idx})`);
    }

    if (tag === 'aside' || tag === 'header' || tag === 'main' || tag === 'nav') {
      break;
    }

    current = parent;
    depth += 1;
  }

  const selector = segments.join(' > ');
  return sanitizeElementStyleSelector(selector);
}

/**
 * Produces a short, friendly Italian label for the hovered or selected element.
 */
export function describeElementInItalian(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase();
  const aria = (el.getAttribute('aria-label') || '').trim();
  const title = (el.getAttribute('title') || '').trim();
  const text = (el.innerText || el.textContent || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28);

  const snippet = (aria || title || text).replace(/[\u0000-\u001F<>\\{}|`]/g, '').trim();

  if (tag === 'button' || el.getAttribute('role') === 'button') {
    return snippet ? `Pulsante «${snippet}»` : 'Pulsante';
  }
  if (tag === 'a') {
    return snippet ? `Collegamento «${snippet}»` : 'Collegamento';
  }
  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    const placeholder = (el.getAttribute('placeholder') || '').trim().slice(0, 24);
    return snippet
      ? `Campo «${snippet}»`
      : placeholder
        ? `Campo «${placeholder}»`
        : 'Campo di testo';
  }
  if (tag === 'aside') return 'Barra laterale';
  if (tag === 'header') return 'Barra superiore';
  if (tag === 'footer') return 'Barra inferiore';
  if (tag === 'nav') return 'Menu di navigazione';
  if (tag === 'table') return 'Tabella';
  if (tag === 'thead' || tag === 'th') return snippet ? `Intestazione «${snippet}»` : 'Intestazione tabella';
  if (tag === 'tr' || tag === 'td') return 'Riga / cella tabella';
  if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
    return snippet ? `Titolo «${snippet}»` : 'Titolo';
  }
  if (tag === 'section' || tag === 'article') return 'Sezione';
  if (tag === 'label') return snippet ? `Etichetta «${snippet}»` : 'Etichetta';
  if (tag === 'p' || tag === 'span') return snippet ? `Testo «${snippet}»` : 'Testo';
  return snippet ? `Riquadro «${snippet}»` : 'Riquadro / oggetto';
}

function rgbStringToHex(cssColor: string): string {
  const match = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)/i.exec(
    cssColor
  );
  if (!match) return '';
  const alpha = match[4] !== undefined ? Number(match[4]) : 1;
  if (alpha === 0) return '';
  const r = Math.max(0, Math.min(255, Number(match[1])));
  const g = Math.max(0, Math.min(255, Number(match[2])));
  const b = Math.max(0, Math.min(255, Number(match[3])));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b
    .toString(16)
    .padStart(2, '0')}`.toUpperCase();
}

const BORDER_ELIGIBLE_TAGS = new Set([
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'table',
  'th',
  'td',
  'tr',
  'aside',
  'header',
  'nav',
  'section',
  'article',
  'footer',
]);

export function readComputedHexColors(el: HTMLElement): {
  bgHex: string;
  textHex: string;
  borderHex: string;
  hasExistingBorder: boolean;
  supportsBorder: boolean;
} {
  try {
    const computed = window.getComputedStyle(el);
    const bgHex = sanitizeHexColor(rgbStringToHex(computed.backgroundColor));
    const textHex = sanitizeHexColor(rgbStringToHex(computed.color));

    const sides = [
      {
        width: Number.parseFloat(computed.borderTopWidth),
        style: computed.borderTopStyle,
        color: computed.borderTopColor,
      },
      {
        width: Number.parseFloat(computed.borderRightWidth),
        style: computed.borderRightStyle,
        color: computed.borderRightColor,
      },
      {
        width: Number.parseFloat(computed.borderBottomWidth),
        style: computed.borderBottomStyle,
        color: computed.borderBottomColor,
      },
      {
        width: Number.parseFloat(computed.borderLeftWidth),
        style: computed.borderLeftStyle,
        color: computed.borderLeftColor,
      },
    ];

    const visibleSide = sides.find(
      (s) =>
        Number.isFinite(s.width) &&
        s.width > 0 &&
        Boolean(s.style) &&
        s.style !== 'none' &&
        s.style !== 'hidden'
    );
    const hasExistingBorder = Boolean(visibleSide);
    const borderHex = visibleSide ? sanitizeHexColor(rgbStringToHex(visibleSide.color)) : '';

    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute('role') || '';
    const hasRadius = Number.parseFloat(computed.borderTopLeftRadius) > 0;
    const isFramedBox =
      BORDER_ELIGIBLE_TAGS.has(tag) ||
      role === 'button' ||
      role === 'tab' ||
      (tag === 'div' && (Boolean(bgHex) || hasRadius));

    return {
      bgHex,
      textHex,
      borderHex,
      hasExistingBorder,
      supportsBorder: hasExistingBorder || isFramedBox,
    };
  } catch {
    return {
      bgHex: '',
      textHex: '',
      borderHex: '',
      hasExistingBorder: false,
      supportsBorder: false,
    };
  }
}

/**
 * Generates validated CSS text from per-element color overrides.
 * Only validated selectors and `#RRGGBB` hex colors are ever emitted.
 */
export function buildCustomElementStylesCss(
  rawOverrides?: Record<string, ElementColorOverride> | null
): string {
  const overrides = normalizeElementColorOverrides(rawOverrides);
  const rules: string[] = [];

  for (const [selector, style] of Object.entries(overrides)) {
    const decls: string[] = [];
    if (style.bgHex) {
      decls.push(`background-color: ${style.bgHex} !important;`);
    }
    if (style.textHex) {
      decls.push(`color: ${style.textHex} !important;`);
    }
    if (style.borderHex) {
      decls.push(`border-color: ${style.borderHex} !important;`);
      decls.push(`--tw-ring-color: ${style.borderHex} !important;`);
      if (style.borderForceSolid) {
        decls.push(`border-style: solid !important;`);
        decls.push(`border-width: 1px !important;`);
      }
    }
    if (decls.length > 0) {
      rules.push(`${selector} { ${decls.join(' ')} }`);
    }
    if (style.textHex) {
      rules.push(
        `${selector} span, ${selector} svg, ${selector} p, ${selector} label, ${selector} h1, ${selector} h2, ${selector} h3, ${selector} h4 { color: ${style.textHex} !important; }`
      );
    }
  }

  return rules.join('\n');
}
