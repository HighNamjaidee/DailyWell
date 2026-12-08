// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession } from '@/lib/api';
import UsersPage from './page';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getSession: vi.fn() }));

describe('user management', () => {
  beforeEach(() => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'MANAGER', branchCode: 'BR-02' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/auth/users' ? [
      { user_code: 'CASH', full_name: 'Cashier', email: 'cash@example.test', role_code: 'CASHIER', branch_scope: 'BR-02', is_active: true },
      { user_code: 'OWNER', full_name: 'Owner', email: 'owner@example.test', role_code: 'OWNER', branch_scope: 'ALL', is_active: true },
    ] : { updated: true });
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('lets a manager set a branch cashier PIN but not an owner credential', async () => {
    render(<UsersPage />);
    await screen.findByText('Cashier');
    expect(screen.queryByRole('button', { name: 'ตั้งรหัสผ่านและ PIN Owner' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ตั้งรหัสผ่านและ PIN Cashier' }));
    fireEvent.change(screen.getByLabelText('PIN ใหม่'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/auth/users/CASH/credentials', expect.objectContaining({ method: 'POST', body: JSON.stringify({ pin: '123456' }) })));
    expect(await screen.findByText('บันทึกรหัสผ่านและ PIN แล้ว')).toBeTruthy();
  });

  it('redirects a cashier without loading users', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'CASHIER' } } as never);
    render(<UsersPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/backoffice'));
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it('creates staff only for the manager branch and permitted roles', async () => {
    render(<UsersPage />);
    await screen.findByText('Cashier');
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มผู้ใช้' }));
    fireEvent.change(screen.getByLabelText('ชื่อ'), { target: { value: 'New Staff' } });
    fireEvent.change(screen.getByLabelText('อีเมล'), { target: { value: 'new@example.test' } });
    fireEvent.change(screen.getByLabelText('รหัสผ่านเริ่มต้น'), { target: { value: 'valid-password' } });
    expect((screen.getByLabelText('สาขา') as HTMLSelectElement).disabled).toBe(true);
    expect(screen.queryByRole('option', { name: 'OWNER' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/auth/users', expect.objectContaining({ method: 'POST', body: expect.stringContaining('BR-02') })));
  });
});