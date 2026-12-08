import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service.js';

interface AuthContext { userCode: string; shopCode: string; role: string }

const profileColumns = `shop_code, shop_name, brand_name, shop_description, shop_icon_url, contact_phone,
  contact_email, website_url, cloudinary_folder, cloudinary_cloud_name, cloudinary_api_key,
  (cloudinary_api_secret_encrypted IS NOT NULL) AS cloudinary_secret_configured`;
const limits: Record<string, number> = {
  shop_name: 180, brand_name: 180, shop_description: 2000, shop_icon_url: 2048,
  contact_phone: 40, contact_email: 180, website_url: 2048, cloudinary_folder: 255,
  cloudinary_cloud_name: 128, cloudinary_api_key: 128,
};

@Injectable()
export class ShopProfileService {
  constructor(private readonly database: DatabaseService) {}

  private async ensureCloudinaryColumn() {
    await this.database.query(
      'ALTER TABLE dailywell.tenants ADD COLUMN IF NOT EXISTS cloudinary_folder VARCHAR(255)',
    );
    await this.database.query(
      `ALTER TABLE dailywell.tenants
       ADD COLUMN IF NOT EXISTS cloudinary_cloud_name VARCHAR(128),
       ADD COLUMN IF NOT EXISTS cloudinary_api_key VARCHAR(128),
       ADD COLUMN IF NOT EXISTS cloudinary_api_secret_encrypted TEXT`,
    );
  }

  private prepareCloudinaryCredentialChanges(body: Record<string, unknown>, current: Record<string, unknown>) {
    const clearCredentials = body.clear_cloudinary_credentials === true;
    if (body.clear_cloudinary_credentials !== undefined && typeof body.clear_cloudinary_credentials !== 'boolean') {
      throw new BadRequestException('Invalid clear_cloudinary_credentials');
    }
    const rawSecret = body.cloudinary_api_secret;
    if (rawSecret !== undefined && typeof rawSecret !== 'string') throw new BadRequestException('Invalid cloudinary_api_secret');
    const secret = typeof rawSecret === 'string' ? rawSecret.trim() : '';
    if (secret.length > 512) throw new BadRequestException('Invalid cloudinary_api_secret');
    if (clearCredentials && secret) {
      throw new BadRequestException('Cannot set and clear Cloudinary credentials at the same time');
    }
    const cloudName = clearCredentials
      ? null
      : Object.hasOwn(body, 'cloudinary_cloud_name')
        ? typeof body.cloudinary_cloud_name === 'string' ? body.cloudinary_cloud_name.trim() || null : null
        : current.cloudinary_cloud_name;
    const apiKey = clearCredentials
      ? null
      : Object.hasOwn(body, 'cloudinary_api_key')
        ? typeof body.cloudinary_api_key === 'string' ? body.cloudinary_api_key.trim() || null : null
        : current.cloudinary_api_key;
    if (!clearCredentials) {
      if (cloudName && !/^[a-z0-9-]+$/i.test(String(cloudName))) throw new BadRequestException('Invalid cloudinary_cloud_name');
      if (apiKey && !/^[a-z0-9]+$/i.test(String(apiKey))) throw new BadRequestException('Invalid cloudinary_api_key');
    }
    const hasSecret = !clearCredentials && (Boolean(secret) || Boolean(current.cloudinary_secret_configured));
    if (Boolean(cloudName) !== Boolean(apiKey) || Boolean(cloudName) !== hasSecret) {
      throw new BadRequestException('Cloudinary Cloud Name, API Key, and API Secret must all be configured');
    }
    let encryptedSecret: string | null = null;
    if (secret) {
      try {
        encryptedSecret = encryptSecret(secret);
      } catch {
        throw new BadRequestException('Cloudinary credentials encryption is not configured on the server');
      }
    }
    return { clearCredentials, encryptedSecret };
  }

  async branding(context: AuthContext) {
    const result = await this.database.query(
      'SELECT shop_code, shop_name, brand_name, shop_icon_url FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE',
      [context.shopCode],
    );
    if (!result.rows.length) throw new NotFoundException('Shop not found');
    return result.rows[0];
  }

  async profile(context: AuthContext) {
    await this.ensureCloudinaryColumn();
    const result = await this.database.query(`SELECT ${profileColumns} FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE`, [context.shopCode]);
    if (!result.rows.length) throw new NotFoundException('Shop not found');
    return result.rows[0];
  }

