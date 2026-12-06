'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Copy, MapPin, Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { closeMiniApp, getLiffIdToken, initializeLiff, type LiffProfile } from '@/lib/liff';
import { applyStorefrontTheme, clearStorefrontTheme } from '@/lib/theme';
import QRCode from 'qrcode';

interface WalletItem {
  member_pkg_id: number;
  package_code: string;
  package_name?: string;
  remaining_credits: number;
  expires_at?: string | null;
  status: string;
  can_redeem: boolean;
}

interface MenuItem {
  menu_code: string;
  menu_name: string;
  category: string;
  serving_unit: string;
  pos_price_thb: number;
  image_url?: string;
}

interface BranchInfo { branch_name: string; address?: string; open_time?: string; close_time?: string }
interface PaymentAccount { bank_name?: string; bank_account_no?: string; bank_account_name?: string; promptpay_id?: string }
interface CartPreview { subtotal: number; discount: number; net_total: number; promotions: Array<{ name: string; discount: number; free_lines: Array<{ menu_code: string; quantity: number }> }> }

const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1';
const shopCode = process.env.NEXT_PUBLIC_SHOP_CODE ?? 'SHP-DAILYWELL';
const branchCode = process.env.NEXT_PUBLIC_BRANCH_CODE ?? 'BR-02';

interface MemberWallet {
  member: { member_code: string; full_name: string; points_balance: number };
  packages: WalletItem[];
}

