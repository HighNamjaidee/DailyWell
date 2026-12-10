import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { vi } from 'vitest';
import { RolesGuard } from '../common/rbac.guard.js';
import { DatabaseService } from '../database/database.service.js';
import { ThemesController } from './themes.controller.js';
import { ThemesService } from './themes.service.js';

describe('ThemesService', () => {
  it('restores a system default for the current shop without deleting its previous themes', async () => {
    const activeTheme = { shop_code: 'SHP-BHOUSE', primary_hex: '#50C878' };
    const client = {
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ theme_preset_id: 1 }] })
        .mockResolvedValueOnce({ rows: [] }),
    };
    const systemDefault = {
      preset_name: 'Default', primary_set: 'emerald', primary_hex: '#50C878', button_text_hex: '#00280E',
    };
    const database = {
      transaction: async (callback: (client: unknown) => Promise<void>) => callback(client),
      query: vi.fn().mockResolvedValueOnce({ rows: [systemDefault] }).mockResolvedValueOnce({ rows: [activeTheme] }),
    } as unknown as DatabaseService;
    const service = new ThemesService(database);

    const result = await service.reset({ userCode: 'OWNER', shopCode: 'SHP-BHOUSE', role: 'OWNER', branchCode: 'BR-01' });

    expect(result).toEqual(activeTheme);
    expect(client.query).toHaveBeenCalledTimes(3);
    const [update, insert, audit] = client.query.mock.calls;
    expect(update[0]).toContain('SET is_active=FALSE');
    expect(update[1]).toEqual(['SHP-BHOUSE']);
    expect(insert[0]).toContain('INSERT INTO dailywell.theme_presets');
    expect(insert[1]).toEqual(expect.arrayContaining(['SHP-BHOUSE', 'ALL', 'emerald', '#50C878', '#00280E']));
    expect(audit[1][4]).toBe('RESET_THEME_DEFAULT');
    expect(JSON.parse(audit[1][6])).toMatchObject({ primary_hex: '#50C878', button_text_hex: '#00280E' });
    expect(client.query.mock.calls.every(([sql]) => !sql.includes('DELETE'))).toBe(true);
  });

  it('allows SUPER_ADMIN to view and edit the system theme', () => {
    const guard = new RolesGuard(new Reflector());
    const viewContext = (role: string) => ({
      getHandler: () => ThemesController.prototype.systemDefault,
      getClass: () => ThemesController,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    }) as unknown as ExecutionContext;
    expect(guard.canActivate(viewContext('SUPER_ADMIN'))).toBe(true);

    const editContext = (role: string) => ({
      getHandler: () => ThemesController.prototype.updateSystemDefault,
      getClass: () => ThemesController,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    }) as unknown as ExecutionContext;
    expect(guard.canActivate(editContext('SUPER_ADMIN'))).toBe(true);
    expect(guard.canActivate(editContext('OWNER'))).toBe(false);
    expect(guard.canActivate(editContext('CASHIER'))).toBe(false);
  });

  it('rejects invalid system theme values before accessing the database', async () => {
    const transaction = vi.fn();
    const service = new ThemesService({ transaction } as unknown as DatabaseService);
    await expect(service.updateSystemDefault(
      { userCode: 'ADMIN', shopCode: 'SHP-DAILYWELL', role: 'SUPER_ADMIN', branchCode: 'ALL' },
      { primary_hex: 'invalid' },
    )).rejects.toMatchObject({ status: 400 });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('updates and audits the system default in the same transaction', async () => {
    const theme = {
      theme_mode: 'dark', primary_set: 'custom', primary_hex: '#123456', secondary_hex: '#abcdef',
      font_size_px: 16, text_primary_hex: '#ffffff', text_secondary_hex: '#dddddd', button_text_hex: '#ffffff',
      radius_card: '14px', radius_elem: '10px', shadow_mode: 'soft', depth_lift: 4,
    };
    const client = { query: vi.fn().mockResolvedValueOnce({ rows: [theme] }).mockResolvedValueOnce({ rows: [] }) };
    const database = { transaction: async (callback: (client: unknown) => Promise<unknown>) => callback(client) } as unknown as DatabaseService;
    const service = new ThemesService(database);
    expect(await service.updateSystemDefault(
      { userCode: 'ADMIN', shopCode: 'SHOP', role: 'SUPER_ADMIN', branchCode: 'ALL' }, theme,
    )).toEqual(theme);
    expect(client.query).toHaveBeenCalledTimes(2);
    expect(client.query.mock.calls[0][1]).toContain('#123456');
    expect(JSON.parse(client.query.mock.calls[1][1][4])).toEqual(theme);
  });

  it('fails reset without changing shop themes if the system default is missing', async () => {
    const transaction = vi.fn();
    const service = new ThemesService({ query: vi.fn().mockResolvedValue({ rows: [] }), transaction } as unknown as DatabaseService);
    await expect(service.reset({ userCode: 'OWNER', shopCode: 'SHOP', role: 'OWNER', branchCode: 'ALL' }))
      .rejects.toMatchObject({ status: 503 });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('copies the current system default only when each new shop is created', async () => {
    const database = new PGlite();
    try {
      await database.exec(`
        CREATE SCHEMA dailywell;
        CREATE TABLE dailywell.tenants (shop_code VARCHAR(40) PRIMARY KEY);
        CREATE TABLE dailywell.theme_presets (
          theme_preset_id BIGSERIAL PRIMARY KEY, preset_code VARCHAR(60) UNIQUE,
          shop_code VARCHAR(40) REFERENCES dailywell.tenants(shop_code),
          branch_code VARCHAR(32), preset_name VARCHAR(120), theme_mode VARCHAR(16), primary_set VARCHAR(32),
          primary_token VARCHAR(32), primary_hex VARCHAR(16), secondary_token VARCHAR(32), secondary_hex VARCHAR(16),
          font_size_px INTEGER, text_primary_hex VARCHAR(16), text_secondary_hex VARCHAR(16),
          radius_card VARCHAR(16), radius_elem VARCHAR(16), shadow_mode VARCHAR(16), depth_lift INTEGER, is_active BOOLEAN
        );
      `);
      for (const migration of ['202612050001_theme_button_text_color', '202612050002_system_default_theme']) {
        await database.exec(await readFile(new URL(`../../prisma/migrations/${migration}/migration.sql`, import.meta.url), 'utf8'));
      }
      await database.exec("INSERT INTO dailywell.tenants VALUES ('SHOP-ONE')");
      await database.exec("UPDATE dailywell.system_theme_defaults SET primary_hex='#123456', button_text_hex='#FFFFFF' WHERE id=1");
      await database.exec(await readFile(new URL('../../prisma/migrations/202612092260_theme_preset_numeric_ids/migration.sql', import.meta.url), 'utf8'));
      await database.exec("INSERT INTO dailywell.tenants VALUES ('SHOP-TWO')");
      const result = await database.query('SELECT shop_code, primary_hex, button_text_hex, is_active FROM dailywell.theme_presets ORDER BY shop_code');
      expect(result.rows).toEqual([
        { shop_code: 'SHOP-ONE', primary_hex: '#50C878', button_text_hex: '#00280E', is_active: true },
        { shop_code: 'SHOP-TWO', primary_hex: '#123456', button_text_hex: '#FFFFFF', is_active: true },
      ]);
      const codeColumn = await database.query(
        "SELECT 1 FROM information_schema.columns WHERE table_schema='dailywell' AND table_name='theme_presets' AND column_name='preset_code'",
      );
      expect(codeColumn.rows).toHaveLength(0);
      await database.exec('DELETE FROM dailywell.system_theme_defaults WHERE id=1');
      await expect(database.exec("INSERT INTO dailywell.tenants VALUES ('SHOP-THREE')")).rejects.toThrow('System default theme is not configured');
      expect((await database.query("SELECT * FROM dailywell.tenants WHERE shop_code='SHOP-THREE'")).rows).toHaveLength(0);
    } finally {
      await database.close();
    }
  }, 30000);
});