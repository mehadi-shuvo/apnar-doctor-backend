import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccountRole } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { Request } from 'express';
import type { AuthRequestUser } from '../types/auth-request-user.type';

type RequestWithOptionalUser = Request & {
  user?: AuthRequestUser;
};

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<AccountRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!roles?.length) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<RequestWithOptionalUser>();

    if (!request.user) {
      throw new UnauthorizedException('Authenticated user is required');
    }

    if (!roles.includes(request.user.role)) {
      throw new ForbiddenException('You do not have permission');
    }

    return true;
  }
}
