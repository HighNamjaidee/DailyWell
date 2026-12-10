'use client';

import { useEffect, useState } from 'react';
import { CreditCard, Leaf, ShoppingBasket, Sparkles } from 'lucide-react';
import Image from 'next/image';
import generatePayload from 'promptpay-qr';
import QRCode from 'qrcode';
import { POS_PREVIEW_CHANNEL, POS_PREVIEW_STORAGE_KEY, readPosPreview, type PosPreviewState } from '@/lib/pos-preview';

export default function PosPreviewPage() {
  const [state, setState] = useState<PosPreviewState | null>(null);
  const [dynamicQr, setDynamicQr] = useState('');

  useEffect(() => {
    setState(readPosPreview());
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel(POS_PREVIEW_CHANNEL) : null;
    if (channel) channel.onmessage = (event) => setState(event.data as PosPreviewState);
    const onStorage = (event: StorageEvent) => {
      if (event.key === POS_PREVIEW_STORAGE_KEY) setState(readPosPreview());
    };
    window.addEventListener('storage', onStorage);
    return () => {
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const account = state?.paymentAccounts.find((item) => item.qr_payload_or_url || item.promptpay_id || item.bank_account_no);
  const qrImage = dynamicQr || account?.qr_payload_or_url;
  const confirmed = state?.reviewConfirmed ?? false;

  useEffect(() => {
    let active = true;
    const promptpayId = account?.promptpay_id?.replace(/[^0-9]/g, '');
    const amount = state?.netTotal ?? 0;
    if (!promptpayId || amount <= 0) {
      setDynamicQr('');
      return;
    }
    const payload = generatePayload(promptpayId, { amount });
    QRCode.toDataURL(payload, { width: 208, margin: 1 })
      .then((value) => { if (active) setDynamicQr(value); })
      .catch(() => { if (active) setDynamicQr(''); });
    return () => { active = false; };
  }, [account?.promptpay_id, state?.netTotal]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-[var(--bg-app)] p-3 text-[var(--text-primary)] sm:p-5">
      <div className="mx-auto flex h-full max-w-[1600px] flex-col">
        <header className="flex shrink-0 items-center justify-between rounded-[var(--radius-card)] border border-[var(--border-soft)] bg-[var(--bg-surface)] px-4 py-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--accent)] text-[var(--on-accent)]"><Leaf className="h-6 w-6" /></div>
            <div><h1 className="text-lg font-bold sm:text-xl">DailyWell · Customer Preview</h1><p className="text-xs text-[var(--text-secondary)]">สาขา {state?.branchCode || '-'}</p></div>
          </div>
          <span className="dw-cut-tag px-3 py-1 text-xs font-bold">{confirmed ? 'รอชำระเงิน' : 'กำลังเลือกเมนู'}</span>
        </header>

        <div className="mt-3 grid min-h-0 flex-1 gap-3 lg:grid-cols-[7fr_5fr]">
          <section className="dw-card flex min-h-0 flex-col p-4 sm:p-5">
            <div className="flex items-center gap-2 border-b border-[var(--border-soft)] pb-3">
              <ShoppingBasket className="h-5 w-5 text-[var(--accent)]" />
              <h2 className="font-bold">รายการออเดอร์{state?.customerName ? ` · ${state.customerName}` : ''}</h2>
            </div>
            <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-auto">
              {!state?.cartLines.length ? (
                <div className="grid h-full place-items-center text-sm text-[var(--text-secondary)]">ยังไม่มีรายการในตะกร้า</div>
              ) : state.cartLines.map((item) => (
                <article key={item.menu_id} className="dw-card dw-cut-rule flex items-center justify-between gap-3 p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {item.image_url ? <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-subtle)]"><Image src={item.image_url} alt={item.menu_name} fill unoptimized sizes="56px" className="object-cover" /></div> : <div className="h-14 w-14 shrink-0 rounded-xl bg-[var(--bg-subtle)]" />}
                    <div className="min-w-0"><p className="font-bold">{item.menu_name}</p><p className="text-xs text-[var(--text-secondary)]">{item.category} · จำนวน {item.qty}</p></div>
                  </div>
                  <strong className="shrink-0">฿{(Number(item.pos_price_thb) * item.qty).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong>
                </article>
              ))}
            </div>
            <div className="mt-3 border-t border-[var(--border-soft)] pt-3">
              {state?.discount ? <div className="mb-2 flex justify-between text-sm text-[var(--text-secondary)]"><span>ส่วนลดโปรโมชั่น</span><strong className="text-emerald-700">-฿{state.discount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong></div> : null}
              <div className="flex items-end justify-between"><span className="text-sm text-[var(--text-secondary)]">ยอดสุทธิที่ต้องชำระ</span><strong className="text-3xl text-[var(--accent)]">฿{(state?.netTotal ?? 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong></div>
            </div>
          </section>

          <section className="dw-card dw-stacked flex min-h-0 flex-col p-4 sm:p-5">
            {confirmed ? (
              <>
                <div className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-[var(--accent)]" /><h2 className="font-bold">ช่องทางชำระเงิน</h2></div>
                <div className="mt-3 flex min-h-0 flex-1 flex-col items-center justify-center rounded-2xl border-2 border-[var(--accent)] bg-white p-4 text-gray-900">
                  {qrImage ? <div className="relative h-52 w-52"><Image src={qrImage} alt="QR ชำระเงิน" fill unoptimized sizes="208px" className="object-contain" /></div> : <div className="grid h-52 w-52 place-items-center rounded-xl border-4 border-gray-900 text-center"><div><CreditCard className="mx-auto h-10 w-10" /><p className="mt-2 text-xs font-bold">THAI QR PAYMENT</p></div></div>}
                  <p className="mt-3 text-xs text-gray-500">สแกนเพื่อชำระเงินยอดสุทธิ</p>
                  <strong className="text-3xl">฿{(state?.netTotal ?? 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong>
                </div>
                <div className="mt-3 dw-subtle-box grid gap-1 p-3 text-xs">
                  <p><strong>ธนาคาร:</strong> {account?.bank_name || '-'}</p>
                  <p><strong>เลขบัญชี:</strong> {account?.bank_account_no || '-'}</p>
                  <p><strong>ชื่อบัญชี:</strong> {account?.bank_account_name || '-'}</p>
                  <p><strong>พร้อมเพย์:</strong> {account?.promptpay_id || '-'}</p>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-[var(--accent)]" /><h2 className="font-bold">โปรโมชัน & เมนูแนะนำวันนี้</h2></div>
                {state?.promotions.length ? <div className="mt-3 flex flex-wrap gap-2">{state.promotions.map((promo) => <span key={promo} className="dw-cut-tag px-3 py-1 text-xs font-bold">{promo}</span>)}</div> : null}
                <div className="mt-3 grid min-h-0 flex-1 gap-3 sm:grid-cols-2">
                  {state?.recommendedMenus.length ? state.recommendedMenus.map((item) => (
                    <article key={item.menu_id} className="dw-card overflow-hidden">
                      {item.image_url ? <div className="relative h-36"><Image src={item.image_url} alt={item.menu_name} fill unoptimized sizes="300px" className="object-cover" /></div> : <div className="h-36 bg-[var(--bg-subtle)]" />}
                      <div className="p-3"><p className="text-xs text-[var(--text-secondary)]">{item.category}</p><div className="mt-1 flex justify-between gap-2"><strong>{item.menu_name}</strong><strong>฿{Number(item.pos_price_thb).toLocaleString('th-TH')}</strong></div></div>
                    </article>
                  )) : <div className="col-span-2 grid place-items-center text-sm text-[var(--text-secondary)]">ยังไม่มีเมนูแนะนำสำหรับสาขานี้</div>}
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
