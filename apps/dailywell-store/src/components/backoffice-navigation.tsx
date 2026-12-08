'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { Boxes, Carrot, ChartNoAxesCombined, Check, ChevronDown, ClipboardList, CreditCard, FileSpreadsheet, Gift, LayoutDashboard, Leaf, LogOut, MapPin, Menu, Package, Palette, ReceiptText, Search, ShoppingBasket, Store, Truck, UserRound, Warehouse, X, type LucideIcon } from 'lucide-react';
import { apiRequest, getSession, setSession, type AuthSession } from '@/lib/api';
import { roleForView, setRoleView, useRoleView } from '@/lib/role-view';

type MenuItem = { href: string; title: string; detail: string; icon: LucideIcon };
type ShopPermissions = Record<string, { view?: boolean }>;
type Branch = { branch_code: string; branch_name: string };
type SelectableShop = { shop_code: string; shop_name: string };
function subscribeToHash(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}
function getHashSnapshot() {
  return window.location.hash;
}
export const sections: MenuItem[] = [
  { href: '/backoffice/catalog', title: 'Catalog & BOM', detail: 'เมนู วัตถุดิบ สูตรและต้นทุน', icon: Boxes },
  { href: '/backoffice/ingredients', title: 'วัตถุดิบ', detail: 'รายการวัตถุดิบและหน่วย', icon: Carrot },
  { href: '/backoffice/packaging', title: 'บรรจุภัณฑ์', detail: 'รายการบรรจุภัณฑ์และหน่วย', icon: Package },
  { href: '/backoffice/inventory', title: 'สต็อกและโอนย้าย', detail: 'รับเข้า ปรับสต็อก และโอนสาขา', icon: Warehouse },
  { href: '/backoffice/reports#daily-report', title: 'รายงานประจำวัน', detail: 'ยอดขาย จำนวนบิล และส่วนลดวันนี้', icon: ChartNoAxesCombined },
  { href: '/backoffice/reports#annual-report', title: 'รายงานประจำปี', detail: 'สรุปการเงินย้อนหลัง 12 เดือน และ BEP', icon: ChartNoAxesCombined },
  { href: '/backoffice/themes', title: 'ตั้งค่าธีม', detail: 'ธีมและรูปแบบหน้าร้าน', icon: Palette },
  { href: '/backoffice/system-theme', title: 'ตั้งค่าธีมเริ่มต้น', detail: 'ธีมเริ่มต้นสำหรับร้านใหม่และระบบ', icon: Palette },
  { href: '/backoffice/orders', title: 'Orders', detail: 'บิล ยืนยัน โอนเงิน และปิดกะ', icon: ReceiptText },
  { href: '/backoffice/kitchen', title: 'Kitchen', detail: 'คิวเตรียมออเดอร์', icon: ClipboardList },
  { href: '/backoffice/delivery', title: 'Delivery', detail: 'LINE MAN, GrabFood และ settlement', icon: Truck },
  { href: '/backoffice/members', title: 'Members', detail: 'ค้นหาสมาชิก แต้ม และแพ็กเกจ', icon: UserRound },
  { href: '/backoffice/shop#profile', title: 'ข้อมูลร้าน', detail: 'ดูและแก้ไขข้อมูลโปรไฟล์ร้าน', icon: Store },
  { href: '/backoffice/shop#management', title: 'จัดการร้านและสาขา', detail: 'จัดการร้าน สาขา แผนและสถานะ', icon: Store },
  { href: '/backoffice/users', title: 'ผู้ใช้และสิทธิ์', detail: 'จัดการบัญชีผู้ใช้ บทบาท และสาขา', icon: UserRound },
  { href: '/backoffice/reports-settings', title: 'ตั้งค่า', detail: 'การตั้งค่าร้านและจัดการผู้ใช้', icon: ChartNoAxesCombined },
  { href: '/backoffice/excel', title: 'นำเข้าและส่งออกข้อมูล', detail: 'Import, Export และ Sync Jobs', icon: FileSpreadsheet },
  { href: '/backoffice/payment-settings', title: 'ช่องทางการจ่ายเงิน', detail: 'บัญชีธนาคาร พร้อมเพย์ และ QR', icon: CreditCard },
  { href: '/backoffice/promo-settings', title: 'โปรโมชันและเมนูแนะนำ', detail: 'ตั้งค่าโปรโมชันและหน้าพรีวิวลูกค้า', icon: Gift },
];

