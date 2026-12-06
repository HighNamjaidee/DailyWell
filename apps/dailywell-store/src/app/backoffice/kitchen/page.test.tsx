// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession } from '@/lib/api';
import KitchenPage from './page';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('next/link', () => ({ default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getSession: vi.fn() }));

describe('kitchen queue', () => {
  beforeEach(() => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'KITCHEN_PREP', branchCode: 'BR-02' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => path === '/kitchen/orders' ? [{ order_id: 1, order_code: 'ORDER-1', branch_code: 'BR-02', confirmed_at: '2026-01-01T10:00:00Z', prep_status: 'PENDING', items: [{ menu_name: 'Menu', qty: 2, serving_unit: 'cup', customer_note: 'No ice' }] }] : {});
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('shows kitchen items and notes without status controls for kitchen staff', async () => {
    render(<KitchenPage />);
    expect(await screen.findByText('Menu')).toBeTruthy();
    expect(screen.getByText('No ice')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'กำลังเตรียม' })).toBeNull();
  });

  it('lets a manager advance the preparation status', async () => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'MANAGER', branchCode: 'BR-02' } } as never);
    render(<KitchenPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'กำลังเตรียม' }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/kitchen/orders/1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ expected_status: 'PENDING', status: 'PREPARING' }) })));
    expect(await screen.findByText('กำลังเตรียม')).toBeTruthy();
  });
});