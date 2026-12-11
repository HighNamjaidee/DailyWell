// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getActualSession, getSession, setSession } from '@/lib/api';
import { POS_PREVIEW_READY, POS_PREVIEW_SNAPSHOT, POS_PREVIEW_STORAGE_KEY } from '@/lib/pos-preview';
import { BT58Printer } from '@/lib/bt58-printer';
import { createReceiptCanvas } from '@/lib/receipt-print';
import PosPage from './page';
import PosPreviewPage from '../pos-preview/page';

vi.mock('next/navigation', () => {
  const router = { replace: vi.fn() };
  return { useRouter: () => router };
});
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getActualSession: vi.fn(), getSession: vi.fn(), setSession: vi.fn(), downloadApi: vi.fn() }));
vi.mock('@/lib/bt58-printer', () => ({
  BT58Printer: {
    hasSavedConnection: vi.fn(() => false),
    getSavedPrinterName: vi.fn(() => null),
    getSavedPrinterDetails: vi.fn(() => null),
    reconnectSaved: vi.fn(async () => null),
    invalidateConnection: vi.fn(),
    connect: vi.fn(async () => ({ writeValue: vi.fn() })),
    printText: vi.fn(),
    printCanvas: vi.fn(),
    stopPrint: vi.fn(),
    isPrintCancelled: vi.fn(() => false),
    forgetSavedConnection: vi.fn(),
  },
}));
vi.mock('@/lib/receipt-print', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/receipt-print')>();
  return { ...actual, createReceiptCanvas: vi.fn(async () => document.createElement('canvas')) };
});

