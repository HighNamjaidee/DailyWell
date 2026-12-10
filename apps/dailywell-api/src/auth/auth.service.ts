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
import { nextRunningCode } from '../common/running-numbers.js';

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
    plans: { view: false, create: false, edit: false, delete: 'none' }, tenants: { view: false, create: false, edit: false, delete: 'none' }, themes: { view: false, create: false, edit: false, delete: 'none' }, users: { view: true, create: false, edit: false, delete: 'none' }, branches: { view: true, create: false, edit: false, delete: 'none' }, payment_accounts: { view: true, create: false, edit: false, delete: 'none' }, reports: { view: false, create: false, edit: false, delete: 'none' }, catalog: { view: true, create: false, edit: false, delete: 'none' }, promotions: { view: true, create: false, edit: false, delete: 'none' }, inventory: { view: true, create: false, edit: false, delete: 'none' }, pos: { view: true, create: true, edit: true, delete: 'none' }, delivery: { view: true, create: true, edit: false, delete: 'none' }, members: { view: false, create: true, edit: true, delete: 'none' }, zreport: { view: true, create: true, edit: false, delete: 'none' }, excel: { view: false, create: false, edit: false, delete: 'none' }, audit_logs: { view: false, create: false, edit: false, delete: 'none' },
  },
  KITCHEN_PREP: {
    plans: { view: false, create: false, edit: false, delete: 'none' }, tenants: { view: false, create: false, edit: false, delete: 'none' }, themes: { view: true, create: false, edit: false, delete: 'none' }, users: { view: true, create: false, edit: false, delete: 'none' }, branches: { view: true, create: false, edit: false, delete: 'none' }, payment_accounts: { view: false, create: false, edit: false, delete: 'none' }, reports: { view: false, create: false, edit: false, delete: 'none' }, catalog: { view: true, create: false, edit: false, delete: 'none' }, promotions: { view: true, create: false, edit: false, delete: 'none' }, inventory: { view: true, create: true, edit: true, delete: 'none' }, pos: { view: true, create: false, edit: false, delete: 'none' }, delivery: { view: true, create: false, edit: false, delete: 'none' }, members: { view: false, create: false, edit: false, delete: 'none' }, zreport: { view: false, create: false, edit: false, delete: 'none' }, excel: { view: false, create: false, edit: false, delete: 'none' }, audit_logs: { view: false, create: false, edit: false, delete: 'none' },
  },
};
const DEFAULT_INITIAL_PIN = '000000';

interface AuthUser {
  user_code: string;
  shop_code: string | null;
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
    if (role === 'SUPER_ADMIN' && shopCode) return structuredClone(RBAC_MATRIX.OWNER);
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
    if (user.role_code === 'SUPER_ADMIN') {
      const eligible = await this.database.query<{ shop_code: string }>(
        `SELECT shop_code FROM dailywell.tenants
         WHERE is_deleted=FALSE AND plan_code='PLN-BHOUSE-ALL'
           AND status IN ('ACTIVE','TRIAL')
         ORDER BY shop_name, shop_code LIMIT 1`,
      );
      if (!eligible.rows.length) throw new ForbiddenException('No eligible shop is available');
      await this.database.query(
        `UPDATE dailywell.users SET last_login_at = NOW(), updated_at = NOW()
         WHERE user_code = $1`,
        [user.user_code],
      );
      return this.issueSession(user, 'ALL', eligible.rows[0].shop_code);
    }
    await this.database.query(
      `UPDATE dailywell.users SET last_login_at = NOW(), updated_at = NOW()
       WHERE user_code = $1`,
      [user.user_code],
    );

    return this.issueSession(user, branchCode, user.shop_code ?? undefined);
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

    if (user.role_code === 'SUPER_ADMIN') {
      const eligible = await this.database.query<{ shop_code: string }>(
        `SELECT shop_code FROM dailywell.tenants
         WHERE is_deleted=FALSE AND plan_code='PLN-BHOUSE-ALL'
           AND status IN ('ACTIVE','TRIAL')
         ORDER BY shop_name, shop_code LIMIT 1`,
      );
      if (!eligible.rows.length) throw new ForbiddenException('No eligible shop is available');
      return this.issueSession(user, 'ALL', eligible.rows[0].shop_code);
    }

