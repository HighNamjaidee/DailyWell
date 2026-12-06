'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { Boxes, Carrot, ChartNoAxesCombined, ClipboardList, FileSpreadsheet, LayoutDashboard, Leaf, LogOut, Menu, Package, Palette, ReceiptText, Search, ShoppingBasket, Store, Truck, UserRound, Users, X, type LucideIcon } from 'lucide-react';
import { apiRequest, type AuthSession } from '@/lib/api';

type MenuItem = { href: string; title: string; detail: string; icon: LucideIcon };
export const sections: MenuItem[] = [
  { href: '/backoffice/catalog', title: 'Catalog & BOM', detail: 'เมนู วัตถุดิบ สูตรและต้นทุน', icon: Boxes },
  { href: '/backoffice/ingredients', title: 'วัตถุดิบ', detail: 'รายการวัตถุดิบและหน่วย', icon: Carrot },
  { href: '/backoffice/packaging', title: 'บรรจุภัณฑ์', detail: 'รายการบรรจุภัณฑ์และหน่วย', icon: Package },
  { href: '/backoffice/reports', title: 'Financial', detail: 'รายงาน 12 เดือน และ BEP', icon: ChartNoAxesCombined },
  { href: '/backoffice/themes', title: 'Theme Settings', detail: 'ธีมร้านและธีมตั้งต้นระบบ', icon: Palette },
  { href: '/backoffice/orders', title: 'Orders', detail: 'บิล ยืนยัน โอนเงิน และปิดกะ', icon: ReceiptText },
  { href: '/backoffice/kitchen', title: 'Kitchen', detail: 'คิวเตรียมออเดอร์', icon: ClipboardList },
  { href: '/backoffice/delivery', title: 'Delivery', detail: 'LINE MAN, GrabFood และ settlement', icon: Truck },
  { href: '/backoffice/members', title: 'Members', detail: 'ค้นหาสมาชิก แต้ม และแพ็กเกจ', icon: UserRound },
  { href: '/backoffice/excel', title: 'Excel', detail: 'Import, Export และ Sync Jobs', icon: FileSpreadsheet },
  { href: '/backoffice/users', title: 'Users & RBAC', detail: 'บัญชีผู้ใช้ บทบาท และสาขา', icon: Users },
  { href: '/backoffice/shop', title: 'ตั้งค่าร้าน', detail: 'ข้อมูลร้านและไอคอน', icon: Store },
];

export function newTabProps(href: string) {
  return ['/pos', '/backoffice/orders', '/backoffice/kitchen'].includes(href) ? { target: '_blank', rel: 'opener' } : {};
}

export function visibleSections(role: string | undefined, ownerPermissions: boolean) {
  return sections.filter(({ href }) => {
    if (role === 'CASHIER') return ['/backoffice/orders', '/backoffice/delivery', '/backoffice/members', '/backoffice/themes'].includes(href);
    if (role === 'KITCHEN_PREP') return ['/backoffice/kitchen', '/backoffice/catalog', '/backoffice/ingredients', '/backoffice/packaging', '/backoffice/themes'].includes(href);
    if (role === 'MANAGER') return href !== '/backoffice/shop';
    if (role === 'OWNER') return true;
    if (role === 'SUPER_ADMIN') return ownerPermissions || ['/backoffice/themes', '/backoffice/users', '/backoffice/shop'].includes(href);
    return false;
  });
}

export function canOpenPos(role: string | undefined, ownerPermissions: boolean) {
  return ['OWNER', 'MANAGER', 'CASHIER'].includes(role ?? '') || (role === 'SUPER_ADMIN' && ownerPermissions);
}

const groups = [
  { title: 'ภาพรวมและจุดขายหน้าร้าน', hrefs: ['/backoffice/orders', '/backoffice/kitchen', '/backoffice/delivery'] },
  { title: 'เมนูและสมาชิก', hrefs: ['/backoffice/catalog', '/backoffice/ingredients', '/backoffice/packaging', '/backoffice/members'] },
  { title: 'รายงานและตั้งค่าระบบ', hrefs: ['/backoffice/reports', '/backoffice/excel', '/backoffice/users', '/backoffice/themes', '/backoffice/shop'] },
];

type Props = { session: AuthSession | null; ownerPermissions: boolean; pathname: string; drawerOpen: boolean; setDrawerOpen: (open: boolean) => void; onLogout: () => void };

export function BackofficeNavigation({ session, ownerPermissions, pathname, drawerOpen, setDrawerOpen, onLogout }: Props) {
  const [menuSearch, setMenuSearch] = useState('');
  const [branding, setBranding] = useState<{ shop_code: string; shop_name: string; brand_name: string; shop_icon_url: string | null } | null>(null);
  const [failedIcon, setFailedIcon] = useState('');
  useEffect(() => {
    if (!session?.user.userCode || !session.user.shopCode) return;
    let active = true;
    let requestId = 0;
    function loadBranding() {
      const current = ++requestId;
      apiRequest<{ shop_code: string; shop_name: string; brand_name: string; shop_icon_url: string | null }>('/tenants/current/branding')
        .then((result) => { if (active && current === requestId) setBranding(result); })
        .catch(() => { if (active && current === requestId) setBranding(null); });
    }
    loadBranding();
    window.addEventListener('dailywell-shop-profile-change', loadBranding);
    return () => { active = false; window.removeEventListener('dailywell-shop-profile-change', loadBranding); };
  }, [session?.user.userCode, session?.user.shopCode]);
  const role = session?.user.role;
  const currentBranding = branding?.shop_code === session?.user.shopCode ? branding : null;
  const iconUrl = currentBranding?.shop_icon_url;
  let validIcon = false;
  try { const url = new URL(iconUrl || ''); validIcon = ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password; } catch { validIcon = false; }
  const visible = visibleSections(role, ownerPermissions);
  const showPos = canOpenPos(role, ownerPermissions);
  const search = menuSearch.trim().toLowerCase();
  const filtered = visible.filter((item) => `${item.title} ${item.detail}`.toLowerCase().includes(search));
  return <>
    {drawerOpen && <button type="button" className="fixed inset-0 z-40 bg-black/50 lg:hidden" aria-label="ปิดเมนู" onClick={() => setDrawerOpen(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-[var(--border-soft)] bg-[var(--bg-surface)] transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${drawerOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex items-center justify-between border-b border-[var(--border-soft)] p-4"><div className="flex min-w-0 items-center gap-3"><div className="relative grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-[var(--accent)] text-[var(--on-accent)]">{validIcon && iconUrl && failedIcon !== iconUrl ? <Image src={iconUrl} alt={currentBranding?.brand_name || 'ไอคอนร้าน'} fill sizes="44px" unoptimized className="object-cover" onError={() => setFailedIcon(iconUrl)} /> : <Leaf className="h-6 w-6" />}</div><div className="min-w-0"><p className="text-lg font-bold">DailyWell</p><p className="truncate text-xs text-[var(--text-secondary)]">{currentBranding?.brand_name || currentBranding?.shop_name || session?.user.shopCode || 'ร้านค้า'}</p></div></div><button type="button" className="p-2 lg:hidden" aria-label="ปิดเมนู" onClick={() => setDrawerOpen(false)}><X className="h-5 w-5" /></button></div>
      <div className="relative mx-3 mt-4"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" /><input aria-label="ค้นหาเมนูระบบ" placeholder="ค้นหาเมนูระบบ..." value={menuSearch} onChange={(event) => setMenuSearch(event.target.value)} className="h-10 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] pl-9 pr-3 text-sm outline-none focus:border-[var(--accent)]" /></div>
      <nav aria-label="เมนูหลัก" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">{groups.map((group, index) => {
        const items = filtered.filter((item) => group.hrefs.includes(item.href));
        const showHome = index === 0 && (!search || 'หน้าแรก dashboard'.includes(search));
        const showPosLink = index === 0 && showPos && (!search || 'pos ขายหน้าร้าน'.includes(search));
        if (!items.length && !showHome && !showPosLink) return null;
        const itemClass = (href: string) => pathname === href ? 'flex items-center gap-3 rounded-lg border-l-4 border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2.5 text-sm font-semibold' : 'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]';
        return <div key={group.title}><p className="px-3 pb-2 text-xs font-semibold text-[var(--text-muted)]">{group.title}</p><div className="space-y-1">
          {showHome && <Link href="/backoffice" aria-current={pathname === '/backoffice' ? 'page' : undefined} onClick={() => setDrawerOpen(false)} className={itemClass('/backoffice')}><LayoutDashboard className="h-4 w-4 shrink-0" />ภาพรวมการดำเนินงาน</Link>}
          {showPosLink && <Link href="/pos" {...newTabProps('/pos')} onClick={() => setDrawerOpen(false)} className={itemClass('/pos')}><ShoppingBasket className="h-4 w-4 shrink-0" />POS ขายหน้าร้าน</Link>}
          {items.map(({ href, title, icon: Icon }) => <Link key={href} href={href} {...newTabProps(href)} aria-current={pathname === href ? 'page' : undefined} onClick={() => setDrawerOpen(false)} className={itemClass(href)}><Icon className="h-4 w-4 shrink-0" />{title}</Link>)}
        </div></div>;
      })}</nav>
      <div className="border-t border-[var(--border-soft)] p-3"><div className="flex items-center gap-3 rounded-lg border-l-4 border-[var(--cut-accent)] bg-[var(--bg-subtle)] p-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{session?.user.fullName || 'ผู้ใช้งาน'}</p><p className="truncate text-xs text-[var(--text-secondary)]">{role || '-'} · {session?.user.branchCode || '-'}</p></div><button type="button" title="ออกจากระบบ" aria-label="ออกจากระบบ" className="rounded-lg p-2 hover:bg-[var(--bg-surface)]" onClick={onLogout}><LogOut className="h-4 w-4" /></button></div></div>
    </aside>
    <nav aria-label="เมนูมือถือ" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-2 lg:hidden"><Link href="/backoffice" className="flex flex-col items-center gap-1 px-2 text-xs font-semibold"><LayoutDashboard className="h-5 w-5" />หน้าแรก</Link>{showPos && <Link href="/pos" {...newTabProps('/pos')} className="flex flex-col items-center gap-1 px-2 text-xs text-[var(--text-secondary)]"><ShoppingBasket className="h-5 w-5" />POS</Link>}{role === 'KITCHEN_PREP' ? <Link href="/backoffice/kitchen" {...newTabProps('/backoffice/kitchen')} className="flex flex-col items-center gap-1 px-2 text-xs text-[var(--text-secondary)]"><ClipboardList className="h-5 w-5" />คิวครัว</Link> : visible.some((item) => item.href === '/backoffice/orders') && <Link href="/backoffice/orders" {...newTabProps('/backoffice/orders')} className="flex flex-col items-center gap-1 px-2 text-xs text-[var(--text-secondary)]"><ReceiptText className="h-5 w-5" />ออเดอร์</Link>}<button type="button" onClick={() => setDrawerOpen(true)} className="flex flex-col items-center gap-1 px-2 text-xs text-[var(--text-secondary)]"><Menu className="h-5 w-5" />เมนู</button></nav>
  </>;
}