'use client';

import Link from 'next/link';
import { ChartNoAxesCombined, FileSpreadsheet, Palette, Printer, ReceiptText, Store, Users } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { getSession } from '@/lib/api';

const pages = [
  {
    href: '/backoffice/reports',
    title: 'รายงานและ BEP',
    detail: 'ดูรายงานยอดขาย ผลประกอบการ และจุดคุ้มทุน',
    icon: ChartNoAxesCombined,
    permission: 'reports',
  },
  {
    href: '/backoffice/excel',
    title: 'นำเข้าและส่งออกข้อมูล',
    detail: 'จัดการไฟล์ Excel และงานซิงก์ข้อมูล',
    icon: FileSpreadsheet,
    permission: 'excel',
  },
  {
    href: '/backoffice/themes',
    title: 'ตั้งค่าธีมของร้าน',
    detail: 'ปรับธีมและรูปแบบหน้าร้าน',
    icon: Palette,
    permission: 'themes',
  },
  {
    href: '/backoffice/bill-settings',
    title: 'รูปแบบบิลและใบเสร็จ',
    detail: 'ปรับหัวบิล ภาษี ข้อความท้ายบิล และ QR',
    icon: ReceiptText,
  },
  {
    href: '/backoffice/device-settings',
    title: 'อุปกรณ์และการเชื่อมต่อ',
    detail: 'จัดการเครื่องพิมพ์และการเชื่อมต่ออัตโนมัติ',
    icon: Printer,
  },
  {
    href: '/backoffice/shop',
    title: 'ตั้งค่าร้าน',
    detail: 'จัดการข้อมูลร้านและไอคอน',
    icon: Store,
  },
  {
    href: '/backoffice/users',
    title: 'ผู้ใช้และสิทธิ์',
    detail: 'จัดการบัญชีผู้ใช้ บทบาท และสาขา',
    icon: Users,
  },
];

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export default function ReportsSettingsPage() {
  const router = useRouter();
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);
  const role = session?.user.role ?? '';
  useEffect(() => {
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(session.user.role)) {
      router.replace('/backoffice');
      return;
    }
    if (session.user.role === 'SUPER_ADMIN') {
      router.replace('/backoffice/shop');
      return;
    }

  }, [router, session]);

  const visiblePages = pages.filter(({ href, permission }) => {
    if (href === '/backoffice/shop' && role === 'MANAGER') return false;
    if (role === 'SUPER_ADMIN') return false;
    return !permission || role !== 'SUPER_ADMIN';
  });

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-5 py-6 md:px-10 md:py-10">
      <header>
        <p className="text-sm font-semibold text-[var(--text-secondary)]">จัดการร้าน</p>
        <h1 className="mt-1 text-2xl font-semibold">ตั้งค่า</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">จัดการการตั้งค่าร้านและผู้ใช้</p>
      </header>

      {session && <section className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visiblePages.map(({ href, title, detail, icon: Icon }) => (
          <Link key={href} href={href} className="dw-card group p-5 transition-transform hover:-translate-y-0.5">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Icon className="h-5 w-5" />
            </div>
            <h2 className="mt-4 font-semibold">{title}</h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{detail}</p>
          </Link>
        ))}
      </section>}
    </main>
  );
}
