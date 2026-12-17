import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthRequestUser } from '../types/auth-request-user.type';
import type { PermissionKey } from './permissions.constants';
import { PermissionsService } from './permissions.service';
import { REQUIRED_PERMISSIONS_KEY } from './require-permissions.decorator';

type AuthenticatedHttpRequest = Request & { user?: AuthRequestUser };

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissionsService: PermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const metadata = this.reflector.getAllAndMerge<PermissionKey[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    const required = metadata ? [...new Set(metadata)] : [];
    if (!required?.length) return true;

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedHttpRequest>();
    if (!request.user) {
      throw new UnauthorizedException('Authenticated user is required');
    }

    if (
      !(await this.permissionsService.hasAll(request.user.accountId, required))
    ) {
      throw new ForbiddenException('Required permission is missing');
    }
    return true;
  }
}
