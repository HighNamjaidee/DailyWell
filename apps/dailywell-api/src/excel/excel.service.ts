import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { DatabaseService } from '../database/database.service.js';
import { ExcelValidator, ValidationIssue } from './excel-validator.js';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }
export interface UploadedExcelFile {
  originalname: string;
  buffer: Buffer;
}

@Injectable()
export class ExcelService {
  constructor(private readonly database: DatabaseService) {}

  async importFile(context: AuthContext, file: UploadedExcelFile) {
    this.assertManager(context);
    if (!file) throw new BadRequestException('Excel file is required');
    if (!file.originalname.toLowerCase().endsWith('.xlsx')) {
      throw new BadRequestException('Only .xlsx files are supported');
    }

    const backupDirectory = path.join(process.cwd(), 'backups', context.shopCode);
    await fs.mkdir(backupDirectory, { recursive: true });
    const backupName = `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9_.-]/g, '_')}`;
    const backupPath = path.join(backupDirectory, backupName);

    const workbook = XLSX.read(file.buffer, { type: 'buffer' });
    const issues: ValidationIssue[] = [];
    let totalRows = 0;

    for (const sheetName of workbook.SheetNames) {
      if (!['Ingredients', 'Catalog', 'Menus'].includes(sheetName)) continue;
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheetName], { defval: null });
      totalRows += rows.length;
      issues.push(...ExcelValidator.validateRows(sheetName, rows).issues);
    }

    const blockErrors = issues.filter((issue) => issue.severity === 'BLOCK');
    const warnings = issues.filter((issue) => issue.severity === 'WARNING');

    await fs.writeFile(backupPath, file.buffer);

    if (blockErrors.length) {
      await this.database.query(
        `INSERT INTO dailywell.excel_sync_jobs
         (shop_code, direction, file_name, backup_file_path, total_rows,
          block_errors_count, warning_count, status, actor_user_code)
         VALUES ($1,'IMPORT',$2,$3,$4,$5,$6,'REJECTED',$7)`,
        [context.shopCode, file.originalname, backupPath, totalRows,
          blockErrors.length, warnings.length, context.userCode],
      );
      return { status: 'REJECTED', totalRows, blockErrors, warnings, backupFilePath: backupPath };
    }

    await this.database.transaction(async (client) => {
      const ingredientsSheet = workbook.Sheets.Ingredients ?? workbook.Sheets.Catalog;
      if (ingredientsSheet) {
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ingredientsSheet, { defval: null });
        for (const row of rows) {
          const itemCode = String(row.item_code ?? row.code ?? '').trim();
          if (!itemCode) continue;
          const result = await client.query(
            `INSERT INTO dailywell.ingredients_catalog
             (item_code, shop_code, item_name, item_scope, purchase_unit, purchase_cost_thb,
              pack_to_recipe_qty, recipe_unit, yield_percent, image_url)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             ON CONFLICT (item_code) DO UPDATE SET
               item_name=EXCLUDED.item_name,
               item_scope=EXCLUDED.item_scope,
               purchase_unit=EXCLUDED.purchase_unit,
               purchase_cost_thb=EXCLUDED.purchase_cost_thb,
               pack_to_recipe_qty=EXCLUDED.pack_to_recipe_qty,
               recipe_unit=EXCLUDED.recipe_unit,
               yield_percent=EXCLUDED.yield_percent,
               image_url=EXCLUDED.image_url,
               is_deleted=FALSE,
               updated_at=NOW()
             WHERE dailywell.ingredients_catalog.shop_code=EXCLUDED.shop_code
             RETURNING item_code`,
            [
              itemCode, context.shopCode, String(row.item_name ?? itemCode),
              String(row.item_scope ?? 'INGREDIENT').toUpperCase(),
              String(row.purchase_unit ?? 'kg'), Number(row.purchase_cost_thb ?? 0),
              Number(row.pack_to_recipe_qty ?? 1000), String(row.recipe_unit ?? 'g'),
              Number(row.yield_percent ?? 100), row.image_url ? String(row.image_url) : null,
            ],
          );
          if (!result.rows.length) throw new BadRequestException('Ingredient code is already in use');
        }
      }

      const menuSheet = workbook.Sheets.Menus;
      if (menuSheet) {
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(menuSheet, { defval: null });
        for (const row of rows) {
          const menuCode = String(row.menu_code ?? '').trim();
          if (!menuCode) continue;
          const result = await client.query(
            `INSERT INTO dailywell.menu_items
             (menu_code, shop_code, menu_name, category, container_type, serving_unit,
              pos_price_thb, delivery_price_thb, target_gp_percent, image_url, is_active)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
             ON CONFLICT (menu_code) DO UPDATE SET
               menu_name=EXCLUDED.menu_name,
               category=EXCLUDED.category,
               container_type=EXCLUDED.container_type,
               serving_unit=EXCLUDED.serving_unit,
               pos_price_thb=EXCLUDED.pos_price_thb,
               delivery_price_thb=EXCLUDED.delivery_price_thb,
               target_gp_percent=EXCLUDED.target_gp_percent,
               image_url=EXCLUDED.image_url,
               is_active=EXCLUDED.is_active,
               is_deleted=FALSE,
               updated_at=NOW()
             WHERE dailywell.menu_items.shop_code=EXCLUDED.shop_code
             RETURNING menu_code`,
            [
              menuCode, context.shopCode, String(row.menu_name ?? menuCode),
              String(row.category ?? 'OTHER'), String(row.container_type ?? 'BOX'),
              String(row.serving_unit ?? 'กล่อง'), Number(row.pos_price_thb ?? 65),
              Number(row.delivery_price_thb ?? 75), Number(row.target_gp_percent ?? 49.47),
              row.image_url ? String(row.image_url) : null, row.is_active !== false,
            ],
          );
          if (!result.rows.length) throw new BadRequestException('Menu code is already in use');
        }
      }

      await client.query(
        `INSERT INTO dailywell.excel_sync_jobs
         (shop_code, direction, file_name, backup_file_path, total_rows,
          block_errors_count, warning_count, status, actor_user_code)
         VALUES ($1,'IMPORT',$2,$3,$4,0,$5,'COMPLETED',$6)`,
        [context.shopCode, file.originalname, backupPath, totalRows, warnings.length, context.userCode],
      );
    });

    return { status: 'COMPLETED', totalRows, blockErrors: [], warnings, backupFilePath: backupPath };
  }

  async exportWorkbook(context: AuthContext) {
    this.assertManager(context);
    const ingredients = await this.database.query(
      `SELECT item_code, item_name, item_scope, purchase_unit, purchase_cost_thb,
              pack_to_recipe_qty, recipe_unit, yield_percent, image_url
       FROM dailywell.ingredients_catalog WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY item_code`,
      [context.shopCode],
    );
    const menus = await this.database.query(
      `SELECT menu_code, menu_name, category, container_type, serving_unit,
              pos_price_thb, delivery_price_thb, target_gp_percent, image_url, is_active
       FROM dailywell.menu_items WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY menu_code`,
      [context.shopCode],
    );

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(ingredients.rows), 'Ingredients');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(menus.rows), 'Menus');

    const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });
    await this.database.query(
      `INSERT INTO dailywell.excel_sync_jobs
       (shop_code, direction, file_name, backup_file_path, total_rows,
        block_errors_count, warning_count, status, actor_user_code)
       VALUES ($1,'EXPORT',$2,NULL,$3,0,0,'COMPLETED',$4)`,
      [context.shopCode, `dailywell-export-${new Date().toISOString().slice(0, 10)}.xlsx`,
        ingredients.rows.length + menus.rows.length, context.userCode],
    );
    return buffer;
  }

  async listJobs(context: AuthContext) {
    this.assertManager(context);
    const result = await this.database.query(
      `SELECT sync_job_id, shop_code, direction, file_name, backup_file_path,
              total_rows, block_errors_count, warning_count, status,
              actor_user_code, created_at
       FROM dailywell.excel_sync_jobs
       WHERE shop_code=$1
       ORDER BY created_at DESC, sync_job_id DESC
       LIMIT 100`,
      [context.shopCode],
    );
    return result.rows;
  }

  private assertManager(context: AuthContext) {
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(context.role)) throw new ForbiddenException('Excel is restricted to management');
  }
}
