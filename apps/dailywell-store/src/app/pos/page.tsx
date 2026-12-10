'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { Barcode, Bluetooth, Download, LockKeyhole, Minus, Plus, Printer, Search, ShoppingBasket } from 'lucide-react';
import { BT58Printer } from '@/lib/bt58-printer';
import { scanBarcode } from '@/lib/barcode';
import { apiRequest, downloadApi, getSession, setSession, type AuthSession } from '@/lib/api';
import { setRoleView, useRoleView } from '@/lib/role-view';
import { publishPosPreview } from '@/lib/pos-preview';
import { PosPinLock } from './pos-pin-lock';
import generatePayload from 'promptpay-qr';
import QRCode from 'qrcode';

interface MenuItem {
  menu_id: string;
  menu_name: string;
  pos_price_thb: number;
  category: string;
  image_url?: string;
}
interface Account { bank_name?: string; bank_account_no?: string; bank_account_name?: string; promptpay_id?: string; promptpay_type?: string }
interface OrderReview { review_id: number; subtotal: number; pkg_promo_thb: number; net_total_thb: number }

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

function getRecommendedMenuCodes(branchCode: string) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    return JSON.parse(window.localStorage.getItem(`dailywell-pos-recommendations-${branchCode}`) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export default function PosPage() {
  const router = useRouter();
  const roleView = useRoleView();
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [payment, setPayment] = useState<Account[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'PROMPTPAY_TRANSFER'>('CASH');
  const [review, setReview] = useState<OrderReview | null>(null);
  const [branchCode, setBranchCode] = useState('');
  const [promoResult, setPromoResult] = useState<{ key: string; discount: number; promotions: string[]; failed: boolean } | null>(null);
  const [promoRevision, setPromoRevision] = useState(0);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [slipQr, setSlipQr] = useState('');
  const [dynamicQr, setDynamicQr] = useState('');
  const [paidOrderId, setPaidOrderId] = useState<number | null>(null);
  const [verifyingSlip, setVerifyingSlip] = useState(false);
  const [slipEnabled, setSlipEnabled] = useState(false);
  const slipInputRef = useRef<HTMLInputElement>(null);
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
    if (!branchCode) return;
    let active = true;
    apiRequest<Account[]>(`/branches/${branchCode}/payment-accounts`)
      .then((accounts) => { if (active) setPayment(accounts); })
      .catch(() => { if (active) setPayment([]); });
    return () => { active = false; };
  }, [branchCode]);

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

  const cartLines = useMemo(
    () => menu.filter((item) => cart[item.menu_id]).map((item) => ({ ...item, qty: cart[item.menu_id] })),
    [menu, cart],
  );
  const subtotal = cartLines.reduce((sum, item) => sum + Number(item.pos_price_thb) * item.qty, 0);
  const promoKey = JSON.stringify([branchCode, promoRevision, cartLines.map((item) => [item.menu_id, item.qty, Number(item.pos_price_thb)])]);
  const currentPromo = promoResult?.key === promoKey ? promoResult : null;
  const promo = currentPromo && !currentPromo.failed ? currentPromo.discount : 0;
  const netTotal = Math.max(0, subtotal - promo);

  useEffect(() => {
    let active = true;
    const promptpayId = payment.find((item) => item.promptpay_id)?.promptpay_id?.replace(/[^0-9]/g, '');
    const amount = review ? Number(review.net_total_thb) : netTotal;
    if (!promptpayId || amount <= 0) {
      setDynamicQr('');
      return;
    }
    const payload = generatePayload(promptpayId, { amount });
    QRCode.toDataURL(payload, { width: 208, margin: 1 })
      .then((value) => { if (active) setDynamicQr(value); })
      .catch(() => { if (active) setDynamicQr(''); });
    return () => { active = false; };
  }, [netTotal, payment, review]);

  useEffect(() => {
    if (!branchCode) return;
    const recommendations = getRecommendedMenuCodes(branchCode);
    const recommendedMenus = menu.filter((item) => recommendations.includes(item.menu_id));
    publishPosPreview({
      branchCode,
      cartLines,
      subtotal,
      discount: promo,
      netTotal: review ? Number(review.net_total_thb) : netTotal,
      customerName,
      paymentMethod,
      reviewConfirmed: review !== null,
      paymentAccounts: payment,
      promotions: currentPromo?.promotions ?? [],
      recommendedMenus,
    });
  }, [branchCode, cartLines, customerName, menu, netTotal, payment, paymentMethod, promo, review, subtotal]);

  function openCustomerPreview() {
    publishPosPreview({
      branchCode,
      cartLines,
      subtotal,
      discount: promo,
      netTotal: review ? Number(review.net_total_thb) : netTotal,
      customerName,
      paymentMethod,
      reviewConfirmed: review !== null,
      paymentAccounts: payment,
      promotions: currentPromo?.promotions ?? [],
      recommendedMenus: menu.filter((item) => getRecommendedMenuCodes(branchCode).includes(item.menu_id)),
    });
    window.open('/pos-preview', 'dailywell-customer-preview', 'popup=yes,width=1280,height=720');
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

  function changeQty(code: string, delta: number) {
    setReview(null);
    setPromoRevision((current) => current + 1);
    setCart((current) => {
      const nextQty = Math.max(0, (current[code] ?? 0) + delta);
      const next = { ...current };
      if (nextQty === 0) delete next[code];
      else next[code] = nextQty;
      return next;
    });
  }

  async function createReview() {
    if (!cartLines.length || !branchCode || !currentPromo || currentPromo.failed) return;
    setLoading(true);
    setMessage('');
    try {
      const result = await apiRequest<OrderReview>('/order-reviews', {
        method: 'POST',
        body: JSON.stringify({
          branch_code: branchCode,
          customer_name: customerName.trim() || 'ลูกค้าทั่วไป',
          payment_method: paymentMethod,
          items: cartLines.map((item) => ({ menu_id: item.menu_id, qty: item.qty, customer_note: notes[item.menu_id]?.trim() || null })),
        }),
      });
      setReview(result);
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
    setVerifyingSlip(true);
    setMessage('กำลังตรวจสอบสลิป...');
    try {
      await apiRequest<{ success: boolean; trans_ref: string }>(`/pos/verify-slip`, {
        method: 'POST',
        body: JSON.stringify({ orderId: paidOrderId, shopId: getSession()?.user.shopCode, qrData }),
      });
      setMessage('ชำระเงินสำเร็จ · ตรวจสอบสลิปครบถ้วน');
      setCart({});
      setNotes({});
      setCustomerName('');
      setPaidOrderId(null);
      setPromoResult(null);
      setSlipQr('');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ตรวจสอบสลิปไม่สำเร็จ');
      setSlipQr('');
      window.setTimeout(() => slipInputRef.current?.focus(), 100);
    } finally {
      setVerifyingSlip(false);
    }
  }

  async function confirmOrder() {
    if (!review || loading) return;
    setLoading(true);
    setMessage('');
    try {
      const result = await apiRequest<{ order_id: number; order_code: string; net_total_thb: number }>(`/order-reviews/${review.review_id}/confirm`, { method: 'POST' });
      setMessage(`ยืนยันบิล ${result.order_code} จำนวน ฿${result.net_total_thb}`);
      if (paymentMethod === 'PROMPTPAY_TRANSFER' && slipEnabled) {
        setPaidOrderId(result.order_id);
        setReview(null);
        window.setTimeout(() => slipInputRef.current?.focus(), 100);
      } else {
        setCart({});
        setNotes({});
        setCustomerName('');
        setReview(null);
        setPromoResult(null);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ยืนยันบิลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }

  async function connectPrinter() {
    try {
      const characteristic = await BT58Printer.connect();
      await BT58Printer.printText(characteristic, `DAILYWELL\n${branchCode}\nNET ฿${netTotal}\n`);
      setMessage('เชื่อมต่อและส่งใบพิมพ์ BT-58D สำเร็จ');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'เชื่อมต่อเครื่องพิมพ์ไม่สำเร็จ');
    }
  }

  async function onBarcode() {
    try {
      const code = await scanBarcode();
      setMessage(`พบ Barcode: ${code}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'สแกนบาร์โค้ดไม่สำเร็จ');
    }
  }

  async function exportCsv() {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    await downloadApi(`/orders/confirmed/export?branch_code=${branchCode}`, `confirmed_orders_${branchCode}_${date}.csv`);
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
    <main className="grid min-h-screen grid-cols-1 bg-[var(--bg-app)] md:grid-cols-[1fr_380px]">
      <section className="p-4 md:p-6">
        <header className="mb-5 flex items-center justify-between gap-3">
          <div>
            <p className="mb-1 text-xs font-semibold text-[var(--text-secondary)]">สาขา {branchCode}</p>
            <h1 className="text-2xl font-semibold">หน้าร้าน POS</h1>
          </div>
          <div className="flex gap-2">
            <button className="dw-card flex h-12 items-center gap-2 px-3 text-sm font-semibold" onClick={openCustomerPreview} disabled={!branchCode}>
              <ShoppingBasket className="h-5 w-5" />
              <span className="hidden sm:inline">หน้าพรีวิวลูกค้า</span>
            </button>
            <button className="dw-card flex h-12 items-center gap-2 px-3 text-sm font-semibold disabled:opacity-50" onClick={lockTerminal} disabled={!branchCode || loading} aria-label="ล็อกหน้าจอและสลับผู้ปฏิบัติงาน"><LockKeyhole className="h-5 w-5" /><span className="hidden sm:inline">ล็อก / สลับกะ</span></button>
            <button className="dw-card grid h-12 w-12 place-items-center" onClick={onBarcode} aria-label="สแกนบาร์โค้ด"><Barcode className="h-5 w-5" /></button>
            <button className="dw-card grid h-12 w-12 place-items-center" onClick={connectPrinter} aria-label="เชื่อมเครื่องพิมพ์"><Bluetooth className="h-5 w-5" /></button>
            <button className="dw-card grid h-12 w-12 place-items-center" aria-label="ค้นหา"><Search className="h-5 w-5" /></button>
          </div>
        </header>

        {message && <p className="mb-4 rounded-[var(--radius-elem)] border px-3 py-2 text-sm" role="status">{message}</p>}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {menu.map((item) => (
            <button key={item.menu_id} className="dw-card overflow-hidden text-left" disabled={loading} onClick={() => changeQty(item.menu_id, 1)}>
              {item.image_url ? <div className="relative h-24 w-full bg-[var(--bg-subtle)]"><Image className="object-cover" src={item.image_url} alt={item.menu_name} fill unoptimized sizes="(max-width: 768px) 50vw, 33vw" onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} onLoad={(event) => { event.currentTarget.style.visibility = ''; }} /></div> : <div className="h-24 bg-[var(--bg-subtle)]" />}
              <div className="p-4">
                <p className="text-xs text-[var(--text-secondary)]">{item.category}</p>
                <div className="mt-1 flex items-end justify-between gap-3">
                  <strong>{item.menu_name}</strong>
                  <span className="text-lg font-semibold">฿{item.pos_price_thb}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      <aside className="border-t border-[color-mix(in_srgb,var(--text-secondary)_15%,transparent)] bg-[var(--bg-surface)] p-4 md:border-l md:border-t-0 md:p-6">
        <div className="flex items-center gap-2"><ShoppingBasket className="h-5 w-5" /><h2 className="text-lg font-semibold">ตะกร้า</h2></div>
        {payment[0] && <p className="mt-3 text-xs text-[var(--text-secondary)]">โอน: {payment[0].promptpay_id ?? payment[0].bank_account_no ?? '-'}</p>}
        {paymentMethod === 'PROMPTPAY_TRANSFER' && dynamicQr && (
          <div className="mt-3 text-center">
            <Image src={dynamicQr} alt="PromptPay QR" width={208} height={208} unoptimized className="mx-auto" />
            <p className="text-xs text-[var(--text-secondary)]">ยอด ฿{(review ? Number(review.net_total_thb) : netTotal).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</p>
          </div>
        )}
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

        <div className="mt-5 space-y-3">
          {cartLines.map((item) => (
            <div className="dw-card dw-cut-rule p-3" key={item.menu_id}>
              <div className="flex items-center justify-between gap-3">
                <div><strong className="text-sm">{item.menu_name}</strong><p className="text-sm text-[var(--text-secondary)]">฿{item.pos_price_thb}</p></div>
                <div className="flex items-center gap-2">
                  <button className="dw-card grid h-9 w-9 place-items-center" disabled={loading} onClick={() => changeQty(item.menu_id, -1)} aria-label="ลดจำนวน"><Minus className="h-4 w-4" /></button>
                  <span className="w-6 text-center font-semibold">{item.qty}</span>
                  <button className="dw-primary grid h-9 w-9 place-items-center" disabled={loading} onClick={() => changeQty(item.menu_id, 1)} aria-label="เพิ่มจำนวน"><Plus className="h-4 w-4" /></button>
                </div>
              </div>
              <label className="mt-2 block text-sm">หมายเหตุ {item.menu_name}<input className="mt-1 h-10 w-full rounded-[var(--radius-elem)] border bg-[var(--bg-surface)] px-2" maxLength={200} disabled={loading} value={notes[item.menu_id] ?? ''} onChange={(event) => { setReview(null); setNotes((current) => ({ ...current, [item.menu_id]: event.target.value })); }} /></label>
            </div>
          ))}
        </div>

        <div className="mt-6 border-t border-[color-mix(in_srgb,var(--text-secondary)_15%,transparent)] pt-4">
          <label className="mb-3 block text-sm">ชื่อลูกค้า<input className="mt-1 h-10 w-full rounded-[var(--radius-elem)] border bg-[var(--bg-surface)] px-2" maxLength={150} disabled={loading} value={customerName} onChange={(event) => { setReview(null); setCustomerName(event.target.value); }} /></label>
          <label className="mb-3 block text-sm">วิธีชำระเงิน<select className="mt-1 h-10 w-full rounded-[var(--radius-elem)] border bg-[var(--bg-surface)] px-2" disabled={loading} value={paymentMethod} onChange={(event) => { setReview(null); setPaymentMethod(event.target.value as 'CASH' | 'PROMPTPAY_TRANSFER'); }}><option value="CASH">เงินสด</option><option value="PROMPTPAY_TRANSFER">โอนเงิน</option></select></label>
          <div className="flex justify-between text-sm"><span>SUBTOTAL</span><strong>฿{review ? Number(review.subtotal) : subtotal}</strong></div>
          <div className="mt-2 flex justify-between text-sm"><span>PKG_PROMO</span><strong>฿{review ? Number(review.pkg_promo_thb) : promo}</strong></div>
          {cartLines.length > 0 && !currentPromo && <p className="mt-2 text-sm text-[var(--text-secondary)]">กำลังคำนวณโปรโมชั่น</p>}
          {currentPromo?.failed && <p className="mt-2 text-sm text-red-700" role="alert">ไม่สามารถคำนวณโปรโมชั่นได้ <button type="button" className="underline" onClick={() => setPromoRevision((current) => current + 1)}>ลองอีกครั้ง</button></p>}
          <div className="mt-4 flex justify-between text-xl"><span>NET_TOTAL</span><strong>฿{review ? Number(review.net_total_thb) : netTotal}</strong></div>
          {review ? <><button className="dw-primary mt-5 flex h-12 w-full items-center justify-center gap-2 font-semibold" disabled={loading} onClick={confirmOrder}><Printer className="h-5 w-5" />{loading ? 'กำลังยืนยัน...' : 'ยืนยันบิล'}</button><button className="mt-3 h-10 w-full text-sm font-semibold underline" disabled={loading} onClick={() => setReview(null)}>แก้ไขรายการ</button></>
            : <button className="dw-primary mt-5 flex h-12 w-full items-center justify-center gap-2 font-semibold" disabled={loading || !cartLines.length || !branchCode || !currentPromo || currentPromo.failed} onClick={createReview}><ShoppingBasket className="h-5 w-5" />{loading ? 'กำลังตรวจสอบ...' : 'ตรวจสอบรายการ'}</button>}
          <button className="dw-card mt-3 flex h-11 w-full items-center justify-center gap-2 font-semibold" onClick={exportCsv}><Download className="h-5 w-5" />ส่งออก CSV</button>
        </div>
      </aside>
    </main>
  );
}
