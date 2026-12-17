import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AccountRole, AccountStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { Permissions } from '../permissions.constants';
import { PermissionsService } from '../permissions.service';

describe('PermissionsService', () => {
  const tx = {
    account: { findFirst: jest.fn(), findUnique: jest.fn(), count: jest.fn() },
    permission: { findMany: jest.fn() },
    accountPermission: {
      findMany: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const prisma = {
    account: { findUnique: jest.fn() },
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
      Promise.resolve(callback(tx)),
    ),
  };
  const service = new PermissionsService(prisma as unknown as PrismaService);

  beforeEach(() => jest.clearAllMocks());

  it.each([AccountStatus.SUSPENDED, AccountStatus.PENDING_VERIFICATION])(
    'returns no effective permissions for %s accounts',
    async (status) => {
      prisma.account.findUnique.mockResolvedValue({
        role: AccountRole.ADMIN,
        status,
        deletedAt: null,
        admin: { deletedAt: null },
        permissions: [{ permission: { key: Permissions.DOCTOR_VIEW } }],
      });
      await expect(
        service.resolveEffectivePermissions('admin-1'),
      ).resolves.toEqual([]);
    },
  );

  it('prevents duplicate permission assignment', async () => {
    tx.account.findFirst.mockResolvedValue({ id: 'actor-1' });
    tx.account.findUnique.mockResolvedValue({
      role: AccountRole.ADMIN,
      deletedAt: null,
      admin: { deletedAt: null },
    });
    tx.accountPermission.findMany
      .mockResolvedValueOnce([
        { permission: { key: Permissions.SYSTEM_USER_PERMISSION_MANAGE } },
        { permission: { key: Permissions.DOCTOR_VIEW } },
      ])
      .mockResolvedValueOnce([
        { permission: { key: Permissions.DOCTOR_VIEW } },
      ]);
    tx.permission.findMany.mockResolvedValue([
      { id: 'permission-1', key: Permissions.DOCTOR_VIEW },
    ]);

    await service.assignPermissions('actor-1', 'target-1', [
      Permissions.DOCTOR_VIEW,
      Permissions.DOCTOR_VIEW,
    ]);
    expect(tx.accountPermission.upsert).toHaveBeenCalledTimes(1);
  });

  it('rejects an unknown permission key', async () => {
    await expect(
      service.assignPermissions('actor-1', 'target-1', ['unknown.permission']),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('prevents an Admin granting a permission they do not possess', async () => {
    tx.account.findFirst.mockResolvedValue({ id: 'actor-1' });
    tx.accountPermission.findMany.mockResolvedValue([
      { permission: { key: Permissions.SYSTEM_USER_PERMISSION_MANAGE } },
    ]);
    await expect(
      service.assignPermissions('actor-1', 'target-1', [
        Permissions.DOCTOR_CREATE,
      ]),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(tx.accountPermission.upsert).not.toHaveBeenCalled();
  });

  it('prevents an Admin modifying their own permissions', async () => {
    await expect(
      service.assignPermissions('actor-1', 'actor-1', [
        Permissions.DOCTOR_VIEW,
      ]),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('prevents removal of the last permission manager', async () => {
    tx.account.findFirst.mockResolvedValue({ id: 'actor-1' });
    tx.account.findUnique.mockResolvedValue({
      role: AccountRole.ADMIN,
      deletedAt: null,
      admin: { deletedAt: null },
    });
    tx.accountPermission.findMany.mockResolvedValue([
      { permission: { key: Permissions.SYSTEM_USER_PERMISSION_MANAGE } },
    ]);
    tx.account.count.mockResolvedValue(0);

    await expect(
      service.revokePermissions('actor-1', 'target-1', [
        Permissions.SYSTEM_USER_PERMISSION_MANAGE,
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.accountPermission.deleteMany).not.toHaveBeenCalled();
  });
});
