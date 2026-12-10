export type RunningNumberEntity = 'branch' | 'promotion' | 'order' | 'employee';

const definitions: Record<RunningNumberEntity, { prefix: string; digits: number; table: string; column: string }> = {
  branch: { prefix: 'BR', digits: 4, table: 'branches', column: 'branch_code' },
  promotion: { prefix: 'PRM', digits: 3, table: 'product_promo_packages', column: 'promo_code' },
  order: { prefix: 'ORD', digits: 4, table: 'pos_orders', column: 'order_code' },
  employee: { prefix: 'EMP', digits: 4, table: 'users', column: 'user_code' },
};

interface QueryClient {
  query(sql: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

export async function nextRunningCode(
  client: QueryClient,
  shopCode: string,
  entity: RunningNumberEntity,
): Promise<string> {
  const definition = definitions[entity];
  if (!shopCode) throw new Error('A shop code is required to allocate a running number');

  // Keep the existing globally-unique code constraints safe while counters remain shop-scoped.
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1), 0)', [entity]);

  for (;;) {
    const allocated = await client.query(
      `INSERT INTO dailywell.running_number_sequences (shop_code, entity_type, last_number)
       VALUES ($1, $2, 1)
       ON CONFLICT (shop_code, entity_type) DO UPDATE
       SET last_number = dailywell.running_number_sequences.last_number + 1
       RETURNING last_number`,
      [shopCode, entity],
    );
    const number = String(allocated.rows[0].last_number);
    const code = `${definition.prefix}-${number.padStart(definition.digits, '0')}`;
    const collision = await client.query(
      `SELECT 1 FROM dailywell.${definition.table} WHERE ${definition.column} = $1 LIMIT 1`,
      [code],
    );
    if (!collision.rows.length) return code;
  }
}
