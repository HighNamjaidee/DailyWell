// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession } from '@/lib/api';
import ShopSettingsPage from './page';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getSession: vi.fn() }));

const session = { accessToken: 'token', user: { userCode: 'OWNER', shopCode: 'SHOP-A', role: 'OWNER', branchCode: 'ALL', fullName: 'Owner', email: 'owner@example.test' } };
const profile = { shop_code: 'SHOP-A', shop_name: 'Shop', brand_name: 'Brand', shop_description: null, shop_icon_url: null, contact_phone: null, contact_email: null, website_url: null };

describe('shop settings', () => {
  beforeEach(() => {
    vi.mocked(getSession).mockReturnValue(session);
    vi.mocked(apiRequest).mockImplementation(async (path, options) => path === '/tenants/current/profile' && options?.method === 'PATCH' ? { ...profile, ...JSON.parse(String(options.body)) } : profile);
  });
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it('saves shop details and an icon URL without uploading a file', async () => {
    const changed = vi.fn();
    window.addEventListener('dailywell-shop-profile-change', changed);
    render(<ShopSettingsPage />);
    fireEvent.change(await screen.findByLabelText('ชื่อร้าน'), { target: { value: 'New Shop' } });
    expect(screen.queryByText(/รหัสร้าน/)).toBeNull();
    expect(screen.queryByText('SHOP-A')).toBeNull();
    fireEvent.change(screen.getByLabelText('URL ไอคอนร้าน'), { target: { value: 'https://images.example.test/logo.png' } });
    expect(screen.getByRole('img', { name: 'ตัวอย่างไอคอนร้าน' }).getAttribute('src')).toBe('https://images.example.test/logo.png');
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกข้อมูล' }));
    expect(await screen.findByText('บันทึกข้อมูลร้านแล้ว')).toBeTruthy();
    const call = vi.mocked(apiRequest).mock.calls.find(([path, options]) => path === '/tenants/current/profile' && options?.method === 'PATCH');
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ shop_name: 'New Shop', shop_icon_url: 'https://images.example.test/logo.png' });
    expect(JSON.parse(String(call?.[1]?.body))).not.toHaveProperty('shop_code');
    expect(changed).toHaveBeenCalledOnce();
    window.removeEventListener('dailywell-shop-profile-change', changed);
  });

  it('rejects unsupported image URLs before submitting', async () => {
    render(<ShopSettingsPage />);
    await screen.findByLabelText('ชื่อร้าน');
    fireEvent.change(screen.getByLabelText('URL ไอคอนร้าน'), { target: { value: 'ftp://example.test/logo.png' } });
    fireEvent.submit(screen.getByRole('button', { name: 'บันทึกข้อมูล' }).closest('form')!);
    expect((await screen.findByRole('alert')).textContent).toContain('URL ไอคอนร้าน ต้องเป็น URL แบบ HTTP หรือ HTTPS');
    expect(vi.mocked(apiRequest).mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
  });

  it('redirects a manager without loading the private profile', async () => {
    vi.mocked(getSession).mockReturnValue({ ...session, user: { ...session.user, role: 'MANAGER' } });
    render(<ShopSettingsPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/backoffice'));
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('does not show the previous shop profile after the session changes', async () => {
    render(<ShopSettingsPage />);
    expect(await screen.findByLabelText('ชื่อร้าน')).toBeTruthy();
    vi.mocked(getSession).mockReturnValue({ ...session, user: { ...session.user, shopCode: 'SHOP-B' } });
    act(() => window.dispatchEvent(new Event('dailywell-session-change')));
    expect(screen.queryByLabelText('ชื่อร้าน')).toBeNull();
    expect(vi.mocked(apiRequest).mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
  });
});