  async update(context: AuthContext, body: Record<string, unknown>) {
    await this.ensureCloudinaryColumn();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Invalid shop profile');
    const profileBody = { ...body };
    delete profileBody.cloudinary_api_secret;
    delete profileBody.clear_cloudinary_credentials;
    const entries = Object.entries(profileBody);
    if ((!entries.length && !body.cloudinary_api_secret && body.clear_cloudinary_credentials !== true)
      || entries.some(([key]) => !Object.hasOwn(limits, key))) {
      throw new BadRequestException('Unsupported shop profile fields');
    }
    const values = entries.map(([key, raw]) => {
      if (raw !== null && typeof raw !== 'string') throw new BadRequestException(`Invalid ${key}`);
      const value = typeof raw === 'string' ? raw.trim() : '';
      if (value.length > limits[key] || (!value && ['shop_name', 'brand_name'].includes(key))) throw new BadRequestException(`Invalid ${key}`);
      if (value && key === 'cloudinary_cloud_name' && !/^[a-z0-9-]+$/i.test(value)) throw new BadRequestException('Invalid cloudinary_cloud_name');
      if (value && key === 'cloudinary_api_key' && !/^[a-z0-9]+$/i.test(value)) throw new BadRequestException('Invalid cloudinary_api_key');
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
      const { clearCredentials, encryptedSecret } = this.prepareCloudinaryCredentialChanges(body, before.rows[0]);
      const updateValues: unknown[] = [context.shopCode, ...values];
      const setParts = entries.map(([key], index) => `${key}=$${index + 2}`);
      if (encryptedSecret) {
        updateValues.push(encryptedSecret);
        setParts.push(`cloudinary_api_secret_encrypted=$${updateValues.length}`);
      }
      if (clearCredentials) {
        setParts.push('cloudinary_cloud_name=NULL', 'cloudinary_api_key=NULL', 'cloudinary_api_secret_encrypted=NULL');
      }
      const updated = await client.query(`UPDATE dailywell.tenants SET ${setParts.join(', ')}, updated_at=NOW() WHERE shop_code=$1 AND is_deleted=FALSE RETURNING ${profileColumns}`, updateValues);
      await client.query(
        `INSERT INTO dailywell.audit_logs (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, before_data, after_data)
         VALUES ($1,NULL,$2,$3,'UPDATE_SHOP_PROFILE','tenants',$1,$4::jsonb,$5::jsonb)`,
        [context.shopCode, context.userCode, context.role, JSON.stringify(before.rows[0]), JSON.stringify(updated.rows[0])],
      );
      return updated.rows[0];
    });
  }

  async listTenants(context: AuthContext) {
    if (context.role !== 'SUPER_ADMIN') throw new BadRequestException('Super Admin required');
    await this.ensureCloudinaryColumn();
    const result = await this.database.query(
      `SELECT shop_code, shop_slug, shop_name, brand_name, status, plan_code,
              payment_status, subscription_start_at, expiry_date,
              shop_description, shop_icon_url, contact_phone, contact_email, website_url,
              cloudinary_folder, cloudinary_cloud_name, cloudinary_api_key,
              (cloudinary_api_secret_encrypted IS NOT NULL) AS cloudinary_secret_configured,
              created_at, updated_at
       FROM dailywell.tenants
       WHERE is_deleted = FALSE
       ORDER BY shop_name, shop_code`,
    );
    return result.rows;
  }

