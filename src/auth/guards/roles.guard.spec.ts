import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccountRole, Platform } from '@prisma/client';
import { Request } from 'express';
import { AuthRequestUser } from '../types/auth-request-user.type';
import { RolesGuard } from './roles.guard';

type RequestWithOptionalUser = Request & {
  user?: AuthRequestUser;
};

const adminUser: AuthRequestUser = {
  accountId: 'account-1',
  role: AccountRole.ADMIN,
  sessionId: 'session-1',
  platform: Platform.WEB,
};

describe('RolesGuard', () => {
  let getAllAndOverride: jest.Mock;
  let guard: RolesGuard;

  beforeEach(() => {
    getAllAndOverride = jest.fn();
    const reflector = {
      getAllAndOverride,
    } as unknown as Reflector;

    guard = new RolesGuard(reflector);
  });

  it('returns 401 when role metadata exists but user is missing', () => {
    getAllAndOverride.mockReturnValue([AccountRole.ADMIN]);

    expect(() => guard.canActivate(createContext(createRequest()))).toThrow(
      UnauthorizedException,
    );
  });

  it('returns 403 when user role is not allowed', () => {
    getAllAndOverride.mockReturnValue([AccountRole.DOCTOR]);

    expect(() =>
      guard.canActivate(createContext(createRequest(adminUser))),
    ).toThrow(ForbiddenException);
  });

  it('allows a valid authenticated role', () => {
    getAllAndOverride.mockReturnValue([AccountRole.ADMIN]);

    expect(guard.canActivate(createContext(createRequest(adminUser)))).toBe(
      true,
    );
  });
});

function createRequest(user?: AuthRequestUser): RequestWithOptionalUser {
  return {
    user,
  } as RequestWithOptionalUser;
}

function createContext(request: RequestWithOptionalUser): ExecutionContext {
  return {
    getHandler: () => RolesGuard,
    getClass: () => RolesGuard,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}
