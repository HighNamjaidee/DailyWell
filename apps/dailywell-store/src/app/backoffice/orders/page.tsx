'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest, downloadApi, getSession } from '@/lib/api';

export default function OrdersPage() {
  const router = useRouter();
  const [alerts, setAlerts] = useState<Record<string, unknown>[]>([]);
  const [branches, setBranches] = useState<Record<string, unknown>[]>([]);
  const [branchCode, setBranchCode] = useState('BR-02');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP', 'SUPER_ADMIN'].includes(session.user.role)) {
      router.replace('/');
      return;
    }
    Promise.all([
      apiRequest<Record<string, unknown>[]>('/branches'),
      apiRequest<Record<string, unknown>[]>('/payments/transfer-alerts'),
    ]).then(([branchRows, alertRows]) => {
      setBranches(branchRows);
      setAlerts(alertRows);
    }).catch((error) => setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ'));
  }, [router]);

  async function clearHistory() {
    try {
      await apiRequest('/payments/transfer-alerts', { method: 'DELETE' });
      setAlerts([]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ล้างประวัติไม่สำเร็จ');
    }
  }

  async function exportCsv() {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    await downloadApi(`/orders/confirmed/export?branch_code=${branchCode}`, `confirmed_orders_${branchCode}_${date}.csv`);
  }

  return (
    <main className="min-h-screen px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">FRONT-OF-HOUSE</p><h1 className="mt-1 text-2xl font-semibold">โอนเงินและบิลยืนยัน</h1></header>
      {message && <p className="mt-4 text-sm text-red-700" role="alert">{message}</p>}
      <section className="dw-card mt-8 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><select className="rounded-md border px-3 py-2" value={branchCode} onChange={(event) => setBranchCode(event.target.value)}>{branches.map((branch) => <option key={String(branch.branch_code)} value={String(branch.branch_code)}>{String(branch.branch_code)}</option>)}</select><div className="flex gap-3"><button className="dw-card h-11 px-4 font-semibold" onClick={exportCsv}>ส่งออก CSV</button><button className="dw-card h-11 px-4 font-semibold" onClick={clearHistory}>ล้างประวัติ</button></div></div>
      </section>
      <section className="dw-card mt-6 p-5"><h2 className="font-semibold">ประวัติเงินโอนเข้า</h2><div className="mt-4 space-y-2">{alerts.length ? alerts.map((alert) => <article key={String(alert.alert_id)} className="dw-card dw-cut-rule p-3"><strong>฿{String(alert.amount_thb)}</strong><p className="text-sm text-[var(--text-secondary)]">{String(alert.branch_code)} · {String(alert.transfer_received_at)}</p></article>) : <p className="text-sm text-[var(--text-secondary)]">ยังไม่มีรายการแจ้งเตือน</p>}</div></section>
    </main>
  );
}