const session = { accessToken: 'token', user: { userCode: 'USER', shopCode: 'SHOP', branchCode: 'BR-02', role: 'CASHIER', fullName: 'Cashier', email: 'cashier@example.test' } };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('POS', () => {
  beforeEach(() => {
    sessionStorage.removeItem('dailywell-pos-locked');
    localStorage.clear();
    vi.mocked(getActualSession).mockReturnValue(session);
    vi.mocked(getSession).mockReturnValue(session);
    vi.mocked(BT58Printer.hasSavedConnection).mockReturnValue(false);
    vi.mocked(BT58Printer.reconnectSaved).mockResolvedValue(null);
    vi.mocked(BT58Printer.printCanvas).mockResolvedValue(undefined);
    vi.mocked(createReceiptCanvas).mockResolvedValue(document.createElement('canvas'));
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/menu-items') return [{ menu_id: 'M1', menu_name: 'ทดสอบ', pos_price_thb: 100, category: 'Food' }];
      if (path.startsWith('/promo-packages/customer-slides')) return { branch_scope: 'BR-02', slide_duration_seconds: 4.5, recommended_menu_ids: [], slides: [] };
      if (path === '/promo-packages') return [];
      if (path === '/branches') return [{ branch_code: 'BR-02', branch_name: 'A' }, { branch_code: 'BR-03', branch_name: 'B' }];
      if (path.includes('/payment-accounts')) return [];
      if (path === '/auth/switch-branch') throw new Error('denied');
      return { discount: 0 };
    });
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  it('uses the session branch and does not provide branch switching on POS', async () => {
    render(<PosPage />);
    expect(await screen.findByText('สาขา BR-02')).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'สาขา' })).toBeNull();
    expect(apiRequest).not.toHaveBeenCalledWith('/auth/switch-branch', expect.anything());
    expect(setSession).not.toHaveBeenCalled();
  });

  it('shows a hover label for icon-only header actions', async () => {
    render(<PosPage />);
    const previewButton = await screen.findByRole('button', { name: 'หน้าพรีวิวลูกค้า' });
    const tooltip = Array.from(previewButton.querySelectorAll('span')).find((span) => span.textContent === 'หน้าพรีวิวลูกค้า');
    expect(tooltip?.className).toContain('group-hover:block');
    expect(tooltip?.className).toContain('group-focus-visible:block');
  });

  it('shows distinct delivery platform names in the selector', async () => {
    render(<PosPage />);
    const selector = await screen.findByRole('combobox', { name: 'เลือกช่องทางเดลิเวอรี่' }) as HTMLSelectElement;
    expect(Array.from(selector.options).map((option) => option.textContent)).toEqual([
      'ร้านจัดส่งเอง', 'LINE MAN', 'GrabFood', 'Robinhood', 'ShopeeFood',
    ]);
  });

  it('uses the compact prototype dimensions for tag filters', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => path === '/menu-items' ? Promise.resolve([
      { menu_id: 'M1', menu_name: 'ทดสอบ', pos_price_thb: 100, category: 'Food', tags: [{ tag_id: 1, tag_name: '#ขายดี' }] },
    ]) as never : original(path, options));
    render(<PosPage />);
    const tag = await screen.findByRole('button', { name: '#ขายดี' });
    expect(tag.className).toContain('py-0.5');
    expect(tag.style.fontSize).toBe('75%');
    const menuCard = within(await screen.findByRole('button', { name: /ทดสอบ/ }));
    expect(menuCard.getByText('ทดสอบ').className).toContain('text-sm');
    expect(menuCard.getByText('฿100').className).toContain('text-sm');
    fireEvent.click(screen.getByRole('button', { name: 'แสดงการ์ดแบบปกติ' }));
    expect(menuCard.getByText('ทดสอบ').className).toContain('text-base');
    expect(menuCard.getByText('฿100').className).toContain('text-base');
    const priceSummary = screen.getByText('ยอดรวมย่อย (Subtotal)').parentElement?.parentElement;
    expect(priceSummary?.className).toContain('text-sm');
    expect(priceSummary?.querySelector('strong.text-3xl')).toBeTruthy();
  });

  it('requires an active account before reviewing a transfer payment', async () => {
    render(<PosPage />);
    fireEvent.click(await screen.findByRole('button', { name: /ทดสอบ/ }));
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    fireEvent.click(screen.getByRole('button', { name: /โอน \/ QR/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('ยังไม่มีบัญชีรับโอนที่เปิดใช้งาน');
    expect((screen.getByRole('button', { name: 'แสดง QR code' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('confirms cash payment in one click and updates the customer preview', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/order-reviews') return Promise.resolve({ review_id: 9, subtotal: 100, pkg_promo_thb: 0, net_total_thb: 100 }) as never;
      if (path === '/order-reviews/9/confirm') return Promise.resolve({ order_id: 9, order_code: 'POS-9', net_total_thb: 100 }) as never;
      return original(path, options);
    });
    render(<><PosPage /><PosPreviewPage /></>);
    fireEvent.click(await screen.findByRole('button', { name: /ทดสอบ/ }));
    const cart = within(screen.getByRole('complementary'));
    expect(cart.getByText('ทดสอบ').className).toContain('text-base');
    expect(cart.getAllByText('฿100')[0].className).toContain('text-base');
    expect(screen.getByTitle('คลิกเพื่อเปลี่ยนประเภทออเดอร์').style.fontSize).toBe('75%');
    fireEvent.click(screen.getByRole('button', { name: 'แสดงการ์ดแบบปกติ' }));
    expect(cart.getByText('ทดสอบ').className).toContain('text-base');
    expect(cart.getAllByText('฿100')[0].className).toContain('text-base');
    fireEvent.click(screen.getByRole('button', { name: 'กลับบ้าน' }));
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    const confirmButton = await screen.findByRole('button', { name: 'ยืนยันการชำระเงิน' }) as HTMLButtonElement;
    await waitFor(() => expect(confirmButton.disabled).toBe(false));
    fireEvent.click(confirmButton);
    await screen.findByText('ยืนยันบิล POS-9 จำนวน ฿100');
    expect(await screen.findByText('กำลังเลือกเมนู')).toBeTruthy();
    expect(screen.queryByText('ชำระด้วยเงินสด')).toBeNull();
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem(POS_PREVIEW_STORAGE_KEY) ?? '{}')).toMatchObject({
      cartLines: [],
      netTotal: 0,
      orderType: 'DINE_IN',
      paymentMethod: 'CASH',
      reviewConfirmed: false,
    }));
    expect(screen.getByRole('button', { name: 'ทานที่ร้าน' }).getAttribute('aria-pressed')).toBe('true');
    expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path === '/order-reviews/9/confirm')).toBe(true);
  });

  it('prints the configured receipt after cash confirmation without blocking the order', async () => {
    localStorage.setItem('dailywell-bill-settings:SHOP:BR-02', JSON.stringify({
      autoPrintAfterPayment: true,
      showFooterQr: false,
    }));
    const characteristic = { writeValue: vi.fn(async () => undefined) };
    vi.mocked(BT58Printer.hasSavedConnection).mockReturnValue(true);
    vi.mocked(BT58Printer.reconnectSaved).mockResolvedValue(characteristic);
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/order-reviews') return Promise.resolve({
        review_id: 11, subtotal: 100, discount: 10, pkg_promo_thb: 0, net_total_thb: 90,
      }) as never;
      if (path === '/order-reviews/11/confirm') return Promise.resolve({
        order_id: 11, order_code: 'POS-11', net_total_thb: 90,
      }) as never;
      return original(path, options);
    });
    render(<PosPage />);
    fireEvent.click((await screen.findByText('M1')).closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    fireEvent.click(await screen.findByRole('button', { name: 'ยืนยันการชำระเงิน' }));

    expect(await screen.findByText(/ยืนยันบิล POS-11 จำนวน ฿90 · พิมพ์ใบเสร็จแล้ว/)).toBeTruthy();
    expect(createReceiptCanvas).toHaveBeenCalledWith(expect.objectContaining({
      autoPrintAfterPayment: true,
      showFooterQr: false,
    }), expect.objectContaining({
      receiptCode: 'POS-11',
      subtotal: 100,
      discount: 10,
      netTotal: 90,
      items: [{ sku: undefined, name: 'ทดสอบ', qty: 1, unitPrice: 100, note: undefined }],
    }));
    expect(BT58Printer.printCanvas).toHaveBeenCalledWith(
      characteristic,
      expect.any(HTMLCanvasElement),
      expect.any(AbortSignal),
    );
    expect(await screen.findByText('ยังไม่มีรายการในตะกร้า')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'ปิดการแจ้งเตือน' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('allows printing a confirmed receipt manually and starting another sale when auto-print is off', async () => {
    const characteristic = { writeValue: vi.fn(async () => undefined) };
    vi.mocked(BT58Printer.hasSavedConnection).mockReturnValue(true);
    vi.mocked(BT58Printer.reconnectSaved).mockResolvedValue(characteristic);
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/order-reviews') return Promise.resolve({
        review_id: 14, subtotal: 100, discount: 0, pkg_promo_thb: 0, net_total_thb: 100,
      }) as never;
      if (path === '/order-reviews/14/confirm') return Promise.resolve({
        order_id: 14, order_code: 'POS-14', net_total_thb: 100,
      }) as never;
      return original(path, options);
    });
    render(<PosPage />);
    fireEvent.click((await screen.findByText('M1')).closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    fireEvent.click(await screen.findByRole('button', { name: 'ยืนยันการชำระเงิน' }));

    expect(await screen.findByRole('button', { name: 'พิมพ์ใบเสร็จ' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'เริ่มขายอีกครั้ง' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'พิมพ์ใบเสร็จ' }));
    await waitFor(() => expect(BT58Printer.printCanvas).toHaveBeenCalledWith(
      characteristic,
      expect.any(HTMLCanvasElement),
      expect.any(AbortSignal),
    ));
    fireEvent.click(screen.getByRole('button', { name: 'เริ่มขายอีกครั้ง' }));
    expect(screen.queryByRole('button', { name: 'พิมพ์ใบเสร็จ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'เริ่มขายอีกครั้ง' })).toBeNull();
  });

  it('keeps the confirmed order and warns when the receipt printer is unavailable', async () => {
    localStorage.setItem('dailywell-bill-settings:SHOP:BR-02', JSON.stringify({
      autoPrintAfterPayment: true,
      showFooterQr: false,
    }));
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/order-reviews') return Promise.resolve({
        review_id: 13, subtotal: 100, discount: 0, pkg_promo_thb: 0, net_total_thb: 100,
      }) as never;
      if (path === '/order-reviews/13/confirm') return Promise.resolve({
        order_id: 13, order_code: 'POS-13', net_total_thb: 100,
      }) as never;
      return original(path, options);
    });
    render(<PosPage />);
    fireEvent.click((await screen.findByText('M1')).closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    fireEvent.click(await screen.findByRole('button', { name: 'ยืนยันการชำระเงิน' }));

    expect(await screen.findByText(/ยืนยันบิล POS-13 จำนวน ฿100 · พิมพ์ใบเสร็จไม่สำเร็จ: กรุณาเชื่อมต่อเครื่องพิมพ์ Bluetooth/)).toBeTruthy();
    expect(await screen.findByText('ยังไม่มีรายการในตะกร้า')).toBeTruthy();
    expect(BT58Printer.printCanvas).not.toHaveBeenCalled();
  });

  it('clears a stale Bluetooth connection and explains how to retry receipt printing', async () => {
    const characteristic = { writeValue: vi.fn(async () => undefined) };
    vi.mocked(BT58Printer.hasSavedConnection).mockReturnValue(true);
    vi.mocked(BT58Printer.reconnectSaved).mockResolvedValue(characteristic);
    vi.mocked(BT58Printer.printCanvas).mockRejectedValue(Object.assign(
      new Error('Bluetooth Device is no longer in range.'),
      { name: 'NetworkError' },
    ));
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/order-reviews') return Promise.resolve({
        review_id: 15, subtotal: 100, discount: 0, pkg_promo_thb: 0, net_total_thb: 100,
      }) as never;
      if (path === '/order-reviews/15/confirm') return Promise.resolve({
        order_id: 15, order_code: 'POS-15', net_total_thb: 100,
      }) as never;
      return original(path, options);
    });
    render(<PosPage />);
    fireEvent.click((await screen.findByText('M1')).closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    fireEvent.click(await screen.findByRole('button', { name: 'ยืนยันการชำระเงิน' }));
    fireEvent.click(await screen.findByRole('button', { name: 'พิมพ์ใบเสร็จ' }));

    expect(await screen.findByText(/เครื่องพิมพ์ Bluetooth หลุดการเชื่อมต่อหรืออยู่นอกระยะ กรุณาเชื่อมต่อใหม่แล้วลองอีกครั้ง/)).toBeTruthy();
    expect(BT58Printer.invalidateConnection).toHaveBeenCalledWith(characteristic);
  });

  it('waits for successful slip verification before auto-printing a transfer receipt', async () => {
    localStorage.setItem('dailywell-bill-settings:SHOP:BR-02', JSON.stringify({
      autoPrintAfterPayment: true,
      showFooterQr: false,
    }));
    const characteristic = { writeValue: vi.fn(async () => undefined) };
    vi.mocked(BT58Printer.hasSavedConnection).mockReturnValue(true);
    vi.mocked(BT58Printer.reconnectSaved).mockResolvedValue(characteristic);
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/system/slip-verification/status') return Promise.resolve({ enabled: true }) as never;
      if (path.includes('/payment-accounts')) return Promise.resolve([
        { account_id: 11, bank_name: 'ธนาคาร A', promptpay_id: '0812345678', is_primary_account: true, status: 'ACTIVE' },
      ]) as never;
      if (path === '/order-reviews') return Promise.resolve({
        review_id: 12, subtotal: 100, discount: 10, pkg_promo_thb: 0, net_total_thb: 90,
      }) as never;
      if (path === '/order-reviews/12/confirm') return Promise.resolve({
        order_id: 12, order_code: 'POS-12', net_total_thb: 90,
      }) as never;
      if (path === '/pos/verify-slip') return Promise.resolve({ success: true, trans_ref: 'TR-12' }) as never;
      return original(path, options);
    });
    render(<PosPage />);
    fireEvent.click((await screen.findByText('M1')).closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    fireEvent.click(screen.getByRole('button', { name: /โอน \/ QR/ }));
    fireEvent.click(await screen.findByRole('radio', { name: /ธนาคาร A/ }));
    const showQrButton = await screen.findByRole('button', { name: 'แสดง QR code' }) as HTMLButtonElement;
    await waitFor(() => expect(showQrButton.disabled).toBe(false));
    fireEvent.click(showQrButton);
    fireEvent.click(await screen.findByRole('button', { name: 'ยืนยันการชำระเงิน' }));
    expect(await screen.findByText('ยืนยันบิล POS-12 จำนวน ฿90')).toBeTruthy();
    expect(BT58Printer.printCanvas).not.toHaveBeenCalled();

    const slipInput = screen.getByLabelText('สแกนสลิป');
    fireEvent.change(slipInput, { target: { value: 'valid-slip-qr' } });
    fireEvent.keyDown(slipInput, { key: 'Enter' });

    expect(await screen.findByText(/ชำระเงินสำเร็จ · ตรวจสอบสลิปครบถ้วน · พิมพ์ใบเสร็จแล้ว/)).toBeTruthy();
    expect(BT58Printer.printCanvas).toHaveBeenCalledWith(
      characteristic,
      expect.any(HTMLCanvasElement),
      expect.any(AbortSignal),
    );
  });

  it('accepts fixed-amount and percentage manual discounts instead of automatic discounts', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/promo-packages/evaluate') return Promise.resolve({ discount: 25 }) as never;
      if (path === '/order-reviews') return Promise.resolve({
        review_id: 10, subtotal: 100, discount: 10, manual_discount_thb: 10, pkg_promo_thb: 0, net_total_thb: 90,
      }) as never;
      if (path === '/order-reviews/10/confirm') return Promise.resolve({
        order_id: 10, order_code: 'POS-10', net_total_thb: 90,
      }) as never;
      return original(path, options);
    });
    render(<PosPage />);
    fireEvent.click(await screen.findByRole('button', { name: /ทดสอบ/ }));
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));

    const discountInput = screen.getByRole('spinbutton', { name: 'จำนวนส่วนลด' }) as HTMLInputElement;
    fireEvent.change(discountInput, { target: { value: '15' } });
    expect(screen.getByText('฿85')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '%' }));
    fireEvent.change(discountInput, { target: { value: '10' } });
    expect(screen.getByText('฿90')).toBeTruthy();
    expect(screen.getByText('ใช้ส่วนลดนี้แทนโปรโมชันและส่วนลดสมาชิก')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันการชำระเงิน' }));
    await screen.findByText('ยืนยันบิล POS-10 จำนวน ฿90');
    const reviewCall = vi.mocked(apiRequest).mock.calls.find(([path]) => path === '/order-reviews')!;
    expect(JSON.parse(String(reviewCall[1]?.body))).toMatchObject({
      manual_discount_thb: 10,
      redeem_points: false,
    });
  });

  it('filters menu cards by search text and category', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => path === '/menu-items' ? Promise.resolve([
      { menu_id: 'M1', menu_name: 'ทดสอบ', pos_price_thb: 100, category: 'Food' },
      { menu_id: 'M2', menu_name: 'ชาเย็น', pos_price_thb: 60, category: 'Drink' },
    ]) as never : original(path, options));
    render(<PosPage />);

    expect(await screen.findByRole('button', { name: /ทดสอบ/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /ชาเย็น/ })).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: 'ค้นหาเมนู' }), { target: { value: 'M2' } });
    expect(screen.getByRole('button', { name: /ชาเย็น/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /ทดสอบ/ })).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'ค้นหาเมนู' }), { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'เลือกหมวดหมู่เมนู' }), { target: { value: 'Food' } });
    expect(screen.getByRole('button', { name: /ทดสอบ/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /ชาเย็น/ })).toBeNull();
  });

  it('sends branch display settings to the preview and refreshes them on focus', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    let recommended = false;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/promo-packages') return Promise.resolve([
        { promo_name: 'โปรโมชันที่เปิดแสดง', branch_scope: 'ALL', is_active: true, show_on_customer_display: true },
        { promo_name: 'โปรโมชันสาขาอื่น', branch_scope: 'BR-03', is_active: true, show_on_customer_display: true },
        { promo_name: 'โปรโมชันปิดแสดง', branch_scope: 'BR-02', is_active: true, show_on_customer_display: false },
        { promo_name: 'โปรโมชันหมดอายุ', branch_scope: 'BR-02', is_active: true, show_on_customer_display: true, end_date: '2000-01-01' },
      ]) as never;
      if (path.startsWith('/promo-packages/customer-slides')) return Promise.resolve({
        branch_scope: 'BR-02',
        slide_duration_seconds: 4.5,
        recommended_menu_ids: recommended ? ['M1'] : [],
        slides: [{ slide_code: 'S1', slide_order: 0, badge: 'พิเศษ', price_tag: '฿100', title: 'โปรโมชันสาขา', subtitle: 'วันนี้', image_url: '', is_active: true }],
      }) as never;
      return original(path, options);
    });
    render(<><PosPage /><PosPreviewPage /></>);
    expect(await screen.findByText('โปรโมชันสาขา')).toBeTruthy();
    expect(screen.getByText('โปรโมชันที่เปิดแสดง')).toBeTruthy();
    expect(screen.queryByText('โปรโมชันสาขาอื่น')).toBeNull();
    expect(screen.queryByText('โปรโมชันปิดแสดง')).toBeNull();
    expect(screen.queryByText('โปรโมชันหมดอายุ')).toBeNull();
    expect(screen.getByText('ยังไม่มีเมนูแนะนำสำหรับสาขานี้')).toBeTruthy();
    recommended = true;
    fireEvent.focus(window);
    await waitFor(() => expect(screen.queryByText('ยังไม่มีเมนูแนะนำสำหรับสาขานี้')).toBeNull());
    expect(apiRequest).toHaveBeenCalledWith('/promo-packages/customer-slides?branch_scope=BR-02&effective=true');
    expect(within(screen.getByLabelText('เมนูแนะนำ')).getAllByRole('article')[0].textContent).toContain('ทดสอบ');
  });

  it('reports a failure to load customer display settings in the preview', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) =>
      path.startsWith('/promo-packages/customer-slides') ? Promise.reject(new Error('offline')) : original(path, options));
    render(<><PosPage /><PosPreviewPage /></>);
    expect((await screen.findByRole('alert')).textContent).toContain('โหลดข้อมูลหน้าจอลูกค้าไม่สำเร็จ: offline');
  });

  it('reloads display settings when that branch is updated in another window', async () => {
    const channels: Array<{ name: string; onmessage: ((event: MessageEvent<string>) => void) | null }> = [];
    class TestChannel {
      onmessage: ((event: MessageEvent<string>) => void) | null = null;
      constructor(public name: string) { channels.push(this); }
      postMessage() {}
      close() {}
    }
    vi.stubGlobal('BroadcastChannel', TestChannel);
    render(<PosPage />);
    await screen.findByText('สาขา BR-02');
    await waitFor(() => expect(channels.some((channel) => channel.name === 'dailywell-customer-display-settings')).toBe(true));
    const channel = channels.find((item) => item.name === 'dailywell-customer-display-settings')!;
    const calls = () => vi.mocked(apiRequest).mock.calls.filter(([path]) => path.startsWith('/promo-packages/customer-slides')).length;
    await waitFor(() => expect(calls()).toBe(1));
    act(() => channel.onmessage?.(new MessageEvent('message', { data: 'BR-03' })));
    expect(calls()).toBe(1);
    act(() => channel.onmessage?.(new MessageEvent('message', { data: 'BR-02' })));
    await waitFor(() => expect(calls()).toBe(2));
  });

  it('sends the latest snapshot when the preview finishes loading', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(window);
    const send = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
    render(<PosPage />);
    await screen.findByText('สาขา BR-02');
    fireEvent.click(screen.getByRole('button', { name: /หน้าพรีวิวลูกค้า/ }));
    fireEvent.click(await screen.findByRole('button', { name: /ทดสอบ/ }));
    send.mockClear();
    act(() => window.dispatchEvent(new MessageEvent('message', { data: POS_PREVIEW_READY, origin: 'https://other.example', source: window })));
    expect(send).not.toHaveBeenCalled();
    act(() => window.dispatchEvent(new MessageEvent('message', { data: POS_PREVIEW_READY, origin: window.location.origin, source: window })));
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      type: POS_PREVIEW_SNAPSHOT,
      state: expect.objectContaining({ branchCode: 'BR-02', cartLines: [expect.objectContaining({ menu_id: 'M1', qty: 1 })] }),
    }), window.location.origin);
    open.mockRestore();
    send.mockRestore();
  });

  it('hydrates without a branch selector on POS', async () => {
    const markup = renderToString(<PosPage />);
    const container = document.createElement('div');
    container.innerHTML = markup;
    const recoverableErrors: unknown[] = [];
    let root: Root;

    await act(async () => {
      root = hydrateRoot(container, <PosPage />, {
        onRecoverableError: (error) => recoverableErrors.push(error),
      });
    });

    expect(recoverableErrors).toEqual([]);
    await act(async () => root.unmount());
  });

  it('alerts and returns to the dashboard when no branch has been selected', async () => {
    const ownerSession = {
      ...session,
      user: { ...session.user, branchCode: 'ALL', role: 'OWNER' },
    };
    vi.mocked(getActualSession).mockReturnValue(ownerSession);
    vi.mocked(getSession).mockReturnValue(ownerSession);
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});

    render(<PosPage />);
    await waitFor(() => expect(alert).toHaveBeenCalledWith('กรุณาเลือกสาขาจากหน้าภาพรวมก่อนเข้าใช้งาน POS'));
    expect(apiRequest).not.toHaveBeenCalled();
    expect(setSession).not.toHaveBeenCalled();
  });

  it('locks the POS screen and preserves the cart after a valid operator PIN', async () => {
    const operatorSession = {
      ...session,
      accessToken: 'operator-token',
      refreshToken: 'operator-refresh',
      user: { ...session.user, fullName: 'Second Cashier' },
    };
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/menu-items') return [{ menu_id: 'M1', menu_name: 'ทดสอบ', pos_price_thb: 100, category: 'Food' }];
      if (path.startsWith('/promo-packages/customer-slides')) return { branch_scope: 'BR-02', slide_duration_seconds: 4.5, recommended_menu_ids: [], slides: [] };
      if (path === '/promo-packages') return [];
      if (path === '/branches') return [{ branch_code: 'BR-02', branch_name: 'A' }];
      if (path.includes('/payment-accounts')) return [];
      if (path === '/auth/pos-operators') return [
        { user_code: 'USER', full_name: 'Cashier', role_code: 'CASHIER' },
        { user_code: 'USER-2', full_name: 'Second Cashier', role_code: 'CASHIER' },
      ];
      if (path === '/pos/shifts/current') return { status: 'OPEN', opened_at: '2026-12-07T01:00:00Z' };
      if (path === '/auth/pos-unlock') return operatorSession;
      return { discount: 0 };
    });
    render(<PosPage />);
    fireEvent.click(await screen.findByRole('button', { name: /ทดสอบ/ }));
    fireEvent.click(screen.getByRole('button', { name: 'ล็อกหน้าจอและสลับผู้ปฏิบัติงาน' }));

    expect(await screen.findByText('กะเปิดอยู่')).toBeTruthy();
    expect(sessionStorage.getItem('dailywell-pos-locked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Second Cashier/ }));
    for (const digit of ['1', '2', '3', '4', '5', '6']) fireEvent.click(screen.getByRole('button', { name: digit }));
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันและสลับผู้ปฏิบัติงาน' }));

    await screen.findByText('หน้าร้าน POS');
    expect(setSession).toHaveBeenCalledWith(operatorSession);
    expect(sessionStorage.getItem('dailywell-pos-locked')).toBeNull();
    expect(within(screen.getByRole('complementary')).getByText('ทดสอบ')).toBeTruthy();
    const unlockCall = vi.mocked(apiRequest).mock.calls.find(([path]) => path === '/auth/pos-unlock');
    expect(JSON.parse(String(unlockCall?.[1]?.body))).toEqual({ userCode: 'USER-2', pin: '123456' });
  });

  it('renders external menu images without requiring an optimizer host allowlist', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => path === '/menu-items' ? Promise.resolve([
      { menu_id: 'M1', menu_name: 'CDN', pos_price_thb: 100, category: 'Food', image_url: 'https://cdn.dailywell.app/menus/mnu-001-salad-box.webp' },
      { menu_id: 'M2', menu_name: 'Other', pos_price_thb: 100, category: 'Food', image_url: 'https://images.example.test/item.webp' },
    ]) as never : original(path, options));
    render(<PosPage />);
    const image = await screen.findByRole('img', { name: 'CDN' });
    expect(image.getAttribute('src')).toBe('https://cdn.dailywell.app/menus/mnu-001-salad-box.webp');
    expect(screen.getByRole('img', { name: 'Other' }).getAttribute('src')).toBe('https://images.example.test/item.webp');
    fireEvent.error(image);
    expect((image as HTMLImageElement).style.visibility).toBe('hidden');
  });

  it('does not use a promotion response for an older cart', async () => {
    const first = deferred<{ discount: number }>();
    const second = deferred<{ discount: number }>();
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    let evaluations = 0;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/promo-packages/evaluate') return (++evaluations === 1 ? first.promise : second.promise) as never;
      return original(path, options);
    });
    render(<PosPage />);
    fireEvent.click(await screen.findByRole('button', { name: /ทดสอบ/ }));
    await waitFor(() => expect(evaluations).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    expect((screen.getByRole('button', { name: 'ยืนยันการชำระเงิน' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '← แก้ไขออเดอร์' }));
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มจำนวน' }));
    await waitFor(() => expect(evaluations).toBe(2));
    await act(async () => second.resolve({ discount: 15 }));
    await screen.findByText('฿185');
    await act(async () => first.resolve({ discount: 80 }));
    expect(screen.getByText('฿185')).toBeTruthy();
    expect(screen.queryByText('฿80')).toBeNull();
  });

  it('allows retrying a failed promotion without changing the cart', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    let evaluations = 0;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/promo-packages/evaluate') {
        return (++evaluations === 1 ? Promise.reject(new Error('offline')) : Promise.resolve({ discount: 10 })) as never;
      }
      return original(path, options);
    });
    render(<PosPage />);
    fireEvent.click(await screen.findByRole('button', { name: /ทดสอบ/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'ลองอีกครั้ง' }));
    await screen.findByText('฿90');
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    expect((screen.getByRole('button', { name: 'ยืนยันการชำระเงิน' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('creates a review before confirming the same review', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/order-reviews') return Promise.resolve({ review_id: 7, subtotal: 100, pkg_promo_thb: 10, net_total_thb: 90 }) as never;
      if (path === '/order-reviews/7/confirm') return Promise.resolve({ order_id: 7, order_code: 'POS-7', net_total_thb: 90 }) as never;
      if (path === '/promo-packages/evaluate') return Promise.resolve({ discount: 10 }) as never;
      if (path.includes('/payment-accounts')) return Promise.resolve([
        { account_id: 11, bank_name: 'ธนาคาร A', bank_account_no: '1111111111', bank_account_name: 'บัญชี A', promptpay_id: '0812345678', is_primary_account: true, status: 'ACTIVE' },
        { account_id: 12, bank_name: 'ธนาคาร B', bank_account_no: '2222222222', bank_account_name: 'บัญชี B', promptpay_id: '0898765432', is_primary_account: false, status: 'ACTIVE' },
      ]) as never;
      if (path === '/system/slip-verification/status') return Promise.resolve({ enabled: true }) as never;
      return original(path, options);
    });
    render(<><PosPage /><PosPreviewPage /></>);
    fireEvent.click(await screen.findByRole('button', { name: /ทดสอบ/ }));
    await screen.findByText('฿90');
    const increaseQuantityButton = screen.getByRole('button', { name: 'เพิ่มจำนวน' });
    const noteButton = screen.getByRole('button', { name: 'เพิ่มหมายเหตุ ทดสอบ' });
    const cartPrice = within(screen.getByRole('complementary')).getAllByText('฿100')[0];
    expect(increaseQuantityButton.parentElement?.parentElement).toBe(cartPrice.parentElement?.parentElement);
    expect(Boolean(increaseQuantityButton.compareDocumentPosition(noteButton) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'กลับบ้าน' }));
    expect(screen.queryByLabelText('หมายเหตุ ทดสอบ')).toBeNull();
    const addNoteButton = screen.getByRole('button', { name: 'เพิ่มหมายเหตุ ทดสอบ' });
    expect(addNoteButton.style.fontSize).toBe('var(--text-xs)');
    fireEvent.click(addNoteButton);
    expect(screen.getByLabelText('หมายเหตุ ทดสอบ').parentElement?.className).toContain('text-xs');
    fireEvent.change(screen.getByLabelText('หมายเหตุ ทดสอบ'), { target: { value: 'No onion' } });
    fireEvent.click(screen.getByRole('button', { name: '2. ข้อมูล & ชำระเงิน' }));
    fireEvent.change(screen.getByLabelText('ชื่อลูกค้า'), { target: { value: 'Customer' } });
    fireEvent.click(screen.getByRole('button', { name: /โอน \/ QR/ }));
    fireEvent.click(await screen.findByRole('radio', { name: /ธนาคาร B/ }));
    fireEvent.click(screen.getByRole('button', { name: 'แสดง QR code' }));
    expect((await screen.findByAltText('QR ชำระเงิน')).getAttribute('src')).toMatch(/^data:image\/png;base64,/);
    await screen.findByRole('button', { name: 'ยืนยันการชำระเงิน' });
    const reviewCall = vi.mocked(apiRequest).mock.calls.find(([path]) => path === '/order-reviews')!;
    expect(JSON.parse(String(reviewCall[1]?.body))).toMatchObject({ customer_name: 'Customer', payment_method: 'PROMPTPAY_TRANSFER', items: [{ menu_id: 'M1', qty: 1, customer_note: 'No onion' }] });
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันการชำระเงิน' }));
    await screen.findByText('ยืนยันบิล POS-7 จำนวน ฿90');
    expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path === '/order-reviews/7/confirm')).toBe(true);
    expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path === '/pos/orders')).toBe(false);
    expect(await screen.findByText('กำลังเลือกเมนู')).toBeTruthy();
    expect(screen.queryByAltText('QR ชำระเงิน')).toBeNull();
    expect(screen.queryByText('ช่องทางชำระเงิน')).toBeNull();
    expect(JSON.parse(sessionStorage.getItem(POS_PREVIEW_STORAGE_KEY) ?? '{}')).toMatchObject({
      cartLines: [],
      reviewConfirmed: false,
      netTotal: 0,
      orderType: 'DINE_IN',
      paymentMethod: 'CASH',
    });
    expect(within(screen.getByRole('complementary')).getByText('ยังไม่มีรายการในตะกร้า')).toBeTruthy();
    expect(within(screen.getByRole('complementary')).queryByText('No onion')).toBeNull();
    expect(screen.queryByLabelText('ชื่อลูกค้า')).toBeNull();
    expect((screen.getByLabelText('สแกนสลิป') as HTMLInputElement).disabled).toBe(false);

    const slipInput = screen.getByLabelText('สแกนสลิป');
    fireEvent.change(slipInput, { target: { value: 'valid-slip-qr' } });
    fireEvent.keyDown(slipInput, { key: 'Enter' });
    expect(await screen.findByText('ชำระเงินสำเร็จ · ตรวจสอบสลิปครบถ้วน')).toBeTruthy();
    expect(await screen.findByText('กำลังเลือกเมนู')).toBeTruthy();
    expect(screen.queryByAltText('QR ชำระเงิน')).toBeNull();
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem(POS_PREVIEW_STORAGE_KEY) ?? '{}')).toMatchObject({
      cartLines: [],
      netTotal: 0,
      orderType: 'DINE_IN',
      paymentMethod: 'CASH',
      reviewConfirmed: false,
    }));
    expect(screen.getByRole('button', { name: 'ทานที่ร้าน' }).getAttribute('aria-pressed')).toBe('true');
  });
});