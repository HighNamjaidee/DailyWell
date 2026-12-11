'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { ChevronDown, Leaf, LogOut, MapPin, Menu, Search, Store } from 'lucide-react';
import { apiRequest, getSession, setSession, type AuthSession } from '@/lib/api';
import { roleForView, setRoleView, useRoleView } from '@/lib/role-view';
import { RoleViewControl } from './role-view-control';

type MenuItem = { href: string; title: string; detail: string; icon: string };
type SidebarMode = 'expanded' | 'rail' | 'hidden';
type ShopPermissions = Record<string, { view?: boolean }>;
type Branch = { branch_code: string; branch_name: string };
type SelectableShop = { shop_code: string; shop_name: string };
const SIDEBAR_MODE_KEY = 'dailywell-sidebar-mode';
const SIDEBAR_COLLAPSED_KEY = 'dailywell-sidebar-collapsed';

function getSidebarModeSnapshot(): SidebarMode {
  const savedMode = window.localStorage.getItem(SIDEBAR_MODE_KEY);
  if (savedMode === 'expanded' || savedMode === 'rail' || savedMode === 'hidden') return savedMode;
  return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true' ? 'rail' : 'expanded';
}

function subscribeToSidebarMode(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener('dailywell-sidebar-mode-change', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('dailywell-sidebar-mode-change', callback);
  };
}

function getServerSidebarModeSnapshot(): SidebarMode {
  return 'expanded';
}

function subscribeToHash(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}
function getHashSnapshot() {
  return window.location.hash;
}
export const sections: MenuItem[] = [
  { href: '/backoffice/catalog', title: 'รายการอาหาร', detail: 'เมนู วัตถุดิบ สูตรและต้นทุน', icon: '🥗' },
  { href: '/backoffice/ingredients', title: 'วัตถุดิบ', detail: 'รายการวัตถุดิบและหน่วย', icon: '🥬' },
  { href: '/backoffice/packaging', title: 'บรรจุภัณฑ์', detail: 'รายการบรรจุภัณฑ์และหน่วย', icon: '📦' },
  { href: '/backoffice/inventory', title: 'สต็อกและโอนย้าย', detail: 'รับเข้า ปรับสต็อก และโอนสาขา', icon: '📋' },
  { href: '/backoffice/reports#daily-report', title: 'รายงานประจำวัน', detail: 'ยอดขาย จำนวนบิล และส่วนลดวันนี้', icon: '📅' },
  { href: '/backoffice/reports#monthly-report', title: 'รายงานประจำเดือน', detail: 'เป้าขายรายเดือนและจุดคุ้มทุน', icon: '🗓️' },
  { href: '/backoffice/reports#annual-report', title: 'รายงานประจำปี', detail: 'สรุปการเงินย้อนหลัง 12 เดือน และ BEP', icon: '📈' },
  { href: '/backoffice/themes', title: 'ตั้งค่าธีม', detail: 'ธีมและรูปแบบหน้าร้าน', icon: '🎨' },
  { href: '/backoffice/orders', title: 'Orders', detail: 'บิล ยืนยัน โอนเงิน และปิดกะ', icon: '🧾' },
  { href: '/backoffice/kitchen', title: 'Kitchen', detail: 'คิวเตรียมออเดอร์', icon: '👨‍🍳' },
  { href: '/backoffice/delivery', title: 'Delivery', detail: 'LINE MAN, GrabFood และ settlement', icon: '🛵' },
  { href: '/backoffice/members', title: 'Members', detail: 'ค้นหาสมาชิก แต้ม และแพ็กเกจ', icon: '🪪' },
  { href: '/backoffice/shop#profile', title: 'ข้อมูลร้าน', detail: 'ดูและแก้ไขข้อมูลโปรไฟล์ร้าน', icon: '🎨' },
  { href: '/backoffice/shop#management', title: 'จัดการร้านและสาขา', detail: 'จัดการร้าน สาขา แผนและสถานะ', icon: '🏪' },
  { href: '/backoffice/shop', title: 'ตั้งค่าระบบ', detail: 'จัดการร้าน ธีมเริ่มต้น และตรวจสอบสลิป', icon: '⚙️' },
  { href: '/backoffice/users', title: 'ผู้ใช้และสิทธิ์', detail: 'จัดการบัญชีผู้ใช้ บทบาท และสาขา', icon: '🔐' },
  { href: '/backoffice/reports-settings', title: 'ตั้งค่า', detail: 'การตั้งค่าร้านและจัดการผู้ใช้', icon: '⚙️' },
  { href: '/backoffice/excel', title: 'นำเข้าและส่งออกข้อมูล', detail: 'Import, Export และ Sync Jobs', icon: '⇄' },
  { href: '/backoffice/payment-settings', title: 'ช่องทางการจ่ายเงิน', detail: 'บัญชีธนาคาร พร้อมเพย์ และ QR', icon: '💳' },
  { href: '/backoffice/bill-settings', title: 'รูปแบบบิลและใบเสร็จ', detail: 'หัวบิล ภาษี QR และตัวอย่างใบเสร็จ', icon: '🧾' },
  { href: '/backoffice/device-settings', title: 'อุปกรณ์และการเชื่อมต่อ', detail: 'จัดการเครื่องพิมพ์และเชื่อมต่ออัตโนมัติ', icon: '🖨️' },
  { href: '/backoffice/promo-settings', title: 'โปรโมชันและเมนูแนะนำ', detail: 'ตั้งค่าโปรโมชันและหน้าพรีวิวลูกค้า', icon: '🏷️' },
];

export function newTabProps(href: string) {
  return href === '/backoffice/kitchen' ? { target: '_blank', rel: 'opener' } : {};
}

export function visibleSections(role: string | undefined) {
  return sections.filter(({ href }) => {
    if (role === 'CASHIER') return ['/backoffice/orders', '/backoffice/delivery', '/backoffice/promo-settings'].includes(href);
    if (role === 'KITCHEN_PREP') return ['/backoffice/kitchen', '/backoffice/catalog', '/backoffice/ingredients', '/backoffice/packaging', '/backoffice/inventory', '/backoffice/themes'].includes(href);
    if (role === 'MANAGER') return !['/backoffice/shop', '/backoffice/system-theme', '/backoffice/system-slip', '/backoffice/payment-settings'].includes(href);
    if (role === 'OWNER') return !['/backoffice/shop', '/backoffice/system-theme', '/backoffice/system-slip'].includes(href);
    if (role === 'SUPER_ADMIN') return ![
      '/backoffice/reports-settings',
      '/backoffice/shop#profile',
      '/backoffice/shop#management',
      '/backoffice/system-theme',
      '/backoffice/system-slip',
    ].includes(href);
    return false;
  });
}

export function canOpenPos(role: string | undefined) {
  return ['OWNER', 'MANAGER', 'CASHIER', 'SUPER_ADMIN'].includes(role ?? '');
}

const groups = [
  { title: 'การดำเนินงาน', shortTitle: 'ดำเนินงาน', hrefs: ['/backoffice/orders', '/backoffice/kitchen', '/backoffice/delivery'] },
  { title: 'การจัดการข้อมูล', shortTitle: 'จัดการข้อมูล', hrefs: ['/backoffice/catalog', '/backoffice/ingredients', '/backoffice/packaging', '/backoffice/inventory', '/backoffice/members', '/backoffice/promo-settings'] },
  { title: 'รายงาน', shortTitle: 'รายงาน', hrefs: ['/backoffice/reports#daily-report', '/backoffice/reports#monthly-report', '/backoffice/reports#annual-report'] },
  { title: 'ศูนย์ควบคุมระบบ', shortTitle: 'ศูนย์ควบคุม', hrefs: [
    '/backoffice/shop#profile',
    '/backoffice/shop#management',
    '/backoffice/shop',
    '/backoffice/themes',
    '/backoffice/users',
    '/backoffice/reports-settings',
    '/backoffice/excel',
    '/backoffice/payment-settings',
    '/backoffice/bill-settings',
    '/backoffice/device-settings',
  ] },
];

type Props = {
  children: ReactNode;
  session: AuthSession | null;
  pathname: string;
  pageTitle: string;
  actualRole: string | undefined;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean | ((current: boolean) => boolean)) => void;
  onLogout: () => void;
};