    return this.issueSession(user, user.branch_scope === 'ALL' ? 'ALL' : user.branch_scope, user.shop_code ?? undefined);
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
       WHERE user_code=$1 AND is_deleted=FALSE`,
      [payload.sub],
    );
    const user = result.rows[0];
    if (!user || !user.is_active) throw new UnauthorizedException('User is inactive');
    if (user.force_logout_at && (!payload.iat || Date.parse(user.force_logout_at) / 1000 > payload.iat)) {
      throw new UnauthorizedException('Session was revoked');
    }
    if (!payload.branchCode) throw new UnauthorizedException('Invalid session scope');
    if (user.role_code === 'SUPER_ADMIN') {
      const tenant = await this.database.query(
        `SELECT shop_code FROM dailywell.tenants
         WHERE shop_code=$1 AND plan_code='PLN-BHOUSE-ALL' AND is_deleted=FALSE
           AND status IN ('ACTIVE','TRIAL')`,
        [payload.shopCode],
      );
      if (!tenant.rows.length) throw new UnauthorizedException('Invalid selected shop');
    } else if (payload.shopCode !== user.shop_code ||
        (user.branch_scope !== 'ALL' && payload.branchCode !== user.branch_scope)) {
      throw new UnauthorizedException('Invalid session scope');
    }
    if (payload.branchCode !== 'ALL') {
      const branch = await this.database.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE`,
        [payload.shopCode, payload.branchCode],
      );
      if (!branch.rows.length) throw new UnauthorizedException('Invalid session branch');
    }

    return this.issueSession(user, payload.branchCode, payload.shopCode);
  }

  async selectableShops(userCode: string, role: string) {
    if (role !== 'SUPER_ADMIN') throw new ForbiddenException('Super Admin required');
    const result = await this.database.query(
      `SELECT shop_code, shop_name, brand_name, status, plan_code
       FROM dailywell.tenants
       WHERE is_deleted=FALSE AND plan_code='PLN-BHOUSE-ALL'
         AND status IN ('ACTIVE','TRIAL')
       ORDER BY shop_name, shop_code`,
    );
    return result.rows;
  }

  async switchShop(userCode: string, role: string, shopCode: string) {
    if (role !== 'SUPER_ADMIN') throw new ForbiddenException('Super Admin required');
    if (!shopCode) throw new BadRequestException('shopCode is required');
    const [userResult, tenant] = await Promise.all([
      this.database.query<AuthUser>(
        `SELECT user_code, shop_code, branch_scope, full_name, email, role_code,
                password_hash, pin_hash, is_active
         FROM dailywell.users WHERE user_code=$1 AND role_code='SUPER_ADMIN' AND is_deleted=FALSE`,
        [userCode],
      ),
      this.database.query(
        `SELECT shop_code, shop_name FROM dailywell.tenants
         WHERE shop_code=$1 AND plan_code='PLN-BHOUSE-ALL' AND is_deleted=FALSE
           AND status IN ('ACTIVE','TRIAL')`,
        [shopCode],
      ),
    ]);
    const user = userResult.rows[0];
    if (!user || !user.is_active) throw new UnauthorizedException();
    if (!tenant.rows.length) throw new ForbiddenException('Shop is not eligible for Super Admin selection');
    return this.issueSession(user, 'ALL', shopCode);
  }

  async switchBranch(
    userCode: string,
    shopCode: string,
    role: string,
    branchCode: string,
    actualRole = role,
    isRoleView = false,
    currentBranchCode?: string,
  ) {
    if (!branchCode) throw new BadRequestException('branchCode is required');
    if (isRoleView && (actualRole !== 'SUPER_ADMIN' ||
        (role !== 'OWNER' && branchCode !== currentBranchCode))) {
      throw new ForbiddenException('Role simulation cannot switch this branch');
    }

    const result = await this.database.query<AuthUser>(
      `SELECT user_code, shop_code, branch_scope, full_name, email, role_code,
              password_hash, pin_hash, is_active
       FROM dailywell.users
       WHERE user_code = $1 AND is_deleted = FALSE
         AND ($2='SUPER_ADMIN' OR shop_code=$3)`,
      [userCode, actualRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : '', shopCode],
    );

    const user = result.rows[0];
    if (!user || !user.is_active) throw new UnauthorizedException();

    if (user.branch_scope !== 'ALL' && user.branch_scope !== branchCode) {
      throw new ForbiddenException('User is not assigned to this branch');
    }

    if (actualRole === 'SUPER_ADMIN') {
      const tenant = await this.database.query(
        `SELECT shop_code FROM dailywell.tenants
         WHERE shop_code=$1 AND plan_code='PLN-BHOUSE-ALL' AND is_deleted=FALSE
           AND status IN ('ACTIVE','TRIAL')`,
        [shopCode],
      );
      if (!tenant.rows.length) throw new ForbiddenException('Shop is not eligible for Super Admin selection');
    }

    if (branchCode !== 'ALL') {
      const branch = await this.database.query(
        `SELECT branch_code FROM dailywell.branches
         WHERE shop_code = $1 AND branch_code = $2 AND is_deleted = FALSE`,
        [shopCode, branchCode],
      );
      if (!branch.rows.length) throw new BadRequestException('Branch not found');
    }

    const session = this.issueSession(user, branchCode, actualRole === 'SUPER_ADMIN' ? shopCode : (user.shop_code ?? ''));
    if (!isRoleView) return session;
    return {
      ...session,
      roleViewAccessToken: this.jwt.sign(
        { sub: userCode, shopCode, branchCode, role, roleView: true },
        { expiresIn: '30m' },
      ),
    };
  }

  async unlockPin(userCode: string, pin: string) {
    await this.verifyPin(userCode, pin);
    return { unlocked: true };
  }

  async posOperators(context: {
    userCode: string;
    shopCode: string;
    branchCode: string;
    role: string;
    actualRole?: string;
  }) {
    if ((!['OWNER', 'MANAGER', 'CASHIER'].includes(context.role) && context.actualRole !== 'SUPER_ADMIN') ||
        !context.shopCode || !context.branchCode || context.branchCode === 'ALL') {
      throw new ForbiddenException('A branch-scoped POS session is required');
    }
    const result = await this.database.query(
      `SELECT user_code, full_name, role_code
       FROM dailywell.users
       WHERE shop_code=$1 AND is_active=TRUE AND is_deleted=FALSE
         AND role_code IN ('OWNER', 'MANAGER', 'CASHIER')
         AND (branch_scope='ALL' OR branch_scope=$2)
       UNION ALL
       SELECT user_code, full_name, $3::varchar AS role_code
       FROM dailywell.users
       WHERE user_code=$4 AND $5::boolean=TRUE
         AND role_code='SUPER_ADMIN' AND is_active=TRUE AND is_deleted=FALSE
       ORDER BY full_name, user_code`,
      [context.shopCode, context.branchCode, context.role, context.userCode, context.actualRole === 'SUPER_ADMIN'],
    );
    return result.rows;
  }

  async unlockPos(
    context: {
      userCode: string;
      shopCode: string;
      branchCode: string;
      role: string;
      actualRole?: string;
      isRoleView?: boolean;
    },
    userCode: string,
    pin: string,
  ) {
    if ((!['OWNER', 'MANAGER', 'CASHIER'].includes(context.role) && context.actualRole !== 'SUPER_ADMIN') ||
        !context.shopCode || !context.branchCode || context.branchCode === 'ALL') {
      throw new ForbiddenException('A branch-scoped POS session is required');
    }
    if (!userCode) throw new BadRequestException('Operator is required');
    if (!/^\d{6}$/.test(pin)) throw new BadRequestException('PIN must contain exactly 6 digits');

    const result = await this.database.query<AuthUser>(
      `SELECT user_code, shop_code, branch_scope, full_name, email, role_code,
              password_hash, pin_hash, is_active
       FROM dailywell.users
       WHERE user_code=$1 AND is_deleted=FALSE AND is_active=TRUE
         AND (
           (shop_code=$2 AND role_code IN ('OWNER', 'MANAGER', 'CASHIER')
            AND (branch_scope='ALL' OR branch_scope=$3))
           OR (user_code=$1 AND role_code='SUPER_ADMIN' AND $4::boolean=TRUE AND $5::boolean=TRUE)
         )`,
      [
        userCode,
        context.shopCode,
        context.branchCode,
        context.actualRole === 'SUPER_ADMIN',
        userCode === context.userCode,
      ],
    );
    const operator = result.rows[0];
    if (!operator?.pin_hash || !(await bcrypt.compare(pin, operator.pin_hash))) {
      throw new ForbiddenException('Invalid operator or PIN');
    }

    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id)
       VALUES ($1,$2,$3,$4,'POS_OPERATOR_SWITCH','users',$5)`,
      [context.shopCode, context.branchCode, context.userCode, context.role, userCode],
    );
    const session = this.issueSession(operator, context.branchCode, context.shopCode);
    if (operator.role_code !== 'SUPER_ADMIN' || !context.isRoleView) return session;
    return {
      ...session,
      roleViewAccessToken: this.jwt.sign(
        {
          sub: context.userCode,
          shopCode: context.shopCode,
          branchCode: context.branchCode,
          role: context.role,
          roleView: true,
        },
        { expiresIn: '30m' },
      ),
    };
  }

  async startRoleView(
    context: { userCode: string; shopCode: string; branchCode: string; role: string; actualRole?: string; isRoleView?: boolean },
    pin: string,
    role: string,
  ) {
    if (context.actualRole !== 'SUPER_ADMIN' || context.role !== 'SUPER_ADMIN' || context.isRoleView) {
      throw new ForbiddenException('Super Admin required');
    }
    if (!['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN_PREP'].includes(role)) {
      throw new BadRequestException('Invalid role view');
    }
    await this.verifyPin(context.userCode, pin);
    if (!context.shopCode) throw new BadRequestException('Select a shop before starting role simulation');
    if (role !== 'OWNER' && context.branchCode === 'ALL') {
      throw new BadRequestException('Select a branch before simulating this role');
    }
    const tenant = await this.database.query(
      `SELECT shop_code FROM dailywell.tenants
       WHERE shop_code=$1 AND plan_code='PLN-BHOUSE-ALL' AND is_deleted=FALSE
         AND status IN ('ACTIVE','TRIAL')`,
      [context.shopCode],
    );
    if (!tenant.rows.length) throw new ForbiddenException('Invalid selected shop');
    if (context.branchCode !== 'ALL') {
      const branch = await this.database.query(
        'SELECT branch_code FROM dailywell.branches WHERE shop_code=$1 AND branch_code=$2 AND is_deleted=FALSE',
        [context.shopCode, context.branchCode],
      );
      if (!branch.rows.length) throw new BadRequestException('Invalid selected branch');
    }
    const token = this.jwt.sign(
      {
        sub: context.userCode,
        shopCode: context.shopCode,
        branchCode: context.branchCode,
        role,
        roleView: true,
      },
      { expiresIn: '30m' },
    );
    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id, after_data)
       VALUES ($1,$2,$3,'SUPER_ADMIN','START_ROLE_SIMULATION','users',$3,$4::jsonb)`,
      [context.shopCode, context.branchCode, context.userCode, JSON.stringify({ role, expires_in_seconds: 1800 })],
    );
    return { accessToken: token, role, expiresInSeconds: 1800 };
  }

  async stopRoleView(
    context: { userCode: string; shopCode: string; branchCode: string; role: string; actualRole?: string },
    pin: string,
  ) {
    if (context.actualRole !== 'SUPER_ADMIN' || context.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Super Admin required');
    }
    await this.verifyPin(context.userCode, pin);
    await this.database.query(
      `INSERT INTO dailywell.audit_logs
       (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id)
       VALUES ($1,$2,$3,'SUPER_ADMIN','STOP_ROLE_SIMULATION','users',$3)`,
      [context.shopCode, context.branchCode, context.userCode],
    );
    return { stopped: true };
  }

  private async verifyPin(userCode: string, pin: string) {
    if (!/^\d{6}$/.test(pin)) throw new BadRequestException('PIN must contain exactly 6 digits');

    const result = await this.database.query<Pick<AuthUser, 'pin_hash' | 'is_active'>>(
      `SELECT pin_hash, is_active FROM dailywell.users
       WHERE user_code = $1 AND is_deleted = FALSE`,
      [userCode],
    );
    const user = result.rows[0];
    if (!user || !user.is_active || !user.pin_hash) throw new UnauthorizedException();
    if (!(await bcrypt.compare(pin, user.pin_hash))) throw new UnauthorizedException('Invalid PIN');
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
    const passwordHash = await bcrypt.hash(password, 12);
    const pinHash = await bcrypt.hash(DEFAULT_INITIAL_PIN, 12);
    const userCode = await this.database.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [email]);
      const existing = await client.query('SELECT user_code FROM dailywell.users WHERE lower(email)=lower($1) AND is_deleted=FALSE', [email]);
      if (existing.rows.length) throw new BadRequestException('Email is already in use');
      const userCode = await nextRunningCode(client, actor.shopCode, 'employee');
      await client.query(
        `INSERT INTO dailywell.users (user_code, shop_code, branch_scope, full_name, email, role_code, password_hash, pin_hash)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [userCode, actor.shopCode, branch, fullName, email, role, passwordHash, pinHash],
      );
      await client.query(`INSERT INTO dailywell.audit_logs (shop_code, branch_code, actor_user_code, actor_role_code, action_type, target_table, target_id) VALUES ($1,NULL,$2,$3,'CREATE','users',$4)`, [actor.shopCode, actor.userCode, actor.role, userCode]);
      return userCode;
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
    if (pin && (typeof pin !== 'string' || !/^\d{6}$/.test(pin))) throw new BadRequestException('PIN must contain exactly 6 digits');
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

  private issueSession(user: AuthUser, branchCode: string, effectiveShopCode = user.shop_code ?? '') {
    const payload = {
      sub: user.user_code,
      shopCode: effectiveShopCode,
      branchCode,
      role: user.role_code,
    };

    const refreshTTL = this.config.get<string>('JWT_REFRESH_TTL', '30d');
    return {
      accessToken: this.jwt.sign(payload),
      refreshToken: this.jwt.sign({ ...payload, type: 'refresh' }, { expiresIn: refreshTTL as any }),
      user: {
        userCode: user.user_code,
        shopCode: effectiveShopCode,
        branchCode,
        role: user.role_code,
        fullName: user.full_name,
        email: user.email,
      },
    };
  }

}
