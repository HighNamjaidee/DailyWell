// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession } from '@/lib/api';
import BackofficeLayout from './layout';

const router = { replace: vi.fn() };
let pathname = '/backoffice/catalog';
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => pathname }));
vi.mock('next/link', () => ({ default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => <a href={href} {...props}>{children}</a> }));
vi.mock('@/lib/api', () => ({ getSession: vi.fn(), clearSession: vi.fn(), apiRequest: vi.fn().mockResolvedValue({}) }));

describe('shared backoffice layout', () => {
  beforeEach(() => {
    pathname = '/backoffice/catalog';
    vi.mocked(apiRequest).mockReset().mockResolvedValue({});
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER', branchCode: 'BR-02', shopCode: 'SHOP', fullName: 'Owner' } } as never);
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('shows the same navigation and highlights the current page', () => {
    render(<BackofficeLayout><main>Catalog content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    expect(within(nav).getByRole('link', { name: 'Catalog & BOM' }).getAttribute('aria-current')).toBe('page');
    for (const name of ['POS ขายหน้าร้าน', 'Orders', 'Kitchen']) {
      expect(within(nav).getByRole('link', { name }).getAttribute('target')).toBe('_blank');
    }
    expect(within(nav).getByRole('link', { name: 'Members' }).getAttribute('target')).toBeNull();
    expect(within(nav).getByRole('link', { name: 'วัตถุดิบ' }).getAttribute('href')).toBe('/backoffice/ingredients');
    expect(within(nav).getByRole('link', { name: 'บรรจุภัณฑ์' }).getAttribute('href')).toBe('/backoffice/packaging');
    expect(within(nav).getByRole('link', { name: 'ตั้งค่าร้าน' })).toBeTruthy();
    expect(screen.getByText('Catalog content')).toBeTruthy();
  });

  it.each(['/backoffice', '/backoffice/orders', '/backoffice/kitchen'])('keeps %s standalone', (path) => {
    pathname = path;
    render(<BackofficeLayout><main>Standalone content</main></BackofficeLayout>);
    expect(screen.queryByRole('navigation', { name: 'เมนูหลัก' })).toBeNull();
  });

  it('hides management and kitchen navigation from cashiers', () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'CASHIER', branchCode: 'BR-02', shopCode: 'SHOP', fullName: 'Cashier' } } as never);
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    expect(within(nav).getByRole('link', { name: 'Orders' }).getAttribute('target')).toBe('_blank');
    expect(within(nav).queryByRole('link', { name: 'Kitchen' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Financial' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'วัตถุดิบ' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'บรรจุภัณฑ์' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'ตั้งค่าร้าน' })).toBeNull();
  });

  it('updates the displayed shop branding after profile changes', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'OWNER', role: 'OWNER', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Owner' } } as never);
    let brandName = 'First Brand';
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/tenants/current/branding' ? { shop_code: 'SHOP', shop_name: 'Shop', brand_name: brandName, shop_icon_url: 'https://images.example.test/logo.png' } : {});
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    expect(await screen.findByText('First Brand')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'First Brand' }).getAttribute('src')).toBe('https://images.example.test/logo.png');
    brandName = 'New Brand';
    act(() => window.dispatchEvent(new Event('dailywell-shop-profile-change')));
    expect(await screen.findByText('New Brand')).toBeTruthy();
  });

  it('uses plan-aware permissions for super admin navigation', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Admin' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/auth/permissions' ? { themes: { edit: true } } : {});
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    await waitFor(() => expect(within(nav).getByRole('link', { name: 'Catalog & BOM' })).toBeTruthy());
  });

  it('shows shop settings to super admins even when theme editing is unavailable', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP', fullName: 'Admin' } } as never);
    vi.mocked(apiRequest).mockImplementation(async () => ({}));
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    expect(within(nav).getByRole('link', { name: 'ตั้งค่าร้าน' })).toBeTruthy();
    expect(within(nav).queryByRole('link', { name: 'Catalog & BOM' })).toBeNull();
  });

  it('does not reuse a super admin permission from another shop', async () => {
    const first = { accessToken: 'token', user: { userCode: 'ADMIN', role: 'SUPER_ADMIN', branchCode: 'ALL', shopCode: 'SHOP-A', fullName: 'Admin' } };
    vi.mocked(getSession).mockReturnValue(first as never);
    vi.mocked(apiRequest).mockImplementation((path) => path !== '/auth/permissions' ? Promise.resolve({}) : getSession()?.user.shopCode === 'SHOP-A' ? Promise.resolve({ themes: { edit: true } }) : new Promise(() => undefined));
    render(<BackofficeLayout><main>Content</main></BackofficeLayout>);
    const nav = screen.getByRole('navigation', { name: 'เมนูหลัก' });
    await waitFor(() => expect(within(nav).getByRole('link', { name: 'Catalog & BOM' })).toBeTruthy());
    vi.mocked(getSession).mockReturnValue({ ...first, user: { ...first.user, shopCode: 'SHOP-B' } } as never);
    act(() => window.dispatchEvent(new Event('dailywell-session-change')));
    expect(within(nav).queryByRole('link', { name: 'Catalog & BOM' })).toBeNull();
  });
});