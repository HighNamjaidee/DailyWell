'use client';

import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ArrowRight, BellRing, ChartNoAxesCombined, CircleDollarSign, Download, LogOut, Menu, ReceiptText, ShoppingBasket, TicketPercent, UserRound } from 'lucide-react';
import { clearSession, apiRequest, downloadApi, getSession, setSession, type AuthSession } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { BackofficeNavigation, canOpenPos, newTabProps, sections, visibleSections } from '@/components/backoffice-navigation';

type DailyDashboard = {
  net_sales_thb: number;
  order_count: number;
  gp_percent: number | null;
  daily_bep_thb: number | null;
  daily_target_thb: number | null;
  target_by_now_thb: number | null;
  net_profit_before_tax_estimate_thb?: number | null;
  as_of: string | null;
};

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function BackofficePage() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, () => getSession(), () => null);
  const role = session?.user.role;
  const [overview, setOverview] = useState<DailyDashboard | null>(null);
  const [permissions, setPermissions] = useState<Record<string, { view: boolean; create: boolean; edit: boolean; delete: string }> | null>(null);
  const [alerts, setAlerts] = useState<Record<string, unknown>[] | null>(null);
  const [orders, setOrders] = useState<Record<string, unknown>[] | null>(null);
  const [orderError, setOrderError] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [branches, setBranches] = useState<{ branch_code: string; branch_name: string }[] | null>(null);
  const [branchError, setBranchError] = useState('');
  const [switchingBranch, setSwitchingBranch] = useState(false);
  useEffect(() => {
    if (!session?.user.userCode || !session.user.shopCode) return;
    let active = true;
    apiRequest<{ branch_code: string; branch_name: string }[]>('/branches')
      .then((result) => { if (active) setBranches(Array.isArray(result) ? result : []); })
      .catch(() => { if (active) setBranchError('ไม่สามารถโหลดสาขาได้'); });
    return () => { active = false; };
  }, [session?.user.userCode, session?.user.shopCode]);
  useEffect(() => {
    if (!getSession()) {
      router.replace('/login');
      return;
    }
    let active = true;
    let reportRequest = 0;
    let reportTimer: ReturnType<typeof setInterval> | undefined;
    apiRequest<Record<string, { view: boolean; create: boolean; edit: boolean; delete: string }>>('/auth/permissions')
      .then((result) => { if (active) setPermissions(result); })
      .catch(() => { if (active) setPermissions(null); });
    if (['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(role ?? '')) {
      const branch = session?.user.branchCode;
      const scope = branch && branch !== 'ALL' ? `?branch_code=${encodeURIComponent(branch)}` : '';
      const loadReport = () => {
        const request = ++reportRequest;
        apiRequest<DailyDashboard>(`/reports/daily-dashboard${scope}`)
          .then((result) => { if (active && request === reportRequest) setOverview(result); })
          .catch(() => { if (active && request === reportRequest) setOverview(null); });
      };
      loadReport();
      reportTimer = setInterval(loadReport, 60000);
    }
    if (['OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN'].includes(role ?? '')) {
      const branch = session?.user.branchCode;
      const scope = branch && branch !== 'ALL' ? `?branch_code=${encodeURIComponent(branch)}` : '';
      apiRequest<Record<string, unknown>[]>(`/payments/transfer-alerts${scope}`)
        .then((result) => { if (active) setAlerts(Array.isArray(result) ? result : []); })
        .catch(() => { if (active) setAlerts(null); });
      apiRequest<Record<string, unknown>[]>(`/orders/confirmed${scope}`)
        .then((result) => { if (active) setOrders(Array.isArray(result) ? result : []); })
        .catch(() => { if (active) setOrderError('ไม่สามารถโหลดรายการบิลได้'); });
    }
    return () => { active = false; clearInterval(reportTimer); };
  }, [role, router, session?.user.branchCode]);
  async function switchBranch(branchCode: string) {
    const current = getSession();
    if (!current || switchingBranch || branchCode === current.user.branchCode) return;
    setSwitchingBranch(true);
    setBranchError('');
    try {
      const updated = await apiRequest<AuthSession>('/auth/switch-branch', { method: 'POST', body: JSON.stringify({ branchCode }) });
      const latest = getSession();
      if (!latest || latest.user.userCode !== current.user.userCode || latest.user.shopCode !== current.user.shopCode || latest.user.branchCode !== current.user.branchCode) return;
      if (!updated.accessToken || updated.user?.userCode !== current.user.userCode || updated.user.shopCode !== current.user.shopCode || updated.user.branchCode !== branchCode) throw new Error('ข้อมูลสาขาที่ได้รับไม่ถูกต้อง');
      setOverview(null);
      setAlerts(null);
      setOrders(null);
      setOrderError('');
      setSession(updated);
    } catch (error) {
      setBranchError(error instanceof Error ? error.message : 'สลับสาขาไม่สำเร็จ');
    } finally { setSwitchingBranch(false); }
  }
  const ownerPermissions = permissions?.themes?.edit === true;
  const visible = visibleSections(role, ownerPermissions);
  const showPos = canOpenPos(role, ownerPermissions);
  const quickHrefs = role === 'KITCHEN_PREP' ? ['/backoffice/kitchen', '/backoffice/catalog'] : ['/backoffice/orders', '/backoffice/kitchen', '/backoffice/delivery', '/backoffice/members', '/backoffice/reports', '/backoffice/catalog', '/backoffice/themes'];
  const quick = quickHrefs.map((href) => visible.find((item) => item.href === href)).filter((item): item is typeof sections[number] => Boolean(item)).slice(0, showPos ? 5 : 6);
  const formatMoney = (value: number | string | null | undefined) => value == null || !Number.isFinite(Number(value)) ? '-' : Number(value).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dailyTarget = overview?.daily_target_thb;
  const targetByNow = overview?.target_by_now_thb;
  const dailyBep = overview?.daily_bep_thb;
  const progress = dailyTarget && dailyTarget > 0 && overview ? Math.max(0, overview.net_sales_thb / dailyTarget * 100) : null;
  const expectedProgress = dailyTarget && dailyTarget > 0 && targetByNow != null ? Math.min(100, Math.max(0, targetByNow / dailyTarget * 100)) : null;
  const bepProgress = dailyTarget && dailyTarget > 0 && dailyBep != null ? Math.min(100, Math.max(0, dailyBep / dailyTarget * 100)) : null;
  const reportTime = overview?.as_of && Number.isFinite(Date.parse(overview.as_of)) ? new Date(overview.as_of).toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' }) : null;
  const quickLabels: Record<string, string> = { '/backoffice/orders': 'ตรวจยอดโอน', '/backoffice/kitchen': 'ดูคิวออเดอร์', '/backoffice/delivery': 'ออเดอร์เดลิเวอรี', '/backoffice/members': 'สมาชิกและแต้ม', '/backoffice/reports': 'รายงานและ BEP', '/backoffice/catalog': 'เมนูและสูตร BOM', '/backoffice/themes': 'ตั้งค่าธีมร้าน' };
  return (
    <div className="min-h-screen lg:flex">
      <BackofficeNavigation session={session} ownerPermissions={ownerPermissions} pathname="/backoffice" drawerOpen={drawerOpen} setDrawerOpen={setDrawerOpen} onLogout={() => { clearSession(); router.replace('/login'); }} />

      <div className="min-w-0 flex-1 pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-3 sm:px-6"><div className="mx-auto flex max-w-7xl items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><button type="button" aria-label="เปิดเมนูทั้งหมด" className="rounded-lg border border-[var(--border-soft)] p-2 lg:hidden" onClick={() => setDrawerOpen(true)}><Menu className="h-5 w-5" /></button><div className="min-w-0"><h1 className="text-lg font-bold sm:text-xl">ภาพรวมการดำเนินงาน</h1><p className="text-xs text-[var(--text-secondary)]">{session?.user.branchCode === 'ALL' ? 'ทุกสาขา' : `สาขา ${session?.user.branchCode || '-'}`}</p></div></div><div className="flex items-center gap-2"><span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-semibold">{role || '-'}</span><button type="button" title="ออกจากระบบ" aria-label="ออกจากระบบ" className="rounded-lg border border-[var(--border-soft)] p-2.5" onClick={() => { clearSession(); router.replace('/login'); }}><LogOut className="h-4 w-4" /></button></div></div></header>

        <main className="mx-auto w-full max-w-7xl space-y-7 px-4 py-6 sm:px-6">
          <section className="dw-card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"><div className="flex items-center gap-4"><div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)]"><UserRound className="h-6 w-6" /></div><div><h2 className="font-bold">สวัสดี, {session?.user.fullName || 'ผู้ใช้งาน'}</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">{role || '-'} · {session?.user.branchCode === 'ALL' ? 'ทุกสาขา' : `สาขา ${session?.user.branchCode || '-'}`}</p></div></div><div className="w-full sm:w-auto">{branches && branches.length > 1 ? <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">สาขา<select aria-label="เลือกสาขา" value={session?.user.branchCode || 'ALL'} disabled={switchingBranch} onChange={(event) => switchBranch(event.target.value)} className="h-10 min-w-48 max-w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm"><option value="ALL">ALL · ทุกสาขา</option>{branches.map((branch) => <option key={branch.branch_code} value={branch.branch_code}>{branch.branch_code} · {branch.branch_name}</option>)}</select></label> : <p className="text-sm font-semibold text-[var(--text-secondary)]">{branches?.[0] ? `${branches[0].branch_code} · ${branches[0].branch_name}` : session?.user.branchCode === 'ALL' ? 'ทุกสาขา' : session?.user.branchCode || '-'}</p>}{branchError && <p role="alert" className="mt-1 text-xs text-red-700">{branchError}</p>}</div></section>

          <section aria-labelledby="overview-heading"><div className="mb-3 flex flex-wrap items-end justify-between gap-2"><h2 id="overview-heading" className="text-lg font-bold">ภาพรวมผลการดำเนินงานวันนี้</h2><span className="text-xs text-[var(--text-secondary)]">{session?.user.branchCode === 'ALL' ? 'ทุกสาขา' : `สาขา ${session?.user.branchCode || '-'}`}</span></div><div className="mb-4 h-0.5 bg-gradient-to-r from-[var(--cut-accent)] to-transparent" />
            {['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(role ?? '') ? <><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[
              { label: 'ยอดขายวันนี้', value: overview ? `฿${formatMoney(overview.net_sales_thb)}` : '-', detail: `POS · ${overview?.order_count ?? '-'} บิลยืนยัน`, icon: CircleDollarSign },
              { label: 'อัตรากำไรขั้นต้น (% GP)', value: overview?.gp_percent != null ? `${overview.gp_percent.toFixed(2)}%` : '-', detail: 'ประมาณจากต้นทุนปัจจุบัน', icon: TicketPercent },
              { label: 'จุดคุ้มทุนรายวัน (BEP)', value: dailyBep != null ? `฿${formatMoney(dailyBep)}` : '-', detail: 'จากแผนค่าใช้จ่ายสาขา', icon: ChartNoAxesCombined },
              ...(role === 'MANAGER' ? [{ label: 'จำนวนบิลวันนี้', value: overview?.order_count ?? '-', detail: 'บิล POS ที่ยืนยันแล้ว', icon: ReceiptText }] : [{ label: 'ประมาณการกำไรสุทธิวันนี้', value: overview?.net_profit_before_tax_estimate_thb != null ? `฿${formatMoney(overview.net_profit_before_tax_estimate_thb)}` : '-', detail: 'ประมาณการก่อนภาษี · เฉพาะ POS', icon: ChartNoAxesCombined }]),
            ].map(({ label, value, detail, icon: Icon }) => <article key={label} className="dw-card p-4"><div className="flex items-start justify-between gap-2"><p className="text-sm text-[var(--text-secondary)]">{label}</p><span className="grid h-9 w-9 place-items-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]"><Icon className="h-4 w-4" /></span></div><p className="mt-3 text-2xl font-bold">{value}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{detail}</p></article>)}</div>
            <div className="dw-card mt-4 p-4 sm:p-5"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="text-sm font-bold">ความคืบหน้ายอดขายเทียบเป้าตามช่วงเวลา</h3><p className="mt-1 text-xs text-[var(--text-secondary)]">เป้ารายวัน {dailyTarget != null ? `฿${formatMoney(dailyTarget)}` : '-'} · BEP {dailyBep != null ? `฿${formatMoney(dailyBep)}` : '-'}</p></div><span className="text-sm font-semibold">{overview ? `฿${formatMoney(overview.net_sales_thb)}` : '-'} {progress != null ? `(${progress.toFixed(0)}%)` : ''}</span></div>
              <div className="relative mt-3 h-3 overflow-hidden rounded-full bg-[var(--bg-subtle)]" role="progressbar" aria-label="ยอดขายเทียบเป้าหมายรายวัน" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress == null ? undefined : Math.min(100, progress)}><div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${Math.min(100, progress ?? 0)}%` }} />{bepProgress != null && <span title="จุดคุ้มทุน" className="absolute inset-y-0 w-1 bg-amber-500" style={{ left: `${Math.min(99, bepProgress)}%` }} />}{expectedProgress != null && <span title="เป้าตามเวลา" className="absolute inset-y-0 w-0.5 bg-[var(--text-primary)]" style={{ left: `${Math.min(99, expectedProgress)}%` }} />}</div>
              <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-[var(--text-secondary)]"><span>฿0.00</span><span>{targetByNow != null ? `เป้าตามเวลา${reportTime ? ` ${reportTime} น.` : ''} ฿${formatMoney(targetByNow)}` : 'ไม่มีข้อมูลเป้าตามเวลา'}</span><span>เป้ารายวัน {dailyTarget != null ? `฿${formatMoney(dailyTarget)}` : '-'}</span></div>{targetByNow != null && overview && <p className="mt-2 text-xs font-semibold text-[var(--text-secondary)]">{overview.net_sales_thb >= targetByNow ? 'สูงกว่าเป้าตามเวลา' : 'ต่ำกว่าเป้าตามเวลา'} ฿{formatMoney(Math.abs(overview.net_sales_thb - targetByNow))}</p>}<p className="mt-1 text-xs text-[var(--text-muted)]">เป้าตามเวลาเฉลี่ยสม่ำเสมอตลอดเวลาทำการของแต่ละสาขา</p>
            </div></> : <div className="dw-card p-5 text-sm text-[var(--text-secondary)]">เลือกงานประจำวันจากเมนูด้านล่าง</div>}
          </section>

          <section aria-labelledby="quick-heading"><div className="mb-3 flex items-center justify-between gap-2"><h2 id="quick-heading" className="text-lg font-bold">ควิกเมนูสำหรับงานประจำวัน</h2><span className="text-xs text-[var(--text-secondary)]">{quick.length + (showPos ? 1 : 0)} เมนู</span></div><div className="mb-4 h-0.5 bg-gradient-to-r from-[var(--cut-accent)] to-transparent" /><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {showPos && <Link href="/pos" {...newTabProps('/pos')} className="dw-card flex min-h-36 flex-col p-4 transition hover:-translate-y-0.5 hover:border-[var(--accent)]"><span className="grid h-10 w-10 place-items-center rounded-lg bg-[var(--accent-soft)]"><ShoppingBasket className="h-5 w-5" /></span><span className="mt-3 text-sm font-bold">เปิดหน้าขาย POS</span><span className="mt-1 text-xs text-[var(--text-secondary)]">รับออเดอร์และชำระเงิน</span></Link>}
            {quick.map(({ href, detail, icon: Icon }, index) => <Link key={href} href={href} {...newTabProps(href)} className="dw-card flex min-h-36 flex-col p-4 transition hover:-translate-y-0.5 hover:border-[var(--accent)]"><span className={`grid h-10 w-10 place-items-center rounded-lg ${index % 2 ? 'bg-[var(--accent-soft)]' : 'bg-[var(--cut-soft)]'}`}><Icon className="h-5 w-5" /></span><span className="mt-3 text-sm font-bold">{quickLabels[href]}</span><span className="mt-1 text-xs text-[var(--text-secondary)]">{detail}</span></Link>)}
          </div></section>

          {visible.some((item) => item.href === '/backoffice/orders') && <section className="grid gap-4 lg:grid-cols-3"><div className="dw-card p-5 lg:col-span-2"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-soft)] pb-3"><div><h2 className="font-bold">บิลยืนยันแล้วและคำสั่งซื้อล่าสุด</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">บิลยืนยันวันนี้ · 10 รายการล่าสุด</p></div>{role !== 'KITCHEN_PREP' && <button type="button" className="flex items-center gap-2 rounded-lg border border-[var(--border-soft)] px-3 py-2 text-xs font-semibold" onClick={() => { const branch = session?.user.branchCode; const scope = branch && branch !== 'ALL' ? `?branch_code=${encodeURIComponent(branch)}` : ''; downloadApi(`/orders/confirmed/export${scope}`, `confirmed_orders_${branch || 'ALL'}.csv`).catch(() => setOrderError('ไม่สามารถส่งออกบิลได้')); }}><Download className="h-4 w-4" />ส่งออก CSV</button>}</div>
            {role === 'KITCHEN_PREP' ? <p className="py-8 text-center text-sm text-[var(--text-secondary)]">ข้อมูลการเงินไม่แสดงสำหรับตำแหน่งครัว</p> : orderError ? <p className="py-8 text-center text-sm text-red-700" role="alert">{orderError}</p> : orders === null ? <p className="py-8 text-center text-sm text-[var(--text-secondary)]">กำลังโหลดรายการ...</p> : orders.length === 0 ? <p className="py-8 text-center text-sm text-[var(--text-secondary)]">ยังไม่มีบิลยืนยันวันนี้</p> : <div className="overflow-x-auto"><table className="mt-3 w-full min-w-[560px] text-left text-sm"><thead className="bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]"><tr><th className="p-2">เวลา</th><th className="p-2">เลขที่บิล</th><th className="p-2">สาขา</th><th className="p-2">ชำระเงิน</th><th className="p-2 text-right">ยอดสุทธิ</th></tr></thead><tbody>{orders.map((order) => <tr key={String(order.order_code)} className="border-b border-[var(--border-soft)]"><td className="p-2">{order.confirmed_at ? new Date(String(order.confirmed_at)).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '-'}</td><td className="p-2 font-semibold">{String(order.order_code)}</td><td className="p-2">{String(order.branch_code)}</td><td className="p-2">{String(order.payment_method || '-')}</td><td className="p-2 text-right">฿{formatMoney(order.net_total_thb as number | string)}</td></tr>)}</tbody></table></div>}</div>
            <div className="dw-card p-5"><div className="flex items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-3"><h2 className="flex items-center gap-2 font-bold"><BellRing className="h-4 w-4 text-[var(--accent)]" />แจ้งเตือนเงินโอนเข้า</h2>{alerts && <span className="rounded-full bg-[var(--cut-soft)] px-2 py-1 text-xs font-semibold">{alerts.length} รายการ</span>}</div><div className="mt-3 space-y-2">{role === 'KITCHEN_PREP' ? <p className="py-4 text-sm text-[var(--text-secondary)]">ตรวจสอบคิวงานได้ที่หน้าคำสั่งซื้อ</p> : alerts === null ? <p className="py-4 text-sm text-[var(--text-secondary)]">ไม่สามารถแสดงข้อมูลได้ในขณะนี้</p> : alerts.length === 0 ? <p className="py-4 text-sm text-[var(--text-secondary)]">ยังไม่มีรายการแจ้งเตือน</p> : alerts.slice(0, 3).map((alert) => <div key={String(alert.alert_id)} className="rounded-lg border-l-4 border-[var(--cut-accent)] bg-[var(--bg-subtle)] p-3"><p className="text-sm font-bold">฿{formatMoney(alert.amount_thb as number | string)}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{String(alert.branch_code || '-')} · {alert.transfer_received_at ? new Date(String(alert.transfer_received_at)).toLocaleString('th-TH') : '-'}</p></div>)}</div><Link href="/backoffice/orders" {...newTabProps('/backoffice/orders')} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold">ดูทั้งหมด <ArrowRight className="h-4 w-4" /></Link></div></section>}
        </main>
      </div>
    </div>
  );
}
