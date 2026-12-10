// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession } from '@/lib/api';
import { ThemeSettingsPage } from './page';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getSession: vi.fn() }));
vi.mock('@/lib/theme', () => ({
  applyTheme: vi.fn(),
  buildCustomBrandScale: vi.fn(),
  cacheTheme: vi.fn(),
  primaryPresets: { emerald: { name: 'Emerald', hex: '#50C878' } },
  themeFromApi: vi.fn(),
}));

describe('theme settings access', () => {
  beforeEach(() => {
    router.replace.mockReset();
    vi.mocked(apiRequest).mockReset();
    vi.mocked(getSession).mockReturnValue({
      accessToken: 'token',
      user: { userCode: 'CASHIER', shopCode: 'SHOP', branchCode: 'BR-01', role: 'CASHIER', fullName: 'Cashier', email: 'cashier@example.test' },
    });
  });
  afterEach(() => cleanup());

  it('redirects cashiers without loading or rendering theme settings', () => {
    render(<ThemeSettingsPage />);

    expect(router.replace).toHaveBeenCalledWith('/backoffice');
    expect(apiRequest).not.toHaveBeenCalled();
    expect(screen.queryByText('ตั้งค่าธีม')).toBeNull();
  });
});
