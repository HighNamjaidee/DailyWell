export type PosPreviewState = {
  branchCode: string;
  cartLines: Array<{
    menu_code: string;
    menu_name: string;
    pos_price_thb: number;
    category: string;
    image_url?: string;
    qty: number;
  }>;
  subtotal: number;
  discount: number;
  netTotal: number;
  customerName: string;
  paymentMethod: 'CASH' | 'PROMPTPAY_TRANSFER';
  reviewCode: string | null;
  paymentAccounts: Array<{
    bank_name?: string;
    bank_account_no?: string;
    bank_account_name?: string;
    promptpay_id?: string;
    qr_payload_or_url?: string;
  }>;
  promotions: string[];
  recommendedMenus: Array<{
    menu_code: string;
    menu_name: string;
    pos_price_thb: number;
    category: string;
    image_url?: string;
  }>;
};

export const POS_PREVIEW_STORAGE_KEY = 'dailywell-pos-preview-state';
export const POS_PREVIEW_CHANNEL = 'dailywell-pos-preview';

export function publishPosPreview(state: PosPreviewState) {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(POS_PREVIEW_STORAGE_KEY, JSON.stringify(state));
  window.dispatchEvent(new StorageEvent('storage', {
    key: POS_PREVIEW_STORAGE_KEY,
    newValue: JSON.stringify(state),
  }));
  if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel(POS_PREVIEW_CHANNEL);
    channel.postMessage(state);
    channel.close();
  }
}

export function readPosPreview(): PosPreviewState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(POS_PREVIEW_STORAGE_KEY);
    return raw ? JSON.parse(raw) as PosPreviewState : null;
  } catch {
    return null;
  }
}
