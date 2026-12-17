import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Permissions } from '../permissions.constants';
import { PermissionsGuard } from '../permissions.guard';
import { PermissionsService } from '../permissions.service';

describe('PermissionsGuard', () => {
  const reflector = { getAllAndMerge: jest.fn() };
  const permissionsService = { hasAll: jest.fn() };
  const guard = new PermissionsGuard(
    reflector as unknown as Reflector,
    permissionsService as unknown as PermissionsService,
  );
  const context = {
    getHandler: jest.fn(),
    getClass: jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({ user: { accountId: 'admin-1' } }),
    }),
  } as unknown as ExecutionContext;

  beforeEach(() => jest.clearAllMocks());

  it('allows a route without permission metadata', async () => {
    reflector.getAllAndMerge.mockReturnValue(undefined);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(permissionsService.hasAll).not.toHaveBeenCalled();
  });

  it('allows an account with all required permissions', async () => {
    const required = [Permissions.DOCTOR_CREATE, Permissions.DOCTOR_UPDATE];
    reflector.getAllAndMerge.mockReturnValue(required);
    permissionsService.hasAll.mockResolvedValue(true);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(permissionsService.hasAll).toHaveBeenCalledWith('admin-1', required);
  });

  it('rejects an account missing one required permission', async () => {
    reflector.getAllAndMerge.mockReturnValue([
      Permissions.DOCTOR_CREATE,
      Permissions.DOCTOR_UPDATE,
    ]);
    permissionsService.hasAll.mockResolvedValue(false);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('does not convert database failures into ForbiddenException', async () => {
    const databaseError = new Error('database unavailable');
    reflector.getAllAndMerge.mockReturnValue([Permissions.DOCTOR_VIEW]);
    permissionsService.hasAll.mockRejectedValue(databaseError);
    await expect(guard.canActivate(context)).rejects.toBe(databaseError);
  });
});
