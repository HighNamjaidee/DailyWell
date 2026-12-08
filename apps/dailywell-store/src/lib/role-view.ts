'use client';

import { useSyncExternalStore } from 'react';
import { getActualSession, setRoleView as saveRoleView } from '@/lib/api';

export const storeRoles = ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP'] as const;
export type StoreRole = typeof storeRoles[number];

export function roleForView(actualRole: string | undefined, requestedRole: StoreRole | null): string | undefined {
  if (actualRole !== 'SUPER_ADMIN') return actualRole;
  return requestedRole ?? actualRole;
}

const storageKey = 'dailywell-role-view';
const eventName = 'dailywell-role-view-change';

function subscribe(callback: () => void) {
  window.addEventListener(eventName, callback);
  window.addEventListener('dailywell-session-change', callback);
  return () => {
    window.removeEventListener(eventName, callback);
    window.removeEventListener('dailywell-session-change', callback);
  };
}

function getSnapshot(): StoreRole | null {
  if (typeof window === 'undefined') return null;
  if (getActualSession()?.user.role !== 'SUPER_ADMIN') return null;
  if (!sessionStorage.getItem('dailywell-role-view-token')) return null;
  const value = sessionStorage.getItem(storageKey);
  return storeRoles.find((role) => role === value) ?? null;
}

export function useRoleView() {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

export function setRoleView(role: StoreRole | null, accessToken?: string) {
  saveRoleView(role, accessToken ?? null);
  window.dispatchEvent(new Event(eventName));
}
