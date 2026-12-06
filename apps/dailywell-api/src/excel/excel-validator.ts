export type ValidationSeverity = 'BLOCK' | 'WARNING';

export interface ValidationIssue {
  ruleId: string;
  severity: ValidationSeverity;
  row?: number;
  message: string;
}

export class ExcelValidator {
  static validateRows(sheetName: string, rows: Array<Record<string, unknown>>) {
    const issues: ValidationIssue[] = [];

    if (sheetName === 'Ingredients' || sheetName === 'Catalog') {
      const seenCodes = new Set<string>();
      rows.forEach((row, index) => {
        const code = String(row.item_code ?? row.code ?? '').trim();
        if (code && seenCodes.has(code)) {
          issues.push({ ruleId: 'VAL-01', severity: 'BLOCK', row: index + 2, message: `Duplicate code: ${code}` });
        }
        if (code) seenCodes.add(code);

        const yieldPercent = Number(row.yield_percent);
        if (row.yield_percent !== undefined && (!Number.isFinite(yieldPercent) || yieldPercent < 1 || yieldPercent > 100)) {
          issues.push({ ruleId: 'VAL-08', severity: 'BLOCK', row: index + 2, message: 'Yield percent must be between 1 and 100' });
        }

        const imageUrl = String(row.image_url ?? '').trim();
        if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
          issues.push({ ruleId: 'VAL-34', severity: 'BLOCK', row: index + 2, message: 'image_url must be a valid HTTP(S) URL' });
        }
      });
    }

    if (sheetName === 'Menus') {
      const seenCodes = new Set<string>();
      rows.forEach((row, index) => {
        const code = String(row.menu_code ?? '').trim();
        if (code && seenCodes.has(code)) {
          issues.push({ ruleId: 'VAL-02', severity: 'BLOCK', row: index + 2, message: `Duplicate menu code: ${code}` });
        }
        if (code) seenCodes.add(code);

        const gp = Number(row.target_gp_percent);
        if (Number.isFinite(gp) && gp < 49.47) {
          issues.push({ ruleId: 'VAL-24', severity: 'WARNING', row: index + 2, message: 'GP percent is below target 49.47%' });
        }
      });
    }

    const blockErrors = issues.filter((issue) => issue.severity === 'BLOCK');
    const warnings = issues.filter((issue) => issue.severity === 'WARNING');
    return { issues, blockErrors, warnings, valid: blockErrors.length === 0 };
  }
}
