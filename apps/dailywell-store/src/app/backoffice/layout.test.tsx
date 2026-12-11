// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getActualSession, getSession, setSession } from '@/lib/api';
import BackofficeLayout from './layout';

const router = { replace: vi.fn() };
let pathname = '/backoffice/catalog';
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => pathname }));
vi.mock('next/link', () => ({ default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/api', () => ({ getSession: vi.fn(), getActualSession: vi.fn(), setSession: vi.fn(), clearSession: vi.fn(), apiRequest: vi.fn().mockResolvedValue({}) }));

describe('shared backoffice layout', () => {
  beforeEach(() => {
    window.localStorage.clear();
    pathname = '/backoffice/catalog';
    vi.mocked(apiRequest).mockReset().mockResolvedValue({});
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER', branchCode: 'BR-02', shopCode: 'SHOP', fullName: 'Owner' } } as never);
    vi.mocked(getActualSession).mockImplementation(() => getSession());
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('shows the same navigation and highlights the current page', () => {
    render(<BackofficeLayout><main>Catalog content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    expect(within(nav).getByRole('link', { name: 'รายการอาหาร' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'POS ขายหน้าร้าน' }).getAttribute('target')).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Kitchen' }).getAttribute('target')).toBe('_blank');
    expect(within(nav).getByRole('link', { name: 'Orders' }).getAttribute('target')).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Members' }).getAttribute('target')).toBeNull();
    expect(within(nav).getByRole('link', { name: 'วัตถุดิบ' }).getAttribute('href')).toBe('/backoffice/ingredients');
    expect(within(nav).getByRole('link', { name: 'บรรจุภัณฑ์' }).getAttribute('href')).toBe('/backoffice/packaging');
    expect(within(nav).getByRole('link', { name: 'ข้อมูลร้าน' })).toBeTruthy();
    expect(screen.getByLabelText('เลือกร้านที่กำลังดู')).toBeTruthy();
    expect(screen.getByText('Catalog content')).toBeTruthy();
  });

  it('can collapse and expand the desktop sidebar', () => {
    render(<BackofficeLayout><main>Catalog content</main></BackofficeLayout>);
    fireEvent.click(screen.getByRole('button', { name: 'ย่อแถบเมนู' }));

    expect(screen.getByRole('button', { name: 'ซ่อนแถบเมนู' })).toBeTruthy();
    expect(window.localStorage.getItem('dailywell-sidebar-mode')).toBe('rail');
    expect(window.localStorage.getItem('dailywell-sidebar-collapsed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'ซ่อนแถบเมนู' }));
    expect(screen.getByRole('button', { name: 'แสดงแถบเมนู' })).toBeTruthy();
    expect(window.localStorage.getItem('dailywell-sidebar-mode')).toBe('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'แสดงแถบเมนู' }));
    expect(screen.getByRole('button', { name: 'ย่อแถบเมนู' })).toBeTruthy();
    expect(window.localStorage.getItem('dailywell-sidebar-mode')).toBe('expanded');
    expect(window.localStorage.getItem('dailywell-sidebar-collapsed')).toBe('false');
  });

  it('hydrates with a saved sidebar mode without mismatching server markup', async () => {
    window.localStorage.setItem('dailywell-sidebar-mode', 'rail');
    const element = <BackofficeLayout><main>Catalog content</main></BackofficeLayout>;
    const container = document.createElement('div');
    container.innerHTML = renderToString(element);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const root = hydrateRoot(container, element);

    await act(async () => { await Promise.resolve(); });

    expect(container.querySelector('button[title^="สลับรูปแบบแถบเมนู"]')?.getAttribute('aria-label')).toBe('ซ่อนแถบเมนู');
    expect(consoleError.mock.calls.flat().join(' ')).not.toContain('Hydration failed');
    await act(async () => { root.unmount(); });
    consoleError.mockRestore();
  });

  it('uses the shared navigation for the dashboard route', () => {
    pathname = '/backoffice';
    render(<BackofficeLayout><main>Standalone content</main></BackofficeLayout>);
    expect(screen.getByRole('navigation', { name: 'เมนูหลัก' })).toBeTruthy();
  });

  it('keeps the kitchen route standalone', () => {
    pathname = '/backoffice/kitchen';
    render(<BackofficeLayout><main>Standalone content</main></BackofficeLayout>);
    expect(screen.queryByRole('navigation', { name: 'เมนูหลัก' })).toBeNull();
  });

  it('shows the shared shop and branch selectors on the orders page', async () => {
    pathname = '/backoffice/orders';
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Admin' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/branches') return [
        { branch_code: 'BR-01', branch_name: 'First' },
        { branch_code: 'BR-02', branch_name: 'Second' },
      ];
      if (path === '/auth/selectable-shops') return [{ shop_code: 'SHOP', shop_name: 'DailyWell' }];
      return {};
    });
    render(<BackofficeLayout><main>Orders content</main></BackofficeLayout>);

    expect(screen.getByRole('navigation', { name: 'เมนูหลัก' })).toBeTruthy();
    expect(screen.getByLabelText('เลือกร้านที่กำลังดู')).toBeTruthy();
    expect(await screen.findByLabelText('เลือกสาขา')).toBeTruthy();
  });

  it('uses a dropdown to switch branches when the shop has more than two branches', async () => {
    pathname = '/backoffice/orders';
    const ownerSession = { accessToken: 'token', user: { userCode: 'OWNER', role: 'OWNER', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Owner' } };
    vi.mocked(getSession).mockReturnValue(ownerSession as never);
    vi.mocked(apiRequest).mockImplementation(async (path, options) => {
      if (path === '/branches') return [
        { branch_code: 'BR-01', branch_name: 'First' },
        { branch_code: 'BR-02', branch_name: 'Second' },
        { branch_code: 'BR-03', branch_name: 'Third' },
      ];
      if (path === '/auth/switch-branch') {
        return { ...ownerSession, accessToken: 'branch-token', user: { ...ownerSession.user, branchCode: JSON.parse(String(options?.body)).branchCode } };
      }
      return {};
    });
    render(<BackofficeLayout><main>Orders content</main></BackofficeLayout>);

    const branchSelector = await screen.findByLabelText('เลือกสาขา');
    expect(branchSelector.tagName).toBe('SELECT');
    expect(screen.queryByRole('group', { name: 'เลือกสาขา' })).toBeNull();
    expect(within(branchSelector).getByRole('option', { name: 'ทุกสาขา' })).toBeTruthy();
    expect(within(branchSelector).getByRole('option', { name: 'BR-03 · Third' })).toBeTruthy();

    fireEvent.change(branchSelector, { target: { value: 'BR-03' } });

    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/auth/switch-branch', {
      method: 'POST',
      body: JSON.stringify({ branchCode: 'BR-03' }),
    }));
    expect(setSession).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'branch-token' }));
  });

  it('hides the branch selector when the shop has only one branch', async () => {
    pathname = '/backoffice/orders';
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'OWNER', role: 'OWNER', branchCode: 'BR-01', shopCode: 'SHOP', fullName: 'Owner' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/branches'
      ? [{ branch_code: 'BR-01', branch_name: 'First' }]
      : {});
    render(<BackofficeLayout><main>Orders content</main></BackofficeLayout>);
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/branches'));
    const branchSelector = await screen.findByLabelText('เลือกสาขา');
    expect((branchSelector as HTMLSelectElement).disabled).toBe(true);
    expect((branchSelector as HTMLSelectElement).value).toBe('BR-01');
  });

  it('switches the active shop from the shared layout menu', async () => {
    const adminSession = { accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Admin' } };
    vi.mocked(getSession).mockReturnValue(adminSession as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/auth/selectable-shops') return [{ shop_code: 'SHOP', shop_name: 'Current' }, { shop_code: 'SHOP-2', shop_name: 'Second' }];
      if (path === '/auth/switch-shop') return { ...adminSession, accessToken: 'shop-token', user: { ...adminSession.user, shopCode: 'SHOP-2' } };
      return [];
    });
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    const shopSelector = await screen.findByLabelText('เลือกร้านที่กำลังดู');
    await screen.findByRole('option', { name: 'Second' });

    fireEvent.change(shopSelector, { target: { value: 'SHOP-2' } });

    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/auth/switch-shop', {
      method: 'POST',
      body: JSON.stringify({ shopCode: 'SHOP-2' }),
    }));
    expect(setSession).toHaveBeenCalledWith(expect.objectContaining({ accessToken: 'shop-token' }));
  });

  it('hides management and kitchen navigation from cashiers', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'CASHIER', branchCode: 'BR-02', shopCode: 'SHOP', fullName: 'Cashier' } } as never);
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    expect(within(nav).getByRole('link', { name: 'Orders' }).getAttribute('target')).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Kitchen' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'รายงานประจำวัน' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'วัตถุดิบ' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'บรรจุภัณฑ์' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'ข้อมูลร้าน' })).toBeNull();
  });

  it('updates the displayed shop branding after profile changes', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'OWNER', role: 'OWNER', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Owner' } } as never);
    let brandName = 'First Brand';
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/tenants/current/branding' ? { shop_code: 'SHOP', shop_name: 'Shop', brand_name: brandName, shop_icon_url: 'https://images.example.test/logo.png' } : {});
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    expect(await screen.findAllByText('First Brand')).not.toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Daily Well หน้ารายการอาหาร' }).querySelector('img')?.getAttribute('src')).toBe('https://images.example.test/logo.png');
    brandName = 'New Brand';
    act(() => window.dispatchEvent(new Event('dailywell-shop-profile-change')));
    expect(await screen.findAllByText('New Brand')).not.toHaveLength(0);
  });

  it('uses plan-aware permissions for super admin navigation', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Admin' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/auth/permissions' ? { catalog: { view: true } } : {});
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    await waitFor(() => expect(within(nav).getByRole('link', { name: 'รายการอาหาร' })).toBeTruthy());
  });

  it('shows shop settings to super admins even when theme editing is unavailable', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Admin' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/auth/permissions' ? {} : {});
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    expect(within(nav).getByRole('link', { name: 'ตั้งค่าระบบ' })).toBeTruthy();
    expect(within(nav).queryByRole('link', { name: 'รายการอาหาร' })).toBeNull();
  });

  it('shows Orders to super admins and opens it in the same tab', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Admin' } } as never);
    vi.mocked(getActualSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Admin', email: 'admin@example.test' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/auth/permissions' ? {} : {});
    render(<BackofficeLayout><main>Orders content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    const orders = within(nav).getByRole('link', { name: 'Orders' });
    expect(orders.getAttribute('href')).toBe('/backoffice/orders');
    expect(orders.getAttribute('target')).toBeNull();
  });

  it('does not reuse a super admin permission from another shop', async () => {
    const first = { accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP-A', fullName: 'Admin' } };
    vi.mocked(getSession).mockReturnValue(first as never);
    vi.mocked(apiRequest).mockImplementation((path) => path !== '/auth/permissions' ? Promise.resolve({}) : getSession()?.user.shopCode === 'SHOP-A' ? Promise.resolve({ catalog: { view: true } }) : new Promise(() => undefined));
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    await waitFor(() => expect(within(nav).getByRole('link', { name: 'รายการอาหาร' })).toBeTruthy());
    vi.mocked(getSession).mockReturnValue({ ...first, user: { ...first.user, shopCode: 'SHOP-B' } } as never);
    act(() => window.dispatchEvent(new Event('dailywell-session-change')));
    expect(within(nav).queryByRole('link', { name: 'รายการอาหาร' })).toBeNull();
  });
});