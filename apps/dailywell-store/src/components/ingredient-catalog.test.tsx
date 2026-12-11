// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession } from '@/lib/api';
import { IngredientCatalog } from './ingredient-catalog';

const router = { replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getSession: vi.fn() }));

const session = { accessToken: 'token', user: { userCode: 'OWNER', shopCode: 'SHOP-A', role: 'OWNER', branchCode: 'ALL', fullName: 'Owner', email: 'owner@example.test' } };
const ingredient = { ingredient_id: '1', item_name: 'แครอท', item_scope: 'INGREDIENT', purchase_unit: 'kg', recipe_unit: 'g', purchase_cost_thb: 120, pack_to_recipe_qty: 1000, yield_percent: 90, image_url: null, category: 'ผักและผลไม้สด', supplier: 'แม็คโคร (Makro)', seasons: ['YEAR_ROUND'], auto_deduct_on_sale: true };
const packaging = { ...ingredient, ingredient_id: '2', item_name: 'กล่อง', item_scope: 'PACKAGING', purchase_unit: 'pack', recipe_unit: 'ชิ้น' };

describe('ingredient and packaging catalogs', () => {
  beforeEach(() => {
    vi.mocked(getSession).mockReturnValue(session);
    vi.mocked(apiRequest).mockImplementation(async (path, options) => {
      if (path === '/ingredients' && !options?.method) return [ingredient, packaging];
      if (path === '/ingredients' && options?.method === 'POST') return JSON.parse(String(options.body));
      if (path === '/ingredients/1' && options?.method === 'PATCH') return { ...ingredient, ...JSON.parse(String(options.body)) };
      if (path.startsWith('/inventory?')) return [];
      if (path === '/menu-items') return [];
      if (path === '/inventory/settings' && options?.method === 'PATCH') return {};
      if (path === '/inventory/movements' && options?.method === 'POST') return {};
      throw new Error('Unexpected request');
    });
  });
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it('filters ingredient and packaging lists and searches by name or supplier', async () => {
    render(<IngredientCatalog scope="INGREDIENT" />);
    expect(await screen.findByText('แครอท')).toBeTruthy();
    expect(screen.queryByText('กล่อง')).toBeNull();
    const search = screen.getByRole('textbox', { name: 'ค้นหาวัตถุดิบ' });
    fireEvent.change(search, { target: { value: 'Makro' } });
    expect(screen.getByText('แครอท')).toBeTruthy();
    fireEvent.change(search, { target: { value: 'missing' } });
    expect(screen.getByText('ไม่พบรายการวัตถุดิบที่ตรงกับเงื่อนไข')).toBeTruthy();
  });

  it('allows owners to toggle automatic deduction without selecting a branch', async () => {
    render(<IngredientCatalog scope="INGREDIENT" />);
    await screen.findByText('แครอท');
    fireEvent.click(screen.getByRole('button', { name: '⚡ ตัดสต็อกอัตโนมัติ' }));

    expect(await screen.findByText('ปิดตัดสต็อกอัตโนมัติสำหรับ "แครอท" แล้ว')).toBeTruthy();
    const patch = vi.mocked(apiRequest).mock.calls.find(([path, options]) => path === '/ingredients/1' && options?.method === 'PATCH');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ auto_deduct_on_sale: false });
  });

  it('filters low stock from the KPI card', async () => {
    vi.mocked(getSession).mockReturnValue({ ...session, user: { ...session.user, branchCode: 'BR-02' } });
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path.startsWith('/inventory?')) return Promise.resolve([{
        inventory_id: 8, branch_code: 'BR-02', ingredient_id: '1', item_name: 'แครอท',
        item_scope: 'INGREDIENT', recipe_unit: 'g', on_hand_recipe_qty: 25, reorder_point_qty: 50,
        storage_location: 'ตู้แช่ A1',
      }]) as never;
      return original(path, options);
    });
    render(<IngredientCatalog scope="INGREDIENT" />);
    const lowStockKpi = await screen.findByRole('button', { name: /วัตถุดิบใกล้หมด/ });
    await waitFor(() => expect(lowStockKpi.getAttribute('disabled')).toBeNull());
    fireEvent.click(lowStockKpi);

    expect(screen.getByRole('button', { name: /ใกล้หมด \(ต่ำกว่าจุดสั่งซื้อ\)/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('แครอท')).toBeTruthy();
  });

  it('creates an ingredient with category, supplier, seasons and yield-based cost data', async () => {
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path === '/ingredients' && options?.method === 'POST') {
        return Promise.resolve({ ...JSON.parse(String(options.body)), ingredient_id: '4' }) as never;
      }
      return original(path, options);
    });
    render(<IngredientCatalog scope="INGREDIENT" />);
    await screen.findByText('แครอท');
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มวัตถุดิบ' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('ชื่อวัตถุดิบ'), { target: { value: 'มะม่วงน้ำดอกไม้' } });
    fireEvent.change(within(dialog).getByLabelText('แหล่งซื้อ / ซัพพลายเออร์หลัก'), { target: { value: 'โครงการหลวง' } });
    fireEvent.click(within(dialog).getByLabelText('❄️ หนาว'));
    fireEvent.change(within(dialog).getByLabelText('ราคาซื้อยกแพ็ก (฿)'), { target: { value: '150' } });
    fireEvent.change(within(dialog).getByLabelText('ปริมาณต่อแพ็ก'), { target: { value: '1000' } });
    fireEvent.change(within(dialog).getByLabelText(/Yield \(เนื้อสุทธิ\)/), { target: { value: '75' } });
    expect(within(dialog).getByText('฿0.200')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: '✓ บันทึกข้อมูลวัตถุดิบ' }));

    expect(await screen.findByText('เพิ่มวัตถุดิบแล้ว')).toBeTruthy();
    const call = vi.mocked(apiRequest).mock.calls.find(([path, options]) => path === '/ingredients' && options?.method === 'POST');
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
      item_name: 'มะม่วงน้ำดอกไม้',
      category: 'ผักและผลไม้สด',
      supplier: 'โครงการหลวง',
      seasons: ['YEAR_ROUND', 'WINTER'],
      purchase_cost_thb: 150,
      yield_percent: 75,
      auto_deduct_on_sale: true,
    });
  });

  it('records stock movements with the branch, selected direction and saved settings', async () => {
    vi.mocked(getSession).mockReturnValue({ ...session, user: { ...session.user, branchCode: 'BR-02' } });
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path.startsWith('/inventory?')) return Promise.resolve([{
        inventory_id: 8, branch_code: 'BR-02', ingredient_id: '1', item_name: 'แครอท',
        item_scope: 'INGREDIENT', recipe_unit: 'g', on_hand_recipe_qty: 200, reorder_point_qty: 50,
        storage_location: 'ตู้แช่ A1',
      }]) as never;
      if (path === '/inventory/settings' || path === '/inventory/movements') return Promise.resolve({}) as never;
      return original(path, options);
    });
    render(<IngredientCatalog scope="INGREDIENT" />);
    expect(await screen.findByText('ปกติ (ตู้แช่ A1)')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: '± สต็อก' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '− เบิกใช้' }));
    fireEvent.change(within(dialog).getByLabelText('จำนวนที่ทำรายการ (g)'), { target: { value: '25' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'ยืนยันบันทึกสต็อก' }));

    await screen.findByText('บันทึกการตั้งค่าคลังและความเคลื่อนไหวสต็อกแล้ว');
    const movement = vi.mocked(apiRequest).mock.calls.find(([path]) => path === '/inventory/movements');
    expect(JSON.parse(String(movement?.[1]?.body))).toMatchObject({
      branch_code: 'BR-02',
      ingredient_id: '1',
      qty_delta: -25,
      movement_type: 'SALE_DEDUCT',
    });
    expect(vi.mocked(apiRequest).mock.calls.some(([path, options]) => path === '/inventory/settings' && options?.method === 'PATCH')).toBe(true);
  });

  it('lets kitchen staff record stock movements without changing inventory settings', async () => {
    vi.mocked(getSession).mockReturnValue({
      ...session,
      user: { ...session.user, role: 'KITCHEN_PREP', branchCode: 'BR-02' },
    });
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path.startsWith('/inventory?')) return Promise.resolve([]) as never;
      if (path === '/inventory/movements' && options?.method === 'POST') return Promise.resolve({}) as never;
      return original(path, options);
    });
    render(<IngredientCatalog scope="INGREDIENT" />);
    fireEvent.click(await screen.findByRole('button', { name: '± สต็อก' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByLabelText('จุดสั่งซื้อขั้นต่ำ')).toBeNull();
    expect(within(dialog).queryByLabelText('ตำแหน่งจัดเก็บ')).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('จำนวนที่ทำรายการ (g)'), { target: { value: '10' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'ยืนยันบันทึกสต็อก' }));

    expect(await screen.findByText('บันทึกความเคลื่อนไหวสต็อกแล้ว')).toBeTruthy();
    expect(vi.mocked(apiRequest).mock.calls.some(([path]) => path === '/inventory/settings')).toBe(false);
    expect(vi.mocked(apiRequest).mock.calls.some(([path, options]) => path === '/inventory/movements' && options?.method === 'POST')).toBe(true);
  });

  it('shows BOM usage and toggles ingredient-level automatic stock deduction', async () => {
    vi.mocked(getSession).mockReturnValue({ ...session, user: { ...session.user, branchCode: 'BR-02' } });
    const original = vi.mocked(apiRequest).getMockImplementation()!;
    vi.mocked(apiRequest).mockImplementation((path, options) => {
      if (path.startsWith('/inventory?')) return Promise.resolve([]) as never;
      if (path === '/menu-items') return Promise.resolve([{
        menu_id: 11,
        menu_name: 'สลัดแครอท',
        bom_items: [{ ingredient_id: '1', item_name: 'แครอท', qty_per_unit: 35, recipe_unit: 'g' }],
      }]) as never;
      if (path === '/ingredients/1' && options?.method === 'PATCH') {
        return Promise.resolve({ ...ingredient, ...JSON.parse(String(options.body)) }) as never;
      }
      return original(path, options);
    });
    render(<IngredientCatalog scope="INGREDIENT" />);
    fireEvent.click(await screen.findByRole('button', { name: '1 สูตร' }));
    expect(screen.getAllByRole('dialog').length).toBe(1);
    expect(screen.getByRole('dialog').getAttribute('aria-labelledby')).toBe('bom-usage-title');
    expect(await screen.findByText('สลัดแครอท')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '⚡ ตัดสต็อกอัตโนมัติ' }));
    expect(await screen.findByText('ปิดตัดสต็อกอัตโนมัติสำหรับ "แครอท" แล้ว')).toBeTruthy();
    expect(screen.getAllByRole('dialog').length).toBe(1);
    expect(screen.getByRole('dialog').getAttribute('aria-labelledby')).toBe('bom-usage-title');
    const patch = vi.mocked(apiRequest).mock.calls.find(([path, options]) => path === '/ingredients/1' && options?.method === 'PATCH');
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ auto_deduct_on_sale: false });
  });

  it('creates packaging with the correct item scope', async () => {
    render(<IngredientCatalog scope="PACKAGING" />);
    await screen.findByText('กล่อง');
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มบรรจุภัณฑ์' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('ชื่อ'), { target: { value: 'แก้ว' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'บันทึก' }));
    expect(await screen.findByText('เพิ่มรายการแล้ว')).toBeTruthy();
    const call = vi.mocked(apiRequest).mock.calls.find(([path, options]) => path === '/ingredients' && options?.method === 'POST');
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ item_name: 'แก้ว', item_scope: 'PACKAGING', purchase_unit: 'pack', recipe_unit: 'ชิ้น' });
    expect(JSON.parse(String(call?.[1]?.body))).not.toHaveProperty('ingredient_id');
    expect(screen.getByText('แก้ว')).toBeTruthy();
  });

  it('updates existing ingredient details without changing its scope', async () => {
    render(<IngredientCatalog scope="INGREDIENT" />);
    fireEvent.click(await screen.findByText('แครอท'));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).queryByLabelText('รหัส')).toBeNull();
    fireEvent.change(within(dialog).getByLabelText('ชื่อวัตถุดิบ'), { target: { value: 'แครอทใหม่' } });
    fireEvent.click(within(dialog).getByRole('button', { name: '✓ บันทึกข้อมูลวัตถุดิบ' }));
    expect(await screen.findByText('แครอทใหม่')).toBeTruthy();
    const call = vi.mocked(apiRequest).mock.calls.find(([path]) => path === '/ingredients/1');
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
    fireEvent.click(await screen.findByText('แครอท'));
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