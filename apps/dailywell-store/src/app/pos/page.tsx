'use client';

import { startTransition, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { Barcode, Bike, Bluetooth, Grid2X2, List, LockKeyhole, Minus, Monitor, Plus, Printer, Search, Settings, ShoppingBag, ShoppingBasket, Square, Trash2, Utensils, X } from 'lucide-react';
import { BT58Printer } from '@/lib/bt58-printer';
import { scanBarcode } from '@/lib/barcode';
import { apiRequest, getSession, setSession, type AuthSession } from '@/lib/api';
import { createReceiptCanvas, loadReceiptSettings, receiptSettingsStorageKey, type ReceiptPrintData, type ReceiptSettings } from '@/lib/receipt-print';
import { setRoleView, useRoleView } from '@/lib/role-view';
import { CUSTOMER_DISPLAY_SETTINGS_CHANNEL, POS_PREVIEW_READY, POS_PREVIEW_SNAPSHOT, publishPosPreview, readPosPreview, type CustomerDisplaySettings, type PosPreviewState } from '@/lib/pos-preview';
import { PosPinLock } from './pos-pin-lock';

interface MenuItem {
  menu_id: string;
  menu_name: string;
  pos_price_thb: number;
  category: string;
  product_code?: string;
  tags?: Array<{ tag_id: number | string; tag_name: string }>;
  image_url?: string;
}
interface Account {
  account_id?: number | string;
  bank_name?: string;
  bank_account_no?: string;
  bank_account_name?: string;
  account_last4?: string;
  promptpay_id?: string;
  promptpay_type?: string;
  is_primary_account?: boolean;
  status?: 'ACTIVE' | 'STANDBY' | 'INACTIVE';
  qr_payload_or_url?: string;
}
interface OrderReview { review_id: number; subtotal: number; discount: number; manual_discount_thb?: number; pkg_promo_thb: number; net_total_thb: number }
interface Member {
  member_id: number | string;
  full_name: string;
  phone: string;
  tier_code: string;
  points_balance: number;
  total_spend_thb: number;
}
interface DisplayPromo {
  promo_name: string;
  branch_scope: string;
  is_active: boolean;
  show_on_customer_display: boolean;
  start_date: string | null;
  end_date: string | null;
}
type PosOrderType = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
type PosPaymentMethod = 'CASH' | 'TRANSFER' | 'PLATFORM';
type CartLine = MenuItem & { qty: number; order_type: PosOrderType; lineKey: string };
type PendingReceipt = { orderId: number; data: ReceiptPrintData; confirmedMessage: string; autoPrint: boolean };
type CompletedReceipt = { data: ReceiptPrintData; confirmedMessage: string; available: boolean };
const orderTypes: PosOrderType[] = ['DINE_IN', 'TAKEAWAY', 'DELIVERY'];
const deliveryPlatforms = ['ร้านจัดส่งเอง', 'LINE MAN', 'GrabFood', 'Robinhood', 'ShopeeFood'];

function getCartLineKey(menuId: string, orderType: PosOrderType) {
  return `${menuId}:${orderType}`;
}

function getMemberDiscountRate(tierCode: string) {
  return tierCode.toUpperCase() === 'GOLD' ? 5 : 0;
}

function getBluetoothErrorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && (error.name === 'NetworkError' || /Bluetooth Device is no longer in range/i.test(error.message))) {
    return 'เครื่องพิมพ์ Bluetooth หลุดการเชื่อมต่อหรืออยู่นอกระยะ กรุณาเชื่อมต่อใหม่แล้วลองอีกครั้ง';
  }
  return error instanceof Error ? error.message : fallback;
}

function subscribeToTerminalLock(callback: () => void) {
  window.addEventListener('dailywell-pos-lock-change', callback);
  return () => window.removeEventListener('dailywell-pos-lock-change', callback);
}

function getTerminalLockSnapshot() {
  return typeof window !== 'undefined' && sessionStorage.getItem('dailywell-pos-locked') === 'true';
}

function setTerminalLocked(locked: boolean) {
  if (locked) sessionStorage.setItem('dailywell-pos-locked', 'true');
  else sessionStorage.removeItem('dailywell-pos-locked');
  window.dispatchEvent(new Event('dailywell-pos-lock-change'));
}

function PosHeaderAction({ label, className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...props} className={`group relative ${className}`}>
      {children}
      <span aria-hidden="true" className="pointer-events-none absolute right-0 top-full z-[70] mt-2 hidden whitespace-nowrap rounded-lg bg-stone-900 px-2 py-1 text-caption font-semibold text-white shadow-lg group-hover:block group-focus-visible:block">{label}</span>
    </button>
  );
}

