import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession, monitorSessionExpiry, setRoleView, setSession, type AuthSession } from './api';

const session: AuthSession = {
  accessToken: 'old-access', refreshToken: 'old-refresh',
  user: { userCode: 'USER', shopCode: 'SHOP', branchCode: 'BR-01', role: 'OWNER', fullName: 'Owner', email: 'owner@example.test' },
};
const updated: AuthSession = { ...session, accessToken: 'new-access', refreshToken: 'new-refresh' };
const superAdminSession: AuthSession = {
  ...session,
  user: { ...session.user, role: 'SUPER_ADMIN' },
};

function response(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('authenticated API requests', () => {
  let storage: Map<string, string>;
  let dispatchEvent: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    storage = new Map();
    dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    setSession(session);
    dispatchEvent.mockClear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('returns a stable session snapshot until storage changes', () => {
    expect(getSession()).toBe(getSession());
    const previous = getSession();
    setSession(updated);
    expect(getSession()).not.toBe(previous);
    expect(getSession()).toEqual(updated);
  });

  it('reports a clear error when the API server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    await expect(apiRequest('/auth/login', { method: 'POST' })).rejects.toThrow('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้');
  });

  it('shares one refresh across concurrent expired requests', async () => {
    let finishRefresh!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => { finishRefresh = resolve; });
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (url.endsWith('/auth/refresh')) return pending;
      const token = (options?.headers as Record<string, string>).Authorization;
      return token === 'Bearer old-access' ? response(401, { message: 'Expired' }) : response(200, { ok: true });
    });
    vi.stubGlobal('fetch', fetchMock);
    const requests = [apiRequest('/themes/active'), apiRequest('/branches')];
    await vi.waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1));
    finishRefresh(response(200, updated));
    await expect(Promise.all(requests)).resolves.toEqual([{ ok: true }, { ok: true }]);
    expect(getSession()?.accessToken).toBe('new-access');
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('clears a revoked session and emits an expiration event', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/auth/refresh')
      ? response(401, { message: 'Revoked' }) : response(401, { message: 'Expired' })));
    await expect(apiRequest('/themes/active')).rejects.toThrow('Expired');
    expect(getSession()).toBeNull();
    expect(dispatchEvent.mock.calls.map(([event]) => event.type)).toContain('dailywell-session-expired');
  });

  it('keeps the session if the refresh service is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/auth/refresh')
      ? response(503, {}) : response(401, { message: 'Expired' })));
    await expect(apiRequest('/themes/active')).rejects.toThrow('ไม่สามารถต่ออายุเซสชันได้');
    expect(getSession()?.accessToken).toBe('old-access');
  });

  it('does not overwrite or clear a session switched during refresh', async () => {
    let finishRefresh!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => { finishRefresh = resolve; });
    const fetchMock = vi.fn(async (url: string) => url.endsWith('/auth/refresh') ? pending : response(401, { message: 'Expired' }));
    vi.stubGlobal('fetch', fetchMock);
    const request = apiRequest('/themes/active');
    await vi.waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/auth/refresh'))).toBe(true));
    const switched = { ...session, accessToken: 'branch-access', refreshToken: 'branch-refresh', user: { ...session.user, branchCode: 'BR-02' } };
    setSession(switched);
    finishRefresh(response(200, updated));
    await expect(request).rejects.toThrow('Expired');
    expect(getSession()).toEqual(switched);
    expect(dispatchEvent.mock.calls.map(([event]) => event.type)).not.toContain('dailywell-session-expired');
  });

  it('refreshes for branch switching but does not refresh invalid PIN attempts', async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (url.endsWith('/auth/refresh')) return response(200, updated);
      if (url.endsWith('/auth/unlock-pin') || url.endsWith('/auth/pos-unlock')) return response(401, { message: 'Invalid PIN' });
      return (options?.headers as Record<string, string>).Authorization === 'Bearer old-access'
        ? response(401, { message: 'Expired' }) : response(200, { ok: true });
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(apiRequest('/auth/switch-branch', { method: 'POST' })).resolves.toEqual({ ok: true });
    await expect(apiRequest('/auth/unlock-pin', { method: 'POST' })).rejects.toThrow('Invalid PIN');
    await expect(apiRequest('/auth/pos-unlock', { method: 'POST' })).rejects.toThrow('Invalid PIN');
    expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
    expect(getSession()?.accessToken).toBe('new-access');
  });

  it('uses the role-scoped token for simulated requests without changing the admin session', async () => {
    const fetchMock = vi.fn(async (_url: string, options?: RequestInit) =>
      (options?.headers as Record<string, string>).Authorization === 'Bearer scoped-cashier-token'
        ? response(200, { ok: true }) : response(401, { message: 'Invalid simulation token' }));
    vi.stubGlobal('fetch', fetchMock);
    setSession(superAdminSession);
    setRoleView('CASHIER', 'scoped-cashier-token');
    await expect(apiRequest('/orders/confirmed')).resolves.toEqual({ ok: true });
    expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>).Authorization).toBe('Bearer scoped-cashier-token');
    expect(getSession()?.accessToken).toBe('old-access');
    expect(getSession()?.user.role).toBe('CASHIER');
  });

  it('returns a stable session snapshot while a role is being simulated', () => {
    setSession(superAdminSession);
    setRoleView('CASHIER', 'scoped-cashier-token');

    expect(getSession()).toBe(getSession());
  });

  it('ends a role simulation on expired scoped token without retrying as admin', async () => {
    const fetchMock = vi.fn(async () => response(401, { message: 'Expired simulation token' }));
    vi.stubGlobal('fetch', fetchMock);
    setSession(superAdminSession);
    setRoleView('CASHIER', 'expired-scoped-token');
    await expect(apiRequest('/orders/confirmed')).rejects.toThrow('Expired simulation token');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getSession()?.user.role).toBe('SUPER_ADMIN');
  });
});

describe('session expiry monitor', () => {
  let browser: EventTarget;
  let storage: Map<string, string>;
  let expired: () => void;

  function token(expiry: number) {
    return `header.${btoa(JSON.stringify({ exp: expiry }))}.signature`;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    browser = new EventTarget();
    storage = new Map();
    expired = vi.fn();
    browser.addEventListener('dailywell-session-expired', () => expired());
    vi.stubGlobal('window', browser);
    vi.stubGlobal('document', new EventTarget());
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('logs out when the refresh token expires, not when the access token expires', () => {
    const now = Date.now() / 1000;
    setSession({ ...session, accessToken: token(now + 1), refreshToken: token(now + 10) });
    const stop = monitorSessionExpiry();
    vi.advanceTimersByTime(1000);
    expect(getSession()).not.toBeNull();
    vi.advanceTimersByTime(9000);
    expect(getSession()).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
    stop();
  });

  it('reschedules expiry when the session is refreshed', () => {
    const now = Date.now() / 1000;
    setSession({ ...session, refreshToken: token(now + 10) });
    const stop = monitorSessionExpiry();
    vi.advanceTimersByTime(5000);
    setSession({ ...updated, refreshToken: token(now + 20) });
    vi.advanceTimersByTime(5000);
    expect(getSession()?.accessToken).toBe('new-access');
    vi.advanceTimersByTime(10000);
    expect(getSession()).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
    stop();
  });

  it('logs out immediately when an expired session is restored', () => {
    setSession({ ...session, refreshToken: token(Date.now() / 1000 - 1) });
    const stop = monitorSessionExpiry();
    expect(getSession()).toBeNull();
    expect(expired).toHaveBeenCalledOnce();
    stop();
  });
});