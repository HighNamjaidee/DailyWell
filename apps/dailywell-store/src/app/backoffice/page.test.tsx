// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, clearSession, downloadApi, getActualSession, getSession, setSession, type AuthSession } from '@/lib/api';
import BackofficePage from './page';
import BackofficeLayout from './layout';
import { visibleSections } from '@/components/backoffice-navigation';
import { roleForView } from '@/lib/role-view';

const replace = vi.fn();
const router = { replace };
vi.mock('next/link', () => ({ default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a href={href} {...props}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/backoffice' }));
vi.mock('@/lib/api', () => ({ getSession: vi.fn(), getActualSession: vi.fn(), setSession: vi.fn(), setRoleView: vi.fn(), clearSession: vi.fn(), downloadApi: vi.fn(), apiRequest: vi.fn().mockResolvedValue({}) }));

describe('Backoffice navigation permissions', () => {
  const renderDashboard = () => render(<BackofficeLayout><BackofficePage /></BackofficeLayout>);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiRequest).mockReset().mockResolvedValue({});
    vi.mocked(setSession).mockReset();
    vi.mocked(getActualSession).mockImplementation(() => getSession());
  });
  afterEach(() => cleanup());

  it('limits simulated navigation to the selected store role', () => {
    expect(roleForView('OWNER', 'CASHIER')).toBe('OWNER');
    expect(roleForView('SUPER_ADMIN', 'CASHIER')).toBe('CASHIER');
    const cashierMenus = visibleSections('CASHIER').map((item) => item.href);
    expect(cashierMenus).toContain('/backoffice/orders');
    expect(cashierMenus).not.toContain('/backoffice/members');
    expect(cashierMenus).not.toContain('/backoffice/themes');
    expect(cashierMenus).not.toContain('/backoffice/reports');
    expect(cashierMenus).not.toContain('/backoffice/shop');
    expect(visibleSections('KITCHEN_PREP').some((item) => item.href === '/backoffice/shop')).toBe(false);
    expect(visibleSections('OWNER').some((item) => item.href === '/backoffice/system-theme')).toBe(false);
    expect(visibleSections('SUPER_ADMIN').some((item) => item.href === '/backoffice/shop')).toBe(true);
    expect(visibleSections('SUPER_ADMIN').some((item) => item.href === '/backoffice/system-slip')).toBe(false);
    expect(visibleSections('OWNER').some((item) => item.href === '/backoffice/system-slip')).toBe(false);
    expect(visibleSections('OWNER').some((item) => item.href === '/backoffice/device-settings')).toBe(true);
    expect(visibleSections('CASHIER').some((item) => item.href === '/backoffice/device-settings')).toBe(false);
    expect(visibleSections(roleForView('OWNER', 'CASHIER')).some((item) => item.href === '/backoffice/catalog')).toBe(true);
  });

  it('shows only cashier operational pages', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'CASHIER' } } as never);
    renderDashboard();
    expect(screen.queryByText('รายการอาหาร')).toBeNull();
    expect(screen.queryByText('รายงานประจำวัน')).toBeNull();
    expect(screen.queryByText('รายงานประจำปี')).toBeNull();
    expect(screen.queryByText('Excel')).toBeNull();
    expect(screen.getByText('Orders')).toBeTruthy();
    expect(screen.queryByText('Members')).toBeNull();
  });

  it('shows cashier-specific KPI cards and hides profit information', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'CASHIER', branchCode: 'BR-02', fullName: 'Cashier' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path.startsWith('/payments/transfer-alerts')) return [{ alert_id: 1, amount_thb: 350 }];
      if (path.startsWith('/orders/confirmed')) return [{ order_code: 'ORD-1' }];
      return [];
    });
    renderDashboard();
    expect(await screen.findByText('ยอดรับชำระรวมหน้ากะ')).toBeTruthy();
    expect(screen.getByText('ยอดเงินโอนเข้า QR')).toBeTruthy();
    expect(screen.getByText('ถูกซ่อนตามสิทธิ์')).toBeTruthy();
    expect(screen.queryByText('จุดคุ้มทุนรายวัน (BEP)')).toBeNull();
  });

  it('shows kitchen operational cards without monetary values', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'KITCHEN_PREP', branchCode: 'BR-01', fullName: 'Kitchen' } } as never);
    renderDashboard();
    expect(screen.getByText('คิวออเดอร์รอจัดเตรียม')).toBeTruthy();
    expect(screen.getByText('จัดเตรียมสำเร็จวันนี้')).toBeTruthy();
    expect(screen.getByText('ภาชนะ Box / Cup')).toBeTruthy();
    expect(screen.queryByText('ยอดขายสุทธิวันนี้')).toBeNull();
    expect(screen.queryByText('ประมาณการกำไรสุทธิวันนี้')).toBeNull();
  });


  it('shows kitchen order and catalog pages only', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'KITCHEN_PREP' } } as never);
    renderDashboard();
    expect(screen.getByText('รายการอาหาร')).toBeTruthy();
    expect(screen.getByText('Kitchen')).toBeTruthy();
    expect(screen.queryByText('Orders')).toBeNull();
    expect(screen.queryByText('รายงานประจำวัน')).toBeNull();
    expect(screen.queryByText('รายงานประจำปี')).toBeNull();
    expect(screen.queryByText('Excel')).toBeNull();
  });

  it('shows control center pages to super admin', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'SUPER_ADMIN', userCode: 'ADMIN', shopCode: 'SHOP' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/auth/permissions' ? { catalog: { view: true } } : {});
    renderDashboard();
    expect(screen.getAllByText('ตั้งค่าระบบ').length).toBeGreaterThan(0);
    expect(await screen.findByText('รายการอาหาร')).toBeTruthy();
    expect(screen.queryByText('Users & RBAC')).toBeNull();
  });

  it('groups daily and annual reports separately from settings', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER', userCode: 'OWNER', shopCode: 'SHOP' } } as never);
    renderDashboard();
    const navigation = within(screen.getByRole('navigation', { name: 'เมนูหลัก' }));

    expect(navigation.getByRole('link', { name: 'รายงานประจำวัน' }).getAttribute('href')).toBe('/backoffice/reports#daily-report');
    expect(navigation.getByRole('link', { name: 'รายงานประจำเดือน' }).getAttribute('href')).toBe('/backoffice/reports#monthly-report');
    expect(navigation.getByRole('link', { name: 'รายงานประจำปี' }).getAttribute('href')).toBe('/backoffice/reports#annual-report');
    expect(navigation.getByRole('link', { name: 'ข้อมูลร้าน' }).getAttribute('href')).toBe('/backoffice/shop#profile');
    expect(navigation.getByText('รายงาน')).toBeTruthy();
    expect(navigation.getByText('ศูนย์ควบคุมระบบ')).toBeTruthy();
  });

  it('scopes overview requests to the signed-in branch', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'MANAGER', branchCode: 'BR-02' } } as never);
    renderDashboard();
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/reports/daily-dashboard?branch_code=BR-02'));
    expect(apiRequest).toHaveBeenCalledWith('/payments/transfer-alerts?branch_code=BR-02');
    expect(apiRequest).toHaveBeenCalledWith('/orders/confirmed?branch_code=BR-02');
  });

  it('shows the greeting once per day and allows it to be dismissed', () => {
    const storageKey = 'dailywell-backoffice-greeting:OWNER-1';
    const greeting = { name: 'สวัสดี, Owner' };
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER', userCode: 'OWNER-1', fullName: 'Owner' } } as never);
    window.localStorage.removeItem(storageKey);

    const firstVisit = renderDashboard();
    expect(screen.getByRole('heading', greeting)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ปิดการ์ดสวัสดี' }));
    expect(screen.queryByRole('heading', greeting)).toBeNull();
    firstVisit.unmount();

    const sameDayVisit = renderDashboard();
    expect(screen.queryByRole('heading', greeting)).toBeNull();
    sameDayVisit.unmount();

    window.localStorage.setItem(storageKey, '');
    renderDashboard();
    expect(screen.getByRole('heading', greeting)).toBeTruthy();
  });

  it('filters the sidebar and logs out', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER' } } as never);
    renderDashboard();
    fireEvent.change(screen.getByLabelText('ค้นหาเมนูระบบ'), { target: { value: 'members' } });
    const navigation = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    expect(within(navigation).getByText('Members')).toBeTruthy();
    expect(within(navigation).queryByText('Orders')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'ออกจากระบบ' })[0]);
    expect(clearSession).toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('displays confirmed orders and exports the active branch', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'CASHIER', branchCode: 'BR-02' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path.startsWith('/orders/confirmed?') ? [{ order_code: 'ORD-1', branch_code: 'BR-02', net_total_thb: 150 }] : []);
    vi.mocked(downloadApi).mockResolvedValue();
    renderDashboard();
    expect(await screen.findByText('ORD-1')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ส่งออก CSV' }));
    expect(downloadApi).toHaveBeenCalledWith('/orders/confirmed/export?branch_code=BR-02', 'confirmed_orders_BR-02.csv');
  });

  it('defaults to all branches and reloads data when changing branches', async () => {
    const original: AuthSession = { accessToken: 'all-token', user: { userCode: 'OWNER', shopCode: 'SHOP', branchCode: 'ALL', role: 'OWNER', fullName: 'Owner', email: 'owner@example.test' } };
    vi.mocked(getSession).mockReturnValue(original);
    vi.mocked(setSession).mockImplementation((updated) => { vi.mocked(getSession).mockReturnValue(updated); window.dispatchEvent(new Event('dailywell-session-change')); });
    vi.mocked(apiRequest).mockImplementation(async (path, options) => {
      if (path === '/branches') return [{ branch_code: 'BR-01', branch_name: 'First' }, { branch_code: 'BR-02', branch_name: 'Second' }];
      if (path === '/auth/switch-branch') return { ...original, accessToken: 'new-token', user: { ...original.user, branchCode: JSON.parse(String(options?.body)).branchCode } };
      if (path.startsWith('/reports/daily-dashboard')) return { net_sales_thb: path.includes('BR-02') ? 250 : 1000, order_count: 1, gp_percent: null, daily_bep_thb: null, daily_target_thb: null, target_by_now_thb: null, as_of: null };
      return [];
    });
    renderDashboard();
    const branchSelector = await screen.findByLabelText('เลือกสาขา');
    expect((branchSelector as HTMLSelectElement).value).toBe('ALL');
    expect(await screen.findAllByText('฿1,000.00')).not.toHaveLength(0);
    fireEvent.change(branchSelector, { target: { value: 'BR-02' } });
    await waitFor(() => expect((branchSelector as HTMLSelectElement).value).toBe('BR-02'));
    expect(await screen.findAllByText('฿250.00')).not.toHaveLength(0);
    expect(apiRequest).toHaveBeenCalledWith('/reports/daily-dashboard?branch_code=BR-02');
    fireEvent.change(branchSelector, { target: { value: 'ALL' } });
    await waitFor(() => expect((branchSelector as HTMLSelectElement).value).toBe('ALL'));
    expect(vi.mocked(setSession)).toHaveBeenCalledTimes(2);
  });

  it('keeps the existing branch when switching fails', async () => {
    const original: AuthSession = { accessToken: 'token', user: { userCode: 'OWNER', shopCode: 'SHOP', branchCode: 'ALL', role: 'OWNER', fullName: 'Owner', email: 'owner@example.test' } };
    vi.mocked(getSession).mockReturnValue(original);
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/branches') return [{ branch_code: 'BR-01', branch_name: 'First' }, { branch_code: 'BR-02', branch_name: 'Second' }];
      if (path === '/auth/switch-branch') throw new Error('เปลี่ยนสาขาไม่สำเร็จ');
      return [];
    });
    renderDashboard();
    const branchSelector = await screen.findByLabelText('เลือกสาขา');
    fireEvent.change(branchSelector, { target: { value: 'BR-01' } });
    expect(await screen.findByText('เปลี่ยนสาขาไม่สำเร็จ')).toBeTruthy();
    expect((branchSelector as HTMLSelectElement).value).toBe('ALL');
    expect(setSession).not.toHaveBeenCalled();
  });

  it('shows the assigned branch without a dropdown when only one is accessible', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'CASHIER', shopCode: 'SHOP', role: 'CASHIER', branchCode: 'BR-02' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/branches' ? [{ branch_code: 'BR-02', branch_name: 'Second' }] : []);
    renderDashboard();
    const branchSelector = await screen.findByLabelText('เลือกสาขา');
    expect((branchSelector as HTMLSelectElement).value).toBe('BR-02');
    expect((branchSelector as HTMLSelectElement).disabled).toBe(true);
  });

  it('ignores a delayed overview response from the previous branch', async () => {
    const original: AuthSession = { accessToken: 'all-token', user: { userCode: 'OWNER', shopCode: 'SHOP', branchCode: 'ALL', role: 'OWNER', fullName: 'Owner', email: 'owner@example.test' } };
    let finishOld!: (value: unknown) => void;
    const oldOverview = new Promise((resolve) => { finishOld = resolve; });
    vi.mocked(getSession).mockReturnValue(original);
    vi.mocked(setSession).mockImplementation((updated) => { vi.mocked(getSession).mockReturnValue(updated); window.dispatchEvent(new Event('dailywell-session-change')); });
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/branches') return [{ branch_code: 'BR-01', branch_name: 'First' }, { branch_code: 'BR-02', branch_name: 'Second' }];
      if (path === '/auth/switch-branch') return { ...original, accessToken: 'branch-token', user: { ...original.user, branchCode: 'BR-02' } };
      if (path === '/reports/daily-dashboard') return oldOverview;
      if (path === '/reports/daily-dashboard?branch_code=BR-02') return { net_sales_thb: 250 };
      return [];
    });
    renderDashboard();
    const branchSelector = await screen.findByLabelText('เลือกสาขา');
    fireEvent.change(branchSelector, { target: { value: 'BR-02' } });
    expect(await screen.findAllByText('฿250.00')).not.toHaveLength(0);
    finishOld({ net_sales_thb: 9999 });
    await waitFor(() => expect(screen.queryAllByText('฿9,999.00')).toHaveLength(0));
    expect(screen.getAllByText('฿250.00')).not.toHaveLength(0);
  });

  it('does not restore a session after logout during a branch switch', async () => {
    const original: AuthSession = { accessToken: 'all-token', user: { userCode: 'OWNER', shopCode: 'SHOP', branchCode: 'ALL', role: 'OWNER', fullName: 'Owner', email: 'owner@example.test' } };
    let finishSwitch!: (value: unknown) => void;
    const pending = new Promise((resolve) => { finishSwitch = resolve; });
    vi.mocked(getSession).mockReturnValue(original);
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/branches') return [{ branch_code: 'BR-01', branch_name: 'First' }, { branch_code: 'BR-02', branch_name: 'Second' }];
      if (path === '/auth/switch-branch') return pending;
      return [];
    });
    renderDashboard();
    const branchSelector = await screen.findByLabelText('เลือกสาขา');
    fireEvent.change(branchSelector, { target: { value: 'BR-02' } });
    vi.mocked(getSession).mockReturnValue(null);
    finishSwitch({ ...original, accessToken: 'branch-token', user: { ...original.user, branchCode: 'BR-02' } });
    await waitFor(() => expect((branchSelector as HTMLSelectElement).disabled).toBe(false));
    expect(setSession).not.toHaveBeenCalled();
  });

  it('displays POS estimates and time-adjusted target for an owner', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER', branchCode: 'BR-02' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path.startsWith('/reports/daily-dashboard') ? {
      net_sales_thb: 750, order_count: 10, gp_percent: 51.2, daily_bep_thb: 500, daily_target_thb: 1000, target_by_now_thb: 600, net_profit_before_tax_estimate_thb: 125, as_of: '2026-01-01T07:00:00Z',
    } : []);
    renderDashboard();
    expect(await screen.findByText('51.20%')).toBeTruthy();
    expect(screen.getByText('฿500.00')).toBeTruthy();
    expect(screen.getByText('฿125.00')).toBeTruthy();
    expect(screen.getByText('เป้าตามเวลา 14:00 น. ฿600.00')).toBeTruthy();
    expect(screen.getByText('สูงกว่าเป้าตามเวลา ฿150.00')).toBeTruthy();
  });

  it('does not display net profit to managers and handles unavailable estimates', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'MANAGER', branchCode: 'BR-02' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path.startsWith('/reports/daily-dashboard') ? {
      net_sales_thb: 0, order_count: 0, gp_percent: null, daily_bep_thb: null, daily_target_thb: null, target_by_now_thb: null, as_of: null,
    } : []);
    renderDashboard();
    expect(await screen.findByText('ไม่มีข้อมูลเป้าตามเวลา')).toBeTruthy();
    expect(screen.queryByText('ประมาณการกำไรสุทธิวันนี้')).toBeNull();
    expect(screen.getByText('อัตรากำไรขั้นต้น (% GP สาขา)')).toBeTruthy();
  });
});
