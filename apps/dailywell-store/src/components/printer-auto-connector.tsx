'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { getSession } from '@/lib/api';
import { BT58Printer } from '@/lib/bt58-printer';

function subscribeToSession(callback: () => void) {
  window.addEventListener('dailywell-session-change', callback);
  return () => window.removeEventListener('dailywell-session-change', callback);
}

export function PrinterAutoConnector() {
  const session = useSyncExternalStore(subscribeToSession, getSession, () => null);

  useEffect(() => {
    if (!session?.user.userCode) return;

    function reconnectSavedPrinter() {
      if (!BT58Printer.hasSavedConnection()) return;
      BT58Printer.reconnectSaved().catch((error: unknown) => {
        console.error('Unable to reconnect the saved printer automatically', error);
      });
    }

    function reconnectWhenVisible() {
      if (!document.hidden) reconnectSavedPrinter();
    }

    reconnectSavedPrinter();
    window.addEventListener('pageshow', reconnectSavedPrinter);
    document.addEventListener('visibilitychange', reconnectWhenVisible);
    return () => {
      window.removeEventListener('pageshow', reconnectSavedPrinter);
      document.removeEventListener('visibilitychange', reconnectWhenVisible);
    };
  }, [session?.user.userCode]);

  return null;
}
