import liff from '@line/liff';

export type LiffProfile = {
  userId: string;
  displayName: string;
  isInClient: boolean;
};

export async function initializeLiff(): Promise<LiffProfile | null> {
  const liffId = process.env.NEXT_PUBLIC_LIFF_ID;
  if (!liffId) return null;

  await liff.init({ liffId });
  if (!liff.isLoggedIn()) {
    liff.login({ redirectUri: window.location.href });
    return null;
  }

  const profile = await liff.getProfile();
  return {
    userId: profile.userId,
    displayName: profile.displayName,
    isInClient: liff.isInClient(),
  };
}

export function closeMiniApp(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (!liff.isInClient()) return false;
    liff.closeWindow();
    return true;
  } catch {
    return false;
  }
}

export function getLiffIdToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return liff.getIDToken();
  } catch {
    return null;
  }
}
