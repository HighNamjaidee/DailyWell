import { z } from 'zod';

export const primaryPresets = {
  emerald: { name: 'Emerald Default', accent: '#50C878', scale: ['#E4FFEA', '#CDFAD7', '#AFEEBE', '#84DE9D', '#50C878', '#34A85E', '#108A46', '#006E34', '#005527', '#003D19', '#00280E'] },
  bhouse: { name: 'BHouse Warm', accent: '#B97A82', scale: ['#FFFAF6', '#F9EAE3', '#F2C8C4', '#D78C9C', '#B97A82', '#A56D76', '#8C6260', '#795B57', '#664D49', '#594541', '#3D2E2B'] },
  ocean: { name: 'Ocean Mint', accent: '#22D3EE', scale: ['#ECFEFF', '#CFFAFE', '#A5F3FC', '#67E8F9', '#22D3EE', '#06B6D4', '#0891B2', '#0E7490', '#155E75', '#164E63', '#083344'] },
  amber: { name: 'Warm Amber', accent: '#FBBF24', scale: ['#FFFBEB', '#FEF3C7', '#FDE68A', '#FCD34D', '#FBBF24', '#F59E0B', '#D97706', '#B45309', '#92400E', '#78350F', '#451A03'] },
};

export type ThemeSettings = {
  mode: 'light' | 'dark';
  primarySet: keyof typeof primaryPresets | 'custom';
  primaryHex: string;
  secondaryHex: string;
  textPrimary: string;
  textSecondary: string;
  buttonText: string;
  fontSize: number;
  radius: number;
  elementRadius: number;
  depth: number;
  shadow: 'soft' | 'gentle' | 'none';
};

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);
const apiThemeSchema = z.object({
  theme_mode: z.enum(['light', 'dark']),
  primary_set: z.enum(['emerald', 'bhouse', 'ocean', 'amber', 'custom']),
  primary_hex: hexColor,
  secondary_hex: hexColor,
  text_primary_hex: hexColor.nullish(),
  text_secondary_hex: hexColor.nullish(),
  button_text_hex: hexColor.nullish(),
  font_size_px: z.number().int().min(12).max(28),
  radius_card: z.string().regex(/^\d{1,2}px$/),
  radius_elem: z.string().regex(/^\d{1,2}px$/),
  depth_lift: z.number().int().min(0).max(12),
  shadow_mode: z.enum(['soft', 'gentle', 'none']),
});

export const themeCssVariableNames = [
  ...['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'].map((shade) => `--brand-${shade}`),
  '--accent', '--on-accent', '--cut-accent', '--cut-soft', '--cut-border', '--brown-shadow-soft', '--brown-shadow-faint',
  '--base-font-size', '--radius-card', '--radius-elem', '--depth-lift', '--text-primary', '--text-secondary', '--text-muted',
  '--accent-hover', '--accent-soft', '--border-soft', '--rim-light', '--shadow-card', '--shadow-elem',
];

