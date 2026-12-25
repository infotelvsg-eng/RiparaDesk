import type {
  AppSidebarStyle,
  AppThemeAccent,
  AppThemeBorderRadius,
  AppThemeCardElevation,
  AppThemeConfig,
  AppThemeContrast,
  AppThemeDensity,
  AppThemeFontFamily,
  AppThemeMode,
  ElementColorOverride,
} from './types';

export const MIN_FONT_SCALE = 85;
export const MAX_FONT_SCALE = 125;
export const FONT_SCALE_STEP = 5;
export const DEFAULT_FONT_SCALE = 100;
export const DEFAULT_FOCUS_FIELD_BG_HEX = '#FEF9C3';

export interface ThemeFontScaleOption {
  value: number;
  label: string;
}

export const THEME_FONT_SCALE_PRESETS: ThemeFontScaleOption[] = [
  { value: 90, label: 'Compatto' },
  { value: 100, label: 'Normale' },
  { value: 110, label: 'Grande' },
  { value: 120, label: 'Molto grande' },
];

export function normalizeFontScale(input: unknown): number {
  const num = typeof input === 'number' ? input : Number(input);
  if (!Number.isFinite(num)) return DEFAULT_FONT_SCALE;
  const clamped = Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, num));
  return Math.round(clamped / FONT_SCALE_STEP) * FONT_SCALE_STEP;
}

export function sanitizeHexColor(input: unknown): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed) return '';
  const normalized = trimmed.startsWith('#') ? trimmed.slice(1) : trimmed;
  if (/^[0-9a-fA-F]{3}$/.test(normalized)) {
    const expanded = normalized
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toUpperCase();
    return `#${expanded}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return `#${normalized.toUpperCase()}`;
  }
  return '';
}

