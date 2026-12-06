// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, clearSession, downloadApi, getSession, setSession, type AuthSession } from '@/lib/api';
import BackofficePage from './page';

const replace = vi.fn();
const router = { replace };
vi.mock('next/link', () => ({ default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a href={href} {...props}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/api', () => ({ getSession: vi.fn(), setSession: vi.fn(), clearSession: vi.fn(), downloadApi: vi.fn(), apiRequest: vi.fn().mockResolvedValue({}) }));

describe('Backoffice navigation permissions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiRequest).mockReset().mockResolvedValue({});
    vi.mocked(setSession).mockReset();
  });
  afterEach(() => cleanup());

  it('shows only cashier operational pages', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'CASHIER' } } as never);
    render(<BackofficePage />);
    expect(screen.queryByText('Catalog & BOM')).toBeNull();
    expect(screen.queryByText('Financial')).toBeNull();
    expect(screen.queryByText('Excel')).toBeNull();
    expect(screen.getByText('Orders')).toBeTruthy();
    expect(screen.getByText('Members')).toBeTruthy();
  });

  it('opens operational quick actions in new tabs', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER' } } as never);
    render(<BackofficePage />);
    for (const name of ['เปิดหน้าขาย POS', 'ตรวจยอดโอน', 'ดูคิวออเดอร์']) {
      const link = screen.getByRole('link', { name: new RegExp(name) });
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('opener');
    }
    expect(screen.getByRole('link', { name: /ดูทั้งหมด/ }).getAttribute('target')).toBe('_blank');
    expect(screen.getByRole('link', { name: /รายงานและ BEP/ }).getAttribute('target')).toBeNull();
  });

  it('shows kitchen order and catalog pages only', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'KITCHEN_PREP' } } as never);
    render(<BackofficePage />);
    expect(screen.getByText('Catalog & BOM')).toBeTruthy();
    expect(screen.getByText('Kitchen')).toBeTruthy();
    expect(screen.queryByText('Orders')).toBeNull();
    expect(screen.queryByText('Financial')).toBeNull();
    expect(screen.queryByText('Excel')).toBeNull();
  });

  it('shows theme and users to super admin', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'SUPER_ADMIN' } } as never);
    render(<BackofficePage />);
    expect(screen.getByText('Theme Settings')).toBeTruthy();
    expect(screen.getByText('Users & RBAC')).toBeTruthy();
    expect(screen.queryByText('Catalog & BOM')).toBeNull();
  });

  it('scopes overview requests to the signed-in branch', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'MANAGER', branchCode: 'BR-02' } } as never);
    render(<BackofficePage />);
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/reports/daily-dashboard?branch_code=BR-02'));
    expect(apiRequest).toHaveBeenCalledWith('/payments/transfer-alerts?branch_code=BR-02');
    expect(apiRequest).toHaveBeenCalledWith('/orders/confirmed?branch_code=BR-02');
  });

  it('filters the sidebar and logs out', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER' } } as never);
    render(<BackofficePage />);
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
    render(<BackofficePage />);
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
    render(<BackofficePage />);
    const selector = await screen.findByLabelText('เลือกสาขา') as HTMLSelectElement;
    expect(selector.value).toBe('ALL');
    expect(await screen.findAllByText('฿1,000.00')).not.toHaveLength(0);
    fireEvent.change(selector, { target: { value: 'BR-02' } });
    await waitFor(() => expect(selector.value).toBe('BR-02'));
    expect(await screen.findAllByText('฿250.00')).not.toHaveLength(0);
    expect(apiRequest).toHaveBeenCalledWith('/reports/daily-dashboard?branch_code=BR-02');
    fireEvent.change(selector, { target: { value: 'ALL' } });
    await waitFor(() => expect(selector.value).toBe('ALL'));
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
    render(<BackofficePage />);
    const selector = await screen.findByLabelText('เลือกสาขา') as HTMLSelectElement;
    fireEvent.change(selector, { target: { value: 'BR-01' } });
    expect(await screen.findByText('เปลี่ยนสาขาไม่สำเร็จ')).toBeTruthy();
    expect(selector.value).toBe('ALL');
    expect(setSession).not.toHaveBeenCalled();
  });

  it('shows the assigned branch without a dropdown when only one is accessible', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'CASHIER', shopCode: 'SHOP', role: 'CASHIER', branchCode: 'BR-02' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/branches' ? [{ branch_code: 'BR-02', branch_name: 'Second' }] : []);
    render(<BackofficePage />);
    expect(await screen.findByText('BR-02 · Second')).toBeTruthy();
    expect(screen.queryByLabelText('เลือกสาขา')).toBeNull();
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
    render(<BackofficePage />);
    fireEvent.change(await screen.findByLabelText('เลือกสาขา'), { target: { value: 'BR-02' } });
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
    render(<BackofficePage />);
    fireEvent.change(await screen.findByLabelText('เลือกสาขา'), { target: { value: 'BR-02' } });
    vi.mocked(getSession).mockReturnValue(null);
    finishSwitch({ ...original, accessToken: 'branch-token', user: { ...original.user, branchCode: 'BR-02' } });
    await waitFor(() => expect((screen.getByLabelText('เลือกสาขา') as HTMLSelectElement).disabled).toBe(false));
    expect(setSession).not.toHaveBeenCalled();
  });

  it('displays POS estimates and time-adjusted target for an owner', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER', branchCode: 'BR-02' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path.startsWith('/reports/daily-dashboard') ? {
      net_sales_thb: 750, order_count: 10, gp_percent: 51.2, daily_bep_thb: 500, daily_target_thb: 1000, target_by_now_thb: 600, net_profit_before_tax_estimate_thb: 125, as_of: '2026-01-01T07:00:00Z',
    } : []);
    render(<BackofficePage />);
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
    render(<BackofficePage />);
    expect(await screen.findByText('ไม่มีข้อมูลเป้าตามเวลา')).toBeTruthy();
    expect(screen.queryByText('ประมาณการกำไรสุทธิวันนี้')).toBeNull();
    expect(screen.getByText('อัตรากำไรขั้นต้น (% GP)')).toBeTruthy();
  });
});
