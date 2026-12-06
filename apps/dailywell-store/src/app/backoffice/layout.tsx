'use client';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Menu } from 'lucide-react';
import { BackofficeNavigation } from '@/components/backoffice-navigation';
import { apiRequest, clearSession, getSession } from '@/lib/api';

const titles: Record<string, string> = {
  '/backoffice/catalog': 'เมนูและวัตถุดิบ',
  '/backoffice/ingredients': 'วัตถุดิบ',
  '/backoffice/packaging': 'บรรจุภัณฑ์',
  '/backoffice/reports': 'รายงานและ BEP',
  '/backoffice/themes': 'ตั้งค่าธีม',
  '/backoffice/delivery': 'Delivery',
  '/backoffice/members': 'สมาชิก',
  '/backoffice/excel': 'Excel',
  '/backoffice/users': 'ผู้ใช้และสิทธิ์',
  '/backoffice/shop': 'ตั้งค่าร้าน',
};

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function BackofficeLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [permissionScope, setPermissionScope] = useState<{ userCode: string; shopCode: string; allowed: boolean } | null>(null);
  const standalone = ['/backoffice', '/backoffice/orders', '/backoffice/kitchen'].includes(pathname);

  useEffect(() => {
    if (standalone) return;
    const current = getSession();
    if (!current) { router.replace('/login'); return; }
    if (current.user.role !== 'SUPER_ADMIN') return;
    let active = true;
    apiRequest<{ themes?: { edit?: boolean } }>('/auth/permissions')
      .then((permissions) => { if (active) setPermissionScope({ userCode: current.user.userCode, shopCode: current.user.shopCode, allowed: permissions.themes?.edit === true }); })
      .catch(() => { if (active) setPermissionScope(null); });
    return () => { active = false; };
  }, [standalone, router, session?.user.role, session?.user.shopCode, session?.user.userCode]);

  if (standalone) return children;
  const ownerPermissions = Boolean(permissionScope?.allowed && permissionScope.userCode === session?.user.userCode && permissionScope.shopCode === session?.user.shopCode);
  const logout = () => { clearSession(); router.replace('/login'); };
  return <div className="min-h-screen lg:flex">
    <BackofficeNavigation session={session} ownerPermissions={ownerPermissions} pathname={pathname} drawerOpen={drawerOpen} setDrawerOpen={setDrawerOpen} onLogout={logout} />
    <div className="min-w-0 flex-1 pb-20 lg:pb-0">
      <header className="sticky top-0 z-30 border-b border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-3 sm:px-6"><div className="mx-auto flex max-w-7xl items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><button type="button" aria-label="เปิดเมนูทั้งหมด" className="rounded-lg border border-[var(--border-soft)] p-2 lg:hidden" onClick={() => setDrawerOpen(true)}><Menu className="h-5 w-5" /></button><div className="min-w-0"><p className="text-lg font-bold sm:text-xl">{titles[pathname] || 'จัดการร้าน'}</p><p className="text-xs text-[var(--text-secondary)]">{session?.user.branchCode === 'ALL' ? 'ทุกสาขา' : `สาขา ${session?.user.branchCode || '-'}`}</p></div></div><div className="flex items-center gap-2"><span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-semibold">{session?.user.role || '-'}</span><button type="button" title="ออกจากระบบ" aria-label="ออกจากระบบ" className="rounded-lg border border-[var(--border-soft)] p-2.5" onClick={logout}><LogOut className="h-4 w-4" /></button></div></div></header>
      {children}
    </div>
  </div>;
}