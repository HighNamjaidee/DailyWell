// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession } from '@/lib/api';
import MembersPage from './page';

vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getSession: vi.fn() }));

const session = { accessToken: 'token', user: { userCode: 'USER', shopCode: 'SHOP', branchCode: 'BR-02', role: 'MANAGER', fullName: 'Manager', email: 'manager@example.test' } };

describe('member linking approval', () => {
  beforeEach(() => {
    vi.mocked(getSession).mockReturnValue(session);
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/packages') return [];
      if (path.startsWith('/members/lookup')) return { member_code: 'MEMBER', full_name: 'Member', phone: '0821234567', points_balance: 10, line_user_id: null };
      if (path === '/liff/link/approve') return { linked: true };
      throw new Error('Unexpected request');
    });
  });
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it('requires explicit identity confirmation before linking the selected member', async () => {
    render(<MembersPage />);
    fireEvent.change(screen.getByLabelText('ค้นหาเบอร์โทร'), { target: { value: '0821234567' } });
    fireEvent.click(screen.getByRole('button', { name: 'ค้นหา' }));
    await screen.findByText('Member');
    fireEvent.change(screen.getByLabelText('รหัสเชื่อม LINE'), { target: { value: 'link-token' } });
    expect((screen.getByRole('button', { name: 'อนุมัติเชื่อม LINE' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('ยืนยันตัวตนและความยินยอมของลูกค้าแล้ว'));
    fireEvent.click(screen.getByRole('button', { name: 'อนุมัติเชื่อม LINE' }));
    await screen.findByText('เชื่อมบัญชี LINE สำเร็จ');
    const call = vi.mocked(apiRequest).mock.calls.find(([path]) => path === '/liff/link/approve')!;
    expect(JSON.parse(String(call[1]?.body))).toEqual({ member_code: 'MEMBER', link_token: 'link-token', identity_confirmed: true });
  });

  it('does not show approval controls to cashiers', async () => {
    vi.mocked(getSession).mockReturnValue({ ...session, user: { ...session.user, role: 'CASHIER' } });
    render(<MembersPage />);
    fireEvent.change(screen.getByLabelText('ค้นหาเบอร์โทร'), { target: { value: '0821234567' } });
    fireEvent.click(screen.getByRole('button', { name: 'ค้นหา' }));
    await screen.findByText('Member');
    await waitFor(() => expect(screen.queryByLabelText('รหัสเชื่อม LINE')).toBeNull());
  });
});