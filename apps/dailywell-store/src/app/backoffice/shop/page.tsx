'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ImageIcon, Save, Store } from 'lucide-react';
import { apiRequest, getSession } from '@/lib/api';

type ShopProfile = {
  shop_code: string;
  shop_name: string;
  brand_name: string;
  shop_description: string | null;
  shop_icon_url: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  website_url: string | null;
};
type EditableField = Exclude<keyof ShopProfile, 'shop_code'>;

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

export default function ShopSettingsPage() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const [profile, setProfile] = useState<ShopProfile | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [failedIcon, setFailedIcon] = useState('');

  useEffect(() => {
    const current = getSession();
    if (!current) { router.replace('/login'); return; }
    if (!['OWNER', 'SUPER_ADMIN'].includes(current.user.role)) { router.replace('/backoffice'); return; }
    let active = true;
    apiRequest<ShopProfile>('/tenants/current/profile')
      .then((result) => { if (active && result.shop_code === current.user.shopCode) { setProfile(result); setError(''); setMessage(''); } })
      .catch(() => { if (active) setError('ไม่สามารถโหลดข้อมูลร้านได้'); });
    return () => { active = false; };
  }, [router, session?.user.shopCode, session?.user.userCode, session?.user.role]);

  function change(field: EditableField, value: string) {
    setProfile((current) => current ? { ...current, [field]: value } : current);
    if (field === 'shop_icon_url') setFailedIcon('');
    setMessage('');
    setError('');
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = getSession();
    if (!profile || !current || current.user.shopCode !== profile.shop_code || !['OWNER', 'SUPER_ADMIN'].includes(current.user.role)) {
      setError('บัญชีหรือร้านเปลี่ยนแล้ว กรุณาโหลดข้อมูลใหม่');
      return;
    }
    for (const [label, value] of [['URL ไอคอนร้าน', profile.shop_icon_url], ['เว็บไซต์', profile.website_url]] as const) {
      if (value?.trim() && !isHttpUrl(value.trim())) { setError(`${label} ต้องเป็น URL แบบ HTTP หรือ HTTPS`); return; }
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const { shop_code, ...details } = profile;
      const updated = await apiRequest<ShopProfile>('/tenants/current/profile', { method: 'PATCH', body: JSON.stringify(details) });
      const latest = getSession();
      if (!latest || latest.user.userCode !== current.user.userCode || latest.user.shopCode !== shop_code) return;
      if (updated.shop_code !== shop_code) throw new Error('ข้อมูลร้านที่ได้รับไม่ถูกต้อง');
      setProfile(updated);
      setMessage('บันทึกข้อมูลร้านแล้ว');
      window.dispatchEvent(new Event('dailywell-shop-profile-change'));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'บันทึกข้อมูลร้านไม่สำเร็จ');
    } finally { setSaving(false); }
  }

  const currentProfile = profile?.shop_code === session?.user.shopCode ? profile : null;
  const icon = currentProfile?.shop_icon_url?.trim() || '';
  const showIcon = icon && isHttpUrl(icon) && icon !== failedIcon;
  const inputClass = 'mt-1.5 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm outline-none focus:border-[var(--accent)]';

  return <main className="mx-auto min-h-screen max-w-5xl px-5 py-6 md:px-10 md:py-10">
    <header><p className="text-sm font-semibold text-[var(--text-secondary)]">จัดการร้าน</p><h1 className="mt-1 text-2xl font-semibold">ตั้งค่าร้าน</h1></header>
    {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="mt-4 rounded-lg bg-[var(--bg-subtle)] p-3 text-sm">{message}</p>}
    {!currentProfile ? !error && <p className="mt-6 text-sm text-[var(--text-secondary)]">กำลังโหลดข้อมูลร้าน...</p> : <form onSubmit={save} className="mt-6 space-y-6">
      <section className="dw-card p-5 sm:p-6"><div className="flex items-center gap-2"><Store className="h-5 w-5 text-[var(--accent)]" /><h2 className="text-base font-semibold">ข้อมูลร้าน</h2></div><p className="mt-1 text-xs text-[var(--text-secondary)]">รหัสร้าน {currentProfile.shop_code}</p><div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold">ชื่อร้าน<input required maxLength={180} value={currentProfile.shop_name} onChange={(event) => change('shop_name', event.target.value)} className={inputClass} /></label>
        <label className="text-sm font-semibold">ชื่อแบรนด์<input required maxLength={180} value={currentProfile.brand_name} onChange={(event) => change('brand_name', event.target.value)} className={inputClass} /></label>
        <label className="text-sm font-semibold sm:col-span-2">รายละเอียดร้าน<textarea maxLength={2000} rows={4} value={currentProfile.shop_description || ''} onChange={(event) => change('shop_description', event.target.value)} className="mt-1.5 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]" /></label>
      </div></section>
      <section className="dw-card p-5 sm:p-6"><div className="flex items-center gap-2"><ImageIcon className="h-5 w-5 text-[var(--accent)]" /><h2 className="text-base font-semibold">ไอคอนร้าน</h2></div><div className="mt-5 flex flex-wrap items-start gap-4"><div className="relative grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-[var(--bg-subtle)]">{showIcon ? <Image src={icon} alt="ตัวอย่างไอคอนร้าน" fill sizes="80px" unoptimized className="object-contain" onError={() => setFailedIcon(icon)} /> : <Store className="h-8 w-8 text-[var(--text-muted)]" />}</div><label className="min-w-0 flex-1 text-sm font-semibold">URL ไอคอนร้าน<input type="url" maxLength={2048} placeholder="https://example.com/logo.png" value={currentProfile.shop_icon_url || ''} onChange={(event) => change('shop_icon_url', event.target.value)} className={inputClass} />{icon === failedIcon && icon && <span className="mt-1 block text-xs text-red-700">ไม่สามารถโหลดรูปจาก URL นี้ได้</span>}</label></div></section>
      <section className="dw-card p-5 sm:p-6"><h2 className="text-base font-semibold">ช่องทางติดต่อ</h2><div className="mt-4 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">โทรศัพท์<input type="tel" maxLength={40} value={currentProfile.contact_phone || ''} onChange={(event) => change('contact_phone', event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold">อีเมล<input type="email" maxLength={180} value={currentProfile.contact_email || ''} onChange={(event) => change('contact_email', event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold sm:col-span-2">เว็บไซต์<input type="url" maxLength={2048} placeholder="https://example.com" value={currentProfile.website_url || ''} onChange={(event) => change('website_url', event.target.value)} className={inputClass} /></label></div></section>
      <div className="flex justify-end"><button type="submit" disabled={saving} className="dw-primary flex min-h-11 items-center gap-2 px-5 text-sm font-semibold disabled:opacity-60"><Save className="h-4 w-4" />{saving ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}</button></div>
    </form>}
  </main>;
}