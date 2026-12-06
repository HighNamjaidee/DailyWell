'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getSession } from '@/lib/api';

export default function Home() {
  const router = useRouter();

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.replace('/login');
      return;
    }

    router.replace('/backoffice');
  }, [router]);

  return (
    <main className="grid min-h-screen place-items-center">
      <p className="text-sm font-semibold text-[var(--text-secondary)]">กำลังเปิดหน้าหลัก...</p>
    </main>
  );
}
