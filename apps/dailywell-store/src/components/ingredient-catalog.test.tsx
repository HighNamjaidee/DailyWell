// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession } from '@/lib/api';
import { IngredientCatalog } from './ingredient-catalog';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getSession: vi.fn() }));

const session = { accessToken: 'token', user: { userCode: 'OWNER', shopCode: 'SHOP-A', role: 'OWNER', branchCode: 'ALL', fullName: 'Owner', email: 'owner@example.test' } };
const ingredient = { item_code: 'ING-1', item_name: 'แครอท', item_scope: 'INGREDIENT', purchase_unit: 'kg', recipe_unit: 'g', purchase_cost_thb: 120, pack_to_recipe_qty: 1000, yield_percent: 90, image_url: null };
const packaging = { ...ingredient, item_code: 'PKG-1', item_name: 'กล่อง', item_scope: 'PACKAGING', purchase_unit: 'pack', recipe_unit: 'ชิ้น' };

describe('ingredient and packaging catalogs', () => {
  beforeEach(() => {
    vi.mocked(getSession).mockReturnValue(session);
    vi.mocked(apiRequest).mockImplementation(async (path, options) => {
      if (path === '/ingredients' && !options?.method) return [ingredient, packaging];
      if (path === '/ingredients' && options?.method === 'POST') return JSON.parse(String(options.body));
      if (path === '/ingredients/ING-1' && options?.method === 'PATCH') return { ...ingredient, ...JSON.parse(String(options.body)) };
      throw new Error('Unexpected request');
    });
  });
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it('filters ingredient and packaging lists and searches by name', async () => {
    render(<IngredientCatalog scope="INGREDIENT" />);
    expect(await screen.findByText('แครอท')).toBeTruthy();
    expect(screen.queryByText('กล่อง')).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'ค้นหาวัตถุดิบ' }), { target: { value: 'missing' } });
    expect(screen.getByText('ไม่พบรายการวัตถุดิบ')).toBeTruthy();
  });

  it('creates packaging with the correct item scope', async () => {
    render(<IngredientCatalog scope="PACKAGING" />);
    await screen.findByText('กล่อง');
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มบรรจุภัณฑ์' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('รหัส'), { target: { value: 'PKG-2' } });
    fireEvent.change(within(dialog).getByLabelText('ชื่อ'), { target: { value: 'แก้ว' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'บันทึก' }));
    expect(await screen.findByText('เพิ่มรายการแล้ว')).toBeTruthy();
    const call = vi.mocked(apiRequest).mock.calls.find(([path, options]) => path === '/ingredients' && options?.method === 'POST');
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ item_code: 'PKG-2', item_name: 'แก้ว', item_scope: 'PACKAGING', purchase_unit: 'pack', recipe_unit: 'ชิ้น' });
    expect(screen.getByText('แก้ว')).toBeTruthy();
  });

  it('updates existing ingredient details without changing its scope', async () => {
    render(<IngredientCatalog scope="INGREDIENT" />);
    fireEvent.click(await screen.findByRole('button', { name: 'แก้ไข แครอท' }));
    const dialog = screen.getByRole('dialog');
    expect((within(dialog).getByLabelText('รหัส') as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('ชื่อ'), { target: { value: 'แครอทใหม่' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'บันทึก' }));
    expect(await screen.findByText('แครอทใหม่')).toBeTruthy();
    const call = vi.mocked(apiRequest).mock.calls.find(([path]) => path === '/ingredients/ING-1');
    expect(JSON.parse(String(call?.[1]?.body))).not.toHaveProperty('item_scope');
  });

  it.each(['KITCHEN_PREP', 'MANAGER'])('keeps catalog mutations unavailable to %s', async (role) => {
    vi.mocked(getSession).mockReturnValue({ ...session, user: { ...session.user, role } });
    render(<IngredientCatalog scope="INGREDIENT" />);
    await screen.findByText('แครอท');
    expect(screen.queryByRole('button', { name: 'เพิ่มวัตถุดิบ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'แก้ไข แครอท' })).toBeNull();
    if (role === 'KITCHEN_PREP') expect(screen.queryByText('ต้นทุน / หน่วยซื้อ')).toBeNull();
  });

  it('closes a previous shop form when the session switches shops', async () => {
    render(<IngredientCatalog scope="INGREDIENT" />);
    fireEvent.click(await screen.findByRole('button', { name: 'แก้ไข แครอท' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    vi.mocked(getSession).mockReturnValue({ ...session, user: { ...session.user, shopCode: 'SHOP-B' } });
    act(() => window.dispatchEvent(new Event('dailywell-session-change')));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(vi.mocked(apiRequest).mock.calls.some(([, options]) => options?.method === 'PATCH')).toBe(false);
  });

  it('redirects an unauthenticated visitor without loading a catalog', async () => {
    vi.mocked(getSession).mockReturnValue(null);
    render(<IngredientCatalog scope="INGREDIENT" />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/login'));
    expect(apiRequest).not.toHaveBeenCalled();
  });
});