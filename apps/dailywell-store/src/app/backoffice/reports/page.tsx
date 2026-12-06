'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest, getSession } from '@/lib/api';

export default function ReportsPage() {
  const router = useRouter();
  const [daily, setDaily] = useState<Record<string, number | string> | null>(null);
  const [financial, setFinancial] = useState<Record<string, unknown>[] | null>(null);
  const [bep, setBep] = useState<Record<string, unknown>[] | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(session.user.role)) {
      router.replace('/');
      return;
    }
    if (!getSession()) return;
    apiRequest<Record<string, number | string>>('/reports/daily-performance')
      .then(setDaily)
      .catch((error) => setMessage(error instanceof Error ? error.message : 'โหลดรายงานไม่สำเร็จ'));

    apiRequest<Record<string, unknown>[]>('/reports/financial-12m')
      .then(setFinancial)
      .catch(() => setFinancial(null));
    apiRequest<Record<string, unknown>[]>('/analytics/bep-summary')
      .then(setBep)
      .catch(() => setBep(null));
  }, [router]);

  return (
    <main className="min-h-screen px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">BACK-OF-HOUSE</p><h1 className="mt-1 text-2xl font-semibold">รายงานและ BEP</h1></header>
      {message && <p className="mt-4 text-sm text-red-700" role="alert">{message}</p>}
      <section className="mt-8 grid gap-4 md:grid-cols-3">
        <article className="dw-card dw-cut-rule p-5"><p className="text-sm text-[var(--text-secondary)]">ยอดขายวันนี้</p><strong className="mt-2 block text-2xl">฿{daily?.net_sales_thb ?? '-'}</strong></article>
        <article className="dw-card p-5"><p className="text-sm text-[var(--text-secondary)]">จำนวนบิล</p><strong className="mt-2 block text-2xl">{daily?.order_count ?? '-'}</strong></article>
        <article className="dw-card p-5"><p className="text-sm text-[var(--text-secondary)]">ส่วนลด</p><strong className="mt-2 block text-2xl">฿{daily?.discount_thb ?? '-'}</strong></article>
      </section>
      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <article className="dw-card p-5"><h2 className="font-semibold">การเงิน 12 เดือน</h2>{financial ? <p className="mt-3 text-sm text-[var(--text-secondary)]">{financial.length} รายการ</p> : <p className="mt-3 text-sm text-[var(--text-secondary)]">ข้อมูลสงวนสำหรับผู้มีสิทธิ์หลังบ้าน</p>}</article>
        <article className="dw-card p-5"><h2 className="font-semibold">BEP Summary</h2>{bep ? <p className="mt-3 text-sm text-[var(--text-secondary)]">{bep.length} รายการ</p> : <p className="mt-3 text-sm text-[var(--text-secondary)]">ข้อมูลสงวนสำหรับผู้มีสิทธิ์หลังบ้าน</p>}</article>
      </section>
    </main>
  );
}
