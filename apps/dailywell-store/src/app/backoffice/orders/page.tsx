'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, BellRing, Download, Leaf, Trash2 } from 'lucide-react';
import { apiRequest, downloadApi, getSession } from '@/lib/api';

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function OrdersPage() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const [alerts, setAlerts] = useState<Record<string, unknown>[] | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP', 'SUPER_ADMIN'].includes(session.user.role)) {
      router.replace('/');
      return;
    }
    let active = true;
    const branchCode = session.user.branchCode;
    const scope = branchCode && branchCode !== 'ALL' ? `?branch_code=${encodeURIComponent(branchCode)}` : '';
    apiRequest<Record<string, unknown>[]>(`/payments/transfer-alerts${scope}`)
      .then((result) => { if (active) { setAlerts(result); setMessage(''); } })
      .catch((error) => { if (active) setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ'); });
    return () => { active = false; };
  }, [router, session]);

  async function clearHistory() {
    try {
      await apiRequest('/payments/transfer-alerts', { method: 'DELETE' });
      setAlerts([]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ล้างประวัติไม่สำเร็จ');
    }
  }

  async function exportCsv() {
    const branchCode = session?.user.branchCode;
    if (!branchCode) {
      setMessage('ไม่พบสาขาปัจจุบัน');
      return;
    }
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const scope = branchCode === 'ALL' ? '' : `?branch_code=${encodeURIComponent(branchCode)}`;
    try {
      await downloadApi(`/orders/confirmed/export${scope}`, `confirmed_orders_${branchCode}_${date}.csv`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ส่งออกบิลไม่สำเร็จ');
    }
  }

  const branchLabel = session?.user.branchCode === 'ALL'
    ? 'ทุกสาขา'
    : `สาขา ${session?.user.branchCode || '-'}`;
  const latestAlert = alerts?.[0];

  function formatAmount(value: unknown) {
    const amount = typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
    return Number.isFinite(amount)
      ? `฿${amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : '฿-';
  }

  function formatReceivedAt(value: unknown) {
    if (typeof value !== 'string' && !(value instanceof Date)) return '-';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? '-'
      : date.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="relative mb-6 overflow-hidden rounded-3xl bg-[#1B4332] px-5 py-6 text-white shadow-lg sm:px-8 sm:py-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-5 -top-10 h-40 w-40 rounded-full border-[24px] border-white/[0.05]" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 right-1/4 h-40 w-40 rounded-full border-[22px] border-white/[0.04]" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/20 bg-white/10 text-[#D8EBE0]">
              <Leaf className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#D8EBE0]">Front of house · Orders</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">โอนเงินและบิลยืนยัน</h1>
              <p className="mt-1.5 text-sm text-white/75">ติดตามรายการเงินโอนเข้าและจัดการบิลยืนยัน</p>
            </div>
          </div>
          <span className="w-fit rounded-full border border-white/20 bg-white/10 px-3.5 py-2 text-sm font-semibold text-[#D8EBE0]">
            {branchLabel}
          </span>
        </div>
      </header>

      <section className="mb-6 flex flex-col gap-4 rounded-2xl border border-[var(--border-soft)] bg-[var(--accent-soft)] p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--accent)]">
            <BellRing className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-bold text-[var(--text-primary)]">ประวัติเงินโอนเข้า</h2>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              {alerts === null ? 'กำลังโหลดรายการแจ้งเตือน...' : `${alerts.length} รายการ · ${branchLabel}`}
            </p>
          </div>
        </div>
        {latestAlert && (
          <div className="border-t border-[var(--border-soft)] pt-3 sm:border-l sm:border-t-0 sm:pl-5 sm:pt-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">รายการล่าสุด</p>
            <p className="mt-0.5 text-lg font-extrabold text-[var(--text-primary)]">{formatAmount(latestAlert.amount_thb)}</p>
          </div>
        )}
      </section>

      {message && <p className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{message}</p>}

      <section className="dw-card mb-6 flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="font-bold text-[var(--text-primary)]">รายการแจ้งเตือนการโอน</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">ส่งออกบิลยืนยัน หรือจัดการประวัติเงินโอนของร้าน</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className="dw-primary inline-flex h-11 items-center justify-center gap-2 px-4 text-sm font-semibold transition hover:brightness-95" onClick={exportCsv}>
            <Download className="h-4 w-4" />
            ส่งออก CSV
          </button>
          <button type="button" className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)]" onClick={clearHistory}>
            <Trash2 className="h-4 w-4" />
            ล้างประวัติ
          </button>
        </div>
      </section>

      {alerts === null ? (
        <section className="dw-card flex min-h-40 items-center justify-center p-6 text-sm text-[var(--text-secondary)]" aria-live="polite">
          {message ? 'ไม่สามารถโหลดรายการได้' : 'กำลังโหลดรายการ...'}
        </section>
      ) : alerts.length > 0 ? (
        <section aria-label="รายการแจ้งเตือนเงินโอนเข้า" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {alerts.map((alert) => (
            <article key={String(alert.alert_id)} className="dw-card dw-cut-rule overflow-hidden">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border-soft)] bg-[var(--bg-subtle)]/70 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                    <ArrowDownLeft className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--text-primary)]">{String(alert.account_summary || 'แจ้งเตือนเงินโอน')}</p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{String(alert.branch_code || '-')}</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text-secondary)]">
                  #{String(alert.alert_id)}
                </span>
              </div>
              <div className="p-4">
                <p className="text-xs font-medium text-[var(--text-secondary)]">ยอดเงินโอน</p>
                <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">{formatAmount(alert.amount_thb)}</p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-soft)] pt-3 text-xs text-[var(--text-secondary)]">
                  <span>{alert.transfer_ref_no ? `เลขอ้างอิง ${String(alert.transfer_ref_no)}` : 'ไม่พบเลขอ้างอิง'}</span>
                  <time>{formatReceivedAt(alert.transfer_received_at)}</time>
                </div>
              </div>
            </article>
          ))}
        </section>
      ) : (
        <section className="dw-card flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <BellRing className="h-6 w-6" />
          </div>
          <h2 className="mt-3 font-bold text-[var(--text-primary)]">ยังไม่มีรายการแจ้งเตือน</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">รายการเงินโอนเข้าจะแสดงที่นี่เมื่อได้รับการแจ้งเตือน</p>
        </section>
      )}
    </main>
  );
}
