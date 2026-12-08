// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSession } from '@/lib/api';
import ReportsSettingsPage from './page';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) =>
    <a href={href} {...props}>{children}</a>,
}));
vi.mock('@/lib/api', () => ({ getSession: vi.fn() }));

describe('reports and settings hub', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSession).mockReturnValue({
      accessToken: 'token',
      user: { role: 'OWNER', userCode: 'OWNER', shopCode: 'SHOP' },
    } as never);
  });
  afterEach(() => cleanup());

  it('groups the user management page with reports and store settings', () => {
    render(<ReportsSettingsPage />);

    expect(screen.getByRole('heading', { name: 'ตั้งค่า' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /ผู้ใช้และสิทธิ์/ }).getAttribute('href')).toBe('/backoffice/users');
    expect(screen.getByRole('link', { name: /รายงานและ BEP/ }).getAttribute('href')).toBe('/backoffice/reports');
    expect(screen.getByRole('link', { name: /ตั้งค่าธีมของร้าน/ }).getAttribute('href')).toBe('/backoffice/themes');
  });

  it('moves super admin settings out to system settings', () => {
    vi.mocked(getSession).mockReturnValue({
      accessToken: 'token',
      user: { role: 'SUPER_ADMIN', userCode: 'ADMIN', shopCode: 'SHOP' },
    } as never);
    render(<ReportsSettingsPage />);
    expect(router.replace).toHaveBeenCalledWith('/backoffice/shop');
  });
});
