// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSession } from '@/lib/api';
import Home from './page';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }));
vi.mock('@/lib/api', () => ({ getSession: vi.fn() }));

describe('store root redirect', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it('redirects an unauthenticated visitor to login', async () => {
    vi.mocked(getSession).mockReturnValue(null);
    render(<Home />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
  });

  it.each([
    ['CASHIER', '/backoffice'],
    ['KITCHEN_PREP', '/backoffice'],
    ['MANAGER', '/backoffice'],
    ['OWNER', '/backoffice'],
    ['SUPER_ADMIN', '/backoffice'],
  ])('redirects %s to %s', async (role, destination) => {
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role } } as never);
    render(<Home />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith(destination));
  });
});
