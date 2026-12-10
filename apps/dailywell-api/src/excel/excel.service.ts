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
          const ingredientId = String(row.ingredient_id ?? '').trim();
          if (ingredientId && !/^[1-9][0-9]*$/.test(ingredientId)) throw new BadRequestException('Invalid ingredient ID in Excel');
          const values = [
            String(row.item_name ?? '').trim(),
            String(row.item_scope ?? 'INGREDIENT').toUpperCase(),
            String(row.purchase_unit ?? 'kg'),
            Number(row.purchase_cost_thb ?? 0),
            Number(row.pack_to_recipe_qty ?? 1000),
            String(row.recipe_unit ?? 'g'),
            Number(row.yield_percent ?? 100),
            row.image_url ? String(row.image_url) : null,
          ];
          if (!values[0]) throw new BadRequestException('Ingredient name is required');
          const result = ingredientId
            ? await client.query(
                `UPDATE dailywell.ingredients_catalog
                 SET item_name=$3, item_scope=$4, purchase_unit=$5, purchase_cost_thb=$6,
                     pack_to_recipe_qty=$7, recipe_unit=$8, yield_percent=$9, image_url=$10,
                     is_deleted=FALSE, updated_at=NOW()
                 WHERE ingredient_id=$1 AND shop_code=$2
                 RETURNING ingredient_id`,
                [ingredientId, context.shopCode, ...values],
              )
            : await client.query(
                `INSERT INTO dailywell.ingredients_catalog
                 (shop_code, item_name, item_scope, purchase_unit, purchase_cost_thb,
                  pack_to_recipe_qty, recipe_unit, yield_percent, image_url)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
                 RETURNING ingredient_id`,
                [context.shopCode, ...values],
              );
          if (!result.rows.length) throw new BadRequestException('Ingredient ID not found in this shop');
        }
      }

      const menuSheet = workbook.Sheets.Menus;
      if (menuSheet) {
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(menuSheet, { defval: null });
        for (const row of rows) {
          const menuId = String(row.menu_id ?? '').trim();
          if (menuId && !/^[1-9][0-9]*$/.test(menuId)) throw new BadRequestException('Invalid menu ID in Excel');
          const values = [
            String(row.menu_name ?? '').trim(),
            String(row.category ?? 'OTHER'),
            String(row.container_type ?? 'BOX'),
            String(row.serving_unit ?? 'กล่อง'),
            Number(row.pos_price_thb ?? 65),
            Number(row.delivery_price_thb ?? 75),
            Number(row.target_gp_percent ?? 49.47),
            row.image_url ? String(row.image_url) : null,
            row.is_active !== false,
          ];
          if (!values[0]) throw new BadRequestException('Menu name is required');
          const result = menuId
            ? await client.query(
                `UPDATE dailywell.menu_items AS menu
                 SET menu_name=$3, category=$4::varchar,
                     category_id=CASE WHEN menu.category=$4::varchar OR EXISTS (
                       SELECT 1 FROM dailywell.menu_categories c
                       WHERE c.shop_code=menu.shop_code AND c.category_id=menu.category_id
                         AND c.category_name=$4::varchar AND NOT c.is_deleted
                     ) THEN menu.category_id ELSE NULL END,
                     container_type=$5, serving_unit=$6,
                     pos_price_thb=$7, delivery_price_thb=$8, target_gp_percent=$9,
                     image_url=$10, is_active=$11, is_deleted=FALSE, updated_at=NOW()
                 WHERE menu.menu_id=$1 AND menu.shop_code=$2
                 RETURNING menu.menu_id`,
                [menuId, context.shopCode, ...values],
              )
            : await client.query(
                `INSERT INTO dailywell.menu_items
                 (shop_code, menu_name, category, container_type, serving_unit,
                  pos_price_thb, delivery_price_thb, target_gp_percent, image_url, is_active)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
                 RETURNING menu_id`,
                [context.shopCode, ...values],
              );
          if (!result.rows.length) throw new BadRequestException('Menu ID not found in this shop');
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
      `SELECT ingredient_id, item_name, item_scope, purchase_unit, purchase_cost_thb,
              pack_to_recipe_qty, recipe_unit, yield_percent, image_url
       FROM dailywell.ingredients_catalog WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY ingredient_id`,
      [context.shopCode],
    );
    const menus = await this.database.query(
      `SELECT menu_id, menu_name, category, container_type, serving_unit,
              pos_price_thb, delivery_price_thb, target_gp_percent, image_url, is_active
       FROM dailywell.menu_items WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY menu_id`,
      [context.shopCode],
    );

    const workbook = XLSX.utils.book_new();
    const ingredientSheet = XLSX.utils.json_to_sheet(ingredients.rows.map((row) => ({
      ...row,
      ingredient_id: String(row.ingredient_id),
    })));
    const menuSheet = XLSX.utils.json_to_sheet(menus.rows.map((row) => ({
      ...row,
      menu_id: String(row.menu_id),
    })));
    ingredientSheet['!cols'] = [{ hidden: true }, ...Array(Math.max(0, Object.keys(ingredients.rows[0] ?? {}).length - 1)).fill({})];
    menuSheet['!cols'] = [{ hidden: true }, ...Array(Math.max(0, Object.keys(menus.rows[0] ?? {}).length - 1)).fill({})];
    XLSX.utils.book_append_sheet(workbook, ingredientSheet, 'Ingredients');
    XLSX.utils.book_append_sheet(workbook, menuSheet, 'Menus');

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