const themeCacheKey = (shopCode: string) => `dailywell-active-theme:${encodeURIComponent(shopCode)}`;
const themeCacheSchema = z.object({
  version: z.literal(1),
  shopCode: z.string().min(1),
  mode: z.enum(['light', 'dark']),
  variables: z.record(z.string(), z.string()),
});
const safeThemeValue = /^[#a-zA-Z0-9 ,().%\-]+$/;

export function themeFromApi(value: unknown): ThemeSettings | null {
  const parsed = apiThemeSchema.safeParse(value);
  if (!parsed.success) return null;
  const theme = parsed.data;
  return {
    mode: theme.theme_mode, primarySet: theme.primary_set, primaryHex: theme.primary_hex,
    secondaryHex: theme.secondary_hex, textPrimary: theme.text_primary_hex ?? '',
    textSecondary: theme.text_secondary_hex ?? '', buttonText: theme.button_text_hex ?? '#00280E',
    fontSize: theme.font_size_px, radius: Number.parseFloat(theme.radius_card),
    elementRadius: Number.parseFloat(theme.radius_elem), depth: theme.depth_lift, shadow: theme.shadow_mode,
  };
}

export function clearTheme(root: HTMLElement) {
  themeCssVariableNames.forEach((name) => root.style.removeProperty(name));
  delete root.dataset.theme;
  delete root.dataset.themeShopCode;
}

export function buildCustomBrandScale(base: string) {
  const channels = [1, 3, 5].map((index) => parseInt(base.slice(index, index + 2), 16));
  const mix = (target: number, weight: number) => `#${channels.map((channel) => Math.round(channel * (1 - weight) + target * weight).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  return [mix(255, 0.88), mix(255, 0.74), mix(255, 0.56), mix(255, 0.30), base.toUpperCase(), mix(0, 0.14), mix(0, 0.28), mix(0, 0.42), mix(0, 0.56), mix(0, 0.70), mix(0, 0.82)];
}

export function buildThemeVariables(theme: ThemeSettings): Record<string, string> {
  const { mode, primarySet, primaryHex, secondaryHex, textPrimary, textSecondary, buttonText, fontSize, radius, elementRadius, depth, shadow } = theme;
  const scale = primarySet === 'custom' ? buildCustomBrandScale(primaryHex) : primaryPresets[primarySet].scale;
  const variables: Record<string, string> = {};
  const set = (name: string, value: string) => { variables[name] = value; };
  ['--brand-50', '--brand-100', '--brand-200', '--brand-300', '--brand-400', '--brand-500', '--brand-600', '--brand-700', '--brand-800', '--brand-900', '--brand-950']
    .forEach((name, index) => set(name, scale[index]));
  const clean = secondaryHex.replace('#', '');
  const red = parseInt(clean.slice(0, 2), 16);
  const green = parseInt(clean.slice(2, 4), 16);
  const blue = parseInt(clean.slice(4, 6), 16);
  set('--accent', primaryHex);
  set('--on-accent', buttonText);
  set('--brand-400', primaryHex);
  set('--cut-accent', secondaryHex);
  set('--cut-soft', `rgba(${red}, ${green}, ${blue}, 0.24)`);
  set('--cut-border', `rgba(${red}, ${green}, ${blue}, 0.55)`);
  set('--brown-shadow-soft', `rgba(${red}, ${green}, ${blue}, 0.26)`);
  set('--brown-shadow-faint', `rgba(${red}, ${green}, ${blue}, 0.14)`);
  set('--base-font-size', `${fontSize}px`);
  set('--radius-card', `${radius}px`);
  set('--radius-elem', `${elementRadius}px`);
  set('--depth-lift', `${depth}px`);

  if (mode === 'dark') {
    set('--text-primary', textPrimary || scale[0]);
    set('--text-secondary', textSecondary || scale[2]);
    set('--text-muted', scale[3]);
    set('--accent-hover', scale[3]);
    set('--accent-soft', `color-mix(in srgb, ${primaryHex} 16%, transparent)`);
    set('--border-soft', `color-mix(in srgb, ${scale[2]} 18%, transparent)`);
    set('--rim-light', `inset 0 1px 0 color-mix(in srgb, ${scale[0]} 12%, transparent)`);
  } else {
    set('--text-primary', textPrimary || scale[10]);
    set('--text-secondary', textSecondary || scale[8]);
    set('--text-muted', `color-mix(in srgb, ${scale[9]} 68%, #6B7280)`);
    set('--accent-hover', scale[5]);
    set('--accent-soft', `color-mix(in srgb, ${scale[0]} 68%, #FFFFFF)`);
    set('--border-soft', scale[1]);
    set('--rim-light', 'inset 0 1px 0 0 rgba(255, 255, 255, 0.72)');
  }

  if (shadow === 'none') {
    set('--shadow-card', 'none');
    set('--shadow-elem', 'none');
  } else if (shadow === 'gentle') {
    set('--shadow-card', `0 8px 20px -8px rgba(${red}, ${green}, ${blue}, 0.14), 0 2px 6px -2px rgba(${red}, ${green}, ${blue}, 0.14)`);
    set('--shadow-elem', `0 3px 10px -3px rgba(${red}, ${green}, ${blue}, 0.14)`);
  } else if (mode === 'dark') {
    set('--shadow-card', '0 18px 38px -12px rgba(0, 0, 0, 0.82), 0 6px 16px -6px rgba(16, 138, 70, 0.22)');
    set('--shadow-elem', '0 8px 22px -6px rgba(0, 0, 0, 0.72)');
  } else {
    set('--shadow-card', `0 14px 32px -12px rgba(${red}, ${green}, ${blue}, 0.26), 0 4px 12px -4px rgba(${red}, ${green}, ${blue}, 0.14)`);
    set('--shadow-elem', `0 6px 16px -6px rgba(${red}, ${green}, ${blue}, 0.26)`);
  }
  return variables;
}

export function applyTheme(root: HTMLElement, theme: ThemeSettings) {
  const variables = buildThemeVariables(theme);
  root.dataset.theme = theme.mode;
  Object.entries(variables).forEach(([name, value]) => root.style.setProperty(name, value));
  return variables;
}

export function cacheTheme(shopCode: string, theme: ThemeSettings) {
  if (typeof window === 'undefined' || !shopCode) return;
  const cache = {
    version: 1,
    shopCode,
    mode: theme.mode,
    variables: buildThemeVariables(theme),
  };
  try {
    sessionStorage.setItem(themeCacheKey(shopCode), JSON.stringify(cache));
  } catch (error) {
    console.warn('Unable to cache active theme', error);
  }
}

export function applyCachedTheme(root: HTMLElement, shopCode: string) {
  if (!shopCode || typeof window === 'undefined') return false;
  try {
    const stored = sessionStorage.getItem(themeCacheKey(shopCode));
    if (!stored) return false;
    const parsed: unknown = JSON.parse(stored);
    const result = themeCacheSchema.safeParse(parsed);
    if (!result.success || result.data.shopCode !== shopCode) return false;
    const variables = result.data.variables;
    if (!themeCssVariableNames.every((name) => safeThemeValue.test(variables[name] || ''))) return false;
    root.dataset.theme = result.data.mode;
    root.dataset.themeShopCode = shopCode;
    themeCssVariableNames.forEach((name) => root.style.setProperty(name, variables[name]));
    return true;
  } catch (error) {
    console.warn('Unable to restore cached theme', error);
    return false;
  }
}