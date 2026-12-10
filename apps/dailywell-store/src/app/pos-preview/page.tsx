'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { CreditCard, Leaf, ShoppingBasket, Sparkles } from 'lucide-react';
import Image from 'next/image';
import generatePayload from 'promptpay-qr';
import QRCode from 'qrcode';
import { POS_PREVIEW_CHANNEL, POS_PREVIEW_READY, POS_PREVIEW_SNAPSHOT, POS_PREVIEW_STORAGE_KEY, readPosPreview, type PosPreviewState } from '@/lib/pos-preview';
import { CustomerDisplaySlide } from '@/components/customer-display-slide';
import styles from './preview.module.css';

export default function PosPreviewPage() {
  const [state, setState] = useState<PosPreviewState | null>(null);
  const [dynamicQr, setDynamicQr] = useState('');
  const [qrError, setQrError] = useState('');
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    setState(readPosPreview());
    const channel = 'BroadcastChannel' in window ? new BroadcastChannel(POS_PREVIEW_CHANNEL) : null;
    const receiveState = (nextState: PosPreviewState) => {
      sessionStorage.setItem(POS_PREVIEW_STORAGE_KEY, JSON.stringify(nextState));
      setState(nextState);
    };
    if (channel) channel.onmessage = (event: MessageEvent<PosPreviewState>) => receiveState(event.data);
    const onMessage = (event: MessageEvent) => {
      if (event.origin === window.location.origin && event.source === window.opener && event.data?.type === POS_PREVIEW_SNAPSHOT) {
        receiveState(event.data.state as PosPreviewState);
      }
    };
    window.addEventListener('message', onMessage);
    window.opener?.postMessage(POS_PREVIEW_READY, window.location.origin);
    const onStorage = (event: StorageEvent) => {
      if (event.key === POS_PREVIEW_STORAGE_KEY) setState(readPosPreview());
    };
    window.addEventListener('storage', onStorage);
    return () => {
      channel?.close();
      window.removeEventListener('message', onMessage);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const account = state?.paymentAccounts.find((item) => item.qr_payload_or_url || item.promptpay_id || item.bank_account_no);
  const qrImage = dynamicQr || account?.qr_payload_or_url;
  const confirmed = state?.reviewConfirmed ?? false;
  const slides = useMemo(
    () => (state?.displaySettings?.slides ?? []).filter((slide) => slide.is_active).sort((a, b) => a.slide_order - b.slide_order),
    [state?.displaySettings?.slides],
  );
  const slideDuration = state?.displaySettings?.slide_duration_seconds ?? 4.5;
  const currentSlide = slides[slideIndex % slides.length];
  const recommendedMenus = state?.recommendedMenus ?? [];
  const recommendationCopies = recommendedMenus.length ? Math.ceil(6 / recommendedMenus.length) : 0;
  const scrollingMenus = Array.from({ length: recommendationCopies }, () => recommendedMenus).flat();

  useEffect(() => {
    if (slides.length < 2) return;
    const timer = window.setInterval(() => setSlideIndex((index) => index + 1), slideDuration * 1000);
    return () => window.clearInterval(timer);
  }, [slideDuration, slides.length]);

  useEffect(() => {
    let active = true;
    const promptpayId = account?.promptpay_id?.replace(/[^0-9]/g, '');
    const amount = state?.netTotal ?? 0;
    if (!promptpayId || amount <= 0) {
      setDynamicQr('');
      setQrError('');
      return;
    }
    try {
      const payload = generatePayload(promptpayId, { amount });
      QRCode.toDataURL(payload, { width: 320, margin: 2 })
        .then((value) => {
          if (active) {
            setDynamicQr(value);
            setQrError('');
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setDynamicQr('');
            setQrError(error instanceof Error ? `สร้าง QR ไม่สำเร็จ: ${error.message}` : 'สร้าง QR ไม่สำเร็จ');
          }
        });
    } catch (error) {
      setDynamicQr('');
      setQrError(error instanceof Error ? `สร้าง QR ไม่สำเร็จ: ${error.message}` : 'สร้าง QR ไม่สำเร็จ');
    }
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

        <div className="mt-3 grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,1fr)] gap-3 lg:grid-cols-[7fr_5fr] lg:grid-rows-1">
          <section className="dw-card flex min-h-0 flex-col p-4 sm:p-5">
            <div className="flex items-center gap-2 border-b border-[var(--border-soft)] pb-3">
              <ShoppingBasket className="h-5 w-5 text-[var(--accent)]" />
              <h2 className="font-bold">รายการออเดอร์{state?.customerName ? ` · ${state.customerName}` : ''}</h2>
            </div>
            <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-auto">
              {!state ? (
                <div className="grid h-full place-items-center text-sm text-[var(--text-secondary)]">กรุณาเปิดหน้าพรีวิวจากหน้าขาย POS</div>
              ) : !state.cartLines.length ? (
                <div className="grid h-full place-items-center text-sm text-[var(--text-secondary)]">ยังไม่มีรายการในตะกร้า</div>
              ) : state.cartLines.map((item) => (
                <article key={`${item.menu_id}-${item.order_type ?? 'DINE_IN'}`} className="dw-card dw-cut-rule flex items-center justify-between gap-3 p-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {item.image_url ? <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-subtle)]"><Image src={item.image_url} alt={item.menu_name} fill unoptimized sizes="56px" className="object-cover" /></div> : <div className="h-14 w-14 shrink-0 rounded-xl bg-[var(--bg-subtle)]" />}
                    <div className="min-w-0"><p className="font-bold">{item.menu_name}</p><p className="text-xs text-[var(--text-secondary)]">{item.category} · จำนวน {item.qty}</p><p className="text-[10px] text-[var(--text-secondary)]">{item.order_type === 'DELIVERY' ? `🛵 ${state.deliveryPlatform ?? 'เดลิเวอรี่'}` : item.order_type === 'TAKEAWAY' ? '🛍️ สั่งกลับบ้าน' : '🍽️ ทานที่ร้าน'}</p></div>
                  </div>
                  <strong className="shrink-0">฿{(Number(item.pos_price_thb) * item.qty).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong>
                </article>
              ))}
            </div>
            <div className="mt-3 border-t border-[var(--border-soft)] pt-3">
              {state?.discount ? <div className="mb-2 flex justify-between text-sm text-[var(--text-secondary)]"><span>ส่วนลดรวม</span><strong className="text-emerald-700">-฿{state.discount.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong></div> : null}
              <div className="flex items-end justify-between"><span className="text-sm text-[var(--text-secondary)]">ยอดสุทธิที่ต้องชำระ</span><strong className="text-3xl text-[var(--accent)]">฿{(state?.netTotal ?? 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong></div>
            </div>
          </section>

          <section className="dw-card dw-stacked flex min-h-0 flex-col p-4 sm:p-5">
            {confirmed && state?.paymentMethod === 'PROMPTPAY_TRANSFER' ? (
              <>
                <div className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-[var(--accent)]" /><h2 className="font-bold">ช่องทางชำระเงิน</h2></div>
                <div className="mt-3 flex min-h-0 flex-1 items-center justify-center overflow-y-auto py-1">
                  <div aria-label="กรอบ QR PromptPay" className="flex w-full max-w-[340px] flex-col overflow-hidden rounded-3xl border-2 border-[#1A3764]/25 bg-white text-gray-900 shadow-xl">
                    <div className="flex items-center justify-between bg-gradient-to-r from-[#112A54] to-[#1A3764] px-4 py-3 text-white">
                      <div className="flex items-center gap-3">
                        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-[#1A3764] shadow-sm">
                          <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M3 3h7v7H3V3zm2 2v3h3V5H5zm9-2h7v7h-7V3zm2 2v3h3V5h-3zM3 14h7v7H3v-7zm2 2v3h3v-3H5zm11-2h2v2h-2v-2zm-2 2h2v2h-2v-2zm4 0h3v2h-3v-2zm-4 3h2v2h-2v-2zm3 0h4v2h-4v-2z" />
                          </svg>
                        </div>
                        <div className="leading-tight">
                          <p className="text-xs font-extrabold tracking-wider">THAI QR PAYMENT</p>
                          <p className="text-[10px] font-medium text-sky-200">ระบบชำระเงินมาตรฐานไทย</p>
                        </div>
                      </div>
                      <span aria-label="พร้อมรับชำระ" title="พร้อมรับชำระ" className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-emerald-400" />
                    </div>
                    <div className="flex items-center justify-center border-b border-sky-100 bg-sky-50 px-4 py-2">
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#1A3764]/20 bg-white px-3 py-1 shadow-sm">
                        <span className="text-xs font-extrabold tracking-tight text-[#1A3764]">PromptPay</span>
                        <span className="text-xs font-extrabold text-sky-600">พร้อมเพย์</span>
                      </span>
                    </div>
                    <div className="flex min-h-0 flex-col items-center gap-3 bg-white p-4 text-center sm:p-5">
                      <div className="relative flex h-64 w-64 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white p-3.5 shadow-inner">
                        <span aria-hidden="true" className="absolute left-2.5 top-2.5 h-4 w-4 rounded-tl-md border-l-[3px] border-t-[3px] border-[#1A3764]" />
                        <span aria-hidden="true" className="absolute right-2.5 top-2.5 h-4 w-4 rounded-tr-md border-r-[3px] border-t-[3px] border-[#1A3764]" />
                        <span aria-hidden="true" className="absolute bottom-2.5 left-2.5 h-4 w-4 rounded-bl-md border-b-[3px] border-l-[3px] border-[#1A3764]" />
                        <span aria-hidden="true" className="absolute bottom-2.5 right-2.5 h-4 w-4 rounded-br-md border-b-[3px] border-r-[3px] border-[#1A3764]" />
                        {qrImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={qrImage} alt="QR ชำระเงิน" className="h-48 w-48 object-contain" onError={() => {
                            setQrError('ไม่สามารถโหลดรูป QR ที่ตั้งค่าไว้ได้');
                          }} />
                        ) : (
                          <div role={qrError ? 'alert' : 'status'} className="grid h-48 w-48 place-items-center rounded-xl border-2 border-dashed border-gray-400 p-3 text-center text-xs text-gray-600">
                            {qrError || 'กรุณาตั้งค่าหมายเลขพร้อมเพย์หรือ QR ในหน้าตั้งค่าช่องทางการจ่ายเงิน'}
                          </div>
                        )}
                      </div>
                      <div className="w-full rounded-2xl border border-[#D5E5DC] bg-[#EDF5F0] px-4 py-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5D]">ยอดเงินที่ต้องชำระ (บาท)</p>
                        <p className="mt-0.5 text-2xl font-extrabold text-[#1A3764]">฿{(state?.netTotal ?? 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-sm font-extrabold text-[#1B4332]">{account?.bank_account_name || '-'}</p>
                        <p className="text-xs font-semibold text-[#4A6B5D]">หมายเลขพร้อมเพย์: <span className="font-extrabold text-[#1A3764]">{account?.promptpay_id || '-'}</span></p>
                        {(account?.bank_name || account?.bank_account_no) && (
                          <p className="text-[10px] text-[#4A6B5D]">{[account.bank_name, account.bank_account_no].filter(Boolean).join(' · ')}</p>
                        )}
                      </div>
                    </div>
                    <div className="border-t border-[#D5E5DC] bg-[#F6FAF7] px-4 py-2.5 text-center text-[11px] font-semibold text-[#4A6B5D]">
                      สแกนได้ทุกแอปธนาคาร • ขอบคุณที่อุดหนุนครับ
                    </div>
                  </div>
                </div>
              </>
            ) : confirmed ? (
              <>
                <div className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-[var(--accent)]" /><h2 className="font-bold">ช่องทางชำระเงิน</h2></div>
                <div className="mt-3 grid min-h-0 flex-1 place-content-center rounded-2xl border-2 border-[var(--accent)] bg-white p-4 text-center text-gray-900">
                  <p className="text-sm text-gray-600">{state?.paymentMethod === 'DELIVERY_PLATFORM' ? `ชำระผ่านแพลตฟอร์ม ${state.deliveryPlatform ?? ''}` : 'ชำระด้วยเงินสด'}</p>
                  <strong className="mt-1 text-3xl">฿{(state?.netTotal ?? 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</strong>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-[var(--accent)]" /><h2 className="font-bold">โปรโมชัน & เมนูแนะนำวันนี้</h2></div>
                {state?.promotions.length ? <div className="mt-3 flex flex-wrap gap-2">{state.promotions.map((promo) => <span key={promo} className="dw-cut-tag px-3 py-1 text-xs font-bold">{promo}</span>)}</div> : null}
                {state?.displayError ? <p role="alert" className="mt-3 text-sm text-red-700">{state.displayError}</p> : null}
                <div className="mt-3 grid min-h-0 flex-1 grid-rows-[minmax(0,2fr)_minmax(0,1fr)]">
                  {currentSlide ? (
                    <CustomerDisplaySlide slide={currentSlide} className="h-full min-h-0" sizes="(max-width: 1023px) 100vw, 42vw" />
                  ) : <div className="grid place-items-center rounded-2xl bg-[var(--bg-subtle)] text-sm text-[var(--text-secondary)]">ยังไม่มีสไลด์โปรโมชันสำหรับสาขานี้</div>}
                  <div className="min-h-0 pt-3">
                    {recommendedMenus.length ? (
                      <div className={`${styles.recommendations} h-full`} aria-label="เมนูแนะนำ">
                        <div className={styles.recommendationTrack}>
                          {[0, 1].map((group) => (
                            <div key={group} className={styles.recommendationGroup} aria-hidden={group === 1 ? true : undefined} style={{ '--scroll-duration': `${Math.max(30, scrollingMenus.length * 5)}s` } as CSSProperties}>
                              {scrollingMenus.map((item, index) => (
                                <article key={`${item.menu_id}-${index}`} aria-hidden={index >= recommendedMenus.length ? true : undefined} className={`dw-card flex h-full shrink-0 flex-col overflow-hidden ${index >= recommendedMenus.length ? styles.recommendationRepeat : ''}`}>
                                  {item.image_url ? <div className="relative min-h-0 flex-1"><Image src={item.image_url} alt={item.menu_name} fill unoptimized sizes="176px" className="object-cover" /></div> : <div className="min-h-0 flex-1 bg-[var(--bg-subtle)]" />}
                                  <div className="p-2"><p className="truncate text-xs text-[var(--text-secondary)]">{item.category}</p><div className="flex justify-between gap-2 text-sm"><strong className="truncate">{item.menu_name}</strong><strong>฿{Number(item.pos_price_thb).toLocaleString('th-TH')}</strong></div></div>
                                </article>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : <div className="grid h-full place-items-center text-sm text-[var(--text-secondary)]">ยังไม่มีเมนูแนะนำสำหรับสาขานี้</div>}
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
