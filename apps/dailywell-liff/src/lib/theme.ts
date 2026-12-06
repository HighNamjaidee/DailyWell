import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i);
const themeSchema = z.object({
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

const shades = {
  emerald: ['#E4FFEA', '#AFEEBE', '#005527', '#00280E'],
  bhouse: ['#FFFAF6', '#F2C8C4', '#664D49', '#3D2E2B'],
  ocean: ['#ECFEFF', '#A5F3FC', '#155E75', '#083344'],
  amber: ['#FFFBEB', '#FDE68A', '#92400E', '#451A03'],
};

const properties = [
  '--brand-50', '--brand-400', '--brand-950', '--accent', '--cut-accent', '--on-accent',
  '--bg-app', '--bg-surface', '--text-primary', '--text-secondary', '--base-font-size',
  '--radius-card', '--radius-elem', '--depth-lift', '--shadow-card', '--shadow-elem',
];

export function clearStorefrontTheme(root: HTMLElement) {
  properties.forEach((name) => root.style.removeProperty(name));
  delete root.dataset.theme;
}

export function applyStorefrontTheme(root: HTMLElement, value: unknown): boolean {
  const parsed = themeSchema.safeParse(value);
  if (!parsed.success) return false;
  const theme = parsed.data;
  const mix = (target: number, weight: number) => {
    const channels = [1, 3, 5].map((index) => parseInt(theme.primary_hex.slice(index, index + 2), 16));
    return `#${channels.map((channel) => Math.round(channel * (1 - weight) + target * weight).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  };
  const scale = theme.primary_set === 'custom'
    ? [mix(255, 0.88), mix(255, 0.56), mix(0, 0.56), mix(0, 0.82)]
    : shades[theme.primary_set];
  const dark = theme.theme_mode === 'dark';
  root.dataset.theme = theme.theme_mode;
  root.style.setProperty('--brand-50', scale[0]);
  root.style.setProperty('--brand-400', theme.primary_hex);
  root.style.setProperty('--brand-950', scale[3]);
  root.style.setProperty('--accent', theme.primary_hex);
  root.style.setProperty('--cut-accent', theme.secondary_hex);
  root.style.setProperty('--on-accent', theme.button_text_hex ?? '#00280E');
  root.style.setProperty('--bg-app', dark ? `color-mix(in srgb, ${theme.primary_hex} 5%, black)` : `color-mix(in srgb, ${scale[0]} 12%, white)`);
  root.style.setProperty('--bg-surface', dark ? `color-mix(in srgb, ${theme.primary_hex} 9%, black)` : '#FFFFFF');
  root.style.setProperty('--text-primary', theme.text_primary_hex ?? (dark ? scale[0] : scale[3]));
  root.style.setProperty('--text-secondary', theme.text_secondary_hex ?? (dark ? scale[1] : scale[2]));
  root.style.setProperty('--base-font-size', `${theme.font_size_px}px`);
  root.style.setProperty('--radius-card', theme.radius_card);
  root.style.setProperty('--radius-elem', theme.radius_elem);
  root.style.setProperty('--depth-lift', `${theme.depth_lift}px`);
  root.style.setProperty('--shadow-card', theme.shadow_mode === 'none' ? 'none' : dark
    ? '0 18px 38px -12px rgba(0, 0, 0, 0.82)'
    : `0 8px ${theme.shadow_mode === 'gentle' ? 16 : 24}px color-mix(in srgb, ${theme.secondary_hex} 20%, transparent)`);
  root.style.setProperty('--shadow-elem', theme.shadow_mode === 'none' ? 'none' : `0 ${theme.shadow_mode === 'gentle' ? 2 : 4}px 0 color-mix(in srgb, ${theme.secondary_hex} 70%, #6b4f43)`);
  return true;
}