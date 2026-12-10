// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Home from './page';

vi.mock('next/image', () => ({ default: () => null }));
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,test') } }));
vi.mock('@/lib/liff', () => ({
  initializeLiff: vi.fn().mockResolvedValue({ userId: 'client-id', displayName: 'Customer', isInClient: true }),
  getLiffIdToken: vi.fn().mockReturnValue('verified-id-token'),
  closeMiniApp: vi.fn(),
}));

const member = { member_id: '1', full_name: 'Customer', points_balance: 10 };
const storefront = { menus: [], branches: [{ branch_name: 'Test Branch' }], paymentAccounts: [] };
const wallet = { member, packages: [{ member_pkg_id: 1, package_id: '2', package_name: 'Package', remaining_credits: 1, status: 'ACTIVE', can_redeem: true }] };

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('LIFF member authentication', () => {
  beforeEach(() => vi.restoreAllMocks());
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it('uses the LINE token to load and redeem only the authenticated member', async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      void options;
      const path = new URL(url).pathname;
      if (path.endsWith('/storefront')) return response(storefront);
      if (path.endsWith('/auth')) return response(member);
      if (path.endsWith('/me')) return response(wallet);
      if (path.endsWith('/coupons/redeem')) return response({ redeemed: true });
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Home />);
    await screen.findByText('10 แต้ม');
    const auth = fetchMock.mock.calls.find(([url]) => url.includes('/liff/auth'))!;
    expect(JSON.parse(String(auth[1]?.body))).toEqual({ id_token: 'verified-id-token' });
    const me = fetchMock.mock.calls.find(([url]) => url.includes('/liff/me'))!;
    expect((me[1]?.headers as Record<string, string>).Authorization).toBe('Bearer verified-id-token');
    expect(me[0]).not.toContain('member_code=');
    fireEvent.click(screen.getByRole('button', { name: 'แลก' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.includes('/coupons/redeem'))).toBe(true));
    const redeem = fetchMock.mock.calls.find(([url]) => url.includes('/coupons/redeem'))!;
    expect((redeem[1]?.headers as Record<string, string>).Authorization).toBe('Bearer verified-id-token');
    expect(JSON.parse(String(redeem[1]?.body))).toEqual({ package_id: '2' });
  });

  it('registers with the verified LINE token without SMS or a client-supplied LINE user ID', async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      void options;
      const path = new URL(url).pathname;
      if (path.endsWith('/storefront')) return response(storefront);
      if (path.endsWith('/auth')) return response(null);
      if (path.endsWith('/register')) return response(member);
      if (path.endsWith('/me')) return response(wallet);
      throw new Error(`Unexpected request: ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Home />);
    await waitFor(() => expect((screen.getByRole('button', { name: 'สมัครสมาชิก' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByPlaceholderText('082xxxxxxx'), { target: { value: '0821234567' } });
    fireEvent.click(screen.getByRole('button', { name: 'สมัครสมาชิก' }));
    await screen.findByText('10 แต้ม');
    const registration = fetchMock.mock.calls.find(([url]) => url.includes('/liff/register'))!;
    const body = JSON.parse(String(registration[1]?.body));
    expect(body.id_token).toBe('verified-id-token');
    expect(body).not.toHaveProperty('line_user_id');
    expect(fetchMock.mock.calls.some(([url]) => url.includes('otp'))).toBe(false);
  });

  it('does not enable registration when the backend rejects the LINE token', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('/storefront')
      ? response(storefront) : response({ message: 'Invalid LINE token' }, 401)));
    render(<Home />);
    await screen.findByText('Invalid LINE token');
    expect((screen.getByRole('button', { name: 'สมัครสมาชิก' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('does not access an existing account when the contact phone is already in use', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/storefront')) return response(storefront);
      if (url.includes('/liff/auth')) return response(null);
      if (url.includes('/liff/register')) return response({ message: 'Conflict' }, 409);
      throw new Error('Unexpected request');
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Home />);
    await waitFor(() => expect((screen.getByRole('button', { name: 'สมัครสมาชิก' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText('เบอร์โทรติดต่อ (ไม่ได้ยืนยัน)'), { target: { value: '0812345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'สมัครสมาชิก' }));
    await screen.findByText('ไม่สามารถสมัครด้วยเบอร์นี้ได้ กรุณาติดต่อร้าน');
    expect(fetchMock.mock.calls.some(([url]) => url.includes('/liff/me'))).toBe(false);
  });

  it('requests a short-lived link code using the verified LINE token', async () => {
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      void options;
      if (url.includes('/storefront')) return response(storefront);
      if (url.includes('/liff/auth')) return response(null);
      if (url.includes('/liff/link/request')) return response({ link_token: 'short-lived-link', expires_in: 300 });
      throw new Error('Unexpected request');
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Home />);
    await waitFor(() => expect((screen.getByRole('button', { name: 'เชื่อมสมาชิกเดิม' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'เชื่อมสมาชิกเดิม' }));
    expect((await screen.findByLabelText('รหัสเชื่อมสมาชิก') as HTMLTextAreaElement).value).toBe('short-lived-link');
    const call = fetchMock.mock.calls.find(([url]) => url.includes('/liff/link/request'))!;
    expect(JSON.parse(String(call[1]?.body))).toEqual({ shop_code: 'SHP-DAILYWELL', id_token: 'verified-id-token' });
  });

  it('applies the shop theme to the storefront and clears it on unmount', async () => {
    const theme = {
      theme_mode: 'dark', primary_set: 'custom', primary_hex: '#3366CC', secondary_hex: '#00FF00',
      text_primary_hex: null, text_secondary_hex: null, button_text_hex: '#FFFFFF', font_size_px: 18,
      radius_card: '8px', radius_elem: '6px', depth_lift: 2, shadow_mode: 'none',
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.includes('/storefront')
      ? response({ ...storefront, theme }) : response(null)));
    const view = render(<Home />);
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('#3366CC');
    expect(document.documentElement.style.getPropertyValue('--text-primary')).toBe('#E7EDF9');
    expect(document.documentElement.style.getPropertyValue('--on-accent')).toBe('#FFFFFF');
    expect(document.documentElement.style.getPropertyValue('--shadow-card')).toBe('none');
    view.unmount();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(document.documentElement.style.getPropertyValue('--accent')).toBe('');
  });

  it('reviews a cart with server-calculated promotions and copies its summary', async () => {
    const menus = [
      { menu_id: 'M1', menu_name: 'Salad', category: 'FOOD', serving_unit: 'box', pos_price_thb: 65 },
      { menu_id: 'M2', menu_name: 'Dressing', category: 'FOOD', serving_unit: 'bottle', pos_price_thb: 59 },
    ];
    const copy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
    const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
      if (url.includes('/storefront')) return response({ ...storefront, menus });
      if (url.includes('/liff/auth')) return response(null);
      if (url.includes('/cart/preview')) {
        const items = JSON.parse(String(options?.body)).items as Array<{ menu_id: string; qty: number }>;
        const subtotal = items.reduce((sum, item) => sum + (item.menu_id === 'M1' ? 65 : 59) * item.qty, 0);
        const discount = items.length === 2 ? 15 : 0;
        return response({ subtotal, discount, net_total: subtotal - discount, promotions: discount ? [{ name: 'Pair', discount, free_lines: [] }] : [] });
      }
      throw new Error('Unexpected request');
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Home />);
    fireEvent.click(await screen.findByRole('button', { name: 'เพิ่ม Salad' }));
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่ม Dressing' }));
    fireEvent.click(screen.getByRole('button', { name: /ดูตะกร้า/ }));
    const dialog = screen.getByRole('dialog', { name: 'ตะกร้าสินค้า' });
    await within(dialog).findByText('฿109.00');
    expect(within(dialog).getByText('Pair')).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText('หมายเหตุ Salad'), { target: { value: 'No onion' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'คัดลอกสรุปรายการ' }));
    await waitFor(() => expect(copy).toHaveBeenCalledOnce());
    expect(copy.mock.calls[0][0]).toContain('Salad × 1 - No onion');
    expect(copy.mock.calls[0][0]).not.toContain('M1');
    expect(copy.mock.calls[0][0]).toContain('ยอดประมาณ ฿109.00');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not present an estimated total when cart preview fails', async () => {
    const menus = [{ menu_id: 'M1', menu_name: 'Salad', category: 'FOOD', serving_unit: 'box', pos_price_thb: 65 }];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/storefront')) return response({ ...storefront, menus });
      if (url.includes('/liff/auth')) return response(null);
      if (url.includes('/cart/preview')) return response({ message: 'Unavailable' }, 503);
      throw new Error('Unexpected request');
    }));
    render(<Home />);
    fireEvent.click(await screen.findByRole('button', { name: 'เพิ่ม Salad' }));
    fireEvent.click(screen.getByRole('button', { name: /ดูตะกร้า/ }));
    const dialog = screen.getByRole('dialog', { name: 'ตะกร้าสินค้า' });
    await within(dialog).findByRole('alert');
    expect(within(dialog).queryByText('ยอดประมาณ')).toBeNull();
    expect((within(dialog).getByRole('button', { name: 'คัดลอกสรุปรายการ' }) as HTMLButtonElement).disabled).toBe(true);
  });
});