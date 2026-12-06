import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service.js';
import { randomUUID } from 'node:crypto';

const RBAC_MATRIX: Record<string, Record<string, { view: boolean; create: boolean; edit: boolean; delete: 'none' | 'soft' | 'hard' }>> = {
  SUPER_ADMIN: {
    plans: { view: true, create: true, edit: true, delete: 'hard' }, tenants: { view: true, create: true, edit: true, delete: 'hard' }, themes: { view: true, create: false, edit: false, delete: 'none' }, users: { view: true, create: true, edit: true, delete: 'hard' }, branches: { view: true, create: true, edit: true, delete: 'soft' }, payment_accounts: { view: true, create: false, edit: true, delete: 'none' }, reports: { view: true, create: false, edit: false, delete: 'none' }, catalog: { view: true, create: true, edit: true, delete: 'hard' }, promotions: { view: true, create: false, edit: false, delete: 'none' }, inventory: { view: true, create: true, edit: true, delete: 'soft' }, pos: { view: true, create: false, edit: false, delete: 'none' }, delivery: { view: true, create: false, edit: true, delete: 'none' }, members: { view: true, create: false, edit: false, delete: 'none' }, zreport: { view: true, create: false, edit: false, delete: 'none' }, excel: { view: true, create: true, edit: true, delete: 'hard' }, audit_logs: { view: true, create: true, edit: true, delete: 'hard' },
  },
  OWNER: {
    plans: { view: true, create: false, edit: false, delete: 'none' }, tenants: { view: true, create: false, edit: true, delete: 'none' }, themes: { view: true, create: true, edit: true, delete: 'soft' }, users: { view: true, create: true, edit: true, delete: 'soft' }, branches: { view: true, create: true, edit: true, delete: 'soft' }, payment_accounts: { view: true, create: true, edit: true, delete: 'soft' }, reports: { view: true, create: false, edit: false, delete: 'none' }, catalog: { view: true, create: true, edit: true, delete: 'soft' }, promotions: { view: true, create: true, edit: true, delete: 'soft' }, inventory: { view: true, create: true, edit: true, delete: 'soft' }, pos: { view: true, create: true, edit: true, delete: 'soft' }, delivery: { view: true, create: true, edit: true, delete: 'none' }, members: { view: true, create: true, edit: true, delete: 'soft' }, zreport: { view: true, create: true, edit: true, delete: 'none' }, excel: { view: true, create: true, edit: false, delete: 'none' }, audit_logs: { view: true, create: false, edit: false, delete: 'none' },
  },
  MANAGER: {
    plans: { view: false, create: false, edit: false, delete: 'none' }, tenants: { view: false, create: false, edit: false, delete: 'none' }, themes: { view: true, create: false, edit: false, delete: 'none' }, users: { view: true, create: true, edit: true, delete: 'none' }, branches: { view: true, create: false, edit: true, delete: 'none' }, payment_accounts: { view: true, create: false, edit: false, delete: 'none' }, reports: { view: true, create: false, edit: false, delete: 'none' }, catalog: { view: true, create: false, edit: true, delete: 'none' }, promotions: { view: true, create: false, edit: true, delete: 'none' }, inventory: { view: true, create: true, edit: true, delete: 'none' }, pos: { view: true, create: true, edit: true, delete: 'none' }, delivery: { view: true, create: true, edit: true, delete: 'none' }, members: { view: true, create: true, edit: true, delete: 'none' }, zreport: { view: true, create: true, edit: true, delete: 'none' }, excel: { view: true, create: false, edit: false, delete: 'none' }, audit_logs: { view: false, create: false, edit: false, delete: 'none' },
  },
  CASHIER: {
    plans: { view: false, create: false, edit: false, delete: 'none' }, tenants: { view: false, create: false, edit: false, delete: 'none' }, themes: { view: true, create: false, edit: false, delete: 'none' }, users: { view: true, create: false, edit: false, delete: 'none' }, branches: { view: true, create: false, edit: false, delete: 'none' }, payment_accounts: { view: true, create: false, edit: false, delete: 'none' }, reports: { view: false, create: false, edit: false, delete: 'none' }, catalog: { view: true, create: false, edit: false, delete: 'none' }, promotions: { view: true, create: false, edit: false, delete: 'none' }, inventory: { view: true, create: false, edit: false, delete: 'none' }, pos: { view: true, create: true, edit: true, delete: 'none' }, delivery: { view: true, create: true, edit: false, delete: 'none' }, members: { view: true, create: true, edit: true, delete: 'none' }, zreport: { view: true, create: true, edit: false, delete: 'none' }, excel: { view: false, create: false, edit: false, delete: 'none' }, audit_logs: { view: false, create: false, edit: false, delete: 'none' },
  },
  KITCHEN_PREP: {
    plans: { view: false, create: false, edit: false, delete: 'none' }, tenants: { view: false, create: false, edit: false, delete: 'none' }, themes: { view: true, create: false, edit: false, delete: 'none' }, users: { view: true, create: false, edit: false, delete: 'none' }, branches: { view: true, create: false, edit: false, delete: 'none' }, payment_accounts: { view: false, create: false, edit: false, delete: 'none' }, reports: { view: false, create: false, edit: false, delete: 'none' }, catalog: { view: true, create: false, edit: false, delete: 'none' }, promotions: { view: true, create: false, edit: false, delete: 'none' }, inventory: { view: true, create: true, edit: true, delete: 'none' }, pos: { view: true, create: false, edit: false, delete: 'none' }, delivery: { view: true, create: false, edit: false, delete: 'none' }, members: { view: false, create: false, edit: false, delete: 'none' }, zreport: { view: false, create: false, edit: false, delete: 'none' }, excel: { view: false, create: false, edit: false, delete: 'none' }, audit_logs: { view: false, create: false, edit: false, delete: 'none' },
  },
};

