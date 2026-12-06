// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession, setSession } from '@/lib/api';
import PosPage from './page';

vi.mock('next/navigation', () => {
  const router = { replace: vi.fn() };
  return { useRouter: () => router };
});
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getSession: vi.fn(), setSession: vi.fn(), downloadApi: vi.fn() }));

const session = { accessToken: 'token', user: { userCode: 'USER', shopCode: 'SHOP', branchCode: 'BR-02', role: 'CASHIER', fullName: 'Cashier', email: 'cashier@example.test' } };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

describe('POS', () => {
  beforeEach(() => {
    vi.mocked(getSession).mockReturnValue(session);
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/menu-items') return [{ menu_code: 'M1', menu_name: 'ทดสอบ', pos_price_thb: 100, category: 'Food' }];
      if (path === '/branches') return [{ branch_code: 'BR-02', branch_name: 'A' }, { branch_code: 'BR-03', branch_name: 'B' }];
      if (path.includes('/payment-accounts')) return [];
      if (path === '/auth/switch-branch') throw new Error('denied');
      return { discount: 0 };
    });
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it('keeps the previous branch when switching is rejected', async () => {
    render(<PosPage />);
    const branch = await screen.findByRole('combobox', { name: 'สาขา' });
    await screen.findByRole('option', { name: 'BR-03' });
    fireEvent.change(branch, { target: { value: 'BR-03' } });
    await screen.findByText('denied');
    expect((branch as HTMLSelectElement).value).toBe('BR-02');
    expect(setSession).not.toHaveBeenCalled();
  });

  it('renders external menu images without requiring an optimizer host allowlist', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => path === '/menu-items' ? Promise.resolve([
      { menu_code: 'M1', menu_name: 'CDN', pos_price_thb: 100, category: 'Food', image_url: 'https://cdn.dailywell.app/menus/mnu-001-salad-box.webp' },
      { menu_code: 'M2', menu_name: 'Other', pos_price_thb: 100, category: 'Food', image_url: 'https://images.example.test/item.webp' },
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
    expect((screen.getByRole('button', { name: 'ตรวจสอบรายการ' }) as HTMLButtonElement).disabled).toBe(true);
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
    expect((screen.getByRole('button', { name: 'ตรวจสอบรายการ' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('creates a review before confirming the same review', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/order-reviews') return Promise.resolve({ review_id: 7, review_code: 'REV-7', subtotal: 100, pkg_promo_thb: 10, net_total_thb: 90 }) as never;
      if (path === '/order-reviews/7/confirm') return Promise.resolve({ order_code: 'POS-7', net_total_thb: 90 }) as never;
      if (path === '/promo-packages/evaluate') return Promise.resolve({ discount: 10 }) as never;
      return original(path, options);
    });
    render(<PosPage />);
    fireEvent.click(await screen.findByRole('button', { name: /ทดสอบ/ }));
    await screen.findByText('฿90');
    fireEvent.change(screen.getByLabelText('ชื่อลูกค้า'), { target: { value: 'Customer' } });
    fireEvent.change(screen.getByLabelText('หมายเหตุ ทดสอบ'), { target: { value: 'No onion' } });
    fireEvent.change(screen.getByLabelText('วิธีชำระเงิน'), { target: { value: 'PROMPTPAY_TRANSFER' } });
    fireEvent.click(screen.getByRole('button', { name: 'ตรวจสอบรายการ' }));
    await screen.findByText('ตรวจสอบรายการ REV-7');
    const reviewCall = vi.mocked(apiRequest).mock.calls.find(([path]) => path === '/order-reviews')!;
    expect(JSON.parse(String(reviewCall[1]?.body))).toMatchObject({ customer_name: 'Customer', payment_method: 'PROMPTPAY_TRANSFER', items: [{ menu_code: 'M1', qty: 1, customer_note: 'No onion' }] });
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยันบิล' }));
    await screen.findByText('ยืนยันบิล POS-7 จำนวน ฿90');
    expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path === '/order-reviews/7/confirm')).toBe(true);
    expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path === '/pos/orders')).toBe(false);
  });
});