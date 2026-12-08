'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Gift, Save, Sparkles } from 'lucide-react';
import { apiRequest, getSession } from '@/lib/api';

type MenuItem = { menu_code: string; menu_name: string; pos_price_thb: number; category: string; image_url?: string };
type Promo = {
  promo_pkg_id?: number;
  promo_code: string;
  promo_name: string;
  promo_type: 'BUNDLE_DISCOUNT' | 'BUY_X_GET_Y_FREE';
  discount_type: 'FIXED_AMOUNT' | 'PERCENT' | 'SET_PRICE' | 'FREE_ITEM';
  discount_value: number;
  buy_qty: number;
  free_qty: number;
  is_active: boolean;
  branch_scope: string;
  items?: Array<{ menu_code: string; role_in_promo: string; required_qty: number }>;
};

export default function PromoSettingsPage() {
  const router = useRouter();
  const [promos, setPromos] = useState<Promo[]>([]);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [branchCode, setBranchCode] = useState('');
  const [recommended, setRecommended] = useState<string[]>([]);
  const [form, setForm] = useState<Promo>({
    promo_code: '', promo_name: '', promo_type: 'BUNDLE_DISCOUNT',
    discount_type: 'FIXED_AMOUNT', discount_value: 0, buy_qty: 2, free_qty: 1,
    is_active: true, branch_scope: 'ALL',
  });
  const [requiredMenu, setRequiredMenu] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const session = getSession();
    if (!session) { router.replace('/login'); return; }
    if (!['OWNER', 'SUPER_ADMIN'].includes(session.user.role)) { router.replace('/backoffice'); return; }
    const branch = session.user.branchCode === 'ALL' ? 'ALL' : session.user.branchCode;
    setBranchCode(branch);
    try {
      setRecommended(JSON.parse(localStorage.getItem(`dailywell-pos-recommendations-${branch}`) ?? '[]') as string[]);
    } catch {
      setRecommended([]);
    }
    apiRequest<Promo[]>('/promo-packages').then((result) => setPromos(Array.isArray(result) ? result : [])).catch(() => setPromos([]));
    apiRequest<MenuItem[]>('/menu-items').then((result) => setMenu(Array.isArray(result) ? result : [])).catch(() => setMenu([]));
  }, [router]);

  function saveRecommendations() {
    const key = `dailywell-pos-recommendations-${branchCode}`;
    localStorage.setItem(key, JSON.stringify(recommended));
    setMessage('บันทึกเมนูแนะนำสำหรับหน้าพรีวิวแล้ว');
  }

  async function togglePromo(promo: Promo) {
    setSaving(true); setMessage('');
    try {
      await apiRequest(`/promo-packages/${encodeURIComponent(promo.promo_code)}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !promo.is_active }),
      });
      setPromos((current) => current.map((item) => item.promo_code === promo.promo_code ? { ...item, is_active: !item.is_active } : item));
      setMessage('อัปเดตสถานะโปรโมชันแล้ว');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'อัปเดตโปรโมชันไม่สำเร็จ');
    } finally { setSaving(false); }
  }

  async function createPromo(event: React.FormEvent) {
    event.preventDefault();
    if (!form.promo_code.trim() || !form.promo_name.trim()) { setMessage('กรุณากรอกรหัสและชื่อโปรโมชัน'); return; }
    setSaving(true); setMessage('');
    try {
      await apiRequest('/promo-packages', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          branch_scope: branchCode,
          items: requiredMenu ? [{ menu_code: requiredMenu, role_in_promo: 'REQUIRED', required_qty: form.buy_qty, deduct_bom_stock: true }] : [],
        }),
      });
      const result = await apiRequest<Promo[]>('/promo-packages');
      setPromos(Array.isArray(result) ? result : []);
      setForm({ promo_code: '', promo_name: '', promo_type: 'BUNDLE_DISCOUNT', discount_type: 'FIXED_AMOUNT', discount_value: 0, buy_qty: 2, free_qty: 1, is_active: true, branch_scope: branchCode });
      setRequiredMenu('');
      setMessage('สร้างโปรโมชันแล้ว');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'สร้างโปรโมชันไม่สำเร็จ');
    } finally { setSaving(false); }
  }

  const inputClass = 'mt-1.5 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm';
  return (
    <main className="mx-auto max-w-6xl px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">ศูนย์ควบคุมระบบ</p><h1 className="mt-1 text-2xl font-semibold">ตั้งค่าโปรโมชันและเมนูแนะนำ</h1></header>
      {message && <p role="status" className="mt-4 rounded-lg bg-[var(--bg-subtle)] p-3 text-sm">{message}</p>}

      <section className="dw-card mt-6 p-5 sm:p-6">
        <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-[var(--accent)]" /><h2 className="font-semibold">เมนูแนะนำสำหรับหน้าพรีวิว</h2></div>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">สาขา {branchCode || '-'}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {menu.map((item) => (
            <label key={item.menu_code} className={`dw-card flex cursor-pointer items-center gap-3 p-3 ${recommended.includes(item.menu_code) ? 'ring-2 ring-[var(--accent)]' : ''}`}>
              <input type="checkbox" checked={recommended.includes(item.menu_code)} onChange={(event) => setRecommended((current) => event.target.checked ? [...current, item.menu_code] : current.filter((code) => code !== item.menu_code))} />
              <div className="min-w-0"><strong className="block truncate text-sm">{item.menu_name}</strong><span className="text-xs text-[var(--text-secondary)]">{item.category} · ฿{Number(item.pos_price_thb).toLocaleString('th-TH')}</span></div>
            </label>
          ))}
        </div>
        <button type="button" onClick={saveRecommendations} className="dw-primary mt-4 flex h-11 items-center gap-2 px-5 text-sm font-semibold"><Save className="h-4 w-4" />บันทึกเมนูแนะนำ</button>
      </section>

      <section className="dw-card mt-6 p-5 sm:p-6">
        <div className="flex items-center gap-2"><Gift className="h-5 w-5 text-[var(--accent)]" /><h2 className="font-semibold">โปรโมชันร้าน</h2></div>
        <div className="mt-4 space-y-3">{promos.map((promo) => (
          <article key={promo.promo_code} className="dw-card flex flex-wrap items-center justify-between gap-3 p-4">
            <div><strong>{promo.promo_name}</strong><p className="mt-1 text-xs text-[var(--text-secondary)]">{promo.promo_code} · {promo.branch_scope} · {promo.promo_type}</p></div>
            <button type="button" disabled={saving} onClick={() => void togglePromo(promo)} className={`h-10 rounded-lg px-4 text-sm font-semibold ${promo.is_active ? 'bg-emerald-600 text-white' : 'border border-[var(--border-soft)]'}`}>{promo.is_active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</button>
          </article>
        ))}</div>
      </section>

      <form onSubmit={createPromo} className="dw-card mt-6 p-5 sm:p-6">
        <h2 className="font-semibold">สร้างโปรโมชันใหม่</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold">รหัสโปรโมชัน<input required className={inputClass} value={form.promo_code} onChange={(event) => setForm({ ...form, promo_code: event.target.value })} /></label>
          <label className="text-sm font-semibold">ชื่อโปรโมชัน<input required className={inputClass} value={form.promo_name} onChange={(event) => setForm({ ...form, promo_name: event.target.value })} /></label>
          <label className="text-sm font-semibold">ประเภท<select className={inputClass} value={form.promo_type} onChange={(event) => setForm({ ...form, promo_type: event.target.value as Promo['promo_type'] })}><option value="BUNDLE_DISCOUNT">ลดราคาชุด</option><option value="BUY_X_GET_Y_FREE">ซื้อ X แถม Y</option></select></label>
          <label className="text-sm font-semibold">รูปแบบส่วนลด<select className={inputClass} value={form.discount_type} onChange={(event) => setForm({ ...form, discount_type: event.target.value as Promo['discount_type'] })}><option value="FIXED_AMOUNT">จำนวนเงินคงที่</option><option value="PERCENT">เปอร์เซ็นต์</option><option value="SET_PRICE">ราคาเซ็ต</option><option value="FREE_ITEM">ของแถม</option></select></label>
          <label className="text-sm font-semibold">มูลค่ารวม<input className={inputClass} type="number" min={0} value={form.discount_value} onChange={(event) => setForm({ ...form, discount_value: Number(event.target.value) })} /></label>
          <label className="text-sm font-semibold">ซื้อจำนวน<input className={inputClass} type="number" min={1} value={form.buy_qty} onChange={(event) => setForm({ ...form, buy_qty: Number(event.target.value) })} /></label>
          <label className="text-sm font-semibold">แถมจำนวน<input className={inputClass} type="number" min={0} value={form.free_qty} onChange={(event) => setForm({ ...form, free_qty: Number(event.target.value) })} /></label>
          <label className="text-sm font-semibold">เมนูหลัก<select className={inputClass} value={requiredMenu} onChange={(event) => setRequiredMenu(event.target.value)}><option value="">ไม่ระบุเมนู</option>{menu.map((item) => <option key={item.menu_code} value={item.menu_code}>{item.menu_code} · {item.menu_name}</option>)}</select></label>
        </div>
        <button type="submit" disabled={saving} className="dw-primary mt-5 h-11 px-5 text-sm font-semibold">{saving ? 'กำลังบันทึก...' : 'สร้างโปรโมชัน'}</button>
      </form>
    </main>
  );
}