export function newTabProps(href: string) {
  return ['/pos', '/backoffice/kitchen'].includes(href) ? { target: '_blank', rel: 'opener' } : {};
}

export function visibleSections(role: string | undefined) {
  return sections.filter(({ href }) => {
    if (role === 'CASHIER') return ['/backoffice/orders', '/backoffice/delivery'].includes(href);
    if (role === 'KITCHEN_PREP') return ['/backoffice/kitchen', '/backoffice/catalog', '/backoffice/ingredients', '/backoffice/packaging', '/backoffice/inventory', '/backoffice/themes'].includes(href);
    if (role === 'MANAGER') return !['/backoffice/shop', '/backoffice/system-theme', '/backoffice/payment-settings', '/backoffice/promo-settings'].includes(href);
    if (role === 'OWNER') return !['/backoffice/system-theme'].includes(href);
    if (role === 'SUPER_ADMIN') return !['/backoffice/reports-settings'].includes(href);
    return false;
  });
}

export function canOpenPos(role: string | undefined) {
  return ['OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN'].includes(role ?? '');
}

const groups = [
  { title: 'ภาพรวมและจุดขายหน้าร้าน', hrefs: ['/backoffice/orders', '/backoffice/kitchen', '/backoffice/delivery'] },
  { title: 'เมนู สต็อก และสมาชิก', hrefs: ['/backoffice/catalog', '/backoffice/ingredients', '/backoffice/packaging', '/backoffice/inventory', '/backoffice/members'] },
  { title: 'รายงาน', hrefs: ['/backoffice/reports#daily-report', '/backoffice/reports#annual-report'] },
  { title: 'ศูนย์ควบคุมระบบ', hrefs: [
    '/backoffice/shop#profile',
    '/backoffice/shop#management',
    '/backoffice/themes',
    '/backoffice/users',
    '/backoffice/system-theme',
    '/backoffice/excel',
    '/backoffice/payment-settings',
    '/backoffice/promo-settings',
  ] },
];

type Props = { session: AuthSession | null; pathname: string; drawerOpen: boolean; setDrawerOpen: (open: boolean) => void; onLogout: () => void };