export default function PosPage() {
  const router = useRouter();
  const roleView = useRoleView();
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [payment, setPayment] = useState<Account[]>([]);
  const [selectedPaymentAccountId, setSelectedPaymentAccountId] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [noteEditorOpen, setNoteEditorOpen] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedTag, setSelectedTag] = useState('ALL');
  const [cardDensity, setCardDensity] = useState<'compact' | 'normal'>('compact');
  const [barcodeActive, setBarcodeActive] = useState(true);
  const [printerConnected, setPrinterConnected] = useState(false);
  const [printerCharacteristic, setPrinterCharacteristic] = useState<Awaited<ReturnType<typeof BT58Printer.connect>> | null>(null);
  const [connectingPrinter, setConnectingPrinter] = useState(false);
  const [printingPrinterTest, setPrintingPrinterTest] = useState(false);
  const [orderType, setOrderType] = useState<PosOrderType>('DINE_IN');
  const [deliveryPlatform, setDeliveryPlatform] = useState(deliveryPlatforms[0]);
  const [customerName, setCustomerName] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [member, setMember] = useState<Member | null>(null);
  const [memberMessage, setMemberMessage] = useState('');
  const [memberBusy, setMemberBusy] = useState(false);
  const [redeemPoints, setRedeemPoints] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>('CASH');
  const [cashReceived, setCashReceived] = useState('');
  const [manualDiscountInput, setManualDiscountInput] = useState('');
  const [manualDiscountMode, setManualDiscountMode] = useState<'AMOUNT' | 'PERCENT'>('AMOUNT');
  const [checkoutStep, setCheckoutStep] = useState<'REVIEW' | 'CHECKOUT'>('REVIEW');
  const [review, setReview] = useState<OrderReview | null>(null);
  const [branchCode, setBranchCode] = useState('');
  const [promoResult, setPromoResult] = useState<{ key: string; discount: number; promotions: string[]; failed: boolean } | null>(null);
  const [promoRevision, setPromoRevision] = useState(0);
  const [displaySettings, setDisplaySettings] = useState<CustomerDisplaySettings | null>(null);
  const [displayPromos, setDisplayPromos] = useState<DisplayPromo[]>([]);
  const [displayError, setDisplayError] = useState('');
  const [displayRevision, setDisplayRevision] = useState(0);
  const [today, setToday] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [slipQr, setSlipQr] = useState('');
  const [paidOrderId, setPaidOrderId] = useState<number | null>(null);
  const [verifyingSlip, setVerifyingSlip] = useState(false);
  const [slipEnabled, setSlipEnabled] = useState(false);
  const [receiptSettings, setReceiptSettings] = useState<ReceiptSettings>({ autoPrintAfterPayment: false });
  const [completedReceipt, setCompletedReceipt] = useState<CompletedReceipt | null>(null);
  const [printingReceipt, setPrintingReceipt] = useState(false);
  const slipInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const previewWindowRef = useRef<Window | null>(null);
  const printerAutoConnectAttempted = useRef(false);
  const printAbortController = useRef<AbortController | null>(null);
  const pendingReceipt = useRef<PendingReceipt | null>(null);
  const locked = useSyncExternalStore(subscribeToTerminalLock, getTerminalLockSnapshot, () => false);

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.replace('/login');
      return;
    }
    if (session.user.role === 'KITCHEN_PREP') {
      router.replace('/backoffice/orders');
      return;
    }
    if (!session.user.branchCode || session.user.branchCode === 'ALL') {
      window.alert('กรุณาเลือกสาขาจากหน้าภาพรวมก่อนเข้าใช้งาน POS');
      router.replace('/backoffice');
      return;
    }
    apiRequest<MenuItem[]>('/menu-items')
      .then((menus) => {
        setBranchCode(session.user.branchCode);
        setMenu(menus);
      })
      .catch((error) => {
        setBranchCode(session.user.branchCode);
        setMessage(error instanceof Error ? error.message : 'โหลดข้อมูลไม่สำเร็จ');
      });
  }, [router]);

  useEffect(() => {
    if (printerAutoConnectAttempted.current) return;
    const session = getSession();
    if (!session || session.user.role === 'KITCHEN_PREP' || !session.user.branchCode || session.user.branchCode === 'ALL') return;
    printerAutoConnectAttempted.current = true;
    if (!BT58Printer.hasSavedConnection()) return;
    setConnectingPrinter(true);
    BT58Printer.reconnectSaved()
      .then((characteristic) => {
        setPrinterCharacteristic(characteristic);
        setPrinterConnected(Boolean(characteristic));
        if (characteristic) setMessage('เชื่อมต่อเครื่องพิมพ์ที่บันทึกไว้อัตโนมัติแล้ว');
        else setMessage('ไม่พบเครื่องพิมพ์ที่บันทึกไว้ กดไอคอน Bluetooth เพื่อเชื่อมต่อใหม่');
      })
      .catch((error: unknown) => {
        setMessage(`เชื่อมต่อเครื่องพิมพ์ที่บันทึกไว้อัตโนมัติไม่สำเร็จ: ${getBluetoothErrorMessage(error, 'เกิดข้อผิดพลาด')}`);
      })
      .finally(() => setConnectingPrinter(false));
  }, []);

  useEffect(() => {
    if (!branchCode) return;
    const shopCode = getSession()?.user.shopCode;
    if (!shopCode) return;
    const key = receiptSettingsStorageKey(shopCode, branchCode);
    const refreshReceiptSettings = () => {
      try {
        setReceiptSettings(loadReceiptSettings(shopCode, branchCode));
      } catch (error) {
        setReceiptSettings({ autoPrintAfterPayment: false });
        setMessage(error instanceof Error ? `โหลดการตั้งค่าใบเสร็จไม่สำเร็จ: ${error.message}` : 'โหลดการตั้งค่าใบเสร็จไม่สำเร็จ');
      }
    };
    refreshReceiptSettings();
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) refreshReceiptSettings();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [branchCode]);

  useEffect(() => {
    if (!branchCode) return;
    let active = true;
    apiRequest<Account[]>(`/branches/${branchCode}/payment-accounts`)
      .then((accounts) => { if (active) setPayment(accounts); })
      .catch((error: unknown) => {
        if (active) {
          setPayment([]);
          setMessage(error instanceof Error ? `โหลดบัญชีรับเงินไม่สำเร็จ: ${error.message}` : 'โหลดบัญชีรับเงินไม่สำเร็จ');
        }
      });
    return () => { active = false; };
  }, [branchCode]);

  useEffect(() => {
    const accounts = payment.filter((account) => !account.status || account.status === 'ACTIVE');
    setSelectedPaymentAccountId((current) => {
      if (accounts.some((account) => String(account.account_id ?? '') === current)) return current;
      return String(accounts.find((account) => account.is_primary_account)?.account_id ?? accounts[0]?.account_id ?? '');
    });
  }, [payment]);

  useEffect(() => {
    if (!branchCode) return;
    let active = true;
    Promise.all([
      apiRequest<CustomerDisplaySettings>(`/promo-packages/customer-slides?branch_scope=${encodeURIComponent(branchCode)}&effective=true`),
      apiRequest<DisplayPromo[]>('/promo-packages'),
    ]).then(([settings, promos]) => {
      if (active) {
        setDisplaySettings(settings);
        setDisplayPromos(promos);
        setDisplayError('');
      }
    })
      .catch((error: unknown) => {
        if (active) {
          setDisplaySettings(null);
          setDisplayPromos([]);
          setDisplayError(error instanceof Error ? `โหลดข้อมูลหน้าจอลูกค้าไม่สำเร็จ: ${error.message}` : 'โหลดข้อมูลหน้าจอลูกค้าไม่สำเร็จ');
        }
      });
    return () => { active = false; };
  }, [branchCode, displayRevision]);

  useEffect(() => {
    if (!branchCode) return;
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel(CUSTOMER_DISPLAY_SETTINGS_CHANNEL) : null;
    if (channel) channel.onmessage = (event: MessageEvent<string>) => {
      if (event.data === branchCode || event.data === 'ALL') setDisplayRevision((revision) => revision + 1);
    };
    const refresh = () => setDisplayRevision((revision) => revision + 1);
    window.addEventListener('focus', refresh);
    return () => {
      channel?.close();
      window.removeEventListener('focus', refresh);
    };
  }, [branchCode]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== previewWindowRef.current || event.data !== POS_PREVIEW_READY) return;
      const state = readPosPreview();
      if (state) previewWindowRef.current?.postMessage({ type: POS_PREVIEW_SNAPSHOT, state }, window.location.origin);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    const session = getSession();
    if (!session?.user.branchCode || session.user.branchCode === 'ALL') {
      setSlipEnabled(false);
      return;
    }
    apiRequest<{ enabled: boolean }>('/system/slip-verification/status')
      .then((result) => setSlipEnabled(result.enabled))
      .catch(() => setSlipEnabled(false));
  }, []);

  useEffect(() => {
    function focusQuickSearch(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (event.key === '/' && target?.tagName !== 'INPUT' && target?.tagName !== 'TEXTAREA' && target?.tagName !== 'SELECT') {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', focusQuickSearch);
    return () => window.removeEventListener('keydown', focusQuickSearch);
  }, []);

  const cartLines = useMemo<CartLine[]>(() => menu.flatMap((item) => orderTypes.flatMap((type) => {
    const lineKey = getCartLineKey(item.menu_id, type);
    return cart[lineKey] ? [{ ...item, qty: cart[lineKey], order_type: type, lineKey }] : [];
  })), [menu, cart]);
  const categories = useMemo(
    () => [...new Set(menu.map((item) => item.category || 'อื่นๆ'))],
    [menu],
  );
  const tags = useMemo(
    () => [...new Set(menu.flatMap((item) => item.tags?.map((tag) => tag.tag_name) ?? []))],
    [menu],
  );
  const filteredMenus = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    return menu.filter((item) => {
      const category = item.category || 'อื่นๆ';
      if (selectedCategory !== 'ALL' && category !== selectedCategory) return false;
      if (selectedTag !== 'ALL' && !item.tags?.some((tag) => tag.tag_name === selectedTag)) return false;
      return !query || [item.menu_name, item.menu_id, item.product_code ?? '', category, ...(item.tags?.map((tag) => tag.tag_name) ?? [])]
        .some((value) => value.toLocaleLowerCase().includes(query));
    });
  }, [menu, searchQuery, selectedCategory, selectedTag]);
  const subtotal = cartLines.reduce((sum, item) => sum + Number(item.pos_price_thb) * item.qty, 0);
  const totalQty = cartLines.reduce((sum, item) => sum + item.qty, 0);
  const memberDiscountRate = member ? getMemberDiscountRate(member.tier_code) : 0;
  const memberDiscount = memberDiscountRate > 0 ? Math.round(subtotal * memberDiscountRate / 100) : 0;
  const redeemDiscount = redeemPoints && Number(member?.points_balance ?? 0) >= 100 ? 20 : 0;
  const previewCartLines = useMemo(
    () => cartLines.map(({ menu_id, menu_name, pos_price_thb, category, image_url, order_type, qty }) => ({
      menu_id, menu_name, pos_price_thb, category, image_url, order_type, qty,
    })),
    [cartLines],
  );
  const promoKey = JSON.stringify([branchCode, promoRevision, cartLines.map((item) => [item.menu_id, item.qty, Number(item.pos_price_thb)])]);
  const currentPromo = promoResult?.key === promoKey ? promoResult : null;
  const promo = currentPromo && !currentPromo.failed ? currentPromo.discount : 0;
  const manualDiscountValue = manualDiscountInput.trim() ? Number(manualDiscountInput) : 0;
  const manualDiscountAmount = Math.round((
    (manualDiscountMode === 'PERCENT' ? subtotal * manualDiscountValue / 100 : manualDiscountValue) + Number.EPSILON
  ) * 100) / 100;
  const manualDiscountActive = manualDiscountInput.trim() !== '' && manualDiscountAmount > 0;
  const manualDiscountValid = Number.isFinite(manualDiscountValue) &&
    manualDiscountValue >= 0 &&
    (manualDiscountMode === 'PERCENT' ? manualDiscountValue <= 100 : manualDiscountAmount <= subtotal);
  const appliedMemberDiscount = manualDiscountActive ? 0 : memberDiscount;
  const appliedRedeemDiscount = manualDiscountActive ? 0 : redeemDiscount;
  const appliedPromo = manualDiscountActive ? 0 : promo;
  const totalDiscount = manualDiscountActive
    ? manualDiscountAmount
    : appliedMemberDiscount + appliedRedeemDiscount;
  const netTotal = Math.max(0, subtotal - appliedPromo - totalDiscount);
  const recommendedMenus = useMemo(() => {
    const recommendations = displaySettings?.recommended_menu_ids.map(String) ?? [];
    return menu.filter((item) => recommendations.includes(String(item.menu_id)));
  }, [displaySettings, menu]);
  useEffect(() => {
    const date = new Date();
    const localDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    startTransition(() => setToday(localDate));
  }, []);
  const previewPromotions = useMemo(() => {
    const promotions = displayPromos.filter((item) =>
      item.is_active && item.show_on_customer_display &&
      (item.branch_scope === 'ALL' || item.branch_scope === branchCode) &&
      ((!item.start_date && !item.end_date) || (
        today !== null &&
        (!item.start_date || item.start_date.slice(0, 10) <= today) &&
        (!item.end_date || item.end_date.slice(0, 10) >= today)
      )),
    ).map((item) => item.promo_name);
    return [...new Set([...promotions, ...(manualDiscountActive ? [] : currentPromo?.promotions ?? [])])];
  }, [branchCode, currentPromo?.promotions, displayPromos, manualDiscountActive, today]);
  const previewNetTotal = review ? Number(review.net_total_thb) : netTotal;
  const previewDiscount = appliedPromo + totalDiscount;
  const previewPaymentPending = review !== null;
  const previewPaymentMethod = paymentMethod;
  const selectablePaymentAccounts = payment.filter((account) => !account.status || account.status === 'ACTIVE');
  const selectedPaymentAccount = selectablePaymentAccounts.find((account) => String(account.account_id ?? '') === selectedPaymentAccountId) ?? null;

  useEffect(() => {
    if (!branchCode) return;
    const snapshot: PosPreviewState = {
      branchCode,
      cartLines: previewCartLines,
      subtotal,
      discount: previewDiscount,
      netTotal: previewNetTotal,
      customerName,
      paymentMethod: previewPaymentMethod === 'TRANSFER' ? 'PROMPTPAY_TRANSFER' : previewPaymentMethod === 'PLATFORM' ? 'DELIVERY_PLATFORM' : 'CASH',
      reviewConfirmed: previewPaymentPending,
      paymentAccounts: previewPaymentMethod === 'TRANSFER' && selectedPaymentAccount ? [selectedPaymentAccount] : payment,
      promotions: previewPromotions,
      recommendedMenus,
      orderType,
      deliveryPlatform,
      displaySettings,
      displayError,
    };
    publishPosPreview(snapshot);
    previewWindowRef.current?.postMessage({ type: POS_PREVIEW_SNAPSHOT, state: snapshot }, window.location.origin);
  }, [branchCode, cartLines, customerName, deliveryPlatform, displayError, displaySettings, netTotal, orderType, payment, paymentMethod, previewCartLines, previewDiscount, previewNetTotal, previewPaymentMethod, previewPaymentPending, previewPromotions, promo, recommendedMenus, review, selectedPaymentAccount, subtotal]);

  function openCustomerPreview() {
    previewWindowRef.current = window.open(
      '/pos-preview',
      'dailywell-customer-preview',
      `popup=yes,width=${window.screen.availWidth},height=${window.screen.availHeight},left=0,top=0`,
    );
    publishPosPreview({
      branchCode,
      cartLines: previewCartLines,
      subtotal,
      discount: previewDiscount,
      netTotal: previewNetTotal,
      customerName,
      paymentMethod: previewPaymentMethod === 'TRANSFER' ? 'PROMPTPAY_TRANSFER' : previewPaymentMethod === 'PLATFORM' ? 'DELIVERY_PLATFORM' : 'CASH',
      reviewConfirmed: previewPaymentPending,
      paymentAccounts: previewPaymentMethod === 'TRANSFER' && selectedPaymentAccount ? [selectedPaymentAccount] : payment,
      promotions: previewPromotions,
      recommendedMenus,
      orderType,
      deliveryPlatform,
      displaySettings,
      displayError,
    });
    setDisplayRevision((revision) => revision + 1);
    if (previewWindowRef.current) {
      const state: PosPreviewState = {
        branchCode,
        cartLines: previewCartLines,
        subtotal,
        discount: previewDiscount,
        netTotal: previewNetTotal,
        customerName,
        paymentMethod: previewPaymentMethod === 'TRANSFER' ? 'PROMPTPAY_TRANSFER' : previewPaymentMethod === 'PLATFORM' ? 'DELIVERY_PLATFORM' : 'CASH',
        reviewConfirmed: previewPaymentPending,
        paymentAccounts: previewPaymentMethod === 'TRANSFER' && selectedPaymentAccount ? [selectedPaymentAccount] : payment,
        promotions: previewPromotions,
        recommendedMenus,
        orderType,
        deliveryPlatform,
        displaySettings,
        displayError,
      };
      previewWindowRef.current.postMessage({ type: POS_PREVIEW_SNAPSHOT, state }, window.location.origin);
    }
  }

  useEffect(() => {
    if (!branchCode || !cartLines.length) return;
    let active = true;
    const cartPayload = cartLines.map((item) => ({
      menuId: item.menu_id,
      quantity: item.qty,
      unitPrice: Number(item.pos_price_thb),
    }));
    apiRequest<{ discount: number; promotions?: Array<{ promoName?: string; promo_name?: string }> }>('/promo-packages/evaluate', {
      method: 'POST',
      body: JSON.stringify({ branch_code: branchCode, cart: cartPayload }),
    }).then((result) => {
      if (!Number.isFinite(Number(result.discount)) || Number(result.discount) < 0) throw new Error('Invalid promotion');
      if (active) setPromoResult({
        key: promoKey,
        discount: Number(result.discount),
        promotions: (result.promotions ?? []).map((promo) => String(promo.promoName ?? promo.promo_name ?? '')).filter(Boolean),
        failed: false,
      });
    }).catch(() => { if (active) setPromoResult({ key: promoKey, discount: 0, promotions: [], failed: true }); });
    return () => { active = false; };
  }, [cartLines, branchCode, promoKey]);

  function changeQty(code: string, delta: number, type = orderType) {
    const lineKey = getCartLineKey(code, type);
    setReview(null);
    setPaidOrderId(null);
    setPromoRevision((current) => current + 1);
    setCart((current) => {
      const nextQty = Math.max(0, (current[lineKey] ?? 0) + delta);
      const next = { ...current };
      if (nextQty === 0) delete next[lineKey];
      else next[lineKey] = nextQty;
      return next;
    });
    if (delta > 0) setCheckoutStep('REVIEW');
    if (delta < 0 && cart[lineKey] === 1) {
      setNotes((current) => {
        const next = { ...current };
        delete next[lineKey];
        return next;
      });
      setNoteEditorOpen((current) => {
        const next = { ...current };
        delete next[lineKey];
        return next;
      });
    }
  }

  function setPosOrderType(type: PosOrderType) {
    const nextCart: Record<string, number> = {};
    const nextNotes: Record<string, string> = {};
    const nextNoteEditorOpen: Record<string, boolean> = {};
    for (const line of cartLines) {
      const nextKey = getCartLineKey(line.menu_id, type);
      nextCart[nextKey] = (nextCart[nextKey] ?? 0) + line.qty;
      const note = notes[line.lineKey]?.trim();
      if (note) nextNotes[nextKey] = [nextNotes[nextKey], note].filter(Boolean).join(' · ').slice(0, 200);
      if (noteEditorOpen[line.lineKey]) nextNoteEditorOpen[nextKey] = true;
    }
    setCart(nextCart);
    setNotes(nextNotes);
    setNoteEditorOpen(nextNoteEditorOpen);
    setOrderType(type);
    setReview(null);
    setPromoRevision((revision) => revision + 1);
    if (type === 'DELIVERY' && deliveryPlatform !== deliveryPlatforms[0]) setPaymentMethod('PLATFORM');
    else if (paymentMethod === 'PLATFORM') setPaymentMethod('CASH');
  }

  function selectDeliveryPlatform(platform: string) {
    setDeliveryPlatform(platform);
    setPosOrderType('DELIVERY');
    setPaymentMethod(platform === deliveryPlatforms[0] ? 'CASH' : 'PLATFORM');
  }

  function changeLineOrderType(line: CartLine) {
    const nextType = orderTypes[(orderTypes.indexOf(line.order_type) + 1) % orderTypes.length];
    const nextKey = getCartLineKey(line.menu_id, nextType);
    const currentNote = notes[line.lineKey]?.trim();
    setCart((current) => {
      const next = { ...current };
      delete next[line.lineKey];
      next[nextKey] = (next[nextKey] ?? 0) + line.qty;
      return next;
    });
    setNotes((current) => {
      const next = { ...current };
      delete next[line.lineKey];
      const targetNote = current[nextKey]?.trim();
      const combined = [targetNote, currentNote].filter(Boolean).join(' · ').slice(0, 200);
      if (combined) next[nextKey] = combined;
      return next;
    });
    setNoteEditorOpen((current) => {
      const next = { ...current };
      if (current[line.lineKey]) next[nextKey] = true;
      delete next[line.lineKey];
      return next;
    });
    setReview(null);
    setCheckoutStep('REVIEW');
  }

  function clearCart() {
    setCart({});
    setNotes({});
    setNoteEditorOpen({});
    setReview(null);
    setManualDiscountInput('');
    setManualDiscountMode('AMOUNT');
    setPaidOrderId(null);
    setCheckoutStep('REVIEW');
    setPromoRevision((revision) => revision + 1);
  }

  function goToCheckoutStep() {
    if (!cartLines.length) {
      setMessage('กรุณาเลือกรายการอาหารอย่างน้อย 1 รายการก่อนยืนยันออเดอร์');
      return;
    }
    setMessage('');
    setCheckoutStep('CHECKOUT');
  }

  function backToReviewStep() {
    setCheckoutStep('REVIEW');
    setReview(null);
  }

  async function lookupMember() {
    const phone = memberPhone.replace(/\D/g, '');
    if (!phone) {
      setMemberMessage('กรุณากรอกเบอร์โทรศัพท์สมาชิก');
      return;
    }
    setMemberBusy(true);
    setMemberMessage('');
    try {
      const found = await apiRequest<Member | null>(`/members/lookup?phone=${encodeURIComponent(phone)}`);
      setMemberPhone(phone);
      setMember(found);
      setRedeemPoints(false);
      if (found) {
        if (!customerName.trim()) setCustomerName(found.full_name);
        setMemberMessage(`พบสมาชิก: ${found.full_name} (${Number(found.points_balance)} แต้ม)`);
      } else {
        setMemberMessage('ไม่พบเบอร์นี้ในระบบ สามารถสมัครสมาชิกใหม่ได้');
      }
    } catch (error) {
      setMember(null);
      setMemberMessage(error instanceof Error ? `ค้นหาสมาชิกไม่สำเร็จ: ${error.message}` : 'ค้นหาสมาชิกไม่สำเร็จ');
    } finally {
      setMemberBusy(false);
    }
  }

  async function quickRegisterMember() {
    const phone = memberPhone.replace(/\D/g, '');
    if (phone.length < 9 || phone.length > 10) {
      setMemberMessage('กรุณากรอกเบอร์โทรศัพท์ให้ครบ 9–10 หลัก');
      return;
    }
    const fullName = customerName.trim() || `สมาชิกใหม่ (${phone.slice(-4)})`;
    setMemberBusy(true);
    setMemberMessage('');
    try {
      const created = await apiRequest<Member>('/members', {
        method: 'POST',
        body: JSON.stringify({ full_name: fullName, phone }),
      });
      setMember(created);
      setMemberPhone(phone);
      setCustomerName(created.full_name);
      setMemberMessage(`สมัครสมาชิก "${created.full_name}" สำเร็จ`);
    } catch (error) {
      setMemberMessage(error instanceof Error ? `สมัครสมาชิกไม่สำเร็จ: ${error.message}` : 'สมัครสมาชิกไม่สำเร็จ');
    } finally {
      setMemberBusy(false);
    }
  }

  function clearMember() {
    setMember(null);
    setMemberPhone('');
    setRedeemPoints(false);
    setMemberMessage('');
  }

  async function createReview() {
    if (!cartLines.length || !branchCode || !manualDiscountValid ||
        (!manualDiscountActive && (!currentPromo || currentPromo.failed))) return;
    if (manualDiscountActive && redeemPoints) {
      setMessage('ไม่สามารถใช้ส่วนลดพิเศษร่วมกับการแลกแต้มได้');
      return;
    }
    if (paymentMethod === 'TRANSFER' && !selectedPaymentAccount) {
      setMessage(selectablePaymentAccounts.length ? 'กรุณาเลือกบัญชีรับโอน' : 'ยังไม่มีบัญชีรับโอนที่เปิดใช้งาน');
      return;
    }
    if (paymentMethod === 'CASH' && cashReceived !== '' && Number(cashReceived) < netTotal) {
      setMessage('จำนวนเงินที่รับยังไม่ครบยอดสุทธิ');
      return;
    }
    setLoading(true);
    setMessage('');
    try {
      const result = await apiRequest<OrderReview>('/order-reviews', {
        method: 'POST',
        body: JSON.stringify({
          branch_code: branchCode,
          customer_name: customerName.trim() || 'ลูกค้าทั่วไป',
          member_id: member?.member_id ?? null,
          redeem_points: manualDiscountActive ? false : redeemPoints,
          manual_discount_thb: manualDiscountActive ? manualDiscountAmount : 0,
          order_type: orderType,
          delivery_platform: deliveryPlatform,
          payment_method: paymentMethod === 'TRANSFER' ? 'PROMPTPAY_TRANSFER' : paymentMethod === 'PLATFORM' ? 'DELIVERY_PLATFORM' : 'CASH',
          cash_received_thb: paymentMethod === 'CASH' && cashReceived !== '' ? Number(cashReceived) : null,
          items: cartLines.map((item) => ({ menu_id: item.menu_id, qty: item.qty, order_type: item.order_type, customer_note: notes[item.lineKey]?.trim() || null })),
        }),
      });
      setReview(result);
      if (paymentMethod === 'CASH') {
        try {
          await completeReviewedOrder(result);
        } catch (error) {
          setMessage(error instanceof Error ? `ยืนยันการชำระเงินไม่สำเร็จ: ${error.message}` : 'ยืนยันการชำระเงินไม่สำเร็จ');
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ตรวจสอบรายการไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  async function verifySlip(qrData: string) {
    if (!slipEnabled) {
      setMessage('ระบบตรวจสอบสลิปถูกปิดใช้งาน'); return;
    }
    if (!paidOrderId || verifyingSlip) return;
    const verifiedOrderId = paidOrderId;
    setVerifyingSlip(true);
    setMessage('กำลังตรวจสอบสลิป...');
    try {
      await apiRequest<{ success: boolean; trans_ref: string }>(`/pos/verify-slip`, {
        method: 'POST',
        body: JSON.stringify({ orderId: verifiedOrderId, shopId: getSession()?.user.shopCode, qrData }),
      });
      const baseMessage = 'ชำระเงินสำเร็จ · ตรวจสอบสลิปครบถ้วน';
      const pending = pendingReceipt.current?.orderId === verifiedOrderId ? pendingReceipt.current : null;
      pendingReceipt.current = null;
      setMessage(baseMessage);
      setPaidOrderId(null);
      if (pending) {
        setCompletedReceipt({ data: pending.data, confirmedMessage: baseMessage, available: true });
      }
      resetOrderEntry();
      if (pending?.autoPrint) void printReceipt(pending.data, baseMessage);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ตรวจสอบสลิปไม่สำเร็จ');
      setSlipQr('');
      window.setTimeout(() => slipInputRef.current?.focus(), 100);
    } finally {
      setVerifyingSlip(false);
    }
  }

  async function printReceipt(receipt: ReceiptPrintData, confirmedMessage: string) {
    let characteristic = printerCharacteristic;
    let printStarted = false;
    let reconnectAttempted = false;
    let controller: AbortController | null = null;
    setPrintingReceipt(true);
    try {
      if (printAbortController.current) throw new Error('มีงานพิมพ์อื่นกำลังทำงาน');
      if (!characteristic || characteristic.service?.device.gatt?.connected === false) {
        reconnectAttempted = true;
        characteristic = await BT58Printer.reconnectSaved();
        if (!characteristic) throw new Error('กรุณาเชื่อมต่อเครื่องพิมพ์ Bluetooth ในหน้า POS');
        setPrinterCharacteristic(characteristic);
        setPrinterConnected(true);
      }

      const canvas = await createReceiptCanvas(receiptSettings, receipt);
      controller = new AbortController();
      printAbortController.current = controller;
      setMessage(`${confirmedMessage} · กำลังพิมพ์ใบเสร็จ...`);
      printStarted = true;
      await BT58Printer.printCanvas(characteristic, canvas, controller.signal);
      setMessage(`${confirmedMessage} · พิมพ์ใบเสร็จแล้ว`);
    } catch (error) {
      if (printStarted || reconnectAttempted) {
        BT58Printer.invalidateConnection(characteristic);
        setPrinterCharacteristic(null);
        setPrinterConnected(false);
      }
      const detail = getBluetoothErrorMessage(error, 'พิมพ์ใบเสร็จไม่สำเร็จ');
      setMessage(`${confirmedMessage} · พิมพ์ใบเสร็จไม่สำเร็จ: ${detail}`);
    } finally {
      if (controller && printAbortController.current === controller) printAbortController.current = null;
      setPrintingReceipt(false);
    }
  }

  async function completeReviewedOrder(orderReview: OrderReview) {
    const result = await apiRequest<{ order_id: number; order_code: string; net_total_thb: number; points_earned?: number; points_balance?: number }>(`/order-reviews/${orderReview.review_id}/confirm`, { method: 'POST' });
    const earned = Number(result.points_earned ?? 0);
    const balance = Number(result.points_balance ?? 0);
    const confirmedPaymentMethod = paymentMethod;
    const confirmedMessage = `ยืนยันบิล ${result.order_code} จำนวน ฿${result.net_total_thb}${member ? ` · สะสม ${earned} แต้ม (คงเหลือ ${balance} แต้ม)` : ''}`;
    const receipt = {
      receiptCode: `${receiptSettings.receiptPrefix ?? ''}${result.order_code}`,
      orderType: orderType === 'DINE_IN' ? 'ทานที่ร้าน' : orderType === 'TAKEAWAY' ? 'กลับบ้าน' : `เดลิเวอรี่ ${deliveryPlatform}`,
      customerName: customerName.trim() || 'ลูกค้าทั่วไป',
      cashierName: getSession()?.user.fullName ?? '',
      paymentMethod: confirmedPaymentMethod === 'CASH' ? 'เงินสด' : confirmedPaymentMethod === 'TRANSFER' ? 'โอน / PromptPay' : `แพลตฟอร์ม ${deliveryPlatform}`,
      items: cartLines.map((item) => ({
        sku: item.product_code,
        name: item.menu_name,
        qty: item.qty,
        unitPrice: Number(item.pos_price_thb),
        note: notes[item.lineKey]?.trim() || undefined,
      })),
      subtotal: Number(orderReview.subtotal),
      discount: Number(orderReview.discount ?? 0) + Number(orderReview.pkg_promo_thb ?? 0),
      discountLabel: manualDiscountActive ? 'ส่วนลดพิเศษ' : 'ส่วนลดรวม',
      netTotal: Number(orderReview.net_total_thb),
      cashReceived: confirmedPaymentMethod === 'CASH'
        ? cashReceived === '' ? Number(orderReview.net_total_thb) : Number(cashReceived)
        : undefined,
      change: confirmedPaymentMethod === 'CASH'
        ? Math.max(0, (cashReceived === '' ? Number(orderReview.net_total_thb) : Number(cashReceived)) - Number(orderReview.net_total_thb))
        : undefined,
      pointsEarned: member ? earned : undefined,
    } satisfies ReceiptPrintData;
    const autoPrint = Boolean(receiptSettings.autoPrintAfterPayment);
    const waitForSlip = confirmedPaymentMethod === 'TRANSFER' && slipEnabled;
    pendingReceipt.current = waitForSlip ? {
      orderId: result.order_id,
      data: receipt,
      confirmedMessage,
      autoPrint,
    } : null;
    setMessage(confirmedMessage);
    setCompletedReceipt({ data: receipt, confirmedMessage, available: !waitForSlip });
    setPaidOrderId(confirmedPaymentMethod === 'TRANSFER' ? result.order_id : null);
    if (confirmedPaymentMethod === 'TRANSFER' && slipEnabled) {
      window.setTimeout(() => slipInputRef.current?.focus(), 100);
    }
    resetOrderEntry();
    if (autoPrint && !waitForSlip) void printReceipt(receipt, confirmedMessage);
  }

  function startNewSale() {
    resetOrderEntry();
    setCompletedReceipt(null);
    setMessage('');
  }

  function resetOrderEntry() {
    setCart({});
    setNotes({});
    setNoteEditorOpen({});
    setCustomerName('');
    setMember(null);
    setMemberPhone('');
    setMemberMessage('');
    setRedeemPoints(false);
    setCashReceived('');
    setManualDiscountInput('');
    setManualDiscountMode('AMOUNT');
    setPaymentMethod('CASH');
    setOrderType('DINE_IN');
    setDeliveryPlatform(deliveryPlatforms[0]);
    setSlipQr('');
    setCheckoutStep('REVIEW');
    setReview(null);
    setPromoResult(null);
  }

  async function confirmOrder() {
    if (!review || loading) return;
    setLoading(true);
    setMessage('');
    try {
      await completeReviewedOrder(review);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ยืนยันบิลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  async function connectPrinter() {
    if (connectingPrinter) return;
    setConnectingPrinter(true);
    try {
      const characteristic = await BT58Printer.connect();
      setPrinterCharacteristic(characteristic);
      setPrinterConnected(true);
      setMessage('เชื่อมต่อและบันทึกเครื่องพิมพ์แล้ว ครั้งถัดไปจะลองเชื่อมต่ออัตโนมัติ');
    } catch (error) {
      setPrinterCharacteristic(null);
      setPrinterConnected(false);
      setMessage(getBluetoothErrorMessage(error, 'เชื่อมต่อเครื่องพิมพ์ไม่สำเร็จ'));
    } finally {
      setConnectingPrinter(false);
    }
  }

  async function testPrinter() {
    if (!printerCharacteristic || printAbortController.current) {
      if (!printerCharacteristic) setMessage('กรุณาเชื่อมต่อเครื่องพิมพ์ก่อน');
      return;
    }
    const controller = new AbortController();
    printAbortController.current = controller;
    setPrintingPrinterTest(true);
    try {
      await BT58Printer.printText(printerCharacteristic, `DAILYWELL\n${branchCode}\nNET ฿${netTotal}\n`, controller.signal);
      setMessage('ส่งใบพิมพ์ทดสอบ BT-58D สำเร็จ');
    } catch (error) {
      if (BT58Printer.isPrintCancelled(error)) {
        try {
          await BT58Printer.stopPrint(printerCharacteristic);
          setMessage('หยุดพิมพ์แล้ว');
        } catch (stopError) {
          setMessage(stopError instanceof Error ? `หยุดส่งข้อมูลแล้ว แต่เครื่องพิมพ์ไม่รับคำสั่งหยุด: ${stopError.message}` : 'หยุดส่งข้อมูลแล้ว แต่เครื่องพิมพ์ไม่รับคำสั่งหยุด');
        }
        return;
      }
      setPrinterCharacteristic(null);
      setPrinterConnected(false);
      setMessage(error instanceof Error ? error.message : 'พิมพ์ทดสอบไม่สำเร็จ กรุณาเชื่อมต่อเครื่องพิมพ์อีกครั้ง');
    } finally {
      if (printAbortController.current === controller) printAbortController.current = null;
      setPrintingPrinterTest(false);
    }
  }

  function stopPrinterTest() {
    if (!printAbortController.current || printAbortController.current.signal.aborted) return;
    printAbortController.current.abort();
    setMessage('กำลังส่งคำสั่งหยุดพิมพ์...');
  }

  async function onBarcode() {
    if (!barcodeActive) {
      setMessage('เปิดโหมดสแกนบาร์โค้ดก่อน');
      return;
    }
    try {
      const code = await scanBarcode();
      const item = menu.find((entry) => entry.menu_id === code || entry.product_code === code);
      if (item) {
        changeQty(item.menu_id, 1);
        setMessage(`เพิ่มเมนู ${item.menu_name} จากบาร์โค้ดแล้ว`);
      } else {
        setMessage(`ไม่พบเมนูสำหรับ Barcode: ${code}`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'สแกนบาร์โค้ดไม่สำเร็จ');
    }
  }

  function toggleBarcodeMode() {
    const active = !barcodeActive;
    setBarcodeActive(active);
    setMessage(active ? 'เปิดโหมดพร้อมสแกนบาร์โค้ดแล้ว' : 'ปิดโหมดสแกนบาร์โค้ดชั่วคราว');
    if (active) window.setTimeout(() => searchInputRef.current?.focus(), 50);
  }

  function addScannedCode(code: string) {
    const item = menu.find((entry) => entry.menu_id === code || entry.product_code === code);
    if (!item) {
      setMessage(`ไม่พบเมนูสำหรับ Barcode: ${code}`);
      return;
    }
    changeQty(item.menu_id, 1);
    setSearchQuery('');
    setMessage(`เพิ่มเมนู ${item.menu_name} จากบาร์โค้ดแล้ว`);
  }

  function lockTerminal() {
    if (!branchCode) {
      window.alert('กรุณาเลือกสาขาจากหน้าภาพรวมก่อนเข้าใช้งาน POS');
      router.replace('/backoffice');
      return;
    }
    setTerminalLocked(true);
  }

  function unlockTerminal(updated: AuthSession & { roleViewAccessToken?: string }) {
    const { roleViewAccessToken, ...updatedSession } = updated;
    setSession(updatedSession);
    if (roleView && roleViewAccessToken) setRoleView(roleView, roleViewAccessToken);
    setTerminalLocked(false);
  }

  if (locked) {
    return <PosPinLock onUnlock={unlockTerminal} />;
  }

  return (
    <main className="pos-font-size-increment min-h-screen bg-[var(--bg-app)] p-2.5 sm:p-4">
      <div className="mx-auto flex min-h-[calc(100dvh-1.25rem)] max-w-[1600px] flex-col gap-3 lg:h-[calc(100dvh-2rem)] lg:min-h-[620px] lg:flex-row">
        <section className="dw-card flex min-h-[540px] flex-1 flex-col overflow-hidden p-3.5 sm:p-4 lg:min-h-0">
          <header className="shrink-0 space-y-2.5 border-b border-[var(--border-soft)] pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--brand-700)] text-sm font-extrabold text-white shadow-sm">DW</span>
                <div className="min-w-0">
                  <p className="truncate text-caption font-bold text-[var(--text-secondary)]">Daily Well</p>
                  <p className="text-label font-bold text-[var(--text-secondary)]">สาขา {branchCode}</p>
                  <h1 className="text-base font-extrabold leading-tight sm:text-lg">หน้าร้าน POS</h1>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <PosHeaderAction label="หน้าพรีวิวลูกค้า" className="dw-card grid h-10 w-10 place-items-center transition hover:bg-[var(--accent-soft)] disabled:opacity-50" onClick={openCustomerPreview} disabled={!branchCode}><Monitor className="h-4 w-4" /></PosHeaderAction>
                <PosHeaderAction label="ล็อกหน้าจอและสลับผู้ปฏิบัติงาน" className="dw-card grid h-10 w-10 place-items-center transition hover:bg-[var(--accent-soft)] disabled:opacity-50" onClick={lockTerminal} disabled={!branchCode || loading}><LockKeyhole className="h-4 w-4" /></PosHeaderAction>
                <PosHeaderAction label={barcodeActive ? 'ปิดโหมดสแกนบาร์โค้ด' : 'เปิดโหมดสแกนบาร์โค้ด'} aria-pressed={barcodeActive} className={`dw-card grid h-10 w-10 place-items-center transition ${barcodeActive ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--brand-700)]' : 'hover:bg-[var(--accent-soft)]'}`} onClick={toggleBarcodeMode}><Barcode className="h-4 w-4" /></PosHeaderAction>
                <PosHeaderAction label={connectingPrinter ? 'กำลังเชื่อมต่อเครื่องพิมพ์...' : printingPrinterTest ? 'กำลังพิมพ์ทดสอบ...' : printerConnected ? 'เชื่อมต่อแล้ว · ทดสอบพิมพ์' : 'ไม่พบเครื่องพิมพ์ · เชื่อมต่อและบันทึก Bluetooth'} aria-pressed={printerConnected} disabled={connectingPrinter || printingPrinterTest} className={`dw-card grid h-10 w-10 place-items-center transition disabled:opacity-50 ${printerConnected ? 'border-sky-300 bg-sky-50 text-sky-700' : 'hover:bg-[var(--accent-soft)]'}`} onClick={printerConnected ? testPrinter : connectPrinter}><Bluetooth className="h-4 w-4" /><span aria-hidden="true" className={`absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-white ${printerConnected ? 'bg-emerald-500' : 'bg-stone-300'}`} /></PosHeaderAction>
                {printingPrinterTest && <PosHeaderAction label="หยุดพิมพ์" className="dw-card grid h-10 w-10 place-items-center text-red-600 transition hover:bg-red-50" onClick={stopPrinterTest}><Square className="h-4 w-4 fill-current" /></PosHeaderAction>}
                <div className="flex items-center rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-1">
                  <PosHeaderAction label="แสดงการ์ดแบบกระชับ" aria-pressed={cardDensity === 'compact'} onClick={() => setCardDensity('compact')} className={`rounded-lg p-1.5 transition ${cardDensity === 'compact' ? 'bg-[var(--bg-surface)] text-[var(--brand-700)] shadow-sm' : 'text-[var(--text-secondary)]'}`}><Grid2X2 className="h-4 w-4" /></PosHeaderAction>
                  <PosHeaderAction label="แสดงการ์ดแบบปกติ" aria-pressed={cardDensity === 'normal'} onClick={() => setCardDensity('normal')} className={`rounded-lg p-1.5 transition ${cardDensity === 'normal' ? 'bg-[var(--bg-surface)] text-[var(--brand-700)] shadow-sm' : 'text-[var(--text-secondary)]'}`}><List className="h-4 w-4" /></PosHeaderAction>
                </div>
                <PosHeaderAction label="ระบบหลังบ้าน" className="dw-card grid h-10 w-10 place-items-center bg-[var(--bg-subtle)] transition hover:bg-[var(--accent-soft)]" onClick={() => router.push('/backoffice')}><Settings className="h-4 w-4" /></PosHeaderAction>
              </div>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
                <input ref={searchInputRef} aria-label="ค้นหาเมนู" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} onKeyDown={(event) => {
                  if (event.key === 'Enter' && barcodeActive) {
                    const code = event.currentTarget.value.trim();
                    if (menu.some((item) => item.menu_id === code || item.product_code === code)) {
                      event.preventDefault();
                      addScannedCode(code);
                    }
                  }
                }} placeholder="ค้นหาเมนู / รหัส / หมวดหมู่... (กด / เพื่อค้นหา)" className="h-10 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] pl-9 pr-20 text-sm font-semibold outline-none transition focus:border-[var(--accent)] focus:bg-[var(--bg-surface)]" />
                {searchQuery && <button type="button" aria-label="ล้างคำค้นหา" onClick={() => setSearchQuery('')} className="absolute right-10 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center text-[var(--text-secondary)]"><X className="h-4 w-4" /></button>}
                <button type="button" aria-label="สแกนเมนูด้วยกล้อง" title="สแกนเมนูด้วยกล้อง" onClick={() => void onBarcode()} disabled={!barcodeActive} className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] disabled:opacity-40"><Barcode className="h-4 w-4" /></button>
              </div>
              <select aria-label="เลือกหมวดหมู่เมนู" value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)} className="h-10 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 text-sm font-bold outline-none focus:border-[var(--accent)] sm:w-56">
                <option value="ALL">ทุกหมวดหมู่ ({menu.length})</option>
                {categories.map((category) => <option key={category} value={category}>{category} ({menu.filter((item) => (item.category || 'อื่นๆ') === category).length})</option>)}
              </select>
            </div>
            {tags.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span style={{ fontSize: '75%' }} className="shrink-0 font-bold text-[var(--text-secondary)]">แท็ก:</span>
                <button type="button" style={{ fontSize: '75%' }} onClick={() => setSelectedTag('ALL')} className={`shrink-0 rounded-full border px-2.5 py-0.5 font-bold transition ${selectedTag === 'ALL' ? 'border-[var(--brand-800)] bg-[var(--brand-800)] text-white' : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]'}`}>ทั้งหมด</button>
                {tags.map((tag) => (
                  <button type="button" key={tag} style={{ fontSize: '75%' }} onClick={() => setSelectedTag(tag)} className={`shrink-0 rounded-full border px-2.5 py-0.5 font-bold transition ${selectedTag === tag ? 'border-[var(--brand-800)] bg-[var(--brand-800)] text-white' : 'border-[var(--border-soft)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--accent-soft)]'}`}>{tag}</button>
                ))}
              </div>
            )}
          </header>

          {message && (
            <div className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-sm" role="status">
              <span className="min-w-0 flex-1">{message}</span>
              <button type="button" aria-label="ปิดการแจ้งเตือน" onClick={() => setMessage('')} className="shrink-0 rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]">
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
          {completedReceipt?.available && (
            <div className="mt-3 flex flex-wrap gap-2" aria-label="การดำเนินการหลังชำระเงิน">
              <button
                type="button"
                className="dw-primary flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
                disabled={printingReceipt}
                onClick={() => void printReceipt(completedReceipt.data, completedReceipt.confirmedMessage)}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                {printingReceipt ? 'กำลังพิมพ์ใบเสร็จ...' : 'พิมพ์ใบเสร็จ'}
              </button>
              <button
                type="button"
                className="min-h-10 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 text-sm font-bold"
                onClick={startNewSale}
              >
                เริ่มขายอีกครั้ง
              </button>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto pt-3">
            {filteredMenus.length === 0 ? (
              <div className="flex min-h-56 flex-col items-center justify-center text-center">
                <Search className="mb-2 h-8 w-8 text-[var(--text-secondary)] opacity-60" />
                <p className="text-sm font-bold">{menu.length ? 'ไม่พบเมนูที่ค้นหา' : 'กำลังโหลดเมนู...'}</p>
                {menu.length > 0 && <button type="button" className="mt-3 rounded-xl bg-[var(--accent-soft)] px-4 py-2 text-xs font-bold" onClick={() => { setSearchQuery(''); setSelectedCategory('ALL'); setSelectedTag('ALL'); }}>ล้างตัวกรองทั้งหมด</button>}
              </div>
            ) : categories.filter((category) => selectedCategory === 'ALL' || selectedCategory === category).map((category) => {
              const items = filteredMenus.filter((item) => (item.category || 'อื่นๆ') === category);
              if (!items.length) return null;
              return (
                <section key={category} aria-label={category} className="mb-5 last:mb-0">
                  <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--border-soft)] pb-1.5">
                    <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[var(--accent)]" /><h2 className="text-xs font-extrabold sm:text-sm">{category}</h2></div>
                    <span className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2 py-0.5 text-caption font-bold text-[var(--text-secondary)]">{items.length} เมนู</span>
                  </div>
                  <div className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 ${cardDensity === 'compact' ? 'md:grid-cols-4 xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
                    {items.map((item) => (
                      <button type="button" key={item.menu_id} className={`dw-card group relative flex min-w-0 flex-col overflow-hidden text-left transition hover:-translate-y-0.5 hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] active:scale-[0.98] disabled:opacity-50 ${cardDensity === 'compact' ? 'p-2' : 'p-3'} ${cartLines.some((line) => line.menu_id === item.menu_id) ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : ''}`} disabled={loading} onClick={() => changeQty(item.menu_id, 1)}>
                        {cartLines.some((line) => line.menu_id === item.menu_id) && <span className="absolute right-2 top-2 z-10 grid h-6 min-w-6 place-items-center rounded-full bg-[var(--brand-700)] px-1.5 text-label font-extrabold text-white shadow-sm">{cartLines.filter((line) => line.menu_id === item.menu_id).reduce((sum, line) => sum + line.qty, 0)}</span>}
                        <div className={`relative mb-2 overflow-hidden bg-[var(--bg-subtle)] ${cardDensity === 'compact' ? '-mx-2 -mt-2 h-20' : '-mx-3 -mt-3 h-28'}`}>
                          {item.image_url && <Image className="object-cover transition-transform duration-300 group-hover:scale-105" src={item.image_url} alt={item.menu_name} fill unoptimized sizes="(max-width: 768px) 50vw, 25vw" onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} onLoad={(event) => { event.currentTarget.style.visibility = ''; }} />}
                          <span className="absolute bottom-1.5 left-2 max-w-[75%] truncate rounded bg-[var(--bg-surface)]/95 px-1.5 py-0.5 text-micro font-extrabold shadow-sm">{item.product_code ?? item.menu_id}</span>
                        </div>
                        <strong className={`line-clamp-2 leading-snug ${cardDensity === 'compact' ? 'min-h-8 text-sm' : 'min-h-10 text-base'}`}>{item.menu_name}</strong>
                        <div className={`mt-2 flex items-center justify-between gap-1 border-t border-[var(--border-soft)] ${cardDensity === 'compact' ? 'pt-1.5' : 'pt-2'}`}>
                          <span className={`font-extrabold text-[var(--brand-700)] ${cardDensity === 'compact' ? 'text-sm' : 'text-base'}`}>฿{item.pos_price_thb}</span>
                          <span className="rounded-lg border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-2 py-1 text-caption font-bold transition group-hover:bg-[var(--brand-700)] group-hover:text-white">+ เพิ่ม</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        </section>

        <aside className="dw-card flex min-h-[620px] flex-col overflow-hidden p-3.5 sm:p-4 lg:h-full lg:min-h-0 lg:w-[420px] lg:shrink-0">
          <div className="shrink-0 space-y-2.5 border-b border-[var(--border-soft)] pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-extrabold">ตะกร้าออเดอร์</h2>
                <span className="rounded-full border border-[var(--border-soft)] bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-extrabold">{totalQty} ชิ้น</span>
              </div>
              {cartLines.length > 0 && <button type="button" disabled={loading} onClick={clearCart} className="flex items-center gap-1 text-xs font-bold text-red-600 hover:underline disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" />ล้างตะกร้า</button>}
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-1 text-label font-extrabold">
              <button type="button" aria-pressed={checkoutStep === 'REVIEW'} onClick={backToReviewStep} className={`rounded-lg px-2 py-2 transition ${checkoutStep === 'REVIEW' ? 'bg-[var(--brand-800)] text-white shadow-sm' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'}`}>1. ยืนยันรายการ</button>
              <button type="button" aria-pressed={checkoutStep === 'CHECKOUT'} onClick={goToCheckoutStep} disabled={!cartLines.length} className={`rounded-lg px-2 py-2 transition disabled:opacity-50 ${checkoutStep === 'CHECKOUT' ? 'bg-[var(--brand-800)] text-white shadow-sm' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'}`}>2. ข้อมูล & ชำระเงิน</button>
            </div>
            {checkoutStep === 'REVIEW' ? (
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-1 text-caption font-extrabold sm:text-xs">
                <button type="button" aria-pressed={orderType === 'DINE_IN'} onClick={() => setPosOrderType('DINE_IN')} className={`flex items-center justify-center gap-1 rounded-lg px-1 py-2 transition ${orderType === 'DINE_IN' ? 'bg-[var(--brand-700)] text-white' : 'hover:bg-[var(--bg-surface)]'}`}><Utensils className="h-3.5 w-3.5" />ทานที่ร้าน</button>
                <button type="button" aria-pressed={orderType === 'TAKEAWAY'} onClick={() => setPosOrderType('TAKEAWAY')} className={`flex items-center justify-center gap-1 rounded-lg px-1 py-2 transition ${orderType === 'TAKEAWAY' ? 'bg-amber-600 text-white' : 'hover:bg-[var(--bg-surface)]'}`}><ShoppingBag className="h-3.5 w-3.5" />กลับบ้าน</button>
                <div className={`flex min-w-0 items-center rounded-lg px-1 ${orderType === 'DELIVERY' ? 'bg-sky-600 text-white' : 'hover:bg-[var(--bg-surface)]'}`}>
                  <Bike className="ml-1 h-3.5 w-3.5 shrink-0" />
                  <select aria-label="เลือกช่องทางเดลิเวอรี่" value={deliveryPlatform} onChange={(event) => selectDeliveryPlatform(event.target.value)} className="min-w-0 flex-1 appearance-none bg-transparent px-1 py-2 text-caption font-extrabold outline-none sm:text-xs">
                    {deliveryPlatforms.map((platform) => <option className="text-stone-900" key={platform} value={platform}>{platform}</option>)}
                  </select>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <button type="button" onClick={backToReviewStep} className="rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-extrabold hover:bg-[var(--accent-soft)]">← แก้ไขออเดอร์</button>
                <span className="rounded-full border border-[var(--border-soft)] bg-[var(--accent-soft)] px-2.5 py-1 text-caption font-extrabold">
                  {orderType === 'DELIVERY' ? `🛵 ${deliveryPlatform}` : orderType === 'TAKEAWAY' ? '🛍️ กลับบ้าน' : '🍽️ ทานที่ร้าน'} · {totalQty} รายการ
                </span>
              </div>
            )}
          </div>

          <input
            ref={slipInputRef}
            aria-label="สแกนสลิป"
            className="sr-only"
            value={slipQr}
            autoComplete="off"
            disabled={!slipEnabled || !paidOrderId || verifyingSlip}
            onChange={(event) => setSlipQr(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && slipQr.trim()) {
                event.preventDefault();
                void verifySlip(slipQr.trim());
              }
            }}
          />

          <div className="min-h-36 flex-1 space-y-2.5 overflow-y-auto py-3 pr-0.5">
            {checkoutStep === 'REVIEW' ? (
              cartLines.length === 0 ? (
                <div className="flex h-full min-h-36 flex-col items-center justify-center text-center text-[var(--text-secondary)]">
                  <ShoppingBasket className="mb-2 h-8 w-8 opacity-50" />
                  <p className="text-sm font-extrabold text-[var(--text-primary)]">ยังไม่มีรายการในตะกร้า</p>
                  <p className="mt-1 text-xs">แตะการ์ดเมนูด้านซ้ายเพื่อเพิ่มรายการ</p>
                </div>
              ) : cartLines.map((item) => (
                <div className="rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2.5" key={item.lineKey}>
                  <div className="min-w-0">
                    <strong className="block text-base leading-snug">{item.menu_name}</strong>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="text-base font-bold text-[var(--brand-700)]">฿{item.pos_price_thb}</span>
                        <button type="button" title="คลิกเพื่อเปลี่ยนประเภทออเดอร์" style={{ fontSize: '75%' }} onClick={() => changeLineOrderType(item)} className="rounded-full border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 py-0.5 font-bold">{item.order_type === 'DINE_IN' ? '🍽️ ทานที่ร้าน' : item.order_type === 'TAKEAWAY' ? '🛍️ กลับบ้าน' : '🛵 เดลิเวอรี่'}</button>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button type="button" className="dw-card grid h-8 w-8 place-items-center transition hover:bg-red-50" disabled={loading} onClick={() => changeQty(item.menu_id, -1, item.order_type)} aria-label="ลดจำนวน"><Minus className="h-3.5 w-3.5" /></button>
                        <span className="w-6 text-center text-xs font-extrabold">{item.qty}</span>
                        <button type="button" className="dw-primary grid h-8 w-8 place-items-center" disabled={loading} onClick={() => changeQty(item.menu_id, 1, item.order_type)} aria-label="เพิ่มจำนวน"><Plus className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                  </div>
                  <div className="mt-1">
                    <button
                      type="button"
                      aria-label={`${noteEditorOpen[item.lineKey] ? 'ซ่อน' : 'เพิ่ม'}หมายเหตุ ${item.menu_name}`}
                      aria-expanded={Boolean(noteEditorOpen[item.lineKey])}
                      onClick={() => setNoteEditorOpen((current) => ({ ...current, [item.lineKey]: !current[item.lineKey] }))}
                      style={{ fontSize: 'var(--text-xs)' }}
                      className="text-xs font-semibold text-[var(--text-secondary)] hover:underline"
                    >
                      {noteEditorOpen[item.lineKey] ? '- ซ่อนหมายเหตุ' : '+ เพิ่มหมายเหตุ'}
                    </button>
                    {noteEditorOpen[item.lineKey] && (
                      <label className="mt-1 block text-xs font-semibold text-[var(--text-secondary)]">
                        หมายเหตุ {item.menu_name}
                        <input className="mt-1 h-9 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]" maxLength={200} disabled={loading} value={notes[item.lineKey] ?? ''} onChange={(event) => { setReview(null); setNotes((current) => ({ ...current, [item.lineKey]: event.target.value })); }} />
                      </label>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <>
                <div className="space-y-1 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2.5">
                  <div className="flex items-center justify-between text-label font-extrabold"><span>✓ รายการที่ยืนยันแล้ว</span><button type="button" onClick={backToReviewStep} className="text-[var(--brand-700)] hover:underline">แก้ไข</button></div>
                  <div className="max-h-28 divide-y divide-[var(--border-soft)] overflow-y-auto">
                    {cartLines.map((item) => <div key={item.lineKey} className="flex items-center justify-between gap-2 py-1 text-xs"><div className="min-w-0 flex-1 truncate"><strong>{item.qty}×</strong> {item.menu_name} <span className="text-caption text-[var(--text-secondary)]">({item.order_type === 'DINE_IN' ? 'ทานที่ร้าน' : item.order_type === 'TAKEAWAY' ? 'กลับบ้าน' : 'เดลิเวอรี่'})</span>{notes[item.lineKey] && <span className="text-caption text-[var(--text-secondary)]"> · {notes[item.lineKey]}</span>}</div><span className="shrink-0 font-bold">฿{item.qty * Number(item.pos_price_thb)}</span></div>)}
                  </div>
                </div>

                <section className="space-y-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--accent-soft)]/60 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="pos-member-phone" className="text-label font-extrabold">🪪 สมาชิก (เบอร์โทรศัพท์)</label>
                    {member ? <button type="button" onClick={clearMember} className="text-caption font-bold text-red-600 hover:underline">ยกเลิกสมาชิก</button> : <span className="text-caption text-[var(--text-secondary)]">ทุก ฿25 = 1 แต้ม</span>}
                  </div>
                  {!member ? (
                    <>
                      <div className="flex gap-1.5">
                        <input id="pos-member-phone" type="tel" inputMode="numeric" maxLength={10} value={memberPhone} disabled={memberBusy || loading} onChange={(event) => { setMemberPhone(event.target.value.replace(/\D/g, '')); setMember(null); setMemberMessage(''); }} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void lookupMember(); } }} placeholder="กรอกเบอร์โทร 10 หลัก" className="min-w-0 flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-bold outline-none focus:border-[var(--accent)]" />
                        <button type="button" onClick={() => void lookupMember()} disabled={memberBusy || loading || !memberPhone} className="rounded-xl bg-[var(--brand-700)] px-3 py-2 text-xs font-extrabold text-white disabled:opacity-50">{memberBusy ? 'กำลังค้นหา...' : 'ค้นหา'}</button>
                      </div>
                      {memberMessage && <p role="status" className="text-label text-[var(--text-secondary)]">{memberMessage}</p>}
                      {memberMessage.startsWith('ไม่พบเบอร์') && <button type="button" disabled={memberBusy || loading} onClick={() => void quickRegisterMember()} className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left text-label font-extrabold text-[var(--brand-700)] disabled:opacity-50">+ สมัครสมาชิกใหม่</button>}
                    </>
                  ) : (
                    <div className="space-y-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0"><p className="truncate text-xs font-extrabold">{member.full_name}</p><p className="text-caption text-[var(--text-secondary)]">{member.phone} · ระดับ {member.tier_code}</p></div>
                        <div className="shrink-0 text-right"><p className="text-xs font-extrabold text-[var(--brand-700)]">{Number(member.points_balance)} แต้ม</p><p className="text-caption font-bold text-emerald-700">+{Math.floor(netTotal / 25)} แต้มบิลนี้</p></div>
                      </div>
                      {memberDiscountRate > 0 && <p className="text-caption font-semibold text-emerald-700">{manualDiscountActive ? 'ไม่ได้ใช้ส่วนลดสมาชิกเมื่อเลือกส่วนลดพิเศษ' : `ส่วนลดสมาชิก ${memberDiscountRate}%`}</p>}
                      {Number(member.points_balance) >= 100 && <label className="flex cursor-pointer items-center justify-between border-t border-[var(--border-soft)] pt-1.5 text-label font-bold"><span>🎁 ใช้ 100 แต้ม แลกส่วนลด ฿20</span><input type="checkbox" checked={redeemPoints} disabled={loading || manualDiscountActive} onChange={(event) => { setRedeemPoints(event.target.checked); setReview(null); }} className="h-4 w-4 accent-[var(--brand-700)]" /></label>}
                    </div>
                  )}
                  {memberMessage && member && <p role="status" className="text-label text-[var(--text-secondary)]">{memberMessage}</p>}
                </section>

                <section className="space-y-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2.5">
                  <label htmlFor="pos-manual-discount" className="text-label font-extrabold">ส่วนลดพิเศษ</label>
                  <div className="flex gap-1.5">
                    <input
                      id="pos-manual-discount"
                      aria-label="จำนวนส่วนลด"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max={manualDiscountMode === 'PERCENT' ? 100 : subtotal}
                      step="any"
                      value={manualDiscountInput}
                      disabled={loading}
                      onChange={(event) => {
                        const value = event.target.value;
                        setManualDiscountInput(value);
                        if (value.trim() && Number(value) > 0) setRedeemPoints(false);
                        setReview(null);
                      }}
                      placeholder="0"
                      className="min-w-0 flex-1 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-right text-sm font-bold outline-none focus:border-[var(--accent)]"
                    />
                    <button type="button" aria-pressed={manualDiscountMode === 'AMOUNT'} disabled={loading} onClick={() => { setManualDiscountMode('AMOUNT'); setReview(null); }} className={`rounded-lg px-3 text-xs font-extrabold ${manualDiscountMode === 'AMOUNT' ? 'bg-[var(--brand-700)] text-white' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'}`}>บาท</button>
                    <button type="button" aria-pressed={manualDiscountMode === 'PERCENT'} disabled={loading} onClick={() => { setManualDiscountMode('PERCENT'); setReview(null); }} className={`rounded-lg px-3 text-xs font-extrabold ${manualDiscountMode === 'PERCENT' ? 'bg-[var(--brand-700)] text-white' : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'}`}>%</button>
                  </div>
                  {manualDiscountActive && <p className="text-caption text-[var(--text-secondary)]">ใช้ส่วนลดนี้แทนโปรโมชันและส่วนลดสมาชิก</p>}
                  {manualDiscountMode === 'PERCENT' && manualDiscountValid && <p className="text-caption text-[var(--text-secondary)]">ส่วนลด {manualDiscountAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท</p>}
                  {!manualDiscountValid && <p role="alert" className="text-label text-red-700">{manualDiscountMode === 'PERCENT' ? 'เปอร์เซ็นต์ส่วนลดต้องอยู่ระหว่าง 0–100%' : 'ส่วนลดต้องไม่เกินยอดรวมสินค้า'}</p>}
                </section>

                <label className="block text-label font-bold text-[var(--text-secondary)]">{orderType === 'DELIVERY' ? 'เลขออเดอร์ / ชื่อผู้รับ & ที่อยู่' : orderType === 'TAKEAWAY' ? 'ชื่อลูกค้า / เบอร์โทรรับของ' : 'เลขโต๊ะ / ชื่อลูกค้า'}<input aria-label="ชื่อลูกค้า" className="mt-1 h-9 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 text-xs font-bold outline-none focus:border-[var(--accent)]" maxLength={150} disabled={loading} value={customerName} placeholder={orderType === 'DELIVERY' ? 'เช่น #LM-402 คุณบี (ส่งหน้ามอ)' : orderType === 'TAKEAWAY' ? 'เช่น คุณเอ (กลับบ้าน)' : 'เช่น โต๊ะ 3, คุณเอ'} onChange={(event) => { setReview(null); setCustomerName(event.target.value); }} /></label>

                <section>
                  <p className="mb-1 text-label font-bold text-[var(--text-secondary)]">วิธีชำระเงิน</p>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-1">
                    <button type="button" aria-pressed={paymentMethod === 'CASH'} onClick={() => { setPaymentMethod('CASH'); setReview(null); }} className={`rounded-lg px-2 py-2 text-xs font-extrabold ${paymentMethod === 'CASH' ? 'bg-[var(--brand-700)] text-white' : 'hover:bg-[var(--bg-surface)]'}`}>💵 เงินสด</button>
                    <button type="button" aria-pressed={paymentMethod === 'TRANSFER'} onClick={() => { setPaymentMethod('TRANSFER'); setReview(null); }} className={`rounded-lg px-2 py-2 text-xs font-extrabold ${paymentMethod === 'TRANSFER' ? 'bg-[var(--brand-700)] text-white' : 'hover:bg-[var(--bg-surface)]'}`}>📲 โอน / QR</button>
                    {orderType === 'DELIVERY' && <button type="button" aria-pressed={paymentMethod === 'PLATFORM'} onClick={() => { setPaymentMethod('PLATFORM'); setReview(null); }} className={`col-span-2 rounded-lg px-2 py-2 text-xs font-extrabold ${paymentMethod === 'PLATFORM' ? 'bg-sky-600 text-white' : 'text-sky-900 hover:bg-[var(--bg-surface)]'}`}>🛵 แพลตฟอร์ม</button>}
                  </div>
                </section>

                {paymentMethod === 'TRANSFER' && <section className="space-y-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2.5">
                  <p className="text-label font-extrabold">เลือกบัญชีรับโอน</p>
                  {selectablePaymentAccounts.length ? (
                    <div role="radiogroup" aria-label="บัญชีสำหรับโอนเงิน" className="grid gap-2">
                      {selectablePaymentAccounts.map((account) => {
                        const accountId = String(account.account_id);
                        const selected = selectedPaymentAccountId === accountId;
                        return (
                          <label key={accountId} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition ${selected ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent)]' : 'border-[var(--border-soft)] bg-[var(--bg-surface)] hover:border-[var(--accent)]'} ${loading ? 'cursor-not-allowed opacity-60' : ''}`}>
                            <input type="radio" name="pos-payment-account" value={accountId} checked={selected} disabled={loading} onChange={() => { setSelectedPaymentAccountId(accountId); setReview(null); }} className="mt-0.5 h-4 w-4 accent-[var(--brand-700)]" />
                            <span className="min-w-0 text-label">
                              <span className="block font-extrabold">{account.bank_name || (account.promptpay_id ? 'พร้อมเพย์' : 'บัญชีรับเงิน')}</span>
                              {account.bank_account_no && <span className="mt-0.5 block text-[var(--text-secondary)]">เลขบัญชี: {account.bank_account_no}</span>}
                              {account.promptpay_id && <span className="mt-0.5 block text-[var(--text-secondary)]">พร้อมเพย์: {account.promptpay_id}</span>}
                              {account.bank_account_name && <span className="mt-0.5 block text-[var(--text-secondary)]">ชื่อบัญชี: {account.bank_account_name}</span>}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : <p role="alert" className="text-label text-red-700">ยังไม่มีบัญชีรับโอนที่เปิดใช้งาน กรุณาตั้งค่าบัญชีรับเงินก่อน</p>}
                </section>}

                {orderType === 'DELIVERY' && paymentMethod === 'PLATFORM' && <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900"><span className="font-bold">🛵 รับชำระเงินผ่านแพลตฟอร์ม</span><strong>{deliveryPlatform}</strong></div>}
                {paymentMethod === 'CASH' && <section className="space-y-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-2.5">
                  <div className="flex items-center justify-between gap-2"><label htmlFor="pos-cash-input" className="shrink-0 text-xs font-bold">รับเงินสด (บาท):</label><div className="relative w-36"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--text-secondary)]">฿</span><input id="pos-cash-input" type="number" step="any" min="0" value={cashReceived} onChange={(event) => { setCashReceived(event.target.value); setReview(null); }} placeholder="0.00" className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-surface)] py-2 pl-7 pr-3 text-right text-sm font-extrabold outline-none focus:border-[var(--accent)]" /></div></div>
                  <div className="flex items-center justify-between border-t border-[var(--border-soft)] pt-1 text-xs"><span className="font-semibold text-[var(--text-secondary)]">เงินทอน:</span><strong className={`${cashReceived === '' || Number(cashReceived) >= netTotal ? 'text-emerald-700' : 'text-red-600'}`}>{cashReceived === '' ? '—' : Number(cashReceived) < netTotal ? `ยังขาด ฿${(netTotal - Number(cashReceived)).toLocaleString('th-TH', { minimumFractionDigits: 2 })}` : `฿${(Number(cashReceived) - netTotal).toLocaleString('th-TH', { minimumFractionDigits: 2 })}`}</strong></div>
                </section>}
              </>
            )}
          </div>

          <div className="shrink-0 space-y-2.5 border-t border-[var(--border-soft)] pt-2.5">
            <div className="space-y-1 rounded-2xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] p-3 text-sm">
              <div className="flex justify-between font-medium text-[var(--text-secondary)]"><span>ยอดรวมย่อย (Subtotal)</span><strong className="text-[var(--text-primary)]">฿{review ? Number(review.subtotal) : subtotal}</strong></div>
              {manualDiscountActive ? (
                <div className="flex justify-between font-semibold text-emerald-700"><span>ส่วนลดพิเศษ {manualDiscountMode === 'PERCENT' ? `(${manualDiscountValue}%)` : ''}</span><span>-฿{manualDiscountAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span></div>
              ) : (
                <>
                  {appliedMemberDiscount > 0 && <div className="flex justify-between font-semibold text-emerald-700"><span>ส่วนลดสมาชิก {member?.tier_code} ({memberDiscountRate}%)</span><span>-฿{appliedMemberDiscount}</span></div>}
                  {appliedRedeemDiscount > 0 && <div className="flex justify-between font-semibold text-emerald-700"><span>แลก 100 แต้มสมาชิก</span><span>-฿{appliedRedeemDiscount}</span></div>}
                  <div className="flex justify-between font-medium text-[var(--text-secondary)]"><span>ส่วนลดโปรโมชั่น</span><strong className="text-[var(--text-primary)]">-฿{review ? Number(review.pkg_promo_thb) : promo}</strong></div>
                  {cartLines.length > 0 && !currentPromo && <p className="text-label text-[var(--text-secondary)]">กำลังคำนวณโปรโมชั่น</p>}
                  {currentPromo?.failed && <p className="text-label text-red-700" role="alert">ไม่สามารถคำนวณโปรโมชั่นได้ <button type="button" className="font-bold underline" onClick={() => setPromoRevision((revision) => revision + 1)}>ลองอีกครั้ง</button></p>}
                </>
              )}
              <div className="mt-1 flex items-baseline justify-between border-t border-[var(--border-soft)] pt-1.5"><span className="font-extrabold">ยอดสุทธิ (NET TOTAL)</span><strong className="text-3xl font-extrabold text-[var(--brand-700)]">฿{review ? Number(review.net_total_thb) : netTotal}</strong></div>
            </div>
            {checkoutStep === 'REVIEW' ? (
              <button type="button" className="dw-primary flex h-12 w-full items-center justify-center gap-2 rounded-xl font-extrabold disabled:cursor-not-allowed disabled:opacity-50" disabled={!cartLines.length || loading} onClick={goToCheckoutStep}>✓ ยืนยันออเดอร์ ({totalQty} รายการ) <span aria-hidden="true">→</span></button>
            ) : review ? (
              <><button type="button" aria-label={paymentMethod === 'TRANSFER' || paymentMethod === 'CASH' ? 'ยืนยันการชำระเงิน' : 'ยืนยันบิล'} className="dw-primary flex h-12 w-full items-center justify-center gap-2 rounded-xl font-semibold" disabled={loading} onClick={confirmOrder}><Printer className="h-5 w-5" />{loading ? 'กำลังยืนยัน...' : paymentMethod === 'TRANSFER' || paymentMethod === 'CASH' ? 'ยืนยันการชำระเงิน' : `รับชำระเงิน ฿${Number(review.net_total_thb).toLocaleString('th-TH')} & ส่งเข้าครัว`}</button><button type="button" className="h-8 w-full text-sm font-semibold underline" disabled={loading} onClick={() => setReview(null)}>แก้ไขข้อมูลและวิธีชำระเงิน</button></>
            ) : (
              <button type="button" aria-label={paymentMethod === 'TRANSFER' ? 'แสดง QR code' : paymentMethod === 'CASH' ? 'ยืนยันการชำระเงิน' : 'ตรวจสอบรายการ'} className="dw-primary flex h-12 w-full items-center justify-center gap-2 rounded-xl font-semibold disabled:cursor-not-allowed disabled:opacity-50" disabled={loading || memberBusy || !cartLines.length || !branchCode || !manualDiscountValid || (!manualDiscountActive && (!currentPromo || currentPromo.failed)) || (paymentMethod === 'TRANSFER' && !selectedPaymentAccount) || (paymentMethod === 'CASH' && cashReceived !== '' && Number(cashReceived) < netTotal)} onClick={createReview}>{loading ? 'กำลังตรวจสอบ...' : paymentMethod === 'TRANSFER' ? 'แสดง QR code' : paymentMethod === 'CASH' ? 'ยืนยันการชำระเงิน' : `ตรวจสอบรายการ · ฿${netTotal.toLocaleString('th-TH')}`}</button>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
