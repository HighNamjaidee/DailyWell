import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { z } from 'zod';

interface AuthContext { userCode: string; shopCode: string; role: string; branchCode: string }

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const systemThemeSchema = z.object({
  theme_mode: z.enum(['light', 'dark']),
  primary_set: z.enum(['emerald', 'bhouse', 'ocean', 'amber', 'custom']),
  primary_hex: hexColor,
  secondary_hex: hexColor,
  font_size_px: z.number().int().min(12).max(28),
  text_primary_hex: hexColor,
  text_secondary_hex: hexColor,
  button_text_hex: hexColor,
  radius_card: z.string().regex(/^\d{1,2}px$/),
  radius_elem: z.string().regex(/^\d{1,2}px$/),
  shadow_mode: z.enum(['soft', 'gentle', 'none']),
  depth_lift: z.number().int().min(0).max(12),
});

@Injectable()
export class ThemesService {
  constructor(private readonly database: DatabaseService) {}

  async systemDefault() {
    const result = await this.database.query('SELECT * FROM dailywell.system_theme_defaults WHERE id=1');
    if (!result.rows[0]) throw new ServiceUnavailableException('System default theme is not configured');
    return result.rows[0];
  }

  async updateSystemDefault(context: AuthContext, body: Record<string, unknown>) {
    const parsed = systemThemeSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid system default theme');
    const theme = parsed.data;
    return this.database.transaction(async (client) => {
      const result = await client.query(
        `UPDATE dailywell.system_theme_defaults SET
         theme_mode=$1, primary_set=$2, primary_hex=$3, secondary_hex=$4, font_size_px=$5,
         text_primary_hex=$6, text_secondary_hex=$7, button_text_hex=$8, radius_card=$9,
         radius_elem=$10, shadow_mode=$11, depth_lift=$12, updated_by=$13, updated_at=NOW()
         WHERE id=1 RETURNING *`,
        [theme.theme_mode, theme.primary_set, theme.primary_hex, theme.secondary_hex, theme.font_size_px,
          theme.text_primary_hex, theme.text_secondary_hex, theme.button_text_hex, theme.radius_card,
          theme.radius_elem, theme.shadow_mode, theme.depth_lift, context.userCode],
      );
      if (!result.rows[0]) throw new ServiceUnavailableException('System default theme is not configured');
      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, after_data)
         VALUES ($1,$2,$3,$4,'UPDATE_SYSTEM_THEME','system_theme_defaults','1',$5::jsonb)`,
        [context.shopCode, context.branchCode, context.userCode, context.role, JSON.stringify(theme)],
      );
      return result.rows[0];
    });
  }

  async active(context: AuthContext) {
    const result = await this.database.query(
      `SELECT * FROM dailywell.theme_presets
       WHERE shop_code=$1 AND is_active=TRUE AND is_deleted=FALSE
       ORDER BY CASE WHEN branch_code=$2 THEN 0 ELSE 1 END, theme_preset_id DESC
       LIMIT 1`,
      [context.shopCode, context.branchCode === 'ALL' ? 'ALL' : context.branchCode],
    );
    return result.rows[0] ?? null;
  }

  async presets(context: AuthContext) {
    const result = await this.database.query(
      `SELECT * FROM dailywell.theme_presets
       WHERE shop_code=$1 AND is_deleted=FALSE
      ORDER BY is_active DESC, theme_preset_id`,
      [context.shopCode],
    );
    return result.rows;
  }

  async putActive(context: AuthContext, body: Record<string, unknown>, action = 'UPDATE_ACTIVE_THEME') {
    const themePresetId = body.theme_preset_id;
    if (themePresetId !== undefined && (typeof themePresetId !== 'number' && typeof themePresetId !== 'string' ||
        !/^[1-9][0-9]*$/.test(String(themePresetId)))) {
      throw new BadRequestException('Invalid theme_preset_id');
    }
    if (!themePresetId && Object.keys(body).length === 0) {
      throw new BadRequestException('Theme preset or theme_preset_id is required');
    }

    if (themePresetId) {
      const selected = await this.database.query(
        `SELECT theme_preset_id FROM dailywell.theme_presets
         WHERE shop_code=$1 AND theme_preset_id=$2 AND is_deleted=FALSE`,
        [context.shopCode, String(themePresetId)],
      );
      if (!selected.rows.length) throw new BadRequestException('Theme preset not found');
    }

    let targetId = themePresetId ? String(themePresetId) : '';
    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE dailywell.theme_presets
         SET is_active=FALSE, updated_at=NOW()
         WHERE shop_code=$1 AND is_deleted=FALSE`,
        [context.shopCode],
      );

      if (themePresetId) {
        await client.query(
          `UPDATE dailywell.theme_presets
           SET is_active=TRUE, updated_by_owner=$1, updated_at=NOW()
           WHERE shop_code=$2 AND theme_preset_id=$3`,
          [context.userCode, context.shopCode, String(themePresetId)],
        );
      } else {
        const inserted = await client.query(
          `INSERT INTO dailywell.theme_presets
           (shop_code, branch_code, preset_name, theme_mode, primary_set,
            primary_token, primary_hex, secondary_token, secondary_hex, font_size_px,
            text_primary_hex, text_secondary_hex, radius_card, radius_elem,
            shadow_mode, depth_lift, is_active, updated_by_owner, button_text_hex)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,TRUE,$17,$18)
           RETURNING theme_preset_id`,
          [
            context.shopCode, body.branch_code ?? 'ALL', body.preset_name ?? 'Custom Theme',
            body.theme_mode ?? 'light', body.primary_set ?? 'emerald',
            body.primary_token ?? '--brand-400', body.primary_hex ?? '#50C878',
            body.secondary_token ?? '--cut-accent', body.secondary_hex ?? '#DFB7A5',
            body.font_size_px ?? 16, body.text_primary_hex ?? null,
            body.text_secondary_hex ?? null, body.radius_card ?? '14px',
            body.radius_elem ?? '10px', body.shadow_mode ?? 'soft',
            body.depth_lift ?? 4, context.userCode, body.button_text_hex ?? '#00280E',
          ],
        );
        if (!inserted.rows[0]) throw new ServiceUnavailableException('Theme preset could not be saved');
        targetId = String(inserted.rows[0].theme_preset_id);
      }

      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
          target_table, target_id, after_data)
         VALUES ($1,$2,$3,$4,$5,'theme_presets',$6,$7::jsonb)`,
        [context.shopCode, context.branchCode, context.userCode, context.role,
          action, targetId, JSON.stringify(body)],
      );
    });

    return this.active(context);
  }

  async createPreset(context: AuthContext, body: Record<string, unknown>) {
    if (!body.preset_name) throw new BadRequestException('preset_name is required');

    const result = await this.database.query(
      `INSERT INTO dailywell.theme_presets
       (shop_code, branch_code, preset_name, theme_mode, primary_set,
        primary_token, primary_hex, secondary_token, secondary_hex, font_size_px,
        text_primary_hex, text_secondary_hex, radius_card, radius_elem,
        shadow_mode, depth_lift, is_active, updated_by_owner, button_text_hex)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       RETURNING *`,
      [
        context.shopCode, body.branch_code ?? 'ALL', body.preset_name,
        body.theme_mode ?? 'light', body.primary_set ?? 'emerald',
        body.primary_token ?? '--brand-400', body.primary_hex ?? '#50C878',
        body.secondary_token ?? '--cut-accent', body.secondary_hex ?? '#DFB7A5',
        body.font_size_px ?? 16, body.text_primary_hex ?? null,
        body.text_secondary_hex ?? null, body.radius_card ?? '14px',
        body.radius_elem ?? '10px', body.shadow_mode ?? 'soft',
        body.depth_lift ?? 4, body.is_active ?? false, context.userCode, body.button_text_hex ?? '#00280E',
      ],
    );

    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
        target_table, target_id, after_data)
       VALUES ($1,$2,$3,$4,'CREATE_THEME_PRESET','theme_presets',$5,$6::jsonb)`,
      [context.shopCode, context.branchCode, context.userCode, context.role,
        String(result.rows[0].theme_preset_id), JSON.stringify(body)],
    );
    return result.rows[0];
  }

  async reset(context: AuthContext) {
    const theme = await this.systemDefault();
    return this.putActive(context, { ...theme, branch_code: 'ALL' }, 'RESET_THEME_DEFAULT');
  }
}
