import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';

@Injectable()
export class OwnerOnlyGuard implements CanActivate {
  constructor(private readonly database: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    if (request.user?.role === 'SUPER_ADMIN') {
      const tenant = await this.database.query(
        'SELECT plan_code FROM dailywell.tenants WHERE shop_code=$1 AND is_deleted=FALSE',
        [request.user.shopCode],
      );
      if (tenant.rows[0]?.plan_code === 'PLN-BHOUSE-ALL') return true;
    }
    if (request.user?.role !== 'OWNER') {
      throw new ForbiddenException('Only the OWNER of this shop can change this setting');
    }
    return true;
  }
}
