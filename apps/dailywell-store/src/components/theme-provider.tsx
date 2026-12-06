'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { apiRequest, getSession, monitorSessionExpiry } from '@/lib/api';
import { applyTheme, clearTheme, themeFromApi } from '@/lib/theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (['/pos', '/backoffice/kitchen', '/backoffice/orders'].includes(pathname) && window.opener) window.opener = null;
    let active = true;
    let requestId = 0;
    function loadTheme() {
      const currentRequest = ++requestId;
      if (pathname === '/backoffice/themes') return;
      clearTheme(document.documentElement);
      if (!getSession()) return;
      apiRequest<unknown>('/themes/active')
        .then((result) => {
          if (!active || currentRequest !== requestId) return;
          const theme = themeFromApi(result);
          if (theme) applyTheme(document.documentElement, theme);
        })
        .catch(() => undefined);
    }
    const onExpired = () => router.replace('/login');
    window.addEventListener('dailywell-session-change', loadTheme);
    window.addEventListener('dailywell-session-expired', onExpired);
    window.addEventListener('storage', loadTheme);
    const stopExpiryMonitor = monitorSessionExpiry();
    loadTheme();
    return () => {
      active = false;
      stopExpiryMonitor();
      window.removeEventListener('dailywell-session-change', loadTheme);
      window.removeEventListener('dailywell-session-expired', onExpired);
      window.removeEventListener('storage', loadTheme);
    };
  }, [pathname, router]);

  return children;
}
