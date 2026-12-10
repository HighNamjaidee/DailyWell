export type CustomerDisplaySettings = {
  branch_scope: string;
  slide_duration_seconds: number;
  recommended_menu_ids: string[];
  slides: Array<{
    slide_code: string;
    slide_order: number;
    badge: string;
    price_tag: string;
    title: string;
    subtitle: string;
    image_url: string;
    is_active: boolean;
  }>;
};

export type PosPreviewState = {
  branchCode: string;
  cartLines: Array<{
    menu_id: string;
    menu_name: string;
    pos_price_thb: number;
    category: string;
    image_url?: string;
    order_type?: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
    qty: number;
  }>;
  subtotal: number;
  discount: number;
  netTotal: number;
  customerName: string;
  paymentMethod: 'CASH' | 'PROMPTPAY_TRANSFER' | 'DELIVERY_PLATFORM';
  orderType?: 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
  deliveryPlatform?: string;
  reviewConfirmed: boolean;
  paymentAccounts: Array<{
    account_id?: number | string;
    bank_name?: string;
    bank_account_no?: string;
    bank_account_name?: string;
    account_last4?: string;
    promptpay_id?: string;
    qr_payload_or_url?: string;
    is_primary_account?: boolean;
  }>;
  promotions: string[];
  displaySettings?: CustomerDisplaySettings | null;
  displayError?: string;
  recommendedMenus: Array<{
    menu_id: string;
    menu_name: string;
    pos_price_thb: number;
    category: string;
    image_url?: string;
  }>;
};

export const POS_PREVIEW_STORAGE_KEY = 'dailywell-pos-preview-state';
export const POS_PREVIEW_CHANNEL = 'dailywell-pos-preview';
export const POS_PREVIEW_READY = 'dailywell-pos-preview-ready';
export const POS_PREVIEW_SNAPSHOT = 'dailywell-pos-preview-snapshot';
export const CUSTOMER_DISPLAY_SETTINGS_CHANNEL = 'dailywell-customer-display-settings';

let previewChannel: BroadcastChannel | null = null;

export function publishPosPreview(state: PosPreviewState) {
  if (typeof window === 'undefined') return;
  sessionStorage.setItem(POS_PREVIEW_STORAGE_KEY, JSON.stringify(state));
  window.dispatchEvent(new StorageEvent('storage', {
    key: POS_PREVIEW_STORAGE_KEY,
    newValue: JSON.stringify(state),
  }));
  if ('BroadcastChannel' in window) {
    previewChannel ??= new BroadcastChannel(POS_PREVIEW_CHANNEL);
    previewChannel.postMessage(state);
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
