import type { AppSidebarStyle, AppThemeAccent, AppThemeConfig, AppThemeMode } from './types';

export const MIN_FONT_SCALE = 85;
export const MAX_FONT_SCALE = 125;
export const FONT_SCALE_STEP = 5;
export const DEFAULT_FONT_SCALE = 100;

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

export const DEFAULT_APP_THEME: AppThemeConfig = {
  mode: 'chiaro',
  accent: 'blu',
  sidebarStyle: 'scura',
  fontScale: DEFAULT_FONT_SCALE,
};

const VALID_MODES: AppThemeMode[] = ['chiaro', 'scuro'];
const VALID_ACCENTS: AppThemeAccent[] = ['blu', 'smeraldo', 'indaco', 'ambra', 'rubino', 'grafite'];
const VALID_SIDEBARS: AppSidebarStyle[] = ['scura', 'chiara', 'coordinata'];

export function normalizeAppTheme(input?: Partial<AppThemeConfig> | null): AppThemeConfig {
  return {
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
  };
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
    name: 'Classico RiparaDesk',
    description: 'Sfondo chiaro ad alto contrasto con barra laterale scura',
    config: { mode: 'chiaro', accent: 'blu', sidebarStyle: 'scura', fontScale: DEFAULT_FONT_SCALE },
    previewBg: '#F8FAFC',
    previewSidebar: '#0F172A',
    previewCard: '#FFFFFF',
    previewAccent: '#2563EB',
  },
  {
    id: 'notte_tecnica',
    name: 'Notte Tecnica',
    description: 'Tema scuro riposante per banco lavoro e laboratorio',
    config: { mode: 'scuro', accent: 'blu', sidebarStyle: 'scura', fontScale: DEFAULT_FONT_SCALE },
    previewBg: '#020617',
    previewSidebar: '#0F172A',
    previewCard: '#0F172A',
    previewAccent: '#3B82F6',
  },
  {
    id: 'minimal_chiaro',
    name: 'Minimal Chiaro',
    description: 'Total look luminoso con barra laterale chiara e grafite',
    config: { mode: 'chiaro', accent: 'grafite', sidebarStyle: 'chiara', fontScale: DEFAULT_FONT_SCALE },
    previewBg: '#F8FAFC',
    previewSidebar: '#FFFFFF',
    previewCard: '#FFFFFF',
    previewAccent: '#334155',
  },
  {
    id: 'smeraldo_studio',
    name: 'Smeraldo Studio',
    description: 'Accenti smeraldo e barra coordinata verde profondo',
    config: { mode: 'chiaro', accent: 'smeraldo', sidebarStyle: 'coordinata', fontScale: DEFAULT_FONT_SCALE },
    previewBg: '#F8FAFC',
    previewSidebar: '#064E3B',
    previewCard: '#FFFFFF',
    previewAccent: '#059669',
  },
  {
    id: 'notte_smeraldo',
    name: 'Notte Smeraldo',
    description: 'Modalità scura con accenti smeraldo ad alto contrasto',
    config: { mode: 'scuro', accent: 'smeraldo', sidebarStyle: 'coordinata', fontScale: DEFAULT_FONT_SCALE },
    previewBg: '#020617',
    previewSidebar: '#022C22',
    previewCard: '#0F172A',
    previewAccent: '#10B981',
  },
  {
    id: 'indaco_pro',
    name: 'Indaco Pro',
    description: 'Stile moderno indaco con barra coordinata blu notte',
    config: { mode: 'chiaro', accent: 'indaco', sidebarStyle: 'coordinata', fontScale: DEFAULT_FONT_SCALE },
    previewBg: '#F8FAFC',
    previewSidebar: '#1E1B4B',
    previewCard: '#FFFFFF',
    previewAccent: '#4F46E5',
  },
];

export function formatThemeSummary(theme?: Partial<AppThemeConfig> | null): string {
  const norm = normalizeAppTheme(theme);
  const modeLabel = norm.mode === 'scuro' ? 'Scuro' : 'Chiaro';
  const accentLabel =
    THEME_ACCENT_OPTIONS.find((a) => a.id === norm.accent)?.label.split(' ')[0] || 'Blu';
  return `${modeLabel} · ${accentLabel} · ${norm.fontScale}%`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  const num = Number.parseInt(cleaned, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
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

