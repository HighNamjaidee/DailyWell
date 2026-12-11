'use client';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { BackofficeNavigation } from '@/components/backoffice-navigation';
import { RoleViewControl } from '@/components/role-view-control';
import { setRoleView, useRoleView } from '@/lib/role-view';
import { clearSession, getActualSession, getSession } from '@/lib/api';

const titles: Record<string, string> = {
  '/backoffice': 'ภาพรวมการดำเนินงาน',
  '/backoffice/catalog': 'รายการอาหาร',
  '/backoffice/ingredients': 'วัตถุดิบ',
  '/backoffice/packaging': 'บรรจุภัณฑ์',
  '/backoffice/inventory': 'สต็อกและโอนย้าย',
  '/backoffice/reports': 'รายงานและ BEP',
  '/backoffice/orders': 'โอนเงินและบิลยืนยัน',
  '/backoffice/kitchen': 'Kitchen',
  '/backoffice/reports-settings': 'ตั้งค่า',
  '/backoffice/themes': 'ตั้งค่าธีม',
  '/backoffice/system-theme': 'ตั้งค่าธีมของระบบ',
  '/backoffice/system-slip': 'ตั้งค่าตรวจสอบสลิป',
  '/backoffice/delivery': 'Delivery',
  '/backoffice/members': 'สมาชิก',
  '/backoffice/excel': 'Excel',
  '/backoffice/users': 'ผู้ใช้และสิทธิ์',
  '/backoffice/shop': 'ตั้งค่าระบบ',
  '/backoffice/payment-settings': 'ตั้งค่าช่องทางการจ่ายเงิน',
  '/backoffice/bill-settings': 'ตั้งค่ารูปแบบบิลและใบเสร็จรับเงิน',
  '/backoffice/device-settings': 'ตั้งค่าอุปกรณ์และการเชื่อมต่อ',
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
  const standalone = pathname === '/backoffice/kitchen';
  useEffect(() => {
    if (!standalone && !getSession()) router.replace('/login');
  }, [standalone, router]);

  if (standalone) {
    if (pathname === '/backoffice/kitchen' && roleView && actualSession?.user.role === 'SUPER_ADMIN') {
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
  return (
    <BackofficeNavigation
      session={session}
      pathname={pathname}
      pageTitle={titles[pathname] || 'จัดการร้าน'}
      actualRole={actualSession?.user.role}
      drawerOpen={drawerOpen}
      setDrawerOpen={setDrawerOpen}
      onLogout={logout}
    >
      {roleView && actualSession?.user.role === 'SUPER_ADMIN' && <p role="status" className="mx-4 mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">กำลังจำลองสิทธิ์ {roleView} · ทำรายการได้ตามสิทธิ์บทบาทนี้</p>}
      {children}
    </BackofficeNavigation>
  );
}