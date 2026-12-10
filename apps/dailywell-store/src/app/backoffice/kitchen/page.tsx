'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, ChefHat } from 'lucide-react';
import { apiRequest, getSession } from '@/lib/api';

type KitchenStatus = 'PENDING' | 'PREPARING' | 'READY' | 'COMPLETED';
type KitchenOrder = { order_id: number; order_code: string; branch_code: string; confirmed_at: string; prep_status: KitchenStatus; order_type: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'; delivery_platform: string; items: { menu_name: string; serving_unit: string; qty: number; customer_note: string | null; order_type: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY' }[] };

const labels: Record<KitchenStatus, string> = { PENDING: 'รอเตรียม', PREPARING: 'กำลังเตรียม', READY: 'พร้อมส่ง', COMPLETED: 'เสร็จแล้ว' };
const orderTypeLabels: Record<KitchenOrder['order_type'], string> = { DINE_IN: 'ทานที่ร้าน', TAKEAWAY: 'กลับบ้าน', DELIVERY: 'เดลิเวอรี่' };
const nextStatus: Partial<Record<KitchenStatus, KitchenStatus>> = { PENDING: 'PREPARING', PREPARING: 'READY', READY: 'COMPLETED' };

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function KitchenPage() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const [orders, setOrders] = useState<KitchenOrder[] | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<number | null>(null);

  useEffect(() => {
    const current = getSession();
    if (!current) { router.replace('/login'); return; }
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN', 'KITCHEN_PREP'].includes(current.user.role)) { router.replace('/backoffice'); return; }
    let active = true;
    function load() {
      apiRequest<KitchenOrder[]>('/kitchen/orders').then((result) => { if (active) { setOrders(result); setMessage(''); } }).catch(() => { if (active) setMessage('ไม่สามารถโหลดคิวครัวได้'); });
    }
    load();
    const timer = window.setInterval(load, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [router, session?.user.branchCode, session?.user.role]);

  async function advance(order: KitchenOrder) {
    const status = nextStatus[order.prep_status];
    if (!status) return;
    setBusy(order.order_id);
    setMessage('');
    try {
      await apiRequest(`/kitchen/orders/${order.order_id}`, { method: 'PATCH', body: JSON.stringify({ expected_status: order.prep_status, status }) });
      setOrders((current) => current?.filter((item) => status !== 'COMPLETED' || item.order_id !== order.order_id).map((item) => item.order_id === order.order_id ? { ...item, prep_status: status } : item) ?? null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ไม่สามารถเปลี่ยนสถานะได้');
    } finally { setBusy(null); }
  }

  const canEdit = ['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(session?.user.role ?? '');
  return <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6">
    <Link href="/backoffice" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-secondary)]"><ArrowLeft className="h-4 w-4" />หน้าแรก</Link>
    <header className="mt-5 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold text-[var(--text-secondary)]">งานเตรียมสินค้า</p><h1 className="mt-1 flex items-center gap-2 text-2xl font-bold"><ChefHat className="h-6 w-6 text-[var(--accent)]" />คิวครัว</h1></div><p className="text-sm text-[var(--text-secondary)]">{session?.user.branchCode === 'ALL' ? 'ทุกสาขา' : `สาขา ${session?.user.branchCode || '-'}`}</p></header>
    {message && <p role="alert" className="mt-4 rounded-lg bg-[var(--bg-subtle)] p-3 text-sm">{message}</p>}
    {orders === null ? <p className="mt-6 text-sm text-[var(--text-secondary)]">กำลังโหลดคิว...</p> : orders.length === 0 ? <p className="dw-card mt-6 p-6 text-sm text-[var(--text-secondary)]">ไม่มีออเดอร์รอเตรียม</p> : <section aria-label="รายการคิวครัว" className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{orders.map((order) => <article key={order.order_id} className="dw-card flex flex-col p-4"><div className="flex items-start justify-between gap-2 border-b border-[var(--border-soft)] pb-3"><div><h2 className="font-bold">{order.order_code}</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">{order.branch_code} · {new Date(order.confirmed_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</p><p className="mt-1 text-xs font-semibold text-[var(--brand-700)]">{order.order_type === 'DELIVERY' ? `🛵 ${order.delivery_platform}` : orderTypeLabels[order.order_type]}</p></div><span className="rounded-full bg-[var(--accent-soft)] px-2 py-1 text-xs font-semibold">{labels[order.prep_status]}</span></div><ul className="flex-1 space-y-3 py-4">{order.items.map((item, index) => <li key={`${item.menu_name}-${index}`}><div className="flex justify-between gap-3 text-sm"><span className="font-semibold">{item.menu_name}<span className="ml-1 text-[10px] font-normal text-[var(--text-secondary)]">({orderTypeLabels[item.order_type]})</span></span><span className="shrink-0">{item.qty} {item.serving_unit}</span></div>{item.customer_note && <p className="mt-1 text-xs text-[var(--text-secondary)]">{item.customer_note === 'PROMO_FREE' ? 'รายการแถม' : item.customer_note}</p>}</li>)}</ul>{canEdit && nextStatus[order.prep_status] && <button type="button" disabled={busy !== null} onClick={() => advance(order)} className="dw-primary min-h-10 px-3 text-sm font-semibold">{labels[nextStatus[order.prep_status]!]}</button>}</article>)}</section>}
  </main>;
}