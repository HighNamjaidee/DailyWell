'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getSession } from '@/lib/api';
import { ThemeSettingsPage } from '../themes/page';

export default function SystemThemeSettingsPage() {
  const router = useRouter();

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.replace('/login');
      return;
    }
    if (session.user.role !== 'SUPER_ADMIN') {
      router.replace('/backoffice/themes');
    }
  }, [router]);

  return <ThemeSettingsPage forceSystemTheme />;
}