interface AuthUser {
  user_code: string;
  shop_code: string;
  branch_scope: string;
  full_name: string;
  email: string;
  role_code: string;
  password_hash: string | null;
  pin_hash: string | null;
  is_active: boolean;
  force_logout_at?: string | null;
}

@Injectable()
export class AuthService {
  async permissions(role: string, shopCode?: string) {
    const permissions = RBAC_MATRIX[role] ? structuredClone(RBAC_MATRIX[role]) : {};
    if (role === 'SUPER_ADMIN' && shopCode) {
      const tenant = await this.database.query(
        'SELECT plan_code FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE',
        [shopCode],
      );
      if (tenant.rows[0]?.plan_code === 'PLN-BHOUSE-ALL') {
        return structuredClone(RBAC_MATRIX.OWNER);
      }
    }
    return permissions;
  }

  constructor(
    private readonly database: DatabaseService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(email: string, password: string) {
    if (!email || !password) throw new BadRequestException('Email and password are required');

    const result = await this.database.query<AuthUser>(
      `SELECT user_code, shop_code, branch_scope, full_name, email, role_code,
              password_hash, pin_hash, is_active
       FROM dailywell.users
       WHERE lower(email) = lower($1) AND is_deleted = FALSE`,
      [email],
    );

    const user = result.rows[0];
    if (!user || !user.is_active || !user.password_hash) {
      throw new UnauthorizedException('Invalid credentials');
    }
    if (!(await bcrypt.compare(password, user.password_hash))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const branchCode = user.branch_scope === 'ALL' ? 'ALL' : user.branch_scope;
    await this.database.query(
      `UPDATE dailywell.users SET last_login_at = NOW(), updated_at = NOW()
       WHERE user_code = $1`,
      [user.user_code],
    );

    return this.issueSession(user, branchCode);
  }

  async googleLogin(idToken: string) {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    if (!clientId) throw new BadRequestException('Google Sign-In is not configured');

    const client = new OAuth2Client(clientId);
    let payload;
    try {
      const ticket = await client.verifyIdToken({ idToken, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Invalid Google credential');
    }

    if (!payload?.sub || !payload.email) throw new UnauthorizedException('Google profile is incomplete');

    const result = await this.database.query<AuthUser>(
      `SELECT user_code, shop_code, branch_scope, full_name, email, role_code,
              password_hash, pin_hash, is_active
       FROM dailywell.users
       WHERE (google_sub=$1 OR lower(google_email)=lower($2))
         AND is_deleted=FALSE`,
      [payload.sub, payload.email],
    );

    const user = result.rows[0];
    if (!user || !user.is_active) throw new UnauthorizedException('Google account is not linked to an active user');

    await this.database.query(
      `UPDATE dailywell.users
       SET google_sub=COALESCE(google_sub,$1), google_email=$2,
           last_login_at=NOW(), updated_at=NOW()
       WHERE user_code=$3`,
      [payload.sub, payload.email, user.user_code],
    );

    return this.issueSession(user, user.branch_scope === 'ALL' ? 'ALL' : user.branch_scope);
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) throw new BadRequestException('Refresh token is required');

    let payload: { sub: string; shopCode: string; branchCode: string; role: string; type?: string; iat?: number };
    try {
      payload = await this.jwt.verifyAsync(refreshToken);
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (payload.type !== 'refresh') throw new UnauthorizedException('Invalid token type');

    const result = await this.database.query<AuthUser>(
      `SELECT user_code, shop_code, branch_scope, full_name, email, role_code,
              password_hash, pin_hash, is_active, force_logout_at
       FROM dailywell.users
       WHERE user_code=$1 AND shop_code=$2 AND is_deleted=FALSE`,
      [payload.sub, payload.shopCode],
    );
    const user = result.rows[0];
    if (!user || !user.is_active) throw new UnauthorizedException('User is inactive');
    if (user.force_logout_at && (!payload.iat || Date.parse(user.force_logout_at) / 1000 > payload.iat)) {
      throw new UnauthorizedException('Session was revoked');
    }
    if (!payload.branchCode || (user.branch_scope !== 'ALL' && payload.branchCode !== user.branch_scope)) {
      throw new UnauthorizedException('Invalid session scope');
    }
    if (payload.branchCode !== 'ALL') {
      const branch = await this.database.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE`,
        [user.shop_code, payload.branchCode],
      );
      if (!branch.rows.length) throw new UnauthorizedException('Invalid session branch');
    }

    return this.issueSession(user, payload.branchCode);
  }

  async switchBranch(userCode: string, shopCode: string, role: string, branchCode: string) {
    if (!branchCode) throw new BadRequestException('branchCode is required');

    const result = await this.database.query<AuthUser>(
      `SELECT user_code, shop_code, branch_scope, full_name, email, role_code,
              password_hash, pin_hash, is_active
       FROM dailywell.users
       WHERE user_code = $1 AND shop_code = $2 AND is_deleted = FALSE`,
      [userCode, shopCode],
    );

    const user = result.rows[0];
    if (!user || !user.is_active) throw new UnauthorizedException();

    if (user.branch_scope !== 'ALL' && user.branch_scope !== branchCode) {
      throw new ForbiddenException('User is not assigned to this branch');
    }

    if (branchCode !== 'ALL') {
      const branch = await this.database.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code = $1 AND branch_code = $2 AND is_deleted = FALSE`,
        [shopCode, branchCode],
      );
      if (!branch.rows.length) throw new BadRequestException('Branch not found');
    }

    return this.issueSession(user, branchCode);
  }

  async unlockPin(userCode: string, pin: string) {
    if (!/^\d{4,6}$/.test(pin)) throw new BadRequestException('PIN must contain 4 to 6 digits');

    const result = await this.database.query<Pick<AuthUser, 'pin_hash' | 'is_active'>>(
      `SELECT pin_hash, is_active FROM dailywell.users
       WHERE user_code = $1 AND is_deleted = FALSE`,
      [userCode],
    );
    const user = result.rows[0];
    if (!user || !user.is_active || !user.pin_hash) throw new UnauthorizedException();
    if (!(await bcrypt.compare(pin, user.pin_hash))) throw new UnauthorizedException('Invalid PIN');

    return { unlocked: true };
  }

  async createUser(actor: { userCode: string; role: string; shopCode: string; branchCode: string }, body: Record<string, unknown>) {
    const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = typeof body.role_code === 'string' ? body.role_code : '';
    const branch = typeof body.branch_scope === 'string' ? body.branch_scope : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!fullName || fullName.length > 150 || !email || email.length > 180 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('Invalid name, email or password');
    }
    if (!['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP', 'SUPER_ADMIN'].includes(role) || !branch) throw new BadRequestException('Invalid role or branch');
    if (branch === 'ALL' && ['MANAGER', 'CASHIER', 'KITCHEN_PREP'].includes(role)) throw new BadRequestException('This role requires a branch');
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(actor.role) || (role === 'SUPER_ADMIN' && actor.role !== 'SUPER_ADMIN')) throw new ForbiddenException();
    if (actor.role === 'MANAGER' && (!['CASHIER', 'KITCHEN_PREP'].includes(role) || actor.branchCode === 'ALL' || actor.branchCode !== branch)) throw new ForbiddenException();
    if (branch !== 'ALL') {
      const found = await this.database.query('SELECT branch_code FROM dailywell.branches WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE', [actor.shopCode, branch]);
      if (!found.rows.length) throw new BadRequestException('Branch not found');
    }
    const userCode = `USR-${randomUUID()}`;
    const passwordHash = await bcrypt.hash(password, 12);
    await this.database.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [email]);
      const existing = await client.query('SELECT user_code FROM dailywell.users WHERE lower(email)=lower($1) AND is_deleted=FALSE', [email]);
      if (existing.rows.length) throw new BadRequestException('Email is already in use');
      await client.query(
        `INSERT INTO dailywell.users (user_code, shop_code, branch_scope, full_name, email, role_code, password_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [userCode, actor.shopCode, branch, fullName, email, role, passwordHash],
      );
      await client.query(`INSERT INTO dailywell.audit_logs (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id) VALUES ($1,NULL,$2,$3,'CREATE','users',$4)`, [actor.shopCode, actor.userCode, actor.role, userCode]);
    });
    return { user_code: userCode };
  }

  async updateUser(actor: { userCode: string; role: string; shopCode: string; branchCode: string }, userCode: string, body: Record<string, unknown>) {
    const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const role = typeof body.role_code === 'string' ? body.role_code : '';
    const branch = typeof body.branch_scope === 'string' ? body.branch_scope : '';
    const active = body.is_active;
    if (!fullName || fullName.length > 150 || !email || email.length > 180 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof active !== 'boolean') throw new BadRequestException('Invalid user details');
    if (!['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP', 'SUPER_ADMIN'].includes(role) || !branch) throw new BadRequestException('Invalid role or branch');
    if (branch === 'ALL' && ['MANAGER', 'CASHIER', 'KITCHEN_PREP'].includes(role)) throw new BadRequestException('This role requires a branch');
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(actor.role)) throw new ForbiddenException();
    await this.database.transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [email]);
    const target = await client.query<AuthUser>('SELECT * FROM dailywell.users WHERE user_code=$1 AND shop_code=$2 AND is_deleted=FALSE FOR UPDATE', [userCode, actor.shopCode]);
    const user = target.rows[0];
    if (!user) throw new BadRequestException('User not found');
    if (actor.role !== 'SUPER_ADMIN' && (user.role_code === 'SUPER_ADMIN' || role === 'SUPER_ADMIN')) throw new ForbiddenException();
    if (actor.role === 'MANAGER' && (!['CASHIER', 'KITCHEN_PREP'].includes(user.role_code) || !['CASHIER', 'KITCHEN_PREP'].includes(role) || actor.branchCode === 'ALL' || user.branch_scope !== actor.branchCode || branch !== actor.branchCode || active !== user.is_active)) throw new ForbiddenException();
    if (actor.userCode === userCode && (role !== user.role_code || branch !== user.branch_scope || active !== user.is_active)) throw new ForbiddenException('Cannot change own access');
    if (branch !== 'ALL') {
      const found = await client.query('SELECT branch_code FROM dailywell.branches WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE', [actor.shopCode, branch]);
      if (!found.rows.length) throw new BadRequestException('Branch not found');
    }
    const existing = await client.query('SELECT user_code FROM dailywell.users WHERE lower(email)=lower($1) AND user_code<>$2 AND is_deleted=FALSE', [email, userCode]);
    if (existing.rows.length) throw new BadRequestException('Email is already in use');
    const revoke = role !== user.role_code || branch !== user.branch_scope || active !== user.is_active;
    await client.query(
      `UPDATE dailywell.users SET full_name=$1, email=$2, role_code=$3, branch_scope=$4, is_active=$5,
       force_logout_at=CASE WHEN $6 THEN NOW() ELSE force_logout_at END, updated_at=NOW()
       WHERE user_code=$7 AND shop_code=$8 AND is_deleted=FALSE`,
      [fullName, email, role, branch, active, revoke, userCode, actor.shopCode],
    );
    await client.query(`INSERT INTO dailywell.audit_logs (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id) VALUES ($1,NULL,$2,$3,'UPDATE','users',$4)`, [actor.shopCode, actor.userCode, actor.role, userCode]);
    });
    return { updated: true };
  }

  async listUsers(actor: { role: string; shopCode: string; branchCode: string }) {
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(actor.role)) throw new ForbiddenException();
    const result = await this.database.query(
      `SELECT user_code, full_name, email, role_code, branch_scope, is_active, last_login_at
       FROM dailywell.users
       WHERE shop_code=$1 AND is_deleted=FALSE
         AND ($2::text <> 'MANAGER' OR ($3::text <> 'ALL' AND branch_scope=$3 AND role_code IN ('CASHIER', 'KITCHEN_PREP')))
       ORDER BY full_name, user_code`,
      [actor.shopCode, actor.role, actor.branchCode],
    );
    return result.rows;
  }

  async setCredentials(actor: { userCode: string; role: string; shopCode: string; branchCode?: string }, userCode: string, password?: string, pin?: string) {
    if (!['OWNER', 'MANAGER', 'SUPER_ADMIN'].includes(actor.role)) {
      throw new ForbiddenException('Only OWNER, MANAGER or SUPER_ADMIN can set credentials');
    }
    if (!password && !pin) throw new BadRequestException('Password or PIN is required');
    if (password && (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72)) throw new BadRequestException('Invalid password');
    if (pin && (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin))) throw new BadRequestException('PIN must contain 4 to 6 digits');
    await this.database.transaction(async (client) => {
    const target = await client.query<AuthUser>(
      `SELECT user_code, shop_code, branch_scope, full_name, email, role_code,
              password_hash, pin_hash, is_active
       FROM dailywell.users WHERE user_code = $1 AND is_deleted = FALSE FOR UPDATE`,
      [userCode],
    );
    const user = target.rows[0];
    if (!user) throw new BadRequestException('User not found');

    if (actor.role !== 'SUPER_ADMIN' && user.shop_code !== actor.shopCode) {
      throw new ForbiddenException('Cannot set credentials for another shop');
    }
    if (actor.role !== 'SUPER_ADMIN' && user.role_code === 'SUPER_ADMIN') {
      throw new ForbiddenException('Cannot set credentials for a super admin');
    }
    if (actor.role === 'MANAGER') {
      if (!['CASHIER', 'KITCHEN_PREP'].includes(user.role_code)) {
        throw new ForbiddenException('Manager can set credentials only for cashier or kitchen staff');
      }
      if (!actor.branchCode || actor.branchCode === 'ALL' || actor.branchCode !== user.branch_scope) {
        throw new ForbiddenException('Cannot set credentials outside the assigned branch');
      }
    }

    const passwordHash = password ? await bcrypt.hash(password, 12) : null;
    const pinHash = pin ? await bcrypt.hash(pin, 12) : null;

    await client.query(
      `UPDATE dailywell.users
       SET password_hash = COALESCE($2, password_hash),
           pin_hash = COALESCE($3, pin_hash),
           force_logout_at = NOW(), updated_at = NOW()
       WHERE user_code = $1`,
      [userCode, passwordHash, pinHash],
    );
    await client.query(`INSERT INTO dailywell.audit_logs (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id) VALUES ($1,NULL,$2,$3,'SET_CREDENTIALS','users',$4)`, [actor.shopCode, actor.userCode, actor.role, userCode]);
    });
    return { updated: true };
  }

  private issueSession(user: AuthUser, branchCode: string) {
    const payload = {
      sub: user.user_code,
      shopCode: user.shop_code,
      branchCode,
      role: user.role_code,
    };

    const refreshTTL = this.config.get<string>('JWT_REFRESH_TTL', '30d');
    return {
      accessToken: this.jwt.sign(payload),
      refreshToken: this.jwt.sign({ ...payload, type: 'refresh' }, { expiresIn: refreshTTL as any }),
      user: {
        userCode: user.user_code,
        shopCode: user.shop_code,
        branchCode,
        role: user.role_code,
        fullName: user.full_name,
        email: user.email,
      },
    };
  }

}
