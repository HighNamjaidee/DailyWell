// @vitest-environment jsdom
import { act } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSession, type AuthSession } from '@/lib/api';
import DeviceSettingsPage from './page';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/api', () => ({ getSession: vi.fn() }));
vi.mock('@/lib/bt58-printer', () => ({
  BT58Printer: {
    getSavedPrinterDetails: vi.fn(() => null),
    hasSavedConnection: vi.fn(() => false),
  },
}));

const session: AuthSession = {
  accessToken: 'access',
  refreshToken: 'refresh',
  user: {
    userCode: 'USER',
    shopCode: 'SHOP',
    branchCode: 'BR-01',
    role: 'OWNER',
    fullName: 'Owner',
    email: 'owner@example.test',
  },
};

describe('device settings session hydration', () => {
  let root: Root | undefined;

  beforeEach(() => {
    vi.mocked(getSession).mockReturnValue(session);
    router.replace.mockClear();
  });

  afterEach(() => {
    if (root) act(() => root?.unmount());
    root = undefined;
    vi.clearAllMocks();
  });

  it('does not redirect during hydration while the stored session is restored', async () => {
    const container = document.createElement('div');
    container.innerHTML = renderToString(<DeviceSettingsPage />);

    await act(async () => {
      root = hydrateRoot(container, <DeviceSettingsPage />);
    });

    expect(container.textContent).toContain('อุปกรณ์และการเชื่อมต่อ');
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('redirects after hydration when no session exists', async () => {
    vi.mocked(getSession).mockReturnValue(null);
    const container = document.createElement('div');
    container.innerHTML = renderToString(<DeviceSettingsPage />);

    await act(async () => {
      root = hydrateRoot(container, <DeviceSettingsPage />);
    });

    expect(router.replace).toHaveBeenCalledWith('/login');
  });
});