export function BackofficeNavigation({ children, session, pathname, pageTitle, actualRole, drawerOpen, setDrawerOpen, onLogout }: Props) {
  const [menuSearch, setMenuSearch] = useState('');
  const sidebarMode = useSyncExternalStore(subscribeToSidebarMode, getSidebarModeSnapshot, getServerSidebarModeSnapshot);
  const sidebarCollapsed = sidebarMode !== 'expanded';
  function cycleSidebarMode() {
    const current = getSidebarModeSnapshot();
    const next = current === 'expanded' ? 'rail' : current === 'rail' ? 'hidden' : 'expanded';
    window.localStorage.setItem(SIDEBAR_MODE_KEY, next);
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next !== 'expanded'));
    window.dispatchEvent(new Event('dailywell-sidebar-mode-change'));
  }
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
      '/backoffice/device-settings': 'pos',
      '/backoffice/delivery': 'delivery',
      '/backoffice/members': 'members',
      '/backoffice/excel': 'excel',
    };
    const key = permissionKey[route];
    return key ? currentShopPermissions[key]?.view === true : true;
  });
  const search = menuSearch.trim().toLowerCase();
  const filtered = visible.filter((item) => `${item.title} ${item.detail}`.toLowerCase().includes(search));
  const isCurrentItem = (href: string) => {
    const [route, anchor] = href.split('#', 2);
    if (pathname !== route) return false;
    if (!anchor) return true;
    return hash ? hash === `#${anchor}` : anchor === 'daily-report' || (route === '/backoffice/shop' && anchor === 'profile');
  };
  const activeItem = visible.find(({ href }) => isCurrentItem(href));
  const pageHeading = activeItem?.title || pageTitle;
  const pageCategory = groups.find((group) => activeItem && group.hrefs.includes(activeItem.href))?.title
    || (pathname === '/backoffice' ? 'การดำเนินงาน' : 'การจัดการข้อมูล');
  const canSwitchShop = actualRole === 'SUPER_ADMIN' && !roleView;
  const activeShopName = currentBranding?.brand_name || currentBranding?.shop_name
    || selectableShops.find((shop) => shop.shop_code === session?.user.shopCode)?.shop_name
    || session?.user.shopCode
    || '';
  const shopOptions = selectableShops.some((shop) => shop.shop_code === session?.user.shopCode)
    ? selectableShops
    : session?.user.shopCode
      ? [...selectableShops, { shop_code: session.user.shopCode, shop_name: activeShopName }]
      : selectableShops;
  const currentBranchName = branches.find((branch) => branch.branch_code === session?.user.branchCode)?.branch_name
    || (session?.user.branchCode === 'ALL' ? 'ทุกสาขา' : session?.user.branchCode || '');
  const branchSelectOptions = branches.length > 1
    ? [{ branch_code: 'ALL', branch_name: 'ทุกสาขา' }, ...branches.filter((branch) => branch.branch_code !== 'ALL')]
    : branches;
  const branchSelectValue = branchSelectOptions.some((branch) => branch.branch_code === session?.user.branchCode)
    ? session?.user.branchCode || ''
    : session?.user.branchCode || '';
  function handlePosClick(event: MouseEvent<HTMLAnchorElement>) {
    if (!session?.user.branchCode || session.user.branchCode === 'ALL') {
      event.preventDefault();
      window.alert('กรุณาเลือกสาขาจากเมนูหลักก่อนเข้าใช้งาน POS');
      return;
    }
    setDrawerOpen(false);
  }
  const showPos = canOpenPos(role);
  function toggleSidebar() {
    if (window.innerWidth < 1024) {
      setDrawerOpen((current) => !current);
      return;
    }
    cycleSidebarMode();
  }
  const branchFallback = session?.user.branchCode && !branchSelectOptions.some((branch) => branch.branch_code === session.user.branchCode)
    ? [{ branch_code: session.user.branchCode, branch_name: currentBranchName }]
    : [];
  const logo = validIcon && iconUrl && failedIcon !== iconUrl
    ? <Image src={iconUrl} alt="" fill sizes="36px" unoptimized className="object-cover" onError={() => setFailedIcon(iconUrl)} />
    : <Leaf className="h-5 w-5 text-[var(--dw-shell-brand-primary)]" />;

  return (
    <div className="dw-backoffice-shell flex h-dvh flex-col overflow-hidden">
      <header className="dw-shell-topbar z-[60] h-16 shrink-0 border-b border-[var(--cut-border)] text-[var(--dw-shell-topbar-text)] shadow-[var(--shadow-card)]">
        <div className="mx-auto flex h-full max-w-[1800px] items-center justify-between gap-2 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button type="button" aria-label={drawerOpen ? 'ปิดเมนูทั้งหมด' : sidebarMode === 'expanded' ? 'ย่อแถบเมนู' : sidebarMode === 'rail' ? 'ซ่อนแถบเมนู' : 'แสดงแถบเมนู'} title="สลับรูปแบบแถบเมนู (ขยายเต็ม / ย่อไอคอน / ซ่อน)" onClick={toggleSidebar} className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-elem)] border border-[var(--dw-shell-topbar-control-border)] bg-[var(--dw-shell-topbar-control-bg)] transition hover:bg-[var(--dw-shell-topbar-control-hover)]">
              <Menu className="h-4 w-4" />
            </button>
            <Link href="/backoffice/catalog" className="flex shrink-0 items-center gap-2" aria-label="Daily Well หน้ารายการอาหาร">
              <span className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-[var(--radius-elem)] border border-[var(--dw-shell-topbar-control-border)] bg-[var(--dw-shell-brand-soft)]">{logo}</span>
              <span className="hidden leading-tight md:block"><span className="block text-sm font-extrabold tracking-tight">Daily Well</span><span className="block text-[10px] font-medium text-[var(--dw-shell-topbar-muted)]">Restaurant OS</span></span>
            </Link>
            <span className="mx-0.5 hidden h-6 w-px bg-[var(--dw-shell-topbar-control-border)] sm:block" />
            <label className="relative flex min-w-0 items-center gap-1.5 rounded-[var(--radius-elem)] border border-[var(--dw-shell-topbar-control-border)] bg-[var(--dw-shell-topbar-control-bg)] px-2 py-1.5 sm:px-2.5">
              <Store className={`h-3.5 w-3.5 shrink-0 ${canSwitchShop ? 'text-emerald-300' : 'text-amber-300'}`} />
              <span className="sr-only">เลือกร้านที่กำลังดู</span>
              <select aria-label="เลือกร้านที่กำลังดู" value={session?.user.shopCode || ''} disabled={!canSwitchShop || switchingContext} onChange={(event) => void switchShop(event.target.value)} className="dw-shell-context-select max-w-[105px] cursor-pointer truncate bg-transparent text-xs font-semibold text-[var(--dw-shell-topbar-text)] outline-none disabled:cursor-not-allowed disabled:opacity-75 sm:max-w-[180px]">
                {!shopOptions.some((shop) => shop.shop_code === session?.user.shopCode) && <option value="">เลือกร้าน</option>}
                {shopOptions.map((shop) => <option key={shop.shop_code} value={shop.shop_code} className="text-stone-900">{shop.shop_name}</option>)}
              </select>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--dw-shell-topbar-muted)]" />
            </label>
            <label className="relative flex min-w-0 items-center gap-1.5 rounded-[var(--radius-elem)] border border-[var(--dw-shell-topbar-control-border)] bg-[var(--dw-shell-topbar-control-bg)] px-2 py-1.5 sm:px-2.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
              <span className="sr-only">เลือกสาขา</span>
              <select aria-label="เลือกสาขา" value={branchSelectValue} disabled={branches.length < 2 || switchingContext} onChange={(event) => void switchBranch(event.target.value)} className="dw-shell-context-select max-w-[90px] cursor-pointer truncate bg-transparent text-xs font-semibold text-[var(--dw-shell-topbar-text)] outline-none disabled:cursor-default disabled:opacity-90 sm:max-w-[160px]">
                {branchFallback.map((branch) => <option key={branch.branch_code} value={branch.branch_code} className="text-stone-900">{branch.branch_code} · {branch.branch_name}</option>)}
                {branchSelectOptions.map((branch) => <option key={branch.branch_code} value={branch.branch_code} className="text-stone-900">{branch.branch_code === 'ALL' ? 'ทุกสาขา' : `${branch.branch_code} · ${branch.branch_name}`}</option>)}
                {!branchFallback.length && !branchSelectOptions.length && session?.user.branchCode && <option value={session.user.branchCode} className="text-stone-900">{currentBranchName}</option>}
              </select>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--dw-shell-topbar-muted)]" />
            </label>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {actualRole === 'SUPER_ADMIN' && <span className="hidden items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-400/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 lg:flex"><span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" />Role Preview Mode</span>}
            <RoleViewControl isSuperAdmin={actualRole === 'SUPER_ADMIN'} variant="header" />
            {actualRole !== 'SUPER_ADMIN' && <span className="hidden rounded-full border border-[var(--dw-shell-topbar-control-border)] bg-[var(--dw-shell-topbar-control-bg)] px-3 py-2 text-xs font-bold sm:inline-flex">{actualRole || '-'}</span>}
          </div>
        </div>
      </header>

      {contextError && <p role="alert" className="z-20 border-b border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-800">{contextError}</p>}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {drawerOpen && <button type="button" className="fixed inset-x-0 bottom-0 top-16 z-40 bg-black/40 lg:hidden" aria-label="ปิดเมนู" onClick={() => setDrawerOpen(false)} />}
        <aside aria-hidden={sidebarMode === 'hidden' && !drawerOpen} className={`fixed bottom-0 left-0 top-16 z-50 flex w-[260px] flex-col overflow-hidden border-r border-[var(--dw-shell-surface-border)] bg-[var(--dw-shell-surface-card)] transition-[width,transform] duration-300 lg:relative lg:inset-auto lg:h-full lg:translate-x-0 ${sidebarMode === 'expanded' ? 'lg:w-[260px]' : sidebarMode === 'rail' ? 'lg:w-[72px]' : 'lg:invisible lg:w-0 lg:border-r-0'} ${drawerOpen ? 'translate-x-0' : '-translate-x-full'}`}>
          <div className={`px-3.5 pt-3 ${sidebarCollapsed ? 'lg:hidden' : ''}`}><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--dw-shell-surface-muted)]" /><input aria-label="ค้นหาเมนูระบบ" placeholder="ค้นหาเมนูทั้งหมด..." value={menuSearch} onChange={(event) => setMenuSearch(event.target.value)} className="h-10 w-full rounded-[var(--radius-elem)] border border-[var(--dw-shell-surface-border)] bg-[var(--dw-shell-surface-warm)] pl-9 pr-9 text-[87.5%] text-[var(--dw-shell-surface-text)] outline-none transition focus:border-[var(--dw-shell-brand-primary)]" />{menuSearch && <button type="button" aria-label="ล้างการค้นหา" onClick={() => setMenuSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 hover:bg-[var(--dw-shell-brand-soft)]">×</button>}</div></div>
          <nav aria-label="เมนูหลัก" className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-2.5 py-3">
            {groups.map((group, index) => {
              const items = filtered.filter((item) => group.hrefs.includes(item.href));
              const showHome = index === 0 && (!search || 'ภาพรวมการดำเนินงาน dashboard'.includes(search));
              const showPosLink = index === 0 && showPos && (!search || 'pos ขายหน้าร้าน'.includes(search));
              if (!items.length && !showHome && !showPosLink) return null;
              const itemClass = (href: string) => [
                'group relative flex w-full items-center rounded-[var(--radius-elem)] transition',
                isCurrentItem(href)
                  ? 'bg-[var(--dw-shell-brand-primary)] font-bold text-[var(--on-accent)] shadow-[var(--shadow-elem)]'
                  : 'text-[var(--dw-shell-surface-text)] hover:bg-[var(--dw-shell-brand-soft)]',
                sidebarMode === 'rail' ? 'justify-center px-0 py-2.5' : 'gap-2.5 px-3 py-2.5 text-left',
              ].join(' ');
              const renderLink = (href: string, title: string, icon: string, current = isCurrentItem(href)) => (
                <Link key={href} href={href} aria-label={sidebarMode === 'rail' ? title : undefined} title={sidebarMode === 'rail' ? title : undefined} {...newTabProps(href)} aria-current={current ? 'page' : undefined} onClick={() => setDrawerOpen(false)} className={itemClass(href)}>
                  <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center text-[100%] leading-none">{icon}</span>
                  {sidebarMode !== 'rail' && <span className="truncate text-[87.5%]">{title}</span>}
                  {sidebarMode === 'rail' && <span aria-hidden="true" className="pointer-events-none fixed left-[78px] z-[70] hidden whitespace-nowrap rounded-[var(--radius-elem)] border border-white/15 bg-[var(--dw-shell-brand-dark)] px-3 py-1.5 text-[87.5%] font-semibold text-white shadow-[var(--shadow-elem)] group-hover:block group-focus-visible:block">{title}</span>}
                </Link>
              );
              return (
                <section key={group.title} aria-label={group.title}>
                  <p className={`mb-1.5 px-2.5 text-[75%] font-extrabold uppercase tracking-wider text-[var(--dw-shell-surface-muted)] ${sidebarMode === 'rail' ? 'border-t border-[var(--dw-shell-surface-border)] pt-2 text-center text-[62.5%] first:border-t-0' : 'pt-1'}`}>{sidebarMode === 'rail' ? group.shortTitle : group.title}</p>
                  <div className="space-y-0.5">
                    {showHome && renderLink('/backoffice', 'ภาพรวมการดำเนินงาน', '📊', pathname === '/backoffice')}
                    {showPosLink && <Link href="/pos" aria-label="POS ขายหน้าร้าน" title={sidebarMode === 'rail' ? 'POS ขายหน้าร้าน' : undefined} {...newTabProps('/pos')} onClick={handlePosClick} className={itemClass('/pos')}><span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center text-[100%] leading-none">🖥️</span>{sidebarMode !== 'rail' && <span className="truncate text-[87.5%]">POS</span>}</Link>}
                    {items.map(({ href, title, icon }) => renderLink(href, title, icon))}
                  </div>
                </section>
              );
            })}
          </nav>

          <footer className={`shrink-0 border-t border-[var(--dw-shell-surface-border)] bg-[var(--dw-shell-surface-warm)] ${sidebarMode === 'rail' ? 'p-2 lg:p-2' : 'p-3'}`}>
            <div className={`flex items-center gap-2.5 ${sidebarMode === 'rail' ? 'lg:flex-col lg:justify-center' : ''}`}>
              <div title={session?.user.fullName || 'ผู้ใช้งาน'} className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/20 bg-[var(--dw-shell-brand-primary)] text-[87.5%] font-extrabold text-[var(--on-accent)]">
                {(session?.user.fullName || 'ผู้').slice(0, 2)}
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--dw-shell-surface-card)]" title="ออนไลน์" />
              </div>
              <div className={`min-w-0 flex-1 ${sidebarMode === 'rail' ? 'lg:hidden' : ''}`}><p className="truncate text-[87.5%] font-bold text-[var(--dw-shell-surface-text)]">{session?.user.fullName || 'ผู้ใช้งาน'}</p><p className="truncate text-[75%] text-[var(--dw-shell-surface-muted)]">{role || '-'} · {currentBranchName || '-'}</p></div>
              <button type="button" title="ออกจากระบบ" aria-label="ออกจากระบบ" className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-elem)] border border-[var(--dw-shell-surface-border)] bg-[var(--dw-shell-surface-card)] text-[var(--dw-shell-surface-muted)] transition hover:border-red-300 hover:bg-red-50 hover:text-red-700" onClick={onLogout}><LogOut className="h-4 w-4" /></button>
            </div>
          </footer>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--dw-shell-surface-bg)]">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--dw-shell-surface-border)] bg-[var(--dw-shell-surface-card)]/90 px-4 py-2.5 backdrop-blur-sm sm:px-6">
            <div className="flex min-w-0 items-center gap-2 text-xs"><span className="truncate font-medium text-[var(--dw-shell-surface-muted)]">{pageCategory}</span><span className="text-[var(--dw-shell-surface-muted)]">/</span><span className="truncate font-bold text-[var(--dw-shell-surface-text)]">{pageHeading}</span></div>
            <div className="flex min-w-0 items-center gap-2 text-[11px] text-[var(--dw-shell-surface-muted)]">
              <span title={activeShopName} className="max-w-[42vw] truncate rounded-full border border-[var(--dw-shell-surface-border)] bg-[var(--dw-shell-brand-soft)] px-2.5 py-0.5 font-semibold text-[var(--dw-shell-surface-text)] sm:max-w-[240px]">{activeShopName || 'ร้านที่กำลังดู'}</span>
              <span title={currentBranchName} className="max-w-[42vw] truncate rounded-full border border-[var(--dw-shell-surface-border)] bg-[var(--dw-shell-surface-warm)] px-2.5 py-0.5 font-semibold text-[var(--dw-shell-brand-primary)] sm:max-w-[240px]">{currentBranchName || 'สาขาที่กำลังดู'}</span>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </div>
      </div>
    </div>
  );
}