async function loadWallet(token: string): Promise<MemberWallet & { qr: string }> {
  const query = new URLSearchParams({ shop_code: shopCode });
  const response = await fetch(`${apiUrl}/liff/me?${query}`, { headers: { Authorization: `Bearer ${token}` } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.message ?? 'โหลดข้อมูลสมาชิกไม่สำเร็จ');
  const data = result as MemberWallet;
  const qr = await QRCode.toDataURL(data.member.member_code, { width: 180, margin: 1 });
  return { ...data, qr };
}

export default function Home() {
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [menuMessage, setMenuMessage] = useState('');
  const [branch, setBranch] = useState<BranchInfo | null>(null);
  const [payment, setPayment] = useState<PaymentAccount | null>(null);
  const [paymentMessage, setPaymentMessage] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartNotes, setCartNotes] = useState<Record<string, string>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [cartRevision, setCartRevision] = useState(0);
  const [cartPreview, setCartPreview] = useState<{ key: string; data?: CartPreview; error?: string } | null>(null);
  const [cartMessage, setCartMessage] = useState('');
  const cartDialog = useRef<HTMLElement>(null);
  const [profile, setProfile] = useState<LiffProfile | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [registering, setRegistering] = useState(false);
  const [linking, setLinking] = useState(false);
  const [linkToken, setLinkToken] = useState('');
  const [linkQr, setLinkQr] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [memberCode, setMemberCode] = useState('');
  const [memberName, setMemberName] = useState('');
  const [points, setPoints] = useState(0);
  const [wallet, setWallet] = useState<WalletItem[]>([]);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [redeeming, setRedeeming] = useState(false);

  useEffect(() => {
    let active = true;
    initializeLiff().then(async (lineProfile) => {
      if (!active || !lineProfile) return;
      setProfile(lineProfile);
      const token = getLiffIdToken();
      if (!token) throw new Error('ไม่สามารถยืนยันบัญชี LINE ได้');
      const response = await fetch(`${apiUrl}/liff/auth?${new URLSearchParams({ shop_code: shopCode })}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id_token: token }),
      });
      const member = await response.json();
      if (!response.ok) throw new Error(member.message ?? 'ยืนยันบัญชี LINE ไม่สำเร็จ');
      if (!active) return;
      setIdToken(token);
      if (!member?.member_code) return;
      const data = await loadWallet(token);
      if (!active) return;
      setMemberCode(data.member.member_code);
      setMemberName(data.member.full_name);
      setPoints(Number(data.member.points_balance));
      setWallet(Array.isArray(data.packages) ? data.packages : []);
      setQrDataUrl(data.qr);
    }).catch((error: unknown) => {
      if (active) setAuthMessage(error instanceof Error ? error.message : 'ยืนยันบัญชี LINE ไม่สำเร็จ');
    });

    fetch(`${apiUrl}/liff/storefront?${new URLSearchParams({ shop_code: shopCode, branch_code: branchCode })}`)
      .then((response) => {
        if (!response.ok) throw new Error('โหลดเมนูไม่สำเร็จ');
        return response.json();
      })
      .then((payload) => {
        if (!active) return;
        if (Array.isArray(payload?.menus)) setMenus(payload.menus);
        if (Array.isArray(payload?.branches)) setBranch(payload.branches[0] ?? null);
        if (Array.isArray(payload?.paymentAccounts)) setPayment(payload.paymentAccounts[0] ?? null);
        if (!applyStorefrontTheme(document.documentElement, payload?.theme)) clearStorefrontTheme(document.documentElement);
      })
      .catch(() => { if (active) setMenuMessage('โหลดเมนูไม่สำเร็จ'); });
    return () => { active = false; clearStorefrontTheme(document.documentElement); };
  }, []);

  async function redeemPackage(packageCode: string) {
    const token = getLiffIdToken() ?? idToken;
    if (!memberCode || !token || redeeming) return;
    setRedeeming(true);
    try {
      const query = new URLSearchParams({ shop_code: shopCode, branch_code: branchCode });
      const response = await fetch(`${apiUrl}/liff/coupons/redeem?${query}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ package_code: packageCode }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? 'แลกแพ็กเกจไม่สำเร็จ');
      setAuthMessage('แลกสิทธิ์สำเร็จ');
      const me = await loadWallet(token);
      setWallet(Array.isArray(me.packages) ? me.packages : []);
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : 'แลกแพ็กเกจไม่สำเร็จ');
    } finally {
      setRedeeming(false);
    }
  }

  const cartLines = menus.filter((item) => cart[item.menu_code]).map((item) => ({ ...item, qty: cart[item.menu_code] }));
  const subtotal = cartLines.reduce((sum, item) => sum + Number(item.pos_price_thb) * item.qty, 0);
  const cartKey = JSON.stringify([branchCode, cartRevision, cartLines.map((item) => [item.menu_code, item.qty])]);
  const currentPreview = cartPreview?.key === cartKey ? cartPreview : null;
  const paymentText = payment ? [payment.bank_name, payment.bank_account_no, payment.promptpay_id, payment.bank_account_name].filter(Boolean).join(' · ') : '';

  useEffect(() => {
    const items = Object.entries(cart).map(([menu_code, qty]) => ({ menu_code, qty }));
    if (!items.length) return;
    let active = true;
    fetch(`${apiUrl}/liff/cart/preview`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shop_code: shopCode, branch_code: branchCode, items }),
    }).then(async (response) => {
      if (!response.ok) throw new Error('คำนวณยอดไม่สำเร็จ');
      const data = await response.json() as CartPreview;
      if (active) setCartPreview({ key: cartKey, data });
    }).catch(() => { if (active) setCartPreview({ key: cartKey, error: 'คำนวณยอดไม่สำเร็จ' }); });
    return () => { active = false; };
  }, [cart, cartKey]);

  useEffect(() => {
    if (!cartOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = cartDialog.current;
    dialog?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setCartOpen(false);
      if (event.key !== 'Tab' || !dialog) return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled), input:not(:disabled)'));
      if (!controls.length) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === controls[0] || document.activeElement === dialog)) {
        event.preventDefault(); controls[controls.length - 1].focus();
      } else if (!event.shiftKey && document.activeElement === controls[controls.length - 1]) {
        event.preventDefault(); controls[0].focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => { document.removeEventListener('keydown', onKeyDown); previous?.focus(); };
  }, [cartOpen]);

  function changeQty(code: string, delta: number) {
    setCartRevision((current) => current + 1);
    setCartMessage('');
    setCart((current) => {
      const nextQty = Math.min(99, Math.max(0, (current[code] ?? 0) + delta));
      const next = { ...current };
      if (nextQty === 0) delete next[code];
      else next[code] = nextQty;
      return next;
    });
  }

  return (
    <main className="mx-auto min-h-screen max-w-md pb-28">
      <header className="sticky top-0 z-10 border-b border-[color-mix(in_srgb,var(--text-secondary)_12%,transparent)] bg-[var(--bg-app)] px-4 py-3" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="flex items-center justify-between">
          <div><p className="text-xs font-semibold text-[var(--text-secondary)]">DAILYWELL</p><h1 className="text-xl font-semibold">หน้าร้าน {branchCode}</h1></div>
          <div className="flex gap-2">
            <button className="liff-card grid h-11 w-11 place-items-center" aria-label="ตะกร้า" onClick={() => setCartOpen(true)}><ShoppingBag className="h-5 w-5" /></button>
            {profile?.isInClient && (
              <button className="liff-card grid h-11 w-11 place-items-center" onClick={() => closeMiniApp()} aria-label="ปิด LINE Mini App"><X className="h-5 w-5" /></button>
            )}
          </div>
        </div>
      </header>

      <section className="px-4 pt-5">
        {profile && (
          <div className="liff-card mb-4 p-4">
            <p className="text-sm font-semibold">{profile.isInClient ? 'LINE Mini App' : 'LINE Browser'} · {profile.displayName}</p>
          </div>
        )}

        {!memberCode && <div className="liff-card mb-4 p-4">
          <p className="font-semibold">สมัครสมาชิกด้วย LINE</p>
          <label className="mt-3 block text-sm" htmlFor="contact-phone">เบอร์โทรติดต่อ (ไม่ได้ยืนยัน)</label>
          <div className="mt-2 flex gap-2">
            <input id="contact-phone" className="h-11 min-w-0 flex-1 rounded-[var(--radius-elem)] border px-3" type="tel" autoComplete="tel" placeholder="082xxxxxxx" value={phone} onChange={(event) => setPhone(event.target.value)} />
            <button className="liff-primary px-4 font-semibold" disabled={!idToken || registering} onClick={async () => {
              const token = getLiffIdToken() ?? idToken;
              if (!token || registering) return;
              setRegistering(true);
              try {
                const response = await fetch(`${apiUrl}/liff/register`, {
                  method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ phone, shop_code: shopCode, id_token: token }),
                });
                const result = await response.json();
                if (!response.ok) throw new Error(response.status === 409 ? 'ไม่สามารถสมัครด้วยเบอร์นี้ได้ กรุณาติดต่อร้าน' : result.message ?? 'สมัครสมาชิกไม่สำเร็จ');
                const me = await loadWallet(token);
                setMemberCode(me.member.member_code);
                setMemberName(me.member.full_name);
                setPoints(Number(me.member.points_balance));
                setWallet(Array.isArray(me.packages) ? me.packages : []);
                setQrDataUrl(me.qr);
                setAuthMessage('สมัครสมาชิกสำเร็จ');
              } catch (error) {
                setAuthMessage(error instanceof Error ? error.message : 'สมัครสมาชิกไม่สำเร็จ');
              } finally {
                setRegistering(false);
              }
            }}>{registering ? 'กำลังสมัคร...' : 'สมัครสมาชิก'}</button>
          </div>
          <button type="button" className="mt-3 text-sm font-semibold underline" disabled={!idToken || linking} onClick={async () => {
            const token = getLiffIdToken() ?? idToken;
            if (!token || linking) return;
            setLinking(true);
            try {
              const response = await fetch(`${apiUrl}/liff/link/request`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ shop_code: shopCode, id_token: token }),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.message ?? 'สร้างรหัสเชื่อมสมาชิกไม่สำเร็จ');
              const qr = await QRCode.toDataURL(result.link_token, { width: 240, margin: 2 });
              setLinkToken(result.link_token);
              setLinkQr(qr);
              setAuthMessage('');
            } catch (error) {
              setAuthMessage(error instanceof Error ? error.message : 'สร้างรหัสเชื่อมสมาชิกไม่สำเร็จ');
            } finally {
              setLinking(false);
            }
          }}>{linking ? 'กำลังสร้างรหัส...' : 'เชื่อมสมาชิกเดิม'}</button>
          {linkToken && <div className="mt-4 border-t pt-3">
            <p className="text-sm font-semibold">รหัสเชื่อมสมาชิก · ใช้ได้ 5 นาที</p>
            {linkQr && <div className="relative mx-auto mt-3 h-48 w-48"><Image className="object-contain" src={linkQr} alt="QR รหัสเชื่อมสมาชิก" fill sizes="192px" unoptimized /></div>}
            <label className="mt-2 block text-sm">รหัสเชื่อมสมาชิก<textarea className="mt-1 w-full rounded-[var(--radius-elem)] border px-3 py-2" rows={3} readOnly value={linkToken} /></label>
            <button type="button" className="liff-card mt-2 h-10 w-full font-semibold" onClick={async () => {
              try { await navigator.clipboard.writeText(linkToken); setAuthMessage('คัดลอกรหัสแล้ว'); }
              catch { setAuthMessage('คัดลอกรหัสไม่สำเร็จ'); }
            }}>คัดลอกรหัส</button>
          </div>}
        </div>}
        {authMessage && <p className="mb-4 text-sm font-semibold" role="status">{authMessage}</p>}

        {memberCode && (
          <>
            <div className="liff-card mb-4 p-4 text-center">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">DAILYWELL MEMBER</p>
              <h2 className="mt-1 text-lg font-semibold">{memberName}</h2>
              <p className="mt-1 text-sm">{points} แต้ม</p>
              {qrDataUrl && <div className="relative mx-auto mt-4 h-44 w-44"><Image className="object-contain" src={qrDataUrl} alt="Member QR code" fill sizes="176px" unoptimized /></div>}
              <p className="mt-2 text-xs font-semibold">{memberCode}</p>
            </div>

            <section className="mb-4">
              <h2 className="mb-3 text-lg font-semibold">กระเป๋าแพ็กเกจ</h2>
              {wallet.length ? wallet.map((item) => (
                <article className="liff-card mb-3 p-4" key={String(item.member_pkg_id)}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <strong>{String(item.package_name ?? item.package_code)}</strong>
                      <p className="mt-1 text-sm text-[var(--text-secondary)]">เครดิตคงเหลือ {String(item.remaining_credits)}</p>
                      {item.expires_at && <p className="mt-1 text-xs text-[var(--text-secondary)]">หมดอายุ {String(item.expires_at)}</p>}
                    </div>
                    <button className="liff-primary h-10 px-3 text-sm font-semibold" disabled={redeeming || !item.can_redeem} onClick={() => redeemPackage(String(item.package_code))}>แลก</button>
                  </div>
                </article>
              )) : <p className="liff-card p-4 text-sm text-[var(--text-secondary)]">ยังไม่มีแพ็กเกจในกระเป๋า</p>}
            </section>
          </>
        )}

        <div className="liff-card p-4">
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-5 w-5 text-[var(--accent)]" />
            <div>
              <p className="font-semibold">{branch?.branch_name ?? 'ไม่พบข้อมูลสาขา'}</p>
              {branch?.address && <p className="mt-1 text-sm text-[var(--text-secondary)]">{branch.address}</p>}
              {branch?.open_time && branch.close_time && <p className="mt-1 text-sm text-[var(--text-secondary)]">{branch.open_time.slice(0, 5)} - {branch.close_time.slice(0, 5)}</p>}
              {paymentText && <p className="mt-1 text-sm">{paymentText}</p>}
            </div>
          </div>
          <button className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-[var(--radius-elem)] border border-[color-mix(in_srgb,var(--text-secondary)_20%,transparent)]" disabled={!paymentText} onClick={async () => {
            try {
              await navigator.clipboard.writeText(paymentText);
              setPaymentMessage('คัดลอกข้อมูลโอนเงินแล้ว');
            } catch {
              setPaymentMessage('คัดลอกข้อมูลโอนเงินไม่สำเร็จ');
            }
          }}><Copy className="h-4 w-4" />คัดลอกข้อมูลโอนเงิน</button>
          {paymentMessage && <p className="mt-2 text-sm" role="status">{paymentMessage}</p>}
        </div>

        <h2 className="mt-6 mb-3 text-lg font-semibold">เมนูแนะนำ</h2>
        {menuMessage && <p className="mb-3 text-sm" role="status">{menuMessage}</p>}
        <div className="grid grid-cols-2 gap-3">
          {menus.map((item) => (
            <article className="liff-card overflow-hidden" key={item.menu_code}>
              <div className="h-28 bg-[var(--brand-50)]">
                {item.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="h-28 w-full object-cover"
                    src={item.image_url}
                    alt={item.menu_name}
                    onError={(event) => { event.currentTarget.style.display = 'none'; }}
                  />
                )}
              </div>
              <div className="p-3">
                <p className="text-xs text-[var(--text-secondary)]">{item.category}</p>
                <h3 className="mt-1 min-h-10 text-sm font-semibold">{item.menu_name}</h3>
                <div className="mt-3 flex items-center justify-between">
                  <strong>฿{item.pos_price_thb}</strong>
                  <button className="liff-primary grid h-10 w-10 place-items-center" onClick={() => changeQty(item.menu_code, 1)} aria-label={`เพิ่ม ${item.menu_name}`}><Plus className="h-5 w-5" /></button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {cartLines.length > 0 && (
        <aside className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md border-t border-[color-mix(in_srgb,var(--text-secondary)_15%,transparent)] bg-[var(--bg-surface)] px-4 py-3">
          <button className="liff-primary h-12 w-full font-semibold" onClick={() => setCartOpen(true)}>ดูตะกร้า · ฿{subtotal.toFixed(2)}</button>
        </aside>
      )}
      {cartOpen && <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/60 sm:items-center sm:p-4">
        <section ref={cartDialog} role="dialog" aria-modal="true" aria-labelledby="cart-title" tabIndex={-1} className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-lg bg-[var(--bg-surface)] p-4 text-[var(--text-primary)] sm:rounded-lg">
          <header className="flex items-center justify-between gap-3"><h2 id="cart-title" className="text-lg font-semibold">ตะกร้าสินค้า</h2><button className="liff-card grid h-10 w-10 place-items-center" aria-label="ปิดตะกร้า" onClick={() => setCartOpen(false)}><X className="h-5 w-5" /></button></header>
          <div className="min-h-0 flex-1 overflow-y-auto py-4">
            {!cartLines.length && <p className="text-sm text-[var(--text-secondary)]">ยังไม่มีสินค้าในตะกร้า</p>}
            {cartLines.map((item) => <div key={item.menu_code} className="border-b border-[color-mix(in_srgb,var(--text-secondary)_15%,transparent)] py-3">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-semibold">{item.menu_name}</p><p className="text-sm text-[var(--text-secondary)]">{item.menu_code} · {item.category} · {item.serving_unit} · ฿{Number(item.pos_price_thb).toFixed(2)}</p></div>
                <div className="flex shrink-0 items-center gap-2"><button className="liff-card grid h-9 w-9 place-items-center" onClick={() => changeQty(item.menu_code, -1)} aria-label={`ลด ${item.menu_name}`}><Minus className="h-4 w-4" /></button><span className="w-6 text-center">{item.qty}</span><button className="liff-primary grid h-9 w-9 place-items-center" onClick={() => changeQty(item.menu_code, 1)} aria-label={`เพิ่ม ${item.menu_name}`}><Plus className="h-4 w-4" /></button></div>
              </div>
              <label className="mt-2 block text-sm">หมายเหตุ {item.menu_name}<textarea className="mt-1 w-full rounded-[var(--radius-elem)] border px-3 py-2" rows={2} maxLength={200} value={cartNotes[item.menu_code] ?? ''} onChange={(event) => setCartNotes((current) => ({ ...current, [item.menu_code]: event.target.value }))} /></label>
            </div>)}
          </div>
          {cartLines.length > 0 && <div className="border-t border-[color-mix(in_srgb,var(--text-secondary)_15%,transparent)] pt-3 text-sm">
            <div className="flex justify-between"><span>รวมสินค้า</span><strong>฿{(currentPreview?.data?.subtotal ?? subtotal).toFixed(2)}</strong></div>
            {currentPreview?.data && <><div className="mt-1 flex justify-between"><span>ส่วนลดโปรโมชั่น</span><strong>฿{currentPreview.data.discount.toFixed(2)}</strong></div>{currentPreview.data.promotions.map((promo, index) => <p key={`${promo.name}-${index}`} className="mt-1 text-[var(--text-secondary)]">{promo.name}{promo.free_lines.map((line) => ` · แถม ${line.menu_code} × ${line.quantity}`).join('')}</p>)}<div className="mt-2 flex justify-between text-base font-semibold"><span>ยอดประมาณ</span><span>฿{currentPreview.data.net_total.toFixed(2)}</span></div></>}
            {!currentPreview && <p className="mt-2 text-[var(--text-secondary)]" role="status">กำลังคำนวณยอด</p>}
            {currentPreview?.error && <p className="mt-2" role="alert">{currentPreview.error} <button className="underline" onClick={() => setCartRevision((current) => current + 1)}>ลองอีกครั้ง</button></p>}
            {cartMessage && <p className="mt-2" role="status">{cartMessage}</p>}
            <button className="liff-primary mt-3 flex h-11 w-full items-center justify-center gap-2 font-semibold" disabled={!currentPreview?.data} onClick={async () => {
              if (!currentPreview?.data) return;
              const lines = cartLines.map((item) => `${item.menu_name} (${item.menu_code}) × ${item.qty}${cartNotes[item.menu_code]?.trim() ? ` - ${cartNotes[item.menu_code].trim()}` : ''}`);
              const summary = [`${branch?.branch_name ?? branchCode}`, ...lines, `รวมสินค้า ฿${currentPreview.data.subtotal.toFixed(2)}`, `ส่วนลด ฿${currentPreview.data.discount.toFixed(2)}`, `ยอดประมาณ ฿${currentPreview.data.net_total.toFixed(2)}`].join('\n');
              try { await navigator.clipboard.writeText(summary); setCartMessage('คัดลอกสรุปแล้ว'); }
              catch { setCartMessage('คัดลอกสรุปไม่สำเร็จ'); }
            }}><Copy className="h-4 w-4" />คัดลอกสรุปรายการ</button>
          </div>}
        </section>
      </div>}
    </main>
  );
}