const SAFE_SELECTOR_SEGMENT_REGEX =
  /^(?:\[(?:data-testid|data-settings-nav|data-app-shell)="[a-zA-Z0-9_.: -]+"\]|#[a-zA-Z][a-zA-Z0-9_-]*|[a-z][a-z0-9-]*(?::nth-of-type\(\d+\))?)$/;
const MAX_ELEMENT_COLOR_OVERRIDES = 150;

/**
 * Validates that a stored CSS selector key is strictly safe (only whitelisted
 * `data-testid`/`data-settings-nav`/`data-app-shell` attributes, `#id`, or `tag:nth-of-type(N)` paths).
 */
export function sanitizeElementStyleSelector(input: unknown): string {
  if (typeof input !== 'string') return '';
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 240) return '';
  if (/[\u0000-\u001F\u007F{};@\\<>]|\/\*|\*\/|url\s*\(|expression\s*\(|javascript:/i.test(trimmed.replace(/ > /g, ' '))) {
    return '';
  }
  const segments = trimmed.split(' > ');
  if (segments.length === 0 || segments.length > 10) return '';
  for (const seg of segments) {
    if (!SAFE_SELECTOR_SEGMENT_REGEX.test(seg)) return '';
  }
  return trimmed;
}

export function normalizeElementColorOverrides(
  input: unknown
): Record<string, ElementColorOverride> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const result: Record<string, ElementColorOverride> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(input as Record<string, unknown>)) {
    if (count >= MAX_ELEMENT_COLOR_OVERRIDES) break;
    if (rawKey === '__proto__' || rawKey === 'constructor' || rawKey === 'prototype') continue;
    const safeKey = sanitizeElementStyleSelector(rawKey);
    if (!safeKey || !rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    const entry = rawVal as Record<string, unknown>;
    const bgHex = sanitizeHexColor(entry.bgHex);
    const textHex = sanitizeHexColor(entry.textHex);
    const borderHex = sanitizeHexColor(entry.borderHex);
    if (!bgHex && !textHex && !borderHex) continue;
    const label =
      typeof entry.label === 'string'
        ? entry.label.replace(/[\u0000-\u001F\u007F<>\\{}|`]/g, '').trim().slice(0, 80)
        : '';
    result[safeKey] = {
      ...(bgHex ? { bgHex } : {}),
      ...(textHex ? { textHex } : {}),
      ...(borderHex ? { borderHex } : {}),
      ...(borderHex && entry.borderForceSolid === true ? { borderForceSolid: true } : {}),
      ...(label ? { label } : {}),
    };
    count += 1;
  }
  return result;
}

export const MIN_REPAIR_LIST_TEXT_PX = 9;
export const MAX_REPAIR_LIST_TEXT_PX = 26;

const SAFE_REPAIR_TEXT_GROUP_KEY_RE = /^[a-z0-9-]{1,40}$/;

export function normalizeRepairsListTextSizes(
  input?: Record<string, number> | null
): Record<string, number> {
  if (!input || typeof input !== 'object') return {};
  const result: Record<string, number> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(input)) {
    if (count >= 40) break;
    const key = typeof rawKey === 'string' ? rawKey.trim().toLowerCase() : '';
    if (!SAFE_REPAIR_TEXT_GROUP_KEY_RE.test(key)) continue;
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed)) continue;
    const clamped = Math.max(
      MIN_REPAIR_LIST_TEXT_PX,
      Math.min(MAX_REPAIR_LIST_TEXT_PX, Math.round(parsed))
    );
    result[key] = clamped;
    count += 1;
  }
  return result;
}

export const DEFAULT_APP_THEME: AppThemeConfig = {
  mode: 'chiaro',
  accent: 'blu',
  sidebarStyle: 'scura',
  fontScale: DEFAULT_FONT_SCALE,
  customAccentHex: '',
  pageBgHex: '',
  surfaceBgHex: '',
  headerBgHex: '',
  textColorHex: '',
  borderColorHex: '',
  focusFieldBgHex: '',
  borderRadius: 'normale',
  density: 'normale',
  cardElevation: 'morbido',
  fontFamily: 'jakarta',
  contrast: 'standard',
  reducedMotion: false,
};

const VALID_MODES: AppThemeMode[] = ['chiaro', 'scuro'];
const VALID_ACCENTS: AppThemeAccent[] = ['blu', 'smeraldo', 'indaco', 'ambra', 'rubino', 'grafite'];
const VALID_SIDEBARS: AppSidebarStyle[] = ['scura', 'chiara', 'coordinata'];
const VALID_RADII: AppThemeBorderRadius[] = ['squadrato', 'normale', 'arrotondato', 'pillola'];
const VALID_DENSITIES: AppThemeDensity[] = ['compatta', 'normale', 'ampia'];
const VALID_ELEVATIONS: AppThemeCardElevation[] = ['piatto', 'morbido', 'elevato', 'contorno'];
const VALID_FONT_FAMILIES: AppThemeFontFamily[] = ['jakarta', 'sistema', 'inter', 'mono'];
const VALID_CONTRASTS: AppThemeContrast[] = ['standard', 'alto'];

export function normalizeAppTheme(input?: Partial<AppThemeConfig> | null): AppThemeConfig {
  const elementOverrides = normalizeElementColorOverrides(input?.elementOverrides);
  const repairsListTextSizes = normalizeRepairsListTextSizes(input?.repairsListTextSizes);
  const normalized: AppThemeConfig = {
    mode: input?.mode && VALID_MODES.includes(input.mode) ? input.mode : DEFAULT_APP_THEME.mode,
    accent:
      input?.accent && VALID_ACCENTS.includes(input.accent)
        ? input.accent
        : DEFAULT_APP_THEME.accent,
    sidebarStyle:
      input?.sidebarStyle && VALID_SIDEBARS.includes(input.sidebarStyle)
        ? input.sidebarStyle
        : DEFAULT_APP_THEME.sidebarStyle,
    fontScale: normalizeFontScale(input?.fontScale),
    customAccentHex: sanitizeHexColor(input?.customAccentHex),
    pageBgHex: sanitizeHexColor(input?.pageBgHex),
    surfaceBgHex: sanitizeHexColor(input?.surfaceBgHex),
    headerBgHex: sanitizeHexColor(input?.headerBgHex),
    textColorHex: sanitizeHexColor(input?.textColorHex),
    borderColorHex: sanitizeHexColor(input?.borderColorHex),
    focusFieldBgHex: sanitizeHexColor(input?.focusFieldBgHex),
    borderRadius:
      input?.borderRadius && VALID_RADII.includes(input.borderRadius)
        ? input.borderRadius
        : DEFAULT_APP_THEME.borderRadius,
    density:
      input?.density && VALID_DENSITIES.includes(input.density)
        ? input.density
        : DEFAULT_APP_THEME.density,
    cardElevation:
      input?.cardElevation && VALID_ELEVATIONS.includes(input.cardElevation)
        ? input.cardElevation
        : DEFAULT_APP_THEME.cardElevation,
    fontFamily:
      input?.fontFamily && VALID_FONT_FAMILIES.includes(input.fontFamily)
        ? input.fontFamily
        : DEFAULT_APP_THEME.fontFamily,
    contrast:
      input?.contrast && VALID_CONTRASTS.includes(input.contrast)
        ? input.contrast
        : DEFAULT_APP_THEME.contrast,
    reducedMotion: Boolean(input?.reducedMotion),
  };
  if (Object.keys(elementOverrides).length > 0) {
    normalized.elementOverrides = elementOverrides;
  }
  if (Object.keys(repairsListTextSizes).length > 0) {
    normalized.repairsListTextSizes = repairsListTextSizes;
  }
  return normalized;
}

export interface ThemeAccentMeta {
  id: AppThemeAccent;
  label: string;
  swatchHex: string;
}

export const THEME_ACCENT_OPTIONS: ThemeAccentMeta[] = [
  { id: 'blu', label: 'Blu Laboratorio', swatchHex: '#2563EB' },
  { id: 'smeraldo', label: 'Verde Smeraldo', swatchHex: '#059669' },
  { id: 'indaco', label: 'Indaco Pro', swatchHex: '#4F46E5' },
  { id: 'ambra', label: 'Ambra Tecnico', swatchHex: '#D97706' },
  { id: 'rubino', label: 'Rubino', swatchHex: '#BE123C' },
  { id: 'grafite', label: 'Grafite', swatchHex: '#334155' },
];

export interface ThemeChoiceOption<T extends string> {
  id: T;
  label: string;
  description: string;
}

export const THEME_BORDER_RADIUS_OPTIONS: ThemeChoiceOption<AppThemeBorderRadius>[] = [
  { id: 'squadrato', label: 'Squadrato', description: 'Angoli netti e tecnici' },
  { id: 'normale', label: 'Normale', description: 'Equilibrio predefinito' },
  { id: 'arrotondato', label: 'Morbido', description: 'Curve ampie e moderne' },
  { id: 'pillola', label: 'Extra morbido', description: 'Bordi molto arrotondati' },
];

export const THEME_DENSITY_OPTIONS: ThemeChoiceOption<AppThemeDensity>[] = [
  { id: 'compatta', label: 'Compatta', description: 'Più righe visibili su schermo' },
  { id: 'normale', label: 'Normale', description: 'Spaziatura bilanciata' },
  { id: 'ampia', label: 'Ampia', description: 'Più respiro e comfort visivo' },
];

export const THEME_ELEVATION_OPTIONS: ThemeChoiceOption<AppThemeCardElevation>[] = [
  { id: 'piatto', label: 'Piatto', description: 'Superfici pulite senza ombre' },
  { id: 'morbido', label: 'Morbido', description: 'Ombra leggera predefinita' },
  { id: 'elevato', label: 'Rilievo', description: 'Ombre profonde e stacco netto' },
  { id: 'contorno', label: 'Contorno', description: 'Bordi spessi ad alta definizione' },
];

export const THEME_FONT_FAMILY_OPTIONS: (ThemeChoiceOption<AppThemeFontFamily> & {
  cssStack: string;
})[] = [
  {
    id: 'jakarta',
    label: 'Plus Jakarta Sans',
    description: 'Geometrico moderno (predefinito)',
    cssStack: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
  },
  {
    id: 'sistema',
    label: 'Sistema operativo',
    description: 'Carattere nativo nitido e rapido',
    cssStack: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  {
    id: 'inter',
    label: 'Sans Tecnico',
    description: 'Ottimizzato per elenchi e tabelle',
    cssStack: '"Segoe UI", "Helvetica Neue", Arial, ui-sans-serif, sans-serif',
  },
  {
    id: 'mono',
    label: 'JetBrains Mono',
    description: 'Monospazio da banco tecnico',
    cssStack: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },
];

export const THEME_CONTRAST_OPTIONS: ThemeChoiceOption<AppThemeContrast>[] = [
  { id: 'standard', label: 'Standard', description: 'Contrasto equilibrato' },
  { id: 'alto', label: 'Alto contrasto', description: 'Bordi e testi più marcati' },
];

export interface ThemePreset {
  id: string;
  name: string;
  description: string;
  config: AppThemeConfig;
  previewBg: string;
  previewSidebar: string;
  previewCard: string;
  previewAccent: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'classico',
    name: 'Classico RiparaSoft',
    description: 'Sfondo chiaro ad alto contrasto con accenti blu laboratorio',
    config: { ...DEFAULT_APP_THEME, mode: 'chiaro', accent: 'blu', sidebarStyle: 'scura' },
    previewBg: '#F8FAFC',
    previewSidebar: '#0F172A',
    previewCard: '#FFFFFF',
    previewAccent: '#2563EB',
  },
  {
    id: 'notte_tecnica',
    name: 'Notte Tecnica',
    description: 'Tema scuro riposante per banco lavoro e laboratorio',
    config: { ...DEFAULT_APP_THEME, mode: 'scuro', accent: 'blu', sidebarStyle: 'scura' },
    previewBg: '#020617',
    previewSidebar: '#0F172A',
    previewCard: '#0F172A',
    previewAccent: '#3B82F6',
  },
  {
    id: 'minimal_chiaro',
    name: 'Minimal Chiaro',
    description: 'Total look luminoso, piatto e squadrato con accenti grafite',
    config: {
      ...DEFAULT_APP_THEME,
      mode: 'chiaro',
      accent: 'grafite',
      sidebarStyle: 'chiara',
      borderRadius: 'squadrato',
      cardElevation: 'piatto',
    },
    previewBg: '#F8FAFC',
    previewSidebar: '#FFFFFF',
    previewCard: '#FFFFFF',
    previewAccent: '#334155',
  },
  {
    id: 'smeraldo_studio',
    name: 'Smeraldo Studio',
    description: 'Intestazione verde profondo e accenti smeraldo',
    config: {
      ...DEFAULT_APP_THEME,
      mode: 'chiaro',
      accent: 'smeraldo',
      sidebarStyle: 'coordinata',
      headerBgHex: '#064E3B',
      pageBgHex: '#F0FDF4',
    },
    previewBg: '#F0FDF4',
    previewSidebar: '#064E3B',
    previewCard: '#FFFFFF',
    previewAccent: '#059669',
  },
  {
    id: 'carta_calda',
    name: 'Carta Tecnica Calda',
    description: 'Sfondo avorio riposante con schede in rilievo e accenti ambra',
    config: {
      ...DEFAULT_APP_THEME,
      mode: 'chiaro',
      accent: 'ambra',
      sidebarStyle: 'chiara',
      pageBgHex: '#F7F4EE',
      surfaceBgHex: '#FFFDF9',
      headerBgHex: '#292524',
      borderColorHex: '#E7E0D4',
      cardElevation: 'elevato',
      borderRadius: 'arrotondato',
    },
    previewBg: '#F7F4EE',
    previewSidebar: '#292524',
    previewCard: '#FFFDF9',
    previewAccent: '#D97706',
  },
  {
    id: 'notte_indaco',
    name: 'Notte Indaco Pro',
    description: 'Tema scuro indaco con barra blu notte e schede in rilievo',
    config: {
      ...DEFAULT_APP_THEME,
      mode: 'scuro',
      accent: 'indaco',
      sidebarStyle: 'coordinata',
      headerBgHex: '#1E1B4B',
      cardElevation: 'elevato',
      borderRadius: 'arrotondato',
    },
    previewBg: '#020617',
    previewSidebar: '#1E1B4B',
    previewCard: '#0F172A',
    previewAccent: '#6366F1',
  },
];

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleaned = sanitizeHexColor(hex).replace(/^#/, '');
  if (!cleaned) return null;
  const num = Number.parseInt(cleaned, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g)
    .toString(16)
    .padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`.toUpperCase();
}

function mixRgb(
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
  ratioB: number
): { r: number; g: number; b: number } {
  const ratioA = 1 - ratioB;
  return {
    r: a.r * ratioA + b.r * ratioB,
    g: a.g * ratioA + b.g * ratioB,
    b: a.b * ratioA + b.b * ratioB,
  };
}

export function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Returns crisp white (#FFFFFF) or deep slate (#0F172A) text color with highest contrast on `bgHex`.
 */
export function computeContrastText(bgHex: string): '#FFFFFF' | '#0F172A' {
  const rgb = hexToRgb(bgHex);
  if (!rgb) return '#0F172A';
  const lum = relativeLuminance(rgb.r, rgb.g, rgb.b);
  return lum > 0.36 ? '#0F172A' : '#FFFFFF';
}

export interface ComputedAccentPalette {
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentSoftBorder: string;
  accentSoftText: string;
  accentContrast: '#FFFFFF' | '#0F172A';
}

/**
 * Derives full hover, soft background, border, and accessible text shades from any custom accent hex.
 */
export function computeAccentPalette(
  hex: string,
  mode: AppThemeMode
): ComputedAccentPalette | null {
  const safe = sanitizeHexColor(hex);
  const rgb = hexToRgb(safe);
  if (!safe || !rgb) return null;

  const white = { r: 255, g: 255, b: 255 };
  const dark = { r: 15, g: 23, b: 42 };
  const hoverRgb =
    mode === 'scuro' ? mixRgb(rgb, white, 0.14) : mixRgb(rgb, dark, 0.18);

  if (mode === 'scuro') {
    const liftedText = mixRgb(rgb, white, 0.45);
    return {
      accent: safe,
      accentHover: rgbToHex(hoverRgb.r, hoverRgb.g, hoverRgb.b),
      accentSoft: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.18)`,
      accentSoftBorder: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.40)`,
      accentSoftText: rgbToHex(liftedText.r, liftedText.g, liftedText.b),
      accentContrast: computeContrastText(safe),
    };
  }

  const softRgb = mixRgb(rgb, white, 0.9);
  const borderRgb = mixRgb(rgb, white, 0.68);
  const lum = relativeLuminance(rgb.r, rgb.g, rgb.b);
  const textRgb = lum > 0.25 ? mixRgb(rgb, dark, 0.45) : mixRgb(rgb, dark, 0.18);

  return {
    accent: safe,
    accentHover: rgbToHex(hoverRgb.r, hoverRgb.g, hoverRgb.b),
    accentSoft: rgbToHex(softRgb.r, softRgb.g, softRgb.b),
    accentSoftBorder: rgbToHex(borderRgb.r, borderRgb.g, borderRgb.b),
    accentSoftText: rgbToHex(textRgb.r, textRgb.g, textRgb.b),
    accentContrast: computeContrastText(safe),
  };
}

export interface ComputedHeaderPalette {
  bg: string;
  text: '#FFFFFF' | '#0F172A';
  muted: string;
  border: string;
  hoverBg: string;
}

export function computeHeaderPalette(headerBgHex: string): ComputedHeaderPalette | null {
  const safe = sanitizeHexColor(headerBgHex);
  const rgb = hexToRgb(safe);
  if (!safe || !rgb) return null;
  const text = computeContrastText(safe);
  const isDark = text === '#FFFFFF';
  const borderRgb = isDark
    ? mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.14)
    : mixRgb(rgb, { r: 15, g: 23, b: 42 }, 0.14);
  return {
    bg: safe,
    text,
    muted: isDark ? 'rgba(241, 245, 249, 0.72)' : '#64748B',
    border: rgbToHex(borderRgb.r, borderRgb.g, borderRgb.b),
    hoverBg: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.06)',
  };
}

export function resolveFontFamilyStack(fontFamily: AppThemeFontFamily): string {
  return (
    THEME_FONT_FAMILY_OPTIONS.find((opt) => opt.id === fontFamily)?.cssStack ??
    THEME_FONT_FAMILY_OPTIONS[0].cssStack
  );
}

export function countCustomThemeOverrides(theme?: Partial<AppThemeConfig> | null): number {
  const norm = normalizeAppTheme(theme);
  let count = 0;
  if (norm.customAccentHex) count += 1;
  if (norm.pageBgHex) count += 1;
  if (norm.surfaceBgHex) count += 1;
  if (norm.headerBgHex) count += 1;
  if (norm.textColorHex) count += 1;
  if (norm.borderColorHex) count += 1;
  if (norm.focusFieldBgHex) count += 1;
  if (norm.borderRadius !== DEFAULT_APP_THEME.borderRadius) count += 1;
  if (norm.density !== DEFAULT_APP_THEME.density) count += 1;
  if (norm.cardElevation !== DEFAULT_APP_THEME.cardElevation) count += 1;
  if (norm.fontFamily !== DEFAULT_APP_THEME.fontFamily) count += 1;
  if (norm.contrast !== DEFAULT_APP_THEME.contrast) count += 1;
  if (norm.reducedMotion !== DEFAULT_APP_THEME.reducedMotion) count += 1;
  count += Object.keys(norm.elementOverrides || {}).length;
  count += Object.keys(norm.repairsListTextSizes || {}).length;
  return count;
}

export function formatThemeSummary(theme?: Partial<AppThemeConfig> | null): string {
  const norm = normalizeAppTheme(theme);
  const modeLabel = norm.mode === 'scuro' ? 'Scuro' : 'Chiaro';
  const accentLabel = norm.customAccentHex
    ? norm.customAccentHex
    : THEME_ACCENT_OPTIONS.find((a) => a.id === norm.accent)?.label.split(' ')[0] || 'Blu';
  const customCount = countCustomThemeOverrides(norm);
  const suffix = customCount > 0 ? ` · ${customCount} personalizz.` : '';
  return `${modeLabel} · ${accentLabel} · ${norm.fontScale}%${suffix}`;
}

/**
 * Ensures configured dark-ink column colors remain legible against dark surfaces (#0F172A).
 * Returns a high-contrast neutral tint in dark mode when luminance is too low; preserves vivid colors.
 */
export function resolveAdaptiveColumnColor(
  hexColor: string | undefined,
  mode: AppThemeMode
): string | undefined {
  if (!hexColor) return undefined;
  if (mode !== 'scuro') return hexColor;

  const rgb = hexToRgb(hexColor);
  if (!rgb) return undefined;

  const lum = relativeLuminance(rgb.r, rgb.g, rgb.b);
  if (lum >= 0.22) return hexColor;

  const maxChannel = Math.max(rgb.r, rgb.g, rgb.b);
  const minChannel = Math.min(rgb.r, rgb.g, rgb.b);
  const spread = maxChannel - minChannel;

  // Low-chroma dark slates (#0F172A, #334155, #475569, #64748B) map cleanly to crisp light slate
  if (spread <= 45) {
    return lum < 0.04 ? '#F1F5F9' : '#CBD5E1';
  }

  // Deep saturated colors (e.g. dark blue/green/crimson) get lifted smoothly toward readable pastel
  const lift = (v: number) => Math.round(v + (245 - v) * 0.55);
  const r = lift(rgb.r).toString(16).padStart(2, '0');
  const g = lift(rgb.g).toString(16).padStart(2, '0');
  const b = lift(rgb.b).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}
