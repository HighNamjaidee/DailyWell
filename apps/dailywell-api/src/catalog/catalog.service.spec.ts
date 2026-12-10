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
  const clientQuery = vi.fn(async (sql: string, _values?: unknown[]) => ({
    rows: sql.includes('INSERT INTO dailywell.menu_items') ? [{ menu_id: 17 }] : [],
  }));
  const transaction = vi.fn(async (work: (client: { query: typeof clientQuery }) => Promise<unknown>) => (
    work({ query: clientQuery })
  ));
  const service = new CatalogService({ query, transaction } as unknown as DatabaseService);
  return { service, query, clientQuery, transaction };
}

describe('CatalogService classification identifiers', () => {
  it('creates categories using only their generated IDs', async () => {
    const { service, query } = createService();
    const category = { category_id: 7, category_name: 'Food', sort_order: 0, is_active: true };
    query.mockImplementation(async (sql) => ({
      rows: sql.includes('INSERT INTO dailywell.menu_categories') ? [category] : [],
    }));

    await expect(service.createCategory(context, { category_name: 'Food' })).resolves.toEqual({
      category_id: 7,
      category_name: 'Food',
      sort_order: 0,
      is_active: true,
    });

    const insert = query.mock.calls.find(([sql]) => sql.includes('INSERT INTO dailywell.menu_categories'))?.[0];
    expect(insert).toBeDefined();
    expect(insert).toContain('(shop_code, category_name, sort_order, is_active)');
    expect(insert).not.toContain('category_code');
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
      tags: [],
      bom: [],
    };

    await service.createMenu(context, body);

    const insert = clientQuery.mock.calls.find(([sql]) => sql.includes('INSERT INTO dailywell.menu_items'));
    const values = insert?.[1];
    expect(values?.[11]).toBe('Seasonal salad');
    expect(values?.[12]).toBe(JSON.stringify(['WINTER']));
    expect(values?.[13]).toBe(JSON.stringify(['Wash vegetables']));
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE dailywell.recipe_bom'),
      ['EMP-0001', 'SHOP-1', 17],
    );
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
