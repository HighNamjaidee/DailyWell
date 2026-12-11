import { describe, expect, it, vi } from 'vitest';
import { CatalogService } from './catalog.service.js';
import type { DatabaseService } from '../database/database.service.js';

const context = {
  userCode: 'EMP-0001',
  shopCode: 'SHOP-1',
  role: 'OWNER',
  branchCode: 'ALL',
};

function createService() {
  const query = vi.fn(async (_sql: string) => ({ rows: [] as Array<Record<string, unknown>> }));
  const clientQuery = vi.fn(async (sql: string, _values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }> => ({
    rows: sql.includes('INSERT INTO dailywell.menu_items') || sql.includes('SELECT menu_id FROM dailywell.menu_items')
      ? [{ menu_id: 17 }]
      : [],
  }));
  const transaction = vi.fn(async (work: (client: { query: typeof clientQuery }) => Promise<unknown>) => (
    work({ query: clientQuery })
  ));
  const service = new CatalogService({ query, transaction } as unknown as DatabaseService);
  return { service, query, clientQuery, transaction };
}

describe('CatalogService classification identifiers', () => {
  it('stores ingredient category, supplier, seasons, and auto-deduct settings', async () => {
    const { service, clientQuery } = createService();
    const saved = { ingredient_id: 24, item_name: 'Avocado', item_scope: 'INGREDIENT' };
    clientQuery.mockImplementation(async (sql) => ({
      rows: sql.includes('INSERT INTO dailywell.ingredients_catalog') ? [saved] : [],
    }));

    await expect(service.createIngredient(context, {
      item_scope: 'INGREDIENT',
      item_name: 'Avocado',
      category: 'ผักและผลไม้สด',
      supplier: 'โครงการหลวง',
      seasons: ['WINTER'],
      auto_deduct_on_sale: false,
    })).resolves.toEqual(saved);

    const insert = clientQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO dailywell.ingredients_catalog'));
    expect(insert?.[0]).toContain('category');
    expect(insert?.[0]).toContain('auto_deduct_on_sale');
    expect(insert?.[1]).toContain('โครงการหลวง');
    expect(insert?.[1]).toContainEqual(['WINTER']);
    expect(insert?.[1]).toContain(false);
  });

  it('rejects invalid ingredient season and deduction settings', async () => {
    const { service, transaction } = createService();
    await expect(service.patchIngredient(context, '24', { seasons: ['MONSOON'] })).rejects.toThrow('Invalid seasons');
    await expect(service.patchIngredient(context, '24', { auto_deduct_on_sale: 'false' })).rejects.toThrow('Invalid auto_deduct_on_sale');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('includes ingredient IDs in menu BOM summaries', async () => {
    const { service, query } = createService();
    await service.listMenus(context);

    expect(query.mock.calls.some(([sql]) => sql.includes("'ingredient_id', i.ingredient_id"))).toBe(true);
  });

  it('creates categories with a normalized product prefix', async () => {
    const { service, query } = createService();
    const category = { category_id: 7, category_name: 'Food', product_prefix: 'FOOD', sort_order: 0, is_active: true };
    query.mockImplementation(async (sql) => ({
      rows: sql.includes('INSERT INTO dailywell.menu_categories') ? [category] : [],
    }));

    await expect(service.createCategory(context, { category_name: 'Food', product_prefix: 'food' })).resolves.toEqual({
      category_id: 7,
      category_name: 'Food',
      product_prefix: 'FOOD',
      sort_order: 0,
      is_active: true,
    });

    const insert = query.mock.calls.find(([sql]) => sql.includes('INSERT INTO dailywell.menu_categories'))?.[0];
    expect(insert).toBeDefined();
    expect(insert).toContain('(shop_code, category_name, product_prefix, sort_order, is_active)');
    expect(insert).not.toContain('category_code');
    expect(query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO dailywell.menu_categories'), ['SHOP-1', 'Food', 'FOOD', 0, true]);
  });

  it('creates tags using only their generated IDs', async () => {
    const { service, query } = createService();
    const tag = { tag_id: 9, tag_name: 'Popular', sort_order: 0, is_active: true };
    query.mockImplementation(async (sql) => ({
      rows: sql.includes('INSERT INTO dailywell.menu_tags') ? [tag] : [],
    }));

    await expect(service.createTag(context, { tag_name: 'Popular' })).resolves.toEqual({
      tag_id: 9,
      tag_name: 'Popular',
      sort_order: 0,
      is_active: true,
    });

    const insert = query.mock.calls.find(([sql]) => sql.includes('INSERT INTO dailywell.menu_tags'))?.[0];
    expect(insert).toBeDefined();
    expect(insert).toContain('(shop_code, tag_name, sort_order, is_active)');
    expect(insert).not.toContain('tag_code');
  });

  it('persists recipe metadata and BOM lines when creating a menu', async () => {
    const { service, clientQuery } = createService();
    const body = {
      menu_name: 'Winter Salad',
      category: 'Salads',
      description: 'Seasonal salad',
      seasons: ['WINTER'],
      prep_steps: ['Wash vegetables'],
      stock_deduction_enabled: true,
      tags: [],
      bom: [],
    };

    await service.createMenu(context, body);

    const insert = clientQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO dailywell.menu_items'));
    const values = insert?.[1];
    expect(values?.[11]).toBe('Seasonal salad');
    expect(values?.[12]).toBe(JSON.stringify(['WINTER']));
    expect(values?.[13]).toBe(JSON.stringify(['Wash vegetables']));
    expect(values?.[14]).toBe(true);
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE dailywell.recipe_bom'),
      ['EMP-0001', 'SHOP-1', 17],
    );
  });

  it('defaults stock deduction to disabled when creating a menu', async () => {
    const { service, clientQuery } = createService();
    await service.createMenu(context, { menu_name: 'Tea', category: 'Drinks' });

    const insert = clientQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO dailywell.menu_items'));
    expect(insert?.[0]).toContain('stock_deduction_enabled');
    expect(insert?.[1]?.[14]).toBe(false);
  });

  it('updates the stock deduction setting and validates its boolean value', async () => {
    const { service, clientQuery } = createService();
    await service.patchMenu(context, '17', { stock_deduction_enabled: true });

    const update = clientQuery.mock.calls.find(([sql]) => sql.includes('UPDATE dailywell.menu_items'));
    expect(update?.[0]).toContain('stock_deduction_enabled = $3');
    expect(update?.[1]).toEqual(['SHOP-1', '17', true]);
    await expect(service.patchMenu(context, '17', { stock_deduction_enabled: 'true' })).rejects.toThrow('Invalid stock_deduction_enabled');
  });

  it('rejects manager requests that attempt to update BOM data', async () => {
    const { service, transaction } = createService();

    await expect(service.createMenu({ ...context, role: 'MANAGER' }, {
      menu_name: 'Winter Salad',
      category: 'Salads',
      bom: [],
    })).rejects.toThrow('Only owners can update recipe BOM');
    expect(transaction).not.toHaveBeenCalled();
  });
});