  async createTenant(context: AuthContext, body: Record<string, unknown>) {
    if (context.role !== 'SUPER_ADMIN') throw new BadRequestException('Super Admin required');
    const shopName = typeof body.shop_name === 'string' ? body.shop_name.trim() : '';
    const brandName = typeof body.brand_name === 'string' ? body.brand_name.trim() : shopName;
    const slug = typeof body.shop_slug === 'string' ? body.shop_slug.trim().toLowerCase() : '';
    const planCode = typeof body.plan_code === 'string' ? body.plan_code.trim() : '';
    const status = typeof body.status === 'string' ? body.status : 'ACTIVE';
    const paymentStatus = typeof body.payment_status === 'string' ? body.payment_status : 'PENDING';
    if (!shopName || shopName.length > 180 || !brandName || brandName.length > 180 || !/^[-a-z0-9]+$/.test(slug) || slug.length > 80 || !planCode) {
      throw new BadRequestException('Invalid tenant details');
    }
    if (!['ACTIVE', 'TRIAL', 'SUSPENDED', 'ARCHIVED'].includes(status)) throw new BadRequestException('Invalid tenant status');
    if (!['ADMIN_GRANTED_FREE', 'PAID', 'PENDING', 'PAST_DUE', 'EXPIRED'].includes(paymentStatus)) throw new BadRequestException('Invalid payment status');

    return this.database.transaction(async (client) => {
      const plan = await client.query('SELECT plan_code FROM dailywell.subscription_plans WHERE plan_code=$1 AND is_deleted=FALSE', [planCode]);
      if (!plan.rows.length) throw new BadRequestException('Subscription plan not found');
      const shopCode = `SHP-${randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase()}`;
      const existing = await client.query('SELECT shop_code FROM dailywell.tenants WHERE lower(shop_slug)=lower($1) AND is_deleted=FALSE', [slug]);
      if (existing.rows.length) throw new BadRequestException('Shop slug is already in use');
      const result = await client.query(
        `INSERT INTO dailywell.tenants
         (shop_code, shop_slug, shop_name, brand_name, status, plan_code, payment_status,
          shop_description, shop_icon_url, contact_phone, contact_email, website_url)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING shop_code, shop_slug, shop_name, brand_name, status, plan_code, payment_status,
                   shop_description, shop_icon_url, contact_phone, contact_email, website_url`,
        [shopCode, slug, shopName, brandName, status, planCode, paymentStatus,
         typeof body.shop_description === 'string' ? body.shop_description.trim() || null : null,
         typeof body.shop_icon_url === 'string' ? body.shop_icon_url.trim() || null : null,
         typeof body.contact_phone === 'string' ? body.contact_phone.trim() || null : null,
         typeof body.contact_email === 'string' ? body.contact_email.trim() || null : null,
         typeof body.website_url === 'string' ? body.website_url.trim() || null : null],
      );
      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, after_data)
         VALUES ($1,NULL,$2,$3,'CREATE_TENANT','tenants',$4,$5::jsonb)`,
        [shopCode, context.userCode, context.role, shopCode, JSON.stringify(result.rows[0])],
      );
      return result.rows[0];
    });
  }

  async listTenantBranches(context: AuthContext, shopCode: string) {
    if (context.role !== 'SUPER_ADMIN') throw new BadRequestException('Super Admin required');
    const tenant = await this.database.query('SELECT shop_code FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE', [shopCode]);
    if (!tenant.rows.length) throw new NotFoundException('Shop not found');
    const result = await this.database.query(
      `SELECT branch_id, branch_code, branch_name, address, phone, open_time, close_time,
              season_type, operating_days_per_month
       FROM dailywell.branches
       WHERE shop_code=$1 AND is_deleted=FALSE
       ORDER BY branch_code`,
      [shopCode],
    );
    return result.rows;
  }

  async updateTenant(context: AuthContext, shopCode: string, body: Record<string, unknown>) {
    if (context.role !== 'SUPER_ADMIN') throw new BadRequestException('Super Admin required');
    await this.ensureCloudinaryColumn();
    const allowed = new Set(['shop_slug', 'shop_name', 'brand_name', 'status', 'plan_code', 'payment_status', 'expiry_date', 'shop_description', 'shop_icon_url', 'contact_phone', 'contact_email', 'website_url', 'cloudinary_folder', 'cloudinary_cloud_name', 'cloudinary_api_key']);
    const tenantBody = { ...body };
    delete tenantBody.cloudinary_api_secret;
    delete tenantBody.clear_cloudinary_credentials;
    const entries = Object.entries(tenantBody);
    if ((!entries.length && !body.cloudinary_api_secret && body.clear_cloudinary_credentials !== true)
      || entries.some(([key]) => !allowed.has(key))) {
      throw new BadRequestException('No supported tenant changes');
    }
    if (entries.some(([key]) => key === 'status' && !['ACTIVE', 'TRIAL', 'SUSPENDED', 'ARCHIVED'].includes(String(body.status)))) throw new BadRequestException('Invalid tenant status');
    if (entries.some(([key]) => key === 'payment_status' && !['ADMIN_GRANTED_FREE', 'PAID', 'PENDING', 'PAST_DUE', 'EXPIRED'].includes(String(body.payment_status)))) throw new BadRequestException('Invalid payment status');

    return this.database.transaction(async (client) => {
      const before = await client.query(`SELECT ${profileColumns}, status, plan_code, payment_status, expiry_date, shop_slug FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE FOR UPDATE`, [shopCode]);
      if (!before.rows.length) throw new NotFoundException('Shop not found');
      const { clearCredentials, encryptedSecret } = this.prepareCloudinaryCredentialChanges(body, before.rows[0]);
      if (body.plan_code) {
        const plan = await client.query('SELECT plan_code FROM dailywell.subscription_plans WHERE plan_code=$1 AND is_deleted=FALSE', [body.plan_code]);
        if (!plan.rows.length) throw new BadRequestException('Subscription plan not found');
        if (before.rows[0].plan_code === 'PLN-BHOUSE-ALL' && String(body.plan_code) !== 'PLN-BHOUSE-ALL') {
          const eligibleCount = await client.query(
            `SELECT count(*)::int AS count FROM dailywell.tenants
             WHERE is_deleted=FALSE AND plan_code='PLN-BHOUSE-ALL'
               AND status IN ('ACTIVE','TRIAL') AND shop_code<>$1`,
            [shopCode],
          );
          if (Number(eligibleCount.rows[0].count) === 0) throw new BadRequestException('Cannot remove the last PLN-BHOUSE-ALL shop');
        }
      }
      const values = entries.map(([key, value]) => {
        if (value !== null && typeof value !== 'string') throw new BadRequestException(`Invalid ${key}`);
        const text = typeof value === 'string' ? value.trim() : '';
        if (Object.hasOwn(limits, key) && text.length > limits[key]) throw new BadRequestException(`Invalid ${key}`);
        return text || null;
      });
      const updateValues: unknown[] = [shopCode, ...values];
      const setParts = entries.map(([key], index) => `${key}=$${index + 2}`);
      if (encryptedSecret) {
        updateValues.push(encryptedSecret);
        setParts.push(`cloudinary_api_secret_encrypted=$${updateValues.length}`);
      }
      if (clearCredentials) {
        setParts.push('cloudinary_cloud_name=NULL', 'cloudinary_api_key=NULL', 'cloudinary_api_secret_encrypted=NULL');
      }
      const updated = await client.query(
        `UPDATE dailywell.tenants SET ${setParts.join(', ')}, updated_at=NOW()
         WHERE shop_code=$1 AND is_deleted=FALSE
         RETURNING shop_code, shop_slug, shop_name, brand_name, status, plan_code, payment_status,
                    expiry_date, shop_description, shop_icon_url, contact_phone, contact_email, website_url,
                    cloudinary_folder, cloudinary_cloud_name, cloudinary_api_key,
                    (cloudinary_api_secret_encrypted IS NOT NULL) AS cloudinary_secret_configured`,
        updateValues,
      );
      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, before_data, after_data)
         VALUES ($1,NULL,$2,$3,'UPDATE_TENANT','tenants',$1,$4::jsonb,$5::jsonb)`,
        [shopCode, context.userCode, context.role, JSON.stringify(before.rows[0]), JSON.stringify(updated.rows[0])],
      );
      return updated.rows[0];
    });
  }

  async deleteTenant(context: AuthContext, shopCode: string) {
    if (context.role !== 'SUPER_ADMIN') throw new BadRequestException('Super Admin required');
    if (shopCode === context.shopCode) throw new BadRequestException('Cannot delete the active shop');
    return this.database.transaction(async (client) => {
      const tenant = await client.query('SELECT shop_code, shop_name, plan_code FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE FOR UPDATE', [shopCode]);
      if (!tenant.rows.length) throw new NotFoundException('Shop not found');
      if (tenant.rows[0].plan_code === 'PLN-BHOUSE-ALL') {
        const eligibleCount = await client.query(
          `SELECT count(*)::int AS count FROM dailywell.tenants
           WHERE is_deleted=FALSE AND plan_code='PLN-BHOUSE-ALL'
             AND status IN ('ACTIVE','TRIAL') AND shop_code<>$1`,
          [shopCode],
        );
        if (Number(eligibleCount.rows[0].count) === 0) throw new BadRequestException('Cannot delete the last PLN-BHOUSE-ALL shop');
      }
      await client.query('UPDATE dailywell.tenants SET is_deleted=TRUE, deleted_at=NOW(), deleted_by=$1, updated_at=NOW() WHERE shop_code=$2', [context.userCode, shopCode]);
      await client.query('UPDATE dailywell.branches SET is_deleted=TRUE, deleted_at=NOW(), deleted_by=$1, updated_at=NOW() WHERE shop_code=$2 AND is_deleted=FALSE', [context.userCode, shopCode]);
      await client.query('UPDATE dailywell.users SET is_active=FALSE, force_logout_at=NOW(), updated_at=NOW() WHERE shop_code=$1 AND is_deleted=FALSE', [shopCode]);
      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, before_data)
         VALUES ($1,NULL,$2,$3,'DELETE_TENANT','tenants',$1,$4::jsonb)`,
        [shopCode, context.userCode, context.role, JSON.stringify(tenant.rows[0])],
      );
      return { deleted: true, shop_code: shopCode };
    });
  }

  async transferBranch(context: AuthContext, targetShopCode: string, branchCode: string, confirmDeleteSource = false) {
    if (context.role !== 'SUPER_ADMIN') throw new BadRequestException('Super Admin required');
    if (!targetShopCode || !branchCode) throw new BadRequestException('Target shop and branch are required');
    return this.database.transaction(async (client) => {
      const target = await client.query('SELECT shop_code, shop_name FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE FOR UPDATE', [targetShopCode]);
      if (!target.rows.length) throw new NotFoundException('Target shop not found');
      const branch = await client.query('SELECT branch_id, shop_code, branch_code, branch_name FROM dailywell.branches WHERE branch_code=$1 AND is_deleted=FALSE FOR UPDATE', [branchCode]);
      if (!branch.rows.length) throw new BadRequestException('Branch not found');
      if (branch.rows[0].shop_code === targetShopCode) throw new BadRequestException('Branch is already in the target shop');
      const sourceShopCode = branch.rows[0].shop_code;
      const sourceTenant = await client.query(
        'SELECT plan_code FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE',
        [sourceShopCode],
      );
      const remaining = await client.query(
        `SELECT count(*)::int AS branch_count FROM dailywell.branches
         WHERE shop_code=$1 AND branch_code<>$2 AND is_deleted=FALSE`,
        [sourceShopCode, branchCode],
      );
      const isLastBranch = Number(remaining.rows[0].branch_count) === 0;
      if (isLastBranch && sourceTenant.rows[0]?.plan_code === 'PLN-BHOUSE-ALL') {
        const eligibleCount = await client.query(
          `SELECT count(*)::int AS count FROM dailywell.tenants
           WHERE is_deleted=FALSE AND plan_code='PLN-BHOUSE-ALL'
             AND status IN ('ACTIVE','TRIAL') AND shop_code<>$1`,
          [sourceShopCode],
        );
        if (Number(eligibleCount.rows[0].count) === 0) {
          throw new BadRequestException('Cannot move the final branch of the last PLN-BHOUSE-ALL shop');
        }
      }
      if (isLastBranch && !confirmDeleteSource) {
        throw new BadRequestException('CONFIRM_DELETE_SOURCE_SHOP');
      }

      await client.query('UPDATE dailywell.branches SET shop_code=$1, updated_at=NOW() WHERE branch_id=$2', [targetShopCode, branch.rows[0].branch_id]);
      await client.query('UPDATE dailywell.users SET shop_code=$1, updated_at=NOW(), force_logout_at=NOW() WHERE shop_code=$2 AND branch_scope=$3 AND is_deleted=FALSE', [targetShopCode, sourceShopCode, branchCode]);
      await client.query('UPDATE dailywell.branch_inventory SET shop_code=$1, updated_at=NOW() WHERE shop_code=$2 AND branch_code=$3', [targetShopCode, sourceShopCode, branchCode]);
      await client.query('UPDATE dailywell.branch_payment_accounts SET shop_code=$1, updated_at=NOW() WHERE shop_code=$2 AND branch_code=$3', [targetShopCode, sourceShopCode, branchCode]);
      await client.query('UPDATE dailywell.branch_opex_schedules SET shop_code=$1, updated_at=NOW() WHERE shop_code=$2 AND branch_code=$3', [targetShopCode, sourceShopCode, branchCode]);
      await client.query('UPDATE dailywell.pos_shifts SET shop_code=$1 WHERE shop_code=$2 AND branch_code=$3', [targetShopCode, sourceShopCode, branchCode]);

      let deletedSourceShop = false;
      if (isLastBranch) {
        await client.query(
          'UPDATE dailywell.tenants SET is_deleted=TRUE, deleted_at=NOW(), deleted_by=$1, updated_at=NOW() WHERE shop_code=$2',
          [context.userCode, sourceShopCode],
        );
        await client.query(
          'UPDATE dailywell.users SET is_active=FALSE, force_logout_at=NOW(), updated_at=NOW() WHERE shop_code=$1 AND is_deleted=FALSE',
          [sourceShopCode],
        );
        deletedSourceShop = true;
      }

      await client.query(
        `INSERT INTO dailywell.audit_logs
         (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, before_data, after_data)
         VALUES ($1,$2,$3,$4,'TRANSFER_BRANCH','branches',$2,$5::jsonb,$6::jsonb)`,
        [targetShopCode, branchCode, context.userCode, context.role,
         JSON.stringify({ shop_code: sourceShopCode, branch_code: branchCode }),
         JSON.stringify({ shop_code: targetShopCode, branch_code: branchCode, target_shop_name: target.rows[0].shop_name })],
      );
      return { transferred: true, branch_code: branchCode, from_shop_code: sourceShopCode, to_shop_code: targetShopCode, deleted_source_shop: deletedSourceShop };
    });
  }
}