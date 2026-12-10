'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Moon, RotateCcw, Save, Sun } from 'lucide-react';
import { apiRequest, getSession } from '@/lib/api';
import { applyTheme, buildCustomBrandScale, cacheTheme, primaryPresets, themeFromApi } from '@/lib/theme';
import { useRouter } from 'next/navigation';

const secondaryPresets = [
  { name: 'Default', hex: '#DFB7A5' },
  { name: 'Latte', hex: '#E7C5B5' },
  { name: 'Caramel', hex: '#D4A38C' },
  { name: 'Cocoa', hex: '#C28B72' },
];

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function ThemeSettingsPageRoute() {
  return <ThemeSettingsPage />;
}

export function ThemeSettingsPage({ forceSystemTheme = false }: { forceSystemTheme?: boolean } = {}) {
  const router = useRouter();
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [fontSize, setFontSize] = useState(16);
  const [radius, setRadius] = useState(14);
  const [elementRadius, setElementRadius] = useState(10);
  const [primarySet, setPrimarySet] = useState<keyof typeof primaryPresets | 'custom'>('emerald');
  const [primaryHex, setPrimaryHex] = useState('#50C878');
  const [secondaryHex, setSecondaryHex] = useState('#DFB7A5');
  const [textPrimary, setTextPrimary] = useState('#00280E');
  const [textSecondary, setTextSecondary] = useState('#005527');
  const [buttonText, setButtonText] = useState('#00280E');
  const [shadow, setShadow] = useState<'soft' | 'gentle' | 'none'>('soft');
  const [depth, setDepth] = useState(4);
  const [message, setMessage] = useState('');
  const [themeLoaded, setThemeLoaded] = useState(false);
  const role = useSyncExternalStore(subscribeToSession, () => getSession()?.user.role, () => undefined);
  const [themePermissions, setThemePermissions] = useState<{ edit: boolean } | null>(null);
  const isSystemTheme = forceSystemTheme;
  useEffect(() => {
    if (!getSession()) {
      router.replace('/login');
      return;
    }
    if (role === undefined) return;
    if (role === 'CASHIER' || (isSystemTheme && role !== 'SUPER_ADMIN')) {
      router.replace('/backoffice');
    }
  }, [isSystemTheme, role, router]);
  useEffect(() => {
    if (!getSession() || !role || role === 'CASHIER' || (isSystemTheme && role !== 'SUPER_ADMIN')) return;
    apiRequest<Record<string, { view: boolean; create: boolean; edit: boolean; delete: string }>>('/auth/permissions')
      .then((matrix) => setThemePermissions(matrix.themes ?? null))
      .catch(() => setThemePermissions(null));
  }, [isSystemTheme, role]);
  const canEdit = isSystemTheme || role === 'OWNER' || themePermissions?.edit === true;

  useEffect(() => {
    if (!role || role === 'CASHIER' || (isSystemTheme && role !== 'SUPER_ADMIN')) return;
    let cancelled = false;
    apiRequest<Record<string, unknown>>(isSystemTheme ? '/themes/system-default' : '/themes/active')
      .then((theme) => {
        if (cancelled) return;
        if (!theme) throw new Error('ไม่พบธีมที่ตั้งค่าไว้');
        if (typeof theme.theme_mode === 'string') setMode(theme.theme_mode as 'light' | 'dark');
        if (typeof theme.font_size_px === 'number') setFontSize(theme.font_size_px);
        if (typeof theme.primary_set === 'string' && (theme.primary_set === 'custom' || theme.primary_set in primaryPresets)) setPrimarySet(theme.primary_set as keyof typeof primaryPresets | 'custom');
        if (typeof theme.primary_hex === 'string') setPrimaryHex(theme.primary_hex);
        if (typeof theme.secondary_hex === 'string') setSecondaryHex(theme.secondary_hex);
        if (typeof theme.text_primary_hex === 'string') setTextPrimary(theme.text_primary_hex);
        if (typeof theme.text_secondary_hex === 'string') setTextSecondary(theme.text_secondary_hex);
        if (typeof theme.button_text_hex === 'string') setButtonText(theme.button_text_hex);
        if (typeof theme.radius_card === 'string') setRadius(Number(theme.radius_card.replace('px', '')) || 14);
        if (typeof theme.radius_elem === 'string') setElementRadius(Number(theme.radius_elem.replace('px', '')) || 10);
        if (typeof theme.depth_lift === 'number') setDepth(theme.depth_lift);
        if (theme.shadow_mode === 'soft' || theme.shadow_mode === 'gentle' || theme.shadow_mode === 'none') setShadow(theme.shadow_mode);
        setThemeLoaded(true);
      })
      .catch((error: unknown) => {
        if (!cancelled) setMessage(error instanceof Error ? error.message : 'โหลดธีมไม่สำเร็จ');
      });
    return () => { cancelled = true; };
  }, [isSystemTheme, role]);

  useEffect(() => {
    if (!themeLoaded || !role || role === 'CASHIER' || (isSystemTheme && role !== 'SUPER_ADMIN')) return;
    applyTheme(document.documentElement, { mode, primarySet, primaryHex, secondaryHex, fontSize, textPrimary, textSecondary, buttonText, radius, elementRadius, depth, shadow });
  }, [isSystemTheme, role, themeLoaded, mode, primarySet, primaryHex, secondaryHex, fontSize, textPrimary, textSecondary, buttonText, radius, elementRadius, depth, shadow]);

  async function saveTheme() {
    if (!canEdit) {
      setMessage('ตั้งค่าธีมเว็บได้เฉพาะ OWNER ของร้านเท่านั้น');
      return;
    }
    const shopCode = getSession()?.user.shopCode;
    const settings = { mode, primarySet, primaryHex, secondaryHex, textPrimary, textSecondary, buttonText, fontSize, radius, elementRadius, depth, shadow };
    try {
      await apiRequest(isSystemTheme ? '/themes/system-default' : '/themes/active', {
        method: 'PUT',
        body: JSON.stringify({
          preset_name: 'Custom Theme',
          theme_mode: mode,
          primary_set: primarySet,
          primary_hex: primaryHex,
          secondary_hex: secondaryHex,
          font_size_px: fontSize,
          text_primary_hex: textPrimary,
          text_secondary_hex: textSecondary,
          button_text_hex: buttonText,
          radius_card: `${radius}px`,
          radius_elem: `${elementRadius}px`,
          shadow_mode: shadow,
          depth_lift: depth,
        }),
      });
      if (!isSystemTheme && shopCode) cacheTheme(shopCode, settings);
      setMessage(isSystemTheme ? 'บันทึกธีมตั้งต้นของระบบสำเร็จ' : 'บันทึกการตั้งค่าธีมสำเร็จ');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ');
    }
  }

  async function resetTheme() {
    if (!canEdit) return;
    const shopCode = getSession()?.user.shopCode;
    try {
      const theme = await apiRequest<{
        theme_mode: 'light' | 'dark'; font_size_px: number; primary_set: keyof typeof primaryPresets | 'custom';
        primary_hex: string; secondary_hex: string; text_primary_hex: string; text_secondary_hex: string;
        button_text_hex: string; radius_card: string; radius_elem: string; shadow_mode: 'soft' | 'gentle' | 'none'; depth_lift: number;
      }>(isSystemTheme ? '/themes/system-default' : '/themes/reset-default', isSystemTheme ? {} : { method: 'POST', body: '{}' });
      setMode(theme.theme_mode);
      setFontSize(theme.font_size_px);
      setPrimarySet(theme.primary_set);
      setPrimaryHex(theme.primary_hex);
      setSecondaryHex(theme.secondary_hex);
      setTextPrimary(theme.text_primary_hex);
      setTextSecondary(theme.text_secondary_hex);
      setButtonText(theme.button_text_hex);
      setRadius(Number.parseFloat(theme.radius_card));
      setElementRadius(Number.parseFloat(theme.radius_elem));
      setShadow(theme.shadow_mode);
      setDepth(theme.depth_lift);
      setThemeLoaded(true);
      const restoredTheme = themeFromApi(theme);
      if (!isSystemTheme && shopCode && restoredTheme) cacheTheme(shopCode, restoredTheme);
      setMessage('รีเซ็ตค่าธีมสำเร็จ');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'รีเซ็ตไม่สำเร็จ');
    }
  }

  if (role === undefined || role === 'CASHIER' || (isSystemTheme && role !== 'SUPER_ADMIN')) return null;

  return (
    <main className="min-h-screen px-5 py-6 md:px-10 md:py-10" data-theme={mode}>
      <header className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-[var(--text-secondary)]">{isSystemTheme ? 'SUPER ADMIN' : 'OWNER ONLY'}</p>
          <h1 className="mt-1 text-2xl font-semibold">{isSystemTheme ? 'System Default Theme' : 'Theme Settings'}</h1>
        </div>
        <button className="dw-card grid h-12 w-12 place-items-center" onClick={() => {
          const scale = primarySet === 'custom' ? buildCustomBrandScale(primaryHex) : primaryPresets[primarySet].scale;
          setMode((current) => {
            const next = current === 'light' ? 'dark' : 'light';
            if (next === 'dark') {
              setTextPrimary(scale[0]);
              setTextSecondary(scale[2]);
            } else {
              setTextPrimary(scale[10]);
              setTextSecondary(scale[8]);
            }
            return next;
          });
        }} aria-label="สลับโหมด">
          {mode === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
        </button>
      </header>

      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,.65fr)]">
        <section className="dw-card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">ปรับแต่งชุดสีและรูปแบบ</h2><button className="dw-card h-10 px-3 text-sm font-semibold flex items-center gap-2" onClick={resetTheme} disabled={!canEdit}><RotateCcw className="h-4 w-4" />รีเซ็ต</button></div>

          <div className="mt-5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">Primary Color Scale</span>
              <label className="flex shrink-0 items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>{primaryHex.toUpperCase()}</span>
                <input aria-label="เลือกสีฐาน Primary" title="กำหนดสี Primary เอง" className="h-10 w-10 cursor-pointer" type="color" value={primaryHex} onChange={(event) => { setPrimarySet('custom'); setPrimaryHex(event.target.value.toUpperCase()); }} />
              </label>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {(Object.keys(primaryPresets) as Array<keyof typeof primaryPresets>).map((key) => (
                <button key={key} type="button" className={`dw-card p-3 text-left ${primarySet === key ? 'ring-2 ring-[var(--accent)]' : ''}`} onClick={() => { setPrimarySet(key); setPrimaryHex(primaryPresets[key].accent); }}>
                  <span className="mb-2 grid grid-cols-5 gap-1">{primaryPresets[key].scale.slice(2, 7).map((hex) => <span key={hex} className="h-5 rounded" style={{ background: hex }} />)}</span>
                  <strong className="block text-sm">{primaryPresets[key].name}</strong>
                  <span className="text-xs text-[var(--text-secondary)]">{primaryPresets[key].accent}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">Secondary Color</span>
              <label className="flex shrink-0 items-center gap-2 text-xs text-[var(--text-secondary)]">
                <span>{secondaryHex.toUpperCase()}</span>
                <input aria-label="เลือกสี Secondary" title="กำหนดสี Secondary เอง" className="h-10 w-10 cursor-pointer" type="color" value={secondaryHex} onChange={(event) => setSecondaryHex(event.target.value.toUpperCase())} />
              </label>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {secondaryPresets.map((item) => (
                <button key={item.hex} type="button" className={`dw-card p-3 text-left ${secondaryHex === item.hex ? 'ring-2 ring-[var(--accent)]' : ''}`} onClick={() => setSecondaryHex(item.hex)}>
                  <span className="mb-2 block h-7 rounded" style={{ background: item.hex }} />
                  <strong className="block text-sm">{item.name}</strong>
                  <span className="text-xs text-[var(--text-secondary)]">{item.hex}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <label className="dw-card p-4"><span className="flex justify-between text-sm"><b>ขนาดตัวอักษร</b><b>{fontSize}px</b></span><input className="mt-3 w-full" type="range" min="14" max="20" value={fontSize} onChange={(event) => setFontSize(Number(event.target.value))} /></label>
            <label className="dw-card p-4"><span className="flex justify-between text-sm"><b>ความโค้งมนการ์ด</b><b>{radius}px</b></span><input className="mt-3 w-full" type="range" min="8" max="16" value={radius} onChange={(event) => setRadius(Number(event.target.value))} /></label>
            <label className="dw-card p-4"><span className="flex justify-between text-sm"><b>ความโค้งมนองค์ประกอบ</b><b>{elementRadius}px</b></span><input className="mt-3 w-full" type="range" min="6" max="12" value={elementRadius} onChange={(event) => setElementRadius(Number(event.target.value))} /></label>
            <label className="dw-card p-4"><span className="mb-2 block text-sm font-semibold">โหมดแสงเงา</span><select className="dw-card h-11 w-full px-3" value={shadow} onChange={(event) => setShadow(event.target.value as 'soft' | 'gentle' | 'none')}><option value="soft">Soft</option><option value="gentle">Gentle</option><option value="none">None</option></select></label>
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <label className="dw-card p-4"><span className="mb-2 block text-sm font-semibold">สีตัวอักษรหลัก</span><input className="h-11 w-full" type="color" value={textPrimary} onChange={(event) => setTextPrimary(event.target.value)} /></label>
            <label className="dw-card p-4"><span className="mb-2 block text-sm font-semibold">สีตัวอักษรรอง</span><input className="h-11 w-full" type="color" value={textSecondary} onChange={(event) => setTextSecondary(event.target.value)} /></label>
            <label className="dw-card p-4"><span className="mb-2 block text-sm font-semibold">สีตัวอักษรปุ่ม</span><input className="h-11 w-full" type="color" value={buttonText} onChange={(event) => setButtonText(event.target.value)} /></label>
            <label className="dw-card p-4"><span className="mb-2 flex justify-between text-sm"><b>Depth Lift</b><b>{depth}px</b></span><input className="mt-3 w-full" type="range" min="0" max="8" value={depth} onChange={(event) => setDepth(Number(event.target.value))} /></label>
          </div>

          {!canEdit && <p className="mt-4 text-sm font-semibold text-red-700">ตั้งค่าธีมเว็บได้เฉพาะ OWNER ของร้านเท่านั้น</p>}
          {message && <p className="mt-4 text-sm font-semibold" role="status">{message}</p>}
          <button className="dw-primary mt-5 h-12 w-full font-semibold flex items-center justify-center gap-2" onClick={saveTheme} disabled={!canEdit || !themeLoaded}><Save className="h-5 w-5" />{isSystemTheme ? 'บันทึกธีมตั้งต้นของระบบ' : 'บันทึกการตั้งค่าธีม'}</button>
        </section>

        <section className="dw-card p-5 sm:p-6">
          <p className="text-xs font-semibold text-[var(--text-secondary)]">LIVE PREVIEW · BR-02</p>
          <div className="mt-4 space-y-4">
            <article className="dw-card dw-stacked p-5 border-l-4" style={{ borderLeftColor: secondaryHex }}>
              <p className="text-sm text-[var(--text-secondary)]">ยอดขายวันนี้ เทียบเป้า ฿11,007.00</p>
              <strong className="mt-2 block text-3xl">฿8,920.00</strong>
              <div className="mt-4 h-2 rounded-full bg-[var(--bg-subtle)]"><div className="h-full w-[81%] rounded-full" style={{ background: primaryHex }} /></div>
              <p className="mt-2 text-xs text-[var(--text-secondary)]">ความคืบหน้า 81.0% · GP เป้าหมาย 49.47%</p>
            </article>
            <article className="dw-card p-4"><p className="text-sm text-[var(--text-secondary)]">ป้ายบริบทสาขา</p><strong className="mt-2 block">BR-02 · มหาวิทยาลัยเกษตรศาสตร์</strong></article>
            <button className="dw-primary h-12 w-full font-semibold">ตรวจสอบรายการสั่งซื้อ</button>
            <div className="space-y-3 border-t border-[var(--border-soft)] pt-4">
              <h3 className="text-sm font-semibold">ข้อมูลสินค้า</h3>
              <label className="block text-sm font-semibold">ชื่อสินค้า
                <input className="mt-1 h-11 w-full rounded-[var(--radius-elem)] border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 font-normal text-[var(--text-primary)] outline-[var(--accent)]" defaultValue="กาแฟเย็น" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-semibold">ราคา (บาท)
                  <input className="mt-1 h-11 w-full rounded-[var(--radius-elem)] border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 font-normal text-[var(--text-primary)] outline-[var(--accent)]" type="number" min="0" defaultValue="65" />
                </label>
                <label className="block text-sm font-semibold">หมวดหมู่
                  <select className="mt-1 h-11 w-full rounded-[var(--radius-elem)] border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 font-normal text-[var(--text-primary)] outline-[var(--accent)]" defaultValue="drink">
                    <option value="drink">เครื่องดื่ม</option>
                    <option value="food">อาหาร</option>
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm"><input className="h-4 w-4 accent-[var(--accent)]" type="checkbox" defaultChecked />พร้อมจำหน่าย</label>
              <button type="button" className="dw-primary h-11 w-full font-semibold">บันทึกสินค้า</button>
            </div>
          </div>
        </section>
      </div>

      <style jsx>{`
        main { --base-font-size: ${fontSize}px; --radius-card: ${radius}px; }
      `}</style>
    </main>
  );
}
