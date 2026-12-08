export type AuthSession = {
  accessToken: string;
  refreshToken?: string;
  user: {
    userCode: string;
    shopCode: string;
    branchCode: string;
    role: string;
    fullName: string;
    email: string;
  };
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1';
const ROLE_VIEW_TOKEN_KEY = 'dailywell-role-view-token';
let refreshInFlight: { token: string; promise: Promise<AuthSession | null> } | null = null;
let lastRefresh: { previousAccessToken: string; nextAccessToken: string } | null = null;
let cachedSessionRaw: string | null = null;
let cachedSession: AuthSession | null = null;
let cachedRoleView: string | null = null;
let cachedRoleViewActualSession: AuthSession | null = null;
let cachedRoleViewSession: AuthSession | null = null;

export function getActualSession(): AuthSession | null {
  if (typeof window === 'undefined') return null;
  const raw = sessionStorage.getItem('dailywell-session');
  if (raw === cachedSessionRaw) return cachedSession;
  cachedSessionRaw = raw;
  if (!raw) return (cachedSession = null);
  try {
    cachedSession = JSON.parse(raw) as AuthSession;
    return cachedSession;
  } catch {
    sessionStorage.removeItem('dailywell-session');
    cachedSessionRaw = null;
    cachedSession = null;
    return null;
  }
}

export function getSession(): AuthSession | null {
  const session = getActualSession();
  if (typeof window === 'undefined') return session;
  const roleView = sessionStorage.getItem('dailywell-role-view');
  const validRoleView = ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP'].find((role) => role === roleView);
  if (!session || session.user.role !== 'SUPER_ADMIN' ||
      !sessionStorage.getItem(ROLE_VIEW_TOKEN_KEY) || !validRoleView) {
    cachedRoleView = null;
    cachedRoleViewActualSession = null;
    cachedRoleViewSession = null;
    return session;
  }
  if (cachedRoleView === validRoleView && cachedRoleViewActualSession === session && cachedRoleViewSession) {
    return cachedRoleViewSession;
  }
  cachedRoleView = validRoleView;
  cachedRoleViewActualSession = session;
  cachedRoleViewSession = { ...session, user: { ...session.user, role: validRoleView } };
  return cachedRoleViewSession;
}

export function setSession(session: AuthSession) {
  sessionStorage.removeItem(ROLE_VIEW_TOKEN_KEY);
  sessionStorage.removeItem('dailywell-role-view');
  cachedRoleView = null;
  cachedRoleViewActualSession = null;
  cachedRoleViewSession = null;
  sessionStorage.setItem('dailywell-session', JSON.stringify(session));
  window.dispatchEvent(new Event('dailywell-session-change'));
}

export function clearSession() {
  sessionStorage.removeItem(ROLE_VIEW_TOKEN_KEY);
  sessionStorage.removeItem('dailywell-role-view');
  cachedRoleView = null;
  cachedRoleViewActualSession = null;
  cachedRoleViewSession = null;
  sessionStorage.removeItem('dailywell-session');
  window.dispatchEvent(new Event('dailywell-session-change'));
}

export function setRoleViewAccessToken(token: string | null) {
  if (token) sessionStorage.setItem(ROLE_VIEW_TOKEN_KEY, token);
  else sessionStorage.removeItem(ROLE_VIEW_TOKEN_KEY);
}

export function setRoleView(role: string | null, accessToken: string | null) {
  if (role && accessToken) {
    sessionStorage.setItem('dailywell-role-view', role);
    setRoleViewAccessToken(accessToken);
  } else {
    sessionStorage.removeItem('dailywell-role-view');
    setRoleViewAccessToken(null);
  }
  cachedRoleView = null;
  cachedRoleViewActualSession = null;
  cachedRoleViewSession = null;
  window.dispatchEvent(new Event('dailywell-session-change'));
}

function getRoleViewAccessToken() {
  return typeof window === 'undefined' ? null : sessionStorage.getItem(ROLE_VIEW_TOKEN_KEY);
}

export function monitorSessionExpiry() {
  let timer: ReturnType<typeof setTimeout> | undefined;

  function checkExpiry() {
    clearTimeout(timer);
    const session = getSession();
    const token = session?.refreshToken || session?.accessToken;
    if (!token) return;
    let expiresAt: number;
    try {
      const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: unknown };
      if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return;
      expiresAt = payload.exp * 1000;
    } catch {
      return;
    }
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) {
      clearSession();
      window.dispatchEvent(new Event('dailywell-session-expired'));
      return;
    }
    timer = setTimeout(checkExpiry, Math.min(remaining, 2147483647));
  }

  window.addEventListener('dailywell-session-change', checkExpiry);
  window.addEventListener('pageshow', checkExpiry);
  document.addEventListener('visibilitychange', checkExpiry);
  checkExpiry();
  return () => {
    clearTimeout(timer);
    window.removeEventListener('dailywell-session-change', checkExpiry);
    window.removeEventListener('pageshow', checkExpiry);
    document.removeEventListener('visibilitychange', checkExpiry);
  };
}

