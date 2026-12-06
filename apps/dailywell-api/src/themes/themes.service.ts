import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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
       ORDER BY is_active DESC, preset_code`,
      [context.shopCode],
    );
    return result.rows;
  }

  async putActive(context: AuthContext, body: Record<string, unknown>, action = 'UPDATE_ACTIVE_THEME') {
    if (!body.preset_code && Object.keys(body).length === 0) {
      throw new BadRequestException('Theme preset or preset_code is required');
    }

    if (body.preset_code) {
      const selected = await this.database.query(
        `SELECT preset_code FROM dailywell.theme_presets
         WHERE shop_code=$1 AND preset_code=$2 AND is_deleted=FALSE`,
        [context.shopCode, String(body.preset_code)],
      );
      if (!selected.rows.length) throw new BadRequestException('Theme preset not found');
    }

    await this.database.transaction(async (client) => {
      await client.query(
        `UPDATE dailywell.theme_presets
         SET is_active=FALSE, updated_at=NOW()
         WHERE shop_code=$1 AND is_deleted=FALSE`,
        [context.shopCode],
      );

      if (body.preset_code) {
        await client.query(
          `UPDATE dailywell.theme_presets
           SET is_active=TRUE, updated_by_owner=$1, updated_at=NOW()
           WHERE shop_code=$2 AND preset_code=$3`,
          [context.userCode, context.shopCode, String(body.preset_code)],
        );
      } else {
        const presetCode = `THM-${randomUUID()}`;
        await client.query(
          `INSERT INTO dailywell.theme_presets
           (preset_code, shop_code, branch_code, preset_name, theme_mode, primary_set,
            primary_token, primary_hex, secondary_token, secondary_hex, font_size_px,
            text_primary_hex, text_secondary_hex, radius_card, radius_elem,
            shadow_mode, depth_lift, is_active, updated_by_owner, button_text_hex)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,TRUE,$18,$19)`,
          [
            presetCode, context.shopCode, body.branch_code ?? 'ALL', body.preset_name ?? 'Custom Theme',
            body.theme_mode ?? 'light', body.primary_set ?? 'emerald',
            body.primary_token ?? '--brand-400', body.primary_hex ?? '#50C878',
            body.secondary_token ?? '--cut-accent', body.secondary_hex ?? '#DFB7A5',
            body.font_size_px ?? 16, body.text_primary_hex ?? null,
            body.text_secondary_hex ?? null, body.radius_card ?? '14px',
            body.radius_elem ?? '10px', body.shadow_mode ?? 'soft',
            body.depth_lift ?? 4, context.userCode, body.button_text_hex ?? '#00280E',
          ],
        );
      }

      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
          target_table, target_id, after_data)
         VALUES ($1,$2,$3,$4,$5,'theme_presets',$6,$7::jsonb)`,
        [context.shopCode, context.branchCode, context.userCode, context.role,
          action, String(body.preset_code ?? 'CUSTOM'), JSON.stringify(body)],
      );
    });

    return this.active(context);
  }

  async createPreset(context: AuthContext, body: Record<string, unknown>) {
    if (!body.preset_code || !body.preset_name) throw new BadRequestException('preset_code and preset_name are required');

    const result = await this.database.query(
      `INSERT INTO dailywell.theme_presets
       (preset_code, shop_code, branch_code, preset_name, theme_mode, primary_set,
        primary_token, primary_hex, secondary_token, secondary_hex, font_size_px,
        text_primary_hex, text_secondary_hex, radius_card, radius_elem,
        shadow_mode, depth_lift, is_active, updated_by_owner, button_text_hex)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
       ON CONFLICT (preset_code) DO UPDATE SET
         preset_name=EXCLUDED.preset_name,
         theme_mode=EXCLUDED.theme_mode,
         primary_set=EXCLUDED.primary_set,
         primary_hex=EXCLUDED.primary_hex,
         secondary_hex=EXCLUDED.secondary_hex,
         text_primary_hex=EXCLUDED.text_primary_hex,
         text_secondary_hex=EXCLUDED.text_secondary_hex,
         button_text_hex=EXCLUDED.button_text_hex,
         font_size_px=EXCLUDED.font_size_px,
         radius_card=EXCLUDED.radius_card,
         radius_elem=EXCLUDED.radius_elem,
         shadow_mode=EXCLUDED.shadow_mode,
         depth_lift=EXCLUDED.depth_lift,
         updated_by_owner=EXCLUDED.updated_by_owner,
         updated_at=NOW(), is_deleted=FALSE
       WHERE dailywell.theme_presets.shop_code=EXCLUDED.shop_code
       RETURNING *`,
      [
        body.preset_code, context.shopCode, body.branch_code ?? 'ALL', body.preset_name,
        body.theme_mode ?? 'light', body.primary_set ?? 'emerald',
        body.primary_token ?? '--brand-400', body.primary_hex ?? '#50C878',
        body.secondary_token ?? '--cut-accent', body.secondary_hex ?? '#DFB7A5',
        body.font_size_px ?? 16, body.text_primary_hex ?? null,
        body.text_secondary_hex ?? null, body.radius_card ?? '14px',
        body.radius_elem ?? '10px', body.shadow_mode ?? 'soft',
        body.depth_lift ?? 4, body.is_active ?? false, context.userCode, body.button_text_hex ?? '#00280E',
      ],
    );
    if (!result.rows.length) throw new BadRequestException('Theme preset code is already in use');

    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type,
        target_table, target_id, after_data)
       VALUES ($1,$2,$3,$4,'CREATE_THEME_PRESET','theme_presets',$5,$6::jsonb)`,
      [context.shopCode, context.branchCode, context.userCode, context.role,
        String(body.preset_code), JSON.stringify(body)],
    );
    return result.rows[0];
  }

  async reset(context: AuthContext) {
    const theme = await this.systemDefault();
    return this.putActive(context, { ...theme, branch_code: 'ALL' }, 'RESET_THEME_DEFAULT');
  }
}
