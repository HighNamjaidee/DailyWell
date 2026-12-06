import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

interface AuthContext { userCode: string; shopCode: string; role: string }

const profileColumns = 'shop_code, shop_name, brand_name, shop_description, shop_icon_url, contact_phone, contact_email, website_url';
const limits: Record<string, number> = { shop_name: 180, brand_name: 180, shop_description: 2000, shop_icon_url: 2048, contact_phone: 40, contact_email: 180, website_url: 2048 };

@Injectable()
export class ShopProfileService {
  constructor(private readonly database: DatabaseService) {}

  async branding(context: AuthContext) {
    const result = await this.database.query(
      'SELECT shop_code, shop_name, brand_name, shop_icon_url FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE',
      [context.shopCode],
    );
    if (!result.rows.length) throw new NotFoundException('Shop not found');
    return result.rows[0];
  }

  async profile(context: AuthContext) {
    const result = await this.database.query(`SELECT ${profileColumns} FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE`, [context.shopCode]);
    if (!result.rows.length) throw new NotFoundException('Shop not found');
    return result.rows[0];
  }

  async update(context: AuthContext, body: Record<string, unknown>) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Invalid shop profile');
    const entries = Object.entries(body);
    if (!entries.length || entries.some(([key]) => !Object.hasOwn(limits, key))) throw new BadRequestException('Unsupported shop profile fields');
    const values = entries.map(([key, raw]) => {
      if (raw !== null && typeof raw !== 'string') throw new BadRequestException(`Invalid ${key}`);
      const value = typeof raw === 'string' ? raw.trim() : '';
      if (value.length > limits[key] || (!value && ['shop_name', 'brand_name'].includes(key))) throw new BadRequestException(`Invalid ${key}`);
      if (value && key === 'contact_email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new BadRequestException('Invalid contact_email');
      if (value && ['shop_icon_url', 'website_url'].includes(key)) {
        try {
          const url = new URL(value);
          if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid URL');
        } catch { throw new BadRequestException(`Invalid ${key}`); }
      }
      return value || null;
    });
    return this.database.transaction(async (client) => {
      const before = await client.query(`SELECT ${profileColumns} FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE FOR UPDATE`, [context.shopCode]);
      if (!before.rows.length) throw new NotFoundException('Shop not found');
      const setClause = entries.map(([key], index) => `${key}=$${index + 2}`).join(', ');
      const updated = await client.query(`UPDATE dailywell.tenants SET ${setClause}, updated_at=NOW() WHERE shop_code=$1 AND is_deleted=FALSE RETURNING ${profileColumns}`, [context.shopCode, ...values]);
      await client.query(
        `INSERT INTO dailywell.audit_logs (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, before_data, after_data)
         VALUES ($1,NULL,$2,$3,'UPDATE_SHOP_PROFILE','tenants',$1,$4::jsonb,$5::jsonb)`,
        [context.shopCode, context.userCode, context.role, JSON.stringify(before.rows[0]), JSON.stringify(updated.rows[0])],
      );
      return updated.rows[0];
    });
  }
}