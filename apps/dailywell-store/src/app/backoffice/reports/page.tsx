'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { apiRequest, getSession } from '@/lib/api';

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function ReportsPage() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const [daily, setDaily] = useState<Record<string, number | string> | null>(null);
  const [financial, setFinancial] = useState<Record<string, unknown>[] | null>(null);
  const [bep, setBep] = useState<Record<string, unknown>[] | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(session.user.role)) {
      router.replace('/');
      return;
    }
    let active = true;
    const branchCode = session.user.branchCode;
    const scope = branchCode && branchCode !== 'ALL' ? `?branch_code=${encodeURIComponent(branchCode)}` : '';
    apiRequest<Record<string, number | string>>(`/reports/daily-performance${scope}`)
      .then((result) => { if (active) setDaily(result); })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : 'โหลดรายงานไม่สำเร็จ'); });

    apiRequest<Record<string, unknown>[]>(`/reports/financial-12m${scope}`)
      .then((result) => { if (active) setFinancial(result); })
      .catch(() => { if (active) setFinancial(null); });
    apiRequest<Record<string, unknown>[]>(`/analytics/bep-summary${scope}`)
      .then((result) => { if (active) setBep(result); })
      .catch(() => { if (active) setBep(null); });
    return () => { active = false; };
  }, [router, session]);

  return (
    <main className="min-h-screen px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">BACK-OF-HOUSE</p><h1 className="mt-1 text-2xl font-semibold">รายงานและ BEP</h1><p className="mt-1 text-sm text-[var(--text-secondary)]">{session?.user.branchCode === 'ALL' ? 'ทุกสาขา' : `สาขา ${session?.user.branchCode || '-'}`}</p></header>
      {message && <p className="mt-4 text-sm text-red-700" role="alert">{message}</p>}
      <section id="daily-report" className="mt-8 grid gap-4 md:grid-cols-3">
        <article className="dw-card dw-cut-rule p-5"><p className="text-sm text-[var(--text-secondary)]">ยอดขายวันนี้</p><strong className="mt-2 block text-2xl">฿{daily?.net_sales_thb ?? '-'}</strong></article>
        <article className="dw-card p-5"><p className="text-sm text-[var(--text-secondary)]">จำนวนบิล</p><strong className="mt-2 block text-2xl">{daily?.order_count ?? '-'}</strong></article>
        <article className="dw-card p-5"><p className="text-sm text-[var(--text-secondary)]">ส่วนลด</p><strong className="mt-2 block text-2xl">฿{daily?.discount_thb ?? '-'}</strong></article>
      </section>
      <section className="mt-6 grid gap-6 xl:grid-cols-2">
        <article id="annual-report" className="dw-card overflow-hidden p-0"><div className="border-b px-5 py-4"><h2 className="font-semibold">การเงิน 12 เดือน</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">รายได้ ต้นทุน ค่าใช้จ่าย และกระแสเงินสด</p></div>{financial && financial.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]"><tr><th className="p-3">ปี/เดือน</th><th className="p-3 text-right">รายได้</th><th className="p-3 text-right">ต้นทุนขาย</th><th className="p-3 text-right">กำไรขั้นต้น</th><th className="p-3 text-right">OPEX</th><th className="p-3 text-right">กระแสเงินสด</th></tr></thead><tbody>{financial.slice(0, 12).map((row, index) => <tr key={`${String(row.fiscal_year)}-${String(row.month_no)}-${index}`} className="border-t"><td className="p-3">{String(row.fiscal_year)} / {String(row.month_no)}</td><td className="p-3 text-right">฿{Number(row.actual_revenue_thb ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td><td className="p-3 text-right">฿{Number(row.actual_cogs_thb ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td><td className="p-3 text-right">฿{Number(row.actual_gross_profit_thb ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td><td className="p-3 text-right">฿{Number(row.actual_opex_thb ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td><td className="p-3 text-right">฿{Number(row.net_cashflow_thb ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td></tr>)}</tbody></table></div> : <p className="p-5 text-sm text-[var(--text-secondary)]">{financial ? 'ยังไม่มีข้อมูลการเงินในช่วง 12 เดือน' : 'ข้อมูลสงวนสำหรับผู้มีสิทธิ์หลังบ้าน'}</p>}</article>
        <article id="monthly-report" className="dw-card overflow-hidden p-0"><div className="border-b px-5 py-4"><h2 className="font-semibold">BEP และเป้าขายรายเดือน</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">เป้าขายรายวัน รายเดือน และจุดคุ้มทุน</p></div>{bep && bep.length ? <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]"><tr><th className="p-3">เดือน</th><th className="p-3">ฤดูกาล</th><th className="p-3 text-right">เป้ารายวัน</th><th className="p-3 text-right">เป้ารายเดือน</th><th className="p-3 text-right">BEP/วัน</th><th className="p-3 text-right">BEP/เดือน</th></tr></thead><tbody>{bep.map((row, index) => <tr key={`${String(row.month_no)}-${index}`} className="border-t"><td className="p-3">{String(row.month_label || row.month_no)}</td><td className="p-3">{String(row.season_type || '-')}</td><td className="p-3 text-right">฿{Number(row.daily_sales_target_thb ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td><td className="p-3 text-right">฿{Number(row.monthly_sales_target_thb ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td><td className="p-3 text-right">฿{Number(row.bep_daily_thb ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td><td className="p-3 text-right">฿{Number(row.bep_monthly_thb ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 })}</td></tr>)}</tbody></table></div> : <p className="p-5 text-sm text-[var(--text-secondary)]">{bep ? 'ยังไม่มีข้อมูล BEP' : 'ข้อมูลสงวนสำหรับผู้มีสิทธิ์หลังบ้าน'}</p>}</article>
      </section>
    </main>
  );
}
