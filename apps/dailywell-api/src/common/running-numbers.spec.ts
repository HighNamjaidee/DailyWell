import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { nextRunningCode } from './running-numbers.js';

describe('shop running numbers', () => {
  let database: PGlite;

  beforeAll(async () => {
    database = new PGlite();
    const initial = await readFile(
      new URL('../../prisma/migrations/202612040001_initial_dailywell_schema/migration.sql', import.meta.url),
      'utf8',
    );
    await database.exec(initial.replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
    const migration = await readFile(
      new URL('../../prisma/migrations/202612092240_running_numbers/migration.sql', import.meta.url),
      'utf8',
    );
    await database.exec(migration);
  });

  afterAll(async () => {
    await database.close();
  });

  it('initializes counters from existing formatted codes without changing their rows', async () => {
    const existing = await database.query<{ branch_id: number; branch_code: string }>(
      `SELECT branch_id, branch_code FROM dailywell.branches
       WHERE shop_code='SHP-DAILYWELL' AND branch_code ~ '^BR-[0-9]{1,18}$'`,
    );
    const counter = await database.query<{ last_number: string }>(
      `SELECT last_number FROM dailywell.running_number_sequences
       WHERE shop_code='SHP-DAILYWELL' AND entity_type='branch'`,
    );
    const expected = Math.max(...existing.rows.map((row) => Number(row.branch_code.slice(3))));
    expect(Number(counter.rows[0].last_number)).toBe(expected);
    expect((await database.query(
      `SELECT branch_id, branch_code FROM dailywell.branches
       WHERE shop_code='SHP-DAILYWELL' AND branch_code ~ '^BR-[0-9]{1,18}$'`,
    )).rows).toEqual(existing.rows);
  });

  it('allocates distinct consecutive numbers under concurrent requests', async () => {
    const codes = await Promise.all(
      Array.from({ length: 24 }, () =>
        database.transaction((client) => nextRunningCode(client, 'SHP-DAILYWELL', 'order')),
      ),
    );
    const numbers = codes.map((code) => Number(code.slice(4))).sort((a, b) => a - b);
    expect(new Set(codes).size).toBe(24);
    expect(numbers).toEqual(Array.from({ length: 24 }, (_, index) => index + 1));
  });

  it('formats all supported entity codes and scopes counters by shop', async () => {
    const firstShop = await database.transaction(async (client) => Promise.all([
      nextRunningCode(client, 'SHP-DAILYWELL', 'branch'),
      nextRunningCode(client, 'SHP-DAILYWELL', 'promotion'),
      nextRunningCode(client, 'SHP-DAILYWELL', 'order'),
      nextRunningCode(client, 'SHP-DAILYWELL', 'employee'),
    ]));
    const secondShop = await database.transaction((client) =>
      nextRunningCode(client, 'SHP-BHOUSE', 'order'),
    );
    expect(firstShop[0]).toMatch(/^BR-\d{4,}$/);
    expect(firstShop[1]).toMatch(/^PRM-\d{3,}$/);
    expect(firstShop[2]).toBe('ORD-0025');
    expect(firstShop[3]).toMatch(/^EMP-\d{4,}$/);
    expect(secondShop).toBe('ORD-0001');
  });

  it('skips codes already used by another shop while keeping independent counters', async () => {
    await database.query(
      `INSERT INTO dailywell.tenants (shop_code, shop_slug, shop_name, brand_name, plan_code)
       VALUES ('RUNNING-A', 'running-a', 'Running A', 'Running A', 'PLN-FREE'),
              ('RUNNING-B', 'running-b', 'Running B', 'Running B', 'PLN-FREE')`,
    );

    const entities = [
      { type: 'branch' as const, prefix: 'BR' },
      { type: 'promotion' as const, prefix: 'PRM' },
      { type: 'order' as const, prefix: 'ORD' },
      { type: 'employee' as const, prefix: 'EMP' },
    ];

    for (const { type, prefix } of entities) {
      const createAndPersist = (shopCode: string) => database.transaction(async (client) => {
        const code = await nextRunningCode(client, shopCode, type);
        if (type === 'branch') {
          await client.query(
            'INSERT INTO dailywell.branches (branch_code, shop_code, branch_name) VALUES ($1,$2,$3)',
            [code, shopCode, `${shopCode} branch`],
          );
        } else if (type === 'promotion') {
          await client.query(
            `INSERT INTO dailywell.product_promo_packages
             (promo_code, shop_code, promo_name, promo_type) VALUES ($1,$2,$3,'BUNDLE_DISCOUNT')`,
            [code, shopCode, `${shopCode} promotion`],
          );
        } else if (type === 'order') {
          await client.query(
            `INSERT INTO dailywell.pos_orders (order_code, shop_code, branch_code)
             VALUES ($1,$2,'BR-01')`,
            [code, shopCode],
          );
        } else {
          await client.query(
            `INSERT INTO dailywell.users (user_code, shop_code, full_name)
             VALUES ($1,$2,$3)`,
            [code, shopCode, `${shopCode} employee`],
          );
        }
        return code;
      });

      const codes = [
        await createAndPersist('RUNNING-A'),
        await createAndPersist('RUNNING-B'),
        await createAndPersist('RUNNING-A'),
        await createAndPersist('RUNNING-B'),
      ];
      expect(codes).toEqual(
        Array.from({ length: 4 }, (_, index) =>
          `${prefix}-${String(index + 1).padStart(type === 'promotion' ? 3 : 4, '0')}`,
        ),
      );
      const counters = await database.query<{ shop_code: string; last_number: string }>(
        `SELECT shop_code, last_number::text FROM dailywell.running_number_sequences
         WHERE entity_type=$1 AND shop_code IN ('RUNNING-A','RUNNING-B')
         ORDER BY shop_code`,
        [type],
      );
      expect(counters.rows).toEqual([
        { shop_code: 'RUNNING-A', last_number: '3' },
        { shop_code: 'RUNNING-B', last_number: '4' },
      ]);
    }
  });
});
