// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { applyCachedTheme, applyTheme, buildCustomBrandScale, cacheTheme, clearTheme, themeFromApi } from './theme';

const apiTheme = {
  theme_mode: 'dark', primary_set: 'custom', primary_hex: '#3366CC', secondary_hex: '#00FF00',
  text_primary_hex: null, text_secondary_hex: null, button_text_hex: '#FFFFFF', font_size_px: 16,
  radius_card: '14px', radius_elem: '10px', depth_lift: 4, shadow_mode: 'soft',
};

function createRoot() {
  const properties = new Map<string, string>([['--unrelated', 'preserved']]);
  const root = {
    dataset: {} as Record<string, string>,
    style: {
      setProperty: (name: string, value: string) => properties.set(name, value),
      removeProperty: (name: string) => properties.delete(name),
    },
  };
  return { root: root as unknown as HTMLElement, properties };
}

describe('shop themes', () => {
  it('creates the prototype color scale from a custom primary', () => {
    const scale = buildCustomBrandScale('#3366CC');
    expect(scale).toHaveLength(11);
    expect([scale[0], scale[4], scale[10]]).toEqual(['#E7EDF9', '#3366CC', '#091225']);
  });

  it('uses the active theme and falls back to readable dark text for null seed values', () => {
    const theme = themeFromApi(apiTheme);
    expect(theme).not.toBeNull();
    const { root, properties } = createRoot();
    applyTheme(root, theme!);
    expect(root.dataset.theme).toBe('dark');
    expect(properties.get('--accent')).toBe('#3366CC');
    expect(properties.get('--on-accent')).toBe('#FFFFFF');
    expect(properties.get('--text-primary')).toBe('#E7EDF9');
    expect(properties.get('--cut-soft')).toBe('rgba(0, 255, 0, 0.24)');
  });

  it('restores a cached theme only for the matching shop', () => {
    const theme = themeFromApi(apiTheme)!;
    const root = document.createElement('html');
    cacheTheme('SHOP', theme);

    expect(applyCachedTheme(root, 'SHOP')).toBe(true);
    expect(root.dataset.theme).toBe('dark');
    expect(root.style.getPropertyValue('--accent')).toBe('#3366CC');
    expect(applyCachedTheme(root, 'OTHER-SHOP')).toBe(false);
    sessionStorage.clear();
  });

  it('rejects invalid theme values without applying them', () => {
    expect(themeFromApi({ ...apiTheme, primary_hex: 'invalid' })).toBeNull();
    expect(themeFromApi({ ...apiTheme, primary_set: 'unknown' })).toBeNull();
    expect(themeFromApi(null)).toBeNull();
  });

  it('removes only theme properties when the session changes', () => {
    const theme = themeFromApi(apiTheme)!;
    const { root, properties } = createRoot();
    applyTheme(root, theme);
    clearTheme(root);
    expect(root.dataset.theme).toBeUndefined();
    expect([...properties.entries()]).toEqual([['--unrelated', 'preserved']]);
  });
});