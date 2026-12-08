'use client';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Menu } from 'lucide-react';
import { BackofficeNavigation } from '@/components/backoffice-navigation';
import { RoleViewControl } from '@/components/role-view-control';
import { setRoleView, useRoleView } from '@/lib/role-view';
import { clearSession, getActualSession, getSession } from '@/lib/api';

const titles: Record<string, string> = {
  '/backoffice/catalog': 'เมนูและวัตถุดิบ',
  '/backoffice/ingredients': 'วัตถุดิบ',
  '/backoffice/packaging': 'บรรจุภัณฑ์',
  '/backoffice/inventory': 'สต็อกและโอนย้าย',
  '/backoffice/reports': 'รายงานและ BEP',
  '/backoffice/orders': 'โอนเงินและบิลยืนยัน',
  '/backoffice/kitchen': 'Kitchen',
  '/backoffice/reports-settings': 'ตั้งค่า',
  '/backoffice/themes': 'ตั้งค่าธีม',
  '/backoffice/system-theme': 'ตั้งค่าธีมของระบบ',
  '/backoffice/delivery': 'Delivery',
  '/backoffice/members': 'สมาชิก',
  '/backoffice/excel': 'Excel',
  '/backoffice/users': 'ผู้ใช้และสิทธิ์',
  '/backoffice/shop': 'ตั้งค่าร้าน',
  '/backoffice/payment-settings': 'ตั้งค่าช่องทางการจ่ายเงิน',
  '/backoffice/promo-settings': 'โปรโมชันและเมนูแนะนำ',
};

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function BackofficeLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const actualSession = useSyncExternalStore(subscribeToSession, getActualSession, () => null);
  const roleView = useRoleView();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const standalone = ['/backoffice', '/backoffice/kitchen'].includes(pathname);
  useEffect(() => {
    if (!standalone && !getSession()) router.replace('/login');
  }, [standalone, router]);

  if (standalone) {
    if (roleView && actualSession?.user.role === 'SUPER_ADMIN') {
      return <>
        <div className="fixed inset-x-0 top-0 z-[100] flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950">
          <span className="font-semibold">กำลังจำลองสิทธิ์ {roleView} · ยืนยันด้วย PIN</span>
          <RoleViewControl isSuperAdmin />
        </div>
        <div className="pt-14">{children}</div>
      </>;
    }
    return children;
  }
  const logout = () => { setRoleView(null); clearSession(); router.replace('/login'); };
  return <div className="min-h-screen lg:flex">
    <BackofficeNavigation session={session} pathname={pathname} drawerOpen={drawerOpen} setDrawerOpen={setDrawerOpen} onLogout={logout} />
    <div className="min-w-0 flex-1 pb-20 lg:pb-0">
      <header className="sticky top-0 z-30 border-b border-[var(--border-soft)] bg-[var(--bg-surface)]/95 px-4 py-3 backdrop-blur-md sm:px-6"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><button type="button" aria-label="เปิดเมนูทั้งหมด" className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-2.5 shadow-sm lg:hidden" onClick={() => setDrawerOpen(true)}><Menu className="h-5 w-5" /></button><div className="min-w-0"><div className="flex flex-wrap items-center gap-1.5 text-xs"><span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 font-bold text-[var(--text-primary)]">{session?.user.shopCode || 'ร้านค้า'}</span><span className="text-[var(--text-muted)]">›</span><span className="dw-cut-tag px-2 py-0.5 font-bold">{session?.user.branchCode === 'ALL' ? 'ALL · ทุกสาขา' : session?.user.branchCode || 'สาขา -'}</span><span className="hidden text-[var(--text-muted)] sm:inline">›</span><span className="hidden truncate font-semibold text-[var(--text-secondary)] sm:inline">{titles[pathname] || 'จัดการร้าน'}</span></div><p className="mt-1 truncate text-[11px] text-[var(--text-secondary)]">{session?.user.fullName || 'ผู้ใช้งาน'} · {session?.user.role || '-'}</p></div></div><div className="flex flex-wrap items-center justify-end gap-2"><RoleViewControl isSuperAdmin={actualSession?.user.role === 'SUPER_ADMIN'} /><span className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-semibold">{roleView && actualSession?.user.role === 'SUPER_ADMIN' ? roleView : session?.user.role || '-'}</span><button type="button" title="ออกจากระบบ" aria-label="ออกจากระบบ" className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-2.5 shadow-sm transition hover:bg-[var(--bg-subtle)]" onClick={logout}><LogOut className="h-4 w-4" /></button></div></div></header>
      {roleView && actualSession?.user.role === 'SUPER_ADMIN' && <p role="status" className="mx-4 mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">กำลังจำลองสิทธิ์ {roleView} · ทำรายการได้ตามสิทธิ์บทบาทนี้</p>}
      {children}
    </div>
  </div>;
}