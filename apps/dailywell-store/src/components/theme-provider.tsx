'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { apiRequest, getSession, monitorSessionExpiry } from '@/lib/api';
import { applyCachedTheme, applyTheme, cacheTheme, clearTheme, themeFromApi } from '@/lib/theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (['/pos', '/backoffice/kitchen', '/backoffice/orders'].includes(pathname) && window.opener) window.opener = null;
    let active = true;
    let requestId = 0;
    function loadTheme() {
      const currentRequest = ++requestId;
      const session = getSession();
      if (!session) {
        clearTheme(document.documentElement);
        return;
      }
      const root = document.documentElement;
      if (!applyCachedTheme(root, session.user.shopCode) &&
          root.dataset.themeShopCode &&
          root.dataset.themeShopCode !== session.user.shopCode) {
        clearTheme(root);
      }
      if (pathname === '/backoffice/themes') return;
      apiRequest<unknown>('/themes/active')
        .then((result) => {
          if (!active || currentRequest !== requestId) return;
          const theme = themeFromApi(result);
          if (!theme) {
            console.error('The active theme response is invalid');
            return;
          }
          applyTheme(root, theme);
          root.dataset.themeShopCode = session.user.shopCode;
          cacheTheme(session.user.shopCode, theme);
        })
        .catch((error: unknown) => {
          if (active && currentRequest === requestId) console.error('Unable to load the active theme', error);
        });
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