async function refreshSession(session: AuthSession): Promise<AuthSession | null> {
  if (!session.refreshToken) return null;
  if (!refreshInFlight || refreshInFlight.token !== session.refreshToken) {
    const token = session.refreshToken;
    const promise = (async () => {
      const response = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: token }),
      });
      if (response.status === 401 || response.status === 403) return null;
      if (!response.ok) throw new Error('ไม่สามารถต่ออายุเซสชันได้');
      const updated = await response.json() as AuthSession;
      if (!updated.accessToken || !updated.refreshToken || updated.user?.userCode !== session.user.userCode ||
          updated.user.shopCode !== session.user.shopCode || updated.user.branchCode !== session.user.branchCode) {
        return null;
      }
      if (getSession()?.accessToken !== session.accessToken) return null;
      lastRefresh = { previousAccessToken: session.accessToken, nextAccessToken: updated.accessToken };
      setSession(updated);
      return updated;
    })();
    refreshInFlight = { token, promise };
  }
  const pending = refreshInFlight;
  try {
    return await pending.promise;
  } finally {
    if (refreshInFlight === pending) refreshInFlight = null;
  }
}

async function authenticatedFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const session = getSession();
  const isRoleViewControl = ['/auth/role-view', '/auth/role-view/stop', '/auth/unlock-pin'].includes(path);
  const roleViewToken = isRoleViewControl ? null : getRoleViewAccessToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const send = (current: AuthSession | null, accessToken = current?.accessToken) => fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...options.headers,
    },
  });
  let response = await send(session, roleViewToken ?? session?.accessToken);
  if (roleViewToken && response.status === 401) {
    sessionStorage.removeItem(ROLE_VIEW_TOKEN_KEY);
    sessionStorage.removeItem('dailywell-role-view');
    cachedRoleView = null;
    window.dispatchEvent(new Event('dailywell-session-change'));
    window.dispatchEvent(new Event('dailywell-role-view-expired'));
    return response;
  }
  if (response.status !== 401 || !session?.accessToken ||
      ['/auth/login', '/auth/refresh', '/auth/google', '/auth/unlock-pin', '/auth/pos-unlock', '/auth/role-view', '/auth/role-view/stop'].includes(path)) return response;

  let attemptedToken = session.accessToken;
  const current = getSession();
  if (current?.accessToken !== session.accessToken) {
    if (!current || lastRefresh?.previousAccessToken !== session.accessToken ||
        lastRefresh.nextAccessToken !== current.accessToken) throw new Error('เซสชันเปลี่ยนแล้ว กรุณาลองอีกครั้ง');
    attemptedToken = current.accessToken;
    response = await send(current);
  } else {
    const updated = await refreshSession(session);
    if (updated) {
      attemptedToken = updated.accessToken;
      response = await send(updated);
    }
  }
  const latest = getSession();
  if (response.status === 401 && latest?.accessToken === attemptedToken) {
    clearSession();
    window.dispatchEvent(new Event('dailywell-session-expired'));
  }
  return response;
}

export async function downloadApi(path: string, filename: string) {
  const response = await authenticatedFetch(path);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function apiRequest<T>(path: string, options: RequestInit = {}) {
  let response: Response;
  try {
    response = await authenticatedFetch(path, options);
  } catch (error) {
    if (error instanceof TypeError) throw new Error('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบ API ที่พอร์ต 3000');
    throw error;
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({ message: 'Request failed' }));
    throw new Error(payload.message ?? `HTTP ${response.status}`);
  }

  return response.json() as Promise<T>;
}