export function BackofficeNavigation({ session, pathname, drawerOpen, setDrawerOpen, onLogout }: Props) {
  const [menuSearch, setMenuSearch] = useState('');
  const [branchOptions, setBranchOptions] = useState<{ shopCode: string; branches: Branch[] } | null>(null);
  const [selectableShops, setSelectableShops] = useState<SelectableShop[]>([]);
  const [switchingContext, setSwitchingContext] = useState(false);
  const [contextError, setContextError] = useState('');
  const roleView = useRoleView();
  const hash = useSyncExternalStore(subscribeToHash, getHashSnapshot, () => '');
  const [branding, setBranding] = useState<{ shop_code: string; shop_name: string; brand_name: string; shop_icon_url: string | null } | null>(null);
  const [failedIcon, setFailedIcon] = useState('');
  const [shopPermissions, setShopPermissions] = useState<{ shopCode: string; permissions: ShopPermissions } | null>(null);
  const branches = branchOptions && session?.user.shopCode && branchOptions.shopCode === session.user.shopCode
    ? branchOptions.branches
    : [];
  useEffect(() => {
    if (!session?.user.userCode || !session.user.shopCode) return;
    let active = true;
    apiRequest<Branch[]>('/branches')
      .then((result) => {
        if (active) {
          setBranchOptions({ shopCode: session.user.shopCode, branches: Array.isArray(result) ? result : [] });
          setContextError('');
        }
      })
      .catch((error: unknown) => {
        console.error('Unable to load branches for navigation', error);
        if (active) setContextError(error instanceof Error ? error.message : 'ไม่สามารถโหลดสาขาได้');
      });
    return () => { active = false; };
  }, [session?.user.userCode, session?.user.shopCode]);
  useEffect(() => {
    if (roleForView(session?.user.role, roleView) !== 'SUPER_ADMIN' || roleView) return;
    let active = true;
    apiRequest<SelectableShop[]>('/auth/selectable-shops')
      .then((result) => { if (active) setSelectableShops(Array.isArray(result) ? result : []); })
      .catch((error: unknown) => {
        console.error('Unable to load selectable shops for navigation', error);
        if (active) setContextError(error instanceof Error ? error.message : 'ไม่สามารถโหลดรายชื่อร้านได้');
      });
    return () => { active = false; };
  }, [roleView, session?.user.role, session?.user.userCode]);
  async function switchShop(shopCode: string) {
    const current = getSession();
    if (!current || switchingContext || !shopCode || shopCode === current.user.shopCode) return;
    setSwitchingContext(true);
    setContextError('');
    try {
      const updated = await apiRequest<AuthSession>('/auth/switch-shop', {
        method: 'POST',
        body: JSON.stringify({ shopCode }),
      });
      if (!updated.accessToken || updated.user.shopCode !== shopCode || updated.user.branchCode !== 'ALL') {
        throw new Error('ข้อมูลร้านที่ได้รับไม่ถูกต้อง');
      }
      const latest = getSession();
      if (!latest || latest.user.userCode !== current.user.userCode || latest.user.shopCode !== current.user.shopCode) return;
      setSession(updated);
    } catch (error) {
      setContextError(error instanceof Error ? error.message : 'สลับร้านไม่สำเร็จ');
    } finally {
      setSwitchingContext(false);
    }
  }
  async function switchBranch(branchCode: string) {
    const current = getSession();
    if (!current || switchingContext || branchCode === current.user.branchCode) return;
    setSwitchingContext(true);
    setContextError('');
    try {
      const updated = await apiRequest<AuthSession & { roleViewAccessToken?: string }>('/auth/switch-branch', {
        method: 'POST',
        body: JSON.stringify({ branchCode }),
      });
      const latest = getSession();
      if (!latest || latest.user.userCode !== current.user.userCode || latest.user.shopCode !== current.user.shopCode || latest.user.branchCode !== current.user.branchCode) return;
      if (!updated.accessToken || updated.user?.userCode !== current.user.userCode || updated.user.shopCode !== current.user.shopCode || updated.user.branchCode !== branchCode) {
        throw new Error('ข้อมูลสาขาที่ได้รับไม่ถูกต้อง');
      }
      const { roleViewAccessToken, ...updatedSession } = updated;
      setSession(updatedSession);
      if (roleView && roleViewAccessToken) setRoleView(roleView, roleViewAccessToken);
    } catch (error) {
      setContextError(error instanceof Error ? error.message : 'สลับสาขาไม่สำเร็จ');
    } finally {
      setSwitchingContext(false);
    }
  }
  useEffect(() => {
    if (session?.user.role !== 'SUPER_ADMIN' || !session.user.shopCode) {
      return;
    }
    let active = true;
    const shopCode = session.user.shopCode;
    apiRequest<ShopPermissions>('/auth/permissions')
      .then((permissions) => { if (active) setShopPermissions({ shopCode, permissions }); })
      .catch((error: unknown) => {
        console.error('Unable to load shop permissions for navigation', error);
        if (active) setShopPermissions({ shopCode, permissions: {} });
      });
    return () => { active = false; };
  }, [session?.user.role, session?.user.shopCode]);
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
  const actualRole = session?.user.role;
  const role = roleForView(actualRole, roleView);
  const currentBranding = branding?.shop_code === session?.user.shopCode ? branding : null;
  const iconUrl = currentBranding?.shop_icon_url;
  let validIcon = false;
  try { const url = new URL(iconUrl || ''); validIcon = ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password; } catch { validIcon = false; }
  const currentShopPermissions = shopPermissions && shopPermissions.shopCode === session?.user.shopCode
    ? shopPermissions.permissions
    : null;
  const visible = visibleSections(role).filter(({ href }) => {
    const route = href.split('#', 1)[0];
    if (session?.user.role !== 'SUPER_ADMIN' ||
        route === '/backoffice/shop' ||
        route === '/backoffice/reports-settings' ||
        route === '/backoffice/orders') return true;
    if (!currentShopPermissions) return false;
    const permissionKey: Record<string, string> = {
      '/backoffice/catalog': 'catalog',
      '/backoffice/ingredients': 'catalog',
      '/backoffice/packaging': 'catalog',
      '/backoffice/inventory': 'inventory',
      '/backoffice/reports': 'reports',
      '/backoffice/themes': 'themes',
      '/backoffice/orders': 'pos',
      '/backoffice/kitchen': 'pos',
      '/backoffice/delivery': 'delivery',
      '/backoffice/members': 'members',
      '/backoffice/excel': 'excel',
    };
    const key = permissionKey[route];
    return key ? currentShopPermissions[key]?.view === true : true;
  });
  function handlePosClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!session?.user.branchCode || session.user.branchCode === 'ALL') {
      event.preventDefault();
      window.alert('กรุณาเลือกสาขาจากเมนูหลักก่อนเข้าใช้งาน POS');
      return;
    }
    setDrawerOpen(false);
  }
  const showPos = canOpenPos(role);
  const search = menuSearch.trim().toLowerCase();
  const filtered = visible.filter((item) => `${item.title} ${item.detail}`.toLowerCase().includes(search));
  return <>
    {drawerOpen && <button type="button" className="fixed inset-0 z-40 bg-black/50 lg:hidden" aria-label="ปิดเมนู" onClick={() => setDrawerOpen(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-80 flex-col border-r border-[var(--border-soft)] bg-[var(--bg-surface)] transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${drawerOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex items-center justify-between border-b border-[var(--border-soft)] px-4 py-3.5"><div className="flex min-w-0 items-center gap-2.5"><div className="relative grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-[var(--accent)] to-[var(--cut-accent-deep)] text-[var(--on-accent)] shadow-sm">{validIcon && iconUrl && failedIcon !== iconUrl ? <Image src={iconUrl} alt={currentBranding?.brand_name || 'ไอคอนร้าน'} fill sizes="40px" unoptimized className="object-cover" onError={() => setFailedIcon(iconUrl)} /> : <Leaf className="h-5 w-5" />}</div><div className="min-w-0"><div className="flex items-center gap-1.5"><p className="text-base font-bold tracking-tight">DailyWell</p><span className="dw-cut-tag px-1.5 py-0.5 text-[10px] font-bold">Store</span></div><p className="truncate text-[11px] text-[var(--text-secondary)]">{currentBranding?.brand_name || currentBranding?.shop_name || session?.user.shopCode || 'Store & Branch Workspace'}</p></div></div><button type="button" className="rounded-lg p-2 hover:bg-[var(--bg-subtle)] lg:hidden" aria-label="ปิดเมนู" onClick={() => setDrawerOpen(false)}><X className="h-5 w-5" /></button></div>
      {(role === 'SUPER_ADMIN' || branches.length > 0) && <section aria-label="บริบทของร้านและสาขา" className="space-y-2.5 border-b border-[var(--border-soft)] bg-[var(--bg-subtle)] p-3.5">
        {role === 'SUPER_ADMIN' && <div className="space-y-1">
          <div className="flex items-center justify-between gap-2"><label htmlFor="sidebar-shop-selector" className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"><Store className="h-3.5 w-3.5 text-[var(--accent)]" />เลือกร้านค้า</label><span className="dw-cut-tag max-w-28 truncate px-2 py-0.5 text-[10px] font-bold">{session?.user.shopCode || '-'}</span></div>
          <div className="relative"><select id="sidebar-shop-selector" aria-label="เลือกร้านที่กำลังดู" value={session?.user.shopCode || ''} disabled={switchingContext} onChange={(event) => void switchShop(event.target.value)} className="h-10 w-full appearance-none rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] py-2 pl-3 pr-9 text-sm font-bold text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-60"><option value="">เลือกร้าน</option>{selectableShops.map((shop) => <option key={shop.shop_code} value={shop.shop_code}>{shop.shop_name}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" /></div>
        </div>}
        {branches.length === 1 && <div className="space-y-1">
          <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"><MapPin className="h-3.5 w-3.5 text-[var(--cut-accent-deep)]" />สาขา</span></div>
          <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-bold text-[var(--text-primary)]">{branches[0].branch_code} · {branches[0].branch_name}</div>
        </div>}
        {branches.length > 1 && <div className="space-y-1">
          <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"><MapPin className="h-3.5 w-3.5 text-[var(--cut-accent-deep)]" />เลือกสาขา</span><span className="truncate text-[10px] font-semibold text-[var(--accent)]">{branches.find((branch) => branch.branch_code === session?.user.branchCode)?.branch_name || (session?.user.branchCode === 'ALL' ? 'ภาพรวมทุกสาขา' : '')}</span></div>
          <div role="group" aria-label="เลือกสาขา" className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-1">
            {[{ branch_code: 'ALL', branch_name: 'ทุกสาขา' }, ...branches.filter((branch) => branch.branch_code !== 'ALL')].map((branch) => {
              const selected = session?.user.branchCode === branch.branch_code;
              return <button key={branch.branch_code} type="button" aria-label={branch.branch_code === 'ALL' ? 'เลือกทุกสาขา' : `เลือกสาขา ${branch.branch_code}`} aria-pressed={selected} title={branch.branch_name} disabled={switchingContext || (branch.branch_code !== 'ALL' && branches.length === 0)} onClick={() => void switchBranch(branch.branch_code)} className={`flex min-h-9 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold transition ${selected ? 'bg-[var(--accent)] text-[var(--on-accent)] shadow-sm' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'} disabled:cursor-not-allowed disabled:opacity-50`}>
                {selected && <Check className="h-3 w-3" />}{branch.branch_code === 'ALL' ? 'ALL' : branch.branch_code}
              </button>;
            })}
          </div>
        </div>}
        {contextError && <p role="alert" className="text-xs text-red-700">{contextError}</p>}
      </section>}
      <div className="px-3.5 pt-3"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" /><input aria-label="ค้นหาเมนูระบบ" placeholder="ค้นหาเมนูทั้งหมด..." value={menuSearch} onChange={(event) => setMenuSearch(event.target.value)} className="h-10 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] pl-9 pr-9 text-sm outline-none transition focus:border-[var(--accent)]" />{menuSearch && <button type="button" aria-label="ล้างการค้นหา" onClick={() => setMenuSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 hover:bg-[var(--bg-surface)]"><X className="h-3.5 w-3.5 text-[var(--text-muted)]" /></button>}</div></div>
      <nav aria-label="เมนูหลัก" className="flex-1 space-y-4 overflow-y-auto px-3.5 py-3">{groups.map((group, index) => {
        const items = filtered.filter((item) => group.hrefs.includes(item.href));
        const showHome = index === 0 && (!search || 'หน้าแรก dashboard'.includes(search));
        const showPosLink = index === 0 && showPos && (!search || 'pos ขายหน้าร้าน'.includes(search));
        if (!items.length && !showHome && !showPosLink) return null;
        const isCurrent = (href: string) => {
          const [route, anchor] = href.split('#', 2);
          if (pathname !== route) return false;
          if (!anchor) return true;
          return hash ? hash === `#${anchor}` : anchor === 'daily-report';
        };
        const itemClass = (href: string) => isCurrent(href) ? 'nav-item active flex items-center gap-2.5 rounded-xl border-l-4 border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-2.5 text-sm font-bold text-[var(--text-primary)] shadow-sm' : 'nav-item flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm text-[var(--text-secondary)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]';
        return <div key={group.title}><p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">{group.title}</p><div className="space-y-1">
          {showHome && <Link href="/backoffice" aria-current={pathname === '/backoffice' ? 'page' : undefined} onClick={() => setDrawerOpen(false)} className={itemClass('/backoffice')}><LayoutDashboard className="h-4 w-4 shrink-0" />ภาพรวมการดำเนินงาน</Link>}
          {showPosLink && <Link href="/pos" {...newTabProps('/pos')} onClick={handlePosClick} className={itemClass('/pos')}><ShoppingBasket className="h-4 w-4 shrink-0" />POS ขายหน้าร้าน</Link>}
          {items.map(({ href, title, icon: Icon }) => <Link key={href} href={href} {...newTabProps(href)} aria-current={isCurrent(href) ? 'page' : undefined} onClick={() => setDrawerOpen(false)} className={itemClass(href)}><Icon className="h-4 w-4 shrink-0" />{title}</Link>)}
        </div></div>;
      })}</nav>
      <div className="border-t border-[var(--border-soft)] p-3.5"><div className="dw-subtle-box flex items-center gap-2.5 p-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--accent)] text-xs font-bold text-[var(--on-accent)]">{(session?.user.fullName || 'ผู้').slice(0, 1)}</div><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold">{session?.user.fullName || 'ผู้ใช้งาน'}</p><p className="truncate text-[11px] text-[var(--text-secondary)]">{role || '-'} · {session?.user.branchCode === 'ALL' ? 'ทุกสาขา' : session?.user.branchCode || '-'}</p></div><button type="button" title="ออกจากระบบ" aria-label="ออกจากระบบ" className="shrink-0 rounded-lg p-2 transition hover:bg-[var(--bg-surface)]" onClick={onLogout}><LogOut className="h-4 w-4" /></button></div></div>
    </aside>
    <nav aria-label="เมนูมือถือ" className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-2 lg:hidden"><Link href="/backoffice" className="flex flex-col items-center gap-1 px-2 text-xs font-semibold"><LayoutDashboard className="h-5 w-5" />หน้าแรก</Link>{showPos && <Link href="/pos" {...newTabProps('/pos')} onClick={handlePosClick} className="flex flex-col items-center gap-1 px-2 text-xs text-[var(--text-secondary)]"><ShoppingBasket className="h-5 w-5" />POS</Link>}{role === 'KITCHEN_PREP' ? <Link href="/backoffice/kitchen" {...newTabProps('/backoffice/kitchen')} className="flex flex-col items-center gap-1 px-2 text-xs text-[var(--text-secondary)]"><ClipboardList className="h-5 w-5" />คิวครัว</Link> : visible.some((item) => item.href === '/backoffice/orders') && <Link href="/backoffice/orders" {...newTabProps('/backoffice/orders')} className="flex flex-col items-center gap-1 px-2 text-xs text-[var(--text-secondary)]"><ReceiptText className="h-5 w-5" />ออเดอร์</Link>}<button type="button" onClick={() => setDrawerOpen(true)} className="flex flex-col items-center gap-1 px-2 text-xs text-[var(--text-secondary)]"><Menu className="h-5 w-5" />เมนู</button></nav>
  </>;
}