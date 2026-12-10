import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

describe('catalog display codes migration', () => {
  it('backfills products and assigns reusable numbers per shop and category', async () => {
    const db = new PGlite();
    try {
      const migrations = [
        '202612040001_initial_dailywell_schema',
        '202612092120_add_menu_categories_tags',
        '202612092220_remove_catalog_classification_codes',
        '202612092230_catalog_numeric_ids',
        '202612100005_catalog_display_codes',
      ];
      for (const migration of migrations) {
        const sql = await readFile(new URL(`../../prisma/migrations/${migration}/migration.sql`, import.meta.url), 'utf8');
        await db.exec(sql.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
      }
      const missing = await db.query('SELECT menu_id FROM dailywell.menu_items WHERE NOT is_deleted AND (category_id IS NULL OR product_number IS NULL)');
      expect(missing.rows).toHaveLength(0);

      const categories = await db.query<{ category_id: number }>(
        `INSERT INTO dailywell.menu_categories (shop_code, category_name, product_prefix)
         VALUES ('SHP-DAILYWELL','Ice','ICE'), ('SHP-DAILYWELL','Drinks','DRK'),
                ('SHP-BHOUSE','Ice','ICE') RETURNING category_id`,
      );
      const [ice, drinks, otherShopIce] = categories.rows.map((row) => row.category_id);
      const create = async (shop: string, categoryId: number) => db.query<{ menu_id: number; product_number: number }>(
        `INSERT INTO dailywell.menu_items (shop_code, menu_name, category, category_id)
         VALUES ($1,'Test','Test',$2) RETURNING menu_id, product_number`,
        [shop, categoryId],
      );
      const first = (await create('SHP-DAILYWELL', ice)).rows[0];
      const second = (await create('SHP-DAILYWELL', ice)).rows[0];
      expect([first.product_number, second.product_number]).toEqual([1, 2]);
      expect((await create('SHP-BHOUSE', otherShopIce)).rows[0].product_number).toBe(1);
      await db.query('UPDATE dailywell.menu_items SET category_id=$1 WHERE menu_id=$2', [drinks, first.menu_id]);
      expect((await db.query<{ product_number: number }>('SELECT product_number FROM dailywell.menu_items WHERE menu_id=$1', [first.menu_id])).rows[0].product_number).toBe(1);
      expect((await create('SHP-DAILYWELL', ice)).rows[0].product_number).toBe(1);
      await db.query('UPDATE dailywell.menu_items SET is_deleted=TRUE WHERE menu_id=$1', [second.menu_id]);
      expect((await create('SHP-DAILYWELL', ice)).rows[0].product_number).toBe(2);
      const restored = await db.query<{ menu_id: number; product_number: number }>(
        'UPDATE dailywell.menu_items SET is_deleted=FALSE WHERE menu_id=$1 RETURNING menu_id, product_number', [second.menu_id],
      );
      expect(restored.rows[0]).toEqual({ menu_id: second.menu_id, product_number: 3 });
      await expect(create('SHP-BHOUSE', ice)).rejects.toThrow();
      await expect(db.query(
        "INSERT INTO dailywell.menu_categories (shop_code, category_name, product_prefix) VALUES ('SHP-DAILYWELL','Duplicate','ICE')",
      )).rejects.toThrow();
      const nextId = await db.query<{ id: number }>("SELECT nextval('dailywell.menu_categories_category_id_seq') AS id");
      const reservedPrefix = `C${Number(nextId.rows[0].id) + 2}`;
      await db.query(
        "INSERT INTO dailywell.menu_categories (shop_code, category_name, product_prefix) VALUES ('SHP-DAILYWELL','Reserved',$1)",
        [reservedPrefix],
      );
      const automatic = await db.query<{ product_prefix: string }>(
        "INSERT INTO dailywell.menu_categories (shop_code, category_name) VALUES ('SHP-DAILYWELL','Automatic') RETURNING product_prefix",
      );
      expect(automatic.rows[0].product_prefix).toBe(`${reservedPrefix}X1`);
    } finally {
      await db.close();
    }
  }, 30000);

  it('applies to a standalone DDL installation', async () => {
    const db = new PGlite();
    try {
      const ddl = await readFile(new URL('../../../../dailywell_database_ddl_seed_script_v3_2.sql', import.meta.url), 'utf8');
      const migration = await readFile(new URL('../../prisma/migrations/202612100005_catalog_display_codes/migration.sql', import.meta.url), 'utf8');
      await db.exec(ddl.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
      await db.exec(migration);
      const rows = await db.query('SELECT menu_id FROM dailywell.menu_items WHERE NOT is_deleted AND (category_id IS NULL OR product_number IS NULL)');
      expect(rows.rows).toHaveLength(0);
    } finally {
      await db.close();
    }
  }, 30000);
});
