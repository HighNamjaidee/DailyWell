// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, getSession } from '@/lib/api';
import CatalogPage from './page';

vi.mock('@/lib/api', () => ({ apiRequest: vi.fn(), getSession: vi.fn() }));
vi.mock('@/lib/role-view', () => ({
  roleForView: (role: string | undefined) => role,
  useRoleView: () => null,
}));

describe('catalog page', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSession).mockReturnValue({ accessToken: 'token', user: { role: 'OWNER' } } as never);
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/menu-items') return [
        { menu_id: '101', product_code: 'SAL-01', menu_name: 'Green Salad', category: 'Salads', category_id: 1, pos_price_thb: 120, is_active: true, seasons: ['WINTER'], tags: [{ tag_id: 1, tag_name: 'Popular', sort_order: 1, is_active: true }] },
        { menu_id: '102', product_code: 'DRK-02', menu_name: 'Green Tea', category: 'Drinks', category_id: 2, pos_price_thb: 65, is_active: true, seasons: ['SUMMER'], tags: [] },
      ];
      if (path === '/catalog/categories') return [
        { category_id: 1, category_name: 'Salads', product_prefix: 'SAL', sort_order: 1, is_active: true },
        { category_id: 2, category_name: 'Drinks', product_prefix: 'DRK', sort_order: 2, is_active: true },
      ];
      if (path === '/catalog/tags') return [{ tag_id: 1, tag_name: 'Popular', sort_order: 1, is_active: true }];
      return [];
    });
  });
  afterEach(() => cleanup());

  it('displays and searches the product code while loading the recipe by numeric ID', async () => {
    render(<CatalogPage />);
    expect(await screen.findByText('SAL-01')).toBeTruthy();
    expect(screen.queryByText('#101')).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'ค้นหาสินค้า สูตร หรือวัตถุดิบ' }), { target: { value: 'SAL-01' } });
    expect(screen.queryByText('Green Tea')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Green Salad/ }));
    await waitFor(() => expect(apiRequest).toHaveBeenCalledWith('/menu-items/101/bom'));
  });

  it('searches by tag and filters catalog items by category', async () => {
    render(<CatalogPage />);

    expect(await screen.findByText('Green Salad')).toBeTruthy();
    expect(screen.getByText('Green Tea')).toBeTruthy();

    fireEvent.change(screen.getByRole('textbox', { name: 'ค้นหาสินค้า สูตร หรือวัตถุดิบ' }), { target: { value: 'popular' } });
    await waitFor(() => {
      expect(screen.getByText('Green Salad')).toBeTruthy();
      expect(screen.queryByText('Green Tea')).toBeNull();
    });

    fireEvent.change(screen.getByRole('textbox', { name: 'ค้นหาสินค้า สูตร หรือวัตถุดิบ' }), { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'กรองตามหมวดหมู่' }), { target: { value: '2' } });
    await waitFor(() => {
      expect(screen.queryByText('Green Salad')).toBeNull();
      expect(screen.getByText('Green Tea')).toBeTruthy();
    });
  });

  it('manages categories and tags in separate tabs and prefixes new tags with #', async () => {
    render(<CatalogPage />);

    await screen.findByText('Green Salad');
    fireEvent.click(screen.getByRole('button', { name: 'จัดการหมวดหมู่ & ป้ายแท็ก' }));
    expect(await screen.findByRole('dialog', { name: 'จัดการหมวดหมู่สินค้า & ป้ายแท็ก' })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('สร้างหมวดหมู่สินค้าใหม่'), { target: { value: 'Herbs' } });
    fireEvent.change(screen.getByLabelText('ตัวย่อหมวดหมู่ใหม่'), { target: { value: 'herb' } });
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มหมวดหมู่' }));
    await screen.findByText('เพิ่มหมวดหมู่ "Herbs" แล้ว');
    expect(vi.mocked(apiRequest)).toHaveBeenCalledWith('/catalog/categories', {
      method: 'POST',
      body: JSON.stringify({ category_name: 'Herbs', product_prefix: 'HERB', sort_order: 2 }),
    });

    fireEvent.click(screen.getByRole('tab', { name: 'ป้ายแท็ก' }));
    fireEvent.change(screen.getByLabelText('สร้างป้ายแท็กใหม่ (ระบบเติมเครื่องหมาย # ให้อัตโนมัติ)'), { target: { value: 'Keto' } });
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มป้ายแท็ก' }));
    await screen.findByText('เพิ่มป้ายแท็ก "#Keto" แล้ว');
    expect(vi.mocked(apiRequest)).toHaveBeenCalledWith('/catalog/tags', {
      method: 'POST',
      body: JSON.stringify({ tag_name: '#Keto', sort_order: 1 }),
    });
  });

  it('allows editing a category name from the management modal', async () => {
    let categoryName = 'Salads';
    vi.mocked(apiRequest).mockImplementation(async (path, options) => {
      if (path === '/menu-items') return [
        { menu_id: '101', product_code: 'SAL-01', menu_name: 'Green Salad', category: 'Salads', category_id: 1, pos_price_thb: 120, is_active: true, tags: [] },
      ];
      if (path === '/catalog/categories') return [
        { category_id: 1, category_name: categoryName, product_prefix: 'SAL', sort_order: 1, is_active: true },
      ];
      if (path === '/catalog/categories/1' && options?.method === 'PATCH') {
        categoryName = (JSON.parse(String(options.body)) as { category_name: string }).category_name;
        return [];
      }
      if (path === '/catalog/tags') return [];
      return [];
    });

    render(<CatalogPage />);

    await screen.findByText('Green Salad');
    fireEvent.click(screen.getByRole('button', { name: 'จัดการหมวดหมู่ & ป้ายแท็ก' }));
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'แก้ไขหมวดหมู่ Salads' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'แก้ไขชื่อหมวดหมู่ Salads' }), { target: { value: 'Fresh Salads' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกชื่อหมวดหมู่' }));

    await screen.findByText('แก้ไขชื่อหมวดหมู่แล้ว');
    expect(vi.mocked(apiRequest)).toHaveBeenCalledWith('/catalog/categories/1', {
      method: 'PATCH',
      body: JSON.stringify({ category_name: 'Fresh Salads', product_prefix: 'SAL' }),
    });
    fireEvent.click(screen.getByRole('button', { name: 'ปิดหน้าต่างจัดการหมวดหมู่และป้ายแท็ก' }));
    expect(await screen.findByRole('button', { name: /Fresh Salads Green Salad/ })).toBeTruthy();
  });

  it('filters by season and status and switches between grid and list views', async () => {
    render(<CatalogPage />);

    await screen.findByText('Green Salad');
    fireEvent.change(screen.getByRole('combobox', { name: 'กรองตามฤดูกาล' }), { target: { value: 'WINTER' } });
    expect(screen.getByText('Green Salad')).toBeTruthy();
    expect(screen.queryByText('Green Tea')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'แสดงแบบรายการ' }));
    expect(screen.getByRole('region', { name: 'รายการอาหารแบบตาราง' })).toBeTruthy();

    fireEvent.change(screen.getByRole('combobox', { name: 'กรองตามสถานะการขาย' }), { target: { value: 'PAUSED' } });
    expect(screen.getByText('ไม่พบรายการอาหารที่ตรงกับตัวกรอง')).toBeTruthy();
  });

  it('creates a menu with seasonal metadata from the recipe editor', async () => {
    let submittedBody: Record<string, unknown> | undefined;
    vi.mocked(apiRequest).mockImplementation(async (path, options) => {
      if (path === '/menu-items' && options?.method === 'POST') {
        submittedBody = JSON.parse(String(options.body)) as Record<string, unknown>;
        return { menu_id: 'NEW-01' };
      }
      if (path === '/menu-items') return [
        { menu_id: '101', product_code: 'SAL-01', menu_name: 'Green Salad', category: 'Salads', category_id: 1, pos_price_thb: 120, is_active: true, tags: [] },
      ];
      if (path === '/catalog/categories') return [{ category_id: 1, category_name: 'Salads', product_prefix: 'SAL', sort_order: 1, is_active: true }];
      if (path === '/catalog/tags') return [];
      return [];
    });

    render(<CatalogPage />);
    await screen.findByText('Green Salad');
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มสินค้า' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    await screen.findByRole('button', { name: 'บันทึกเมนู' });
    fireEvent.click(screen.getByRole('button', { name: 'รายละเอียดเมนู' }));
    const stockToggle = screen.getByLabelText('เปิดการตัดสต็อกตามสูตร BOM') as HTMLInputElement;
    expect(stockToggle.checked).toBe(false);
    fireEvent.click(stockToggle);
    fireEvent.change(screen.getByLabelText('ชื่อสินค้า / เมนู'), { target: { value: 'Winter Salad' } });
    fireEvent.change(screen.getByLabelText('หมวดหมู่'), { target: { value: '1' } });
    fireEvent.click(screen.getByLabelText('❄️ ฤดูหนาว'));
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกเมนู' }));

    await waitFor(() => expect(submittedBody).toMatchObject({
      menu_name: 'Winter Salad',
      category_id: 1,
      seasons: ['WINTER'],
      stock_deduction_enabled: true,
    }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not save over a recipe when its BOM could not be loaded', async () => {
    vi.mocked(apiRequest).mockImplementation(async (path) => {
      if (path === '/menu-items') return [
        { menu_id: '101', product_code: 'SAL-01', menu_name: 'Green Salad', category: 'Salads', category_id: 1, pos_price_thb: 120, is_active: true, tags: [] },
      ];
      if (path === '/catalog/categories') return [{ category_id: 1, category_name: 'Salads', product_prefix: 'SAL', sort_order: 1, is_active: true }];
      if (path === '/catalog/tags') return [];
      if (path === '/ingredients') throw new Error('Ingredients unavailable');
      return [];
    });

    render(<CatalogPage />);
    await screen.findByText('Green Salad');
    fireEvent.click(screen.getByRole('button', { name: /Green Salad/ }));
    expect(await screen.findByText('Ingredients unavailable')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกเมนู' }));

    expect(await screen.findByText('โหลดสูตรหรือรายการวัตถุดิบไม่สำเร็จ จึงไม่สามารถบันทึกสูตรได้')).toBeTruthy();
    expect(vi.mocked(apiRequest).mock.calls.some(([path, options]) => path === '/menu-items/101' && options?.method === 'PATCH')).toBe(false);
  });
});
