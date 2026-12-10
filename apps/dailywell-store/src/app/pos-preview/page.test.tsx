// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { POS_PREVIEW_CHANNEL, POS_PREVIEW_READY, POS_PREVIEW_SNAPSHOT, POS_PREVIEW_STORAGE_KEY, publishPosPreview, type PosPreviewState } from '@/lib/pos-preview';
import { CUSTOMER_SLIDE_FALLBACK_IMAGE } from '@/components/customer-display-slide';
import PosPreviewPage from './page';

afterEach(() => {
  cleanup();
  sessionStorage.removeItem(POS_PREVIEW_STORAGE_KEY);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function previewState(): PosPreviewState {
  const slide = { badge: 'Promotion', price_tag: '฿99', subtitle: 'Today only', image_url: 'https://example.test/slide.jpg' };
  return {
    branchCode: 'BR-02', cartLines: [], subtotal: 0, discount: 0, netTotal: 0,
    customerName: '', paymentMethod: 'CASH', reviewConfirmed: false, paymentAccounts: [],
    promotions: [], recommendedMenus: [],
    displaySettings: {
      branch_scope: 'BR-02', slide_duration_seconds: 3.5, recommended_menu_ids: [],
      slides: [
        { ...slide, slide_code: 'second', slide_order: 2, title: 'Second', is_active: true },
        { ...slide, slide_code: 'hidden', slide_order: 0, title: 'Hidden', is_active: false },
        { ...slide, slide_code: 'first', slide_order: 1, title: 'First', is_active: true },
      ],
    },
  };
}

it('explains how to connect when opened without POS data', () => {
  sessionStorage.removeItem(POS_PREVIEW_STORAGE_KEY);
  render(<PosPreviewPage />);
  expect(screen.getByText('กรุณาเปิดหน้าพรีวิวจากหน้าขาย POS')).toBeTruthy();
});

it('rotates active slides in their configured order and duration', () => {
  vi.useFakeTimers();
  const state = previewState();
  sessionStorage.setItem(POS_PREVIEW_STORAGE_KEY, JSON.stringify(state));
  render(<PosPreviewPage />);
  expect(screen.getByText('First')).toBeTruthy();
  const firstSlide = screen.getByText('First').closest('article')!;
  expect(within(firstSlide).getByText('Promotion')).toBeTruthy();
  expect(within(firstSlide).getByText('฿99')).toBeTruthy();
  expect(within(firstSlide).getByText('Today only')).toBeTruthy();
  const image = firstSlide.querySelector('img')!;
  expect(image.getAttribute('src')).toBe('https://example.test/slide.jpg');
  fireEvent.error(image);
  expect(image.getAttribute('src')).toBe(CUSTOMER_SLIDE_FALLBACK_IMAGE);
  expect(screen.queryByText('Hidden')).toBeNull();
  act(() => vi.advanceTimersByTime(3500));
  expect(screen.getByText('Second')).toBeTruthy();
  act(() => vi.advanceTimersByTime(3500));
  expect(screen.getByText('First')).toBeTruthy();
});

it('requests and persists the latest snapshot from its POS opener', () => {
  vi.stubGlobal('opener', window);
  const send = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
  render(<PosPreviewPage />);
  expect(send).toHaveBeenCalledWith(POS_PREVIEW_READY, window.location.origin);
  const snapshot = { ...previewState(), branchCode: 'BR-03' };
  act(() => window.dispatchEvent(new MessageEvent('message', {
    origin: 'https://other.example', source: window, data: { type: POS_PREVIEW_SNAPSHOT, state: snapshot },
  })));
  expect(sessionStorage.getItem(POS_PREVIEW_STORAGE_KEY)).toBeNull();
  act(() => window.dispatchEvent(new MessageEvent('message', {
    origin: window.location.origin, source: window, data: { type: POS_PREVIEW_SNAPSHOT, state: snapshot },
  })));
  expect(screen.getByText('สาขา BR-03')).toBeTruthy();
  expect(JSON.parse(sessionStorage.getItem(POS_PREVIEW_STORAGE_KEY)!)).toMatchObject({ branchCode: 'BR-03' });
});

it('shows scrolling recommendations without exposing duplicate items to assistive technology', () => {
  const state = {
    ...previewState(),
    recommendedMenus: [
      { menu_id: '1', menu_name: 'Salad', category: 'Food', pos_price_thb: 99 },
      { menu_id: '2', menu_name: 'Tea', category: 'Drinks', pos_price_thb: 45 },
    ],
  };
  sessionStorage.setItem(POS_PREVIEW_STORAGE_KEY, JSON.stringify(state));
  render(<PosPreviewPage />);
  const recommendations = screen.getByLabelText('เมนูแนะนำ');
  const accessibleItems = within(recommendations).getAllByRole('article');
  expect(accessibleItems).toHaveLength(2);
  expect(within(accessibleItems[0]).getByText('Salad')).toBeTruthy();
  expect(within(accessibleItems[1]).getByText('Tea')).toBeTruthy();
  expect(recommendations.querySelectorAll('article').length).toBeGreaterThan(2);
});

it('shows the selected cash payment method when the order is confirmed', () => {
  sessionStorage.setItem(POS_PREVIEW_STORAGE_KEY, JSON.stringify({ ...previewState(), reviewConfirmed: true }));
  render(<PosPreviewPage />);
  expect(screen.getByText('ช่องทางชำระเงิน')).toBeTruthy();
  expect(screen.getByText('ชำระด้วยเงินสด')).toBeTruthy();
  expect(screen.queryByText('First')).toBeNull();
});

it('generates and displays a payment QR for the confirmed amount', async () => {
  const state = {
    ...previewState(),
    netTotal: 125,
    paymentMethod: 'PROMPTPAY_TRANSFER' as const,
    reviewConfirmed: true,
    paymentAccounts: [{ bank_account_name: 'คุณตัวอย่าง', promptpay_id: '0812345678' }],
  };
  sessionStorage.setItem(POS_PREVIEW_STORAGE_KEY, JSON.stringify(state));
  render(<PosPreviewPage />);
  const qr = await screen.findByAltText('QR ชำระเงิน');
  expect(qr.getAttribute('src')).toMatch(/^data:image\/png;base64,/);
  const frame = screen.getByLabelText('กรอบ QR PromptPay');
  expect(frame.textContent).toContain('THAI QR PAYMENT');
  expect(frame.textContent).toContain('PromptPay');
  expect(frame.textContent).toContain('ยอดเงินที่ต้องชำระ (บาท)');
  expect(frame.textContent).toContain('฿125.00');
  expect(frame.textContent).toContain('คุณตัวอย่าง');
  expect(frame.textContent).not.toContain('Daily Well');
});

it('displays a configured QR image URL', () => {
  const state = {
    ...previewState(),
    netTotal: 125,
    paymentMethod: 'PROMPTPAY_TRANSFER' as const,
    reviewConfirmed: true,
    paymentAccounts: [{ qr_payload_or_url: 'https://example.test/payment-qr.png' }],
  };
  sessionStorage.setItem(POS_PREVIEW_STORAGE_KEY, JSON.stringify(state));
  render(<PosPreviewPage />);
  expect(screen.getByAltText('QR ชำระเงิน').getAttribute('src')).toBe('https://example.test/payment-qr.png');
});

it('updates an already-open preview with the selected transfer account', async () => {
  const channels: Array<{
    name: string;
    closed: boolean;
    onmessage: ((event: MessageEvent<PosPreviewState>) => void) | null;
  }> = [];
  class TestChannel {
    closed = false;
    onmessage: ((event: MessageEvent<PosPreviewState>) => void) | null = null;
    constructor(public name: string) { channels.push(this); }
    postMessage(data: PosPreviewState) {
      for (const channel of channels) {
        if (channel !== this && channel.name === this.name) channel.onmessage?.(new MessageEvent('message', { data }));
      }
    }
    close() { this.closed = true; }
  }
  vi.stubGlobal('BroadcastChannel', TestChannel);
  sessionStorage.setItem(POS_PREVIEW_STORAGE_KEY, JSON.stringify(previewState()));
  render(<PosPreviewPage />);
  await screen.findByText('กำลังเลือกเมนู');
  const state = {
    ...previewState(),
    netTotal: 125,
    paymentMethod: 'PROMPTPAY_TRANSFER' as const,
    reviewConfirmed: true,
    paymentAccounts: [{ account_id: 12, bank_name: 'ธนาคาร B', promptpay_id: '0898765432' }],
  };
  act(() => publishPosPreview(state));
  expect(channels.filter((channel) => channel.name === POS_PREVIEW_CHANNEL)).toHaveLength(2);
  expect(channels[1].closed).toBe(false);
  expect(await screen.findByAltText('QR ชำระเงิน')).toBeTruthy();
  expect(screen.getByText('ธนาคาร B')).toBeTruthy();
});
