'use client';

import { useEffect, useState } from 'react';
import { apiRequest, getSession } from '@/lib/api';

const platformLabels: Record<string, string> = {
  LINEMAN: 'LINE MAN',
  GRABFOOD: 'GrabFood',
  OTHER: 'แพลตฟอร์มอื่น',
};

export default function DeliveryPage() {
  const [orders, setOrders] = useState<Record<string, unknown>[]>([]);
  const [fees, setFees] = useState<Record<string, unknown>[]>([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!getSession()) return;
    Promise.all([
      apiRequest<Record<string, unknown>[]>('/delivery/orders'),
      apiRequest<Record<string, unknown>[]>('/delivery/platform-fees'),
    ]).then(([orderRows, feeRows]) => {
      setOrders(orderRows);
      setFees(feeRows);
    }).catch((error) => setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ'));
  }, []);

  return (
    <main className="min-h-screen px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">FRONT-OF-HOUSE</p><h1 className="mt-1 text-2xl font-semibold">Delivery และ Settlement</h1></header>
      {message && <p className="mt-4 text-sm text-red-700" role="alert">{message}</p>}
      <section className="mt-8 grid gap-4 md:grid-cols-2"><article className="dw-card p-5"><p className="text-sm text-[var(--text-secondary)]">ออเดอร์ Delivery</p><strong className="mt-2 block text-2xl">{orders.length}</strong></article><article className="dw-card p-5"><p className="text-sm text-[var(--text-secondary)]">Platform Fees</p><strong className="mt-2 block text-2xl">{fees.length}</strong></article></section>
      <section className="dw-card mt-6 p-5"><h2 className="font-semibold">รายการล่าสุด</h2><div className="mt-4 space-y-2">{orders.length ? orders.map((order) => <article className="dw-card dw-cut-rule p-3" key={String(order.delivery_order_id)}><strong>ออเดอร์ Delivery</strong><p className="text-sm text-[var(--text-secondary)]">{platformLabels[String(order.platform_code)] ?? 'แพลตฟอร์มอื่น'} · ฿{String(order.net_payout_thb)} · {String(order.settlement_status)}</p></article>) : <p className="text-sm text-[var(--text-secondary)]">ยังไม่มีออเดอร์</p>}</div></section>
    </main>
  );
}
