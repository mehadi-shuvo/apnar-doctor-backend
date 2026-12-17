import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountRole, AccountStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  isPermissionKey,
  PermissionKey,
  Permissions,
} from './permissions.constants';

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveEffectivePermissions(
    accountId: string,
  ): Promise<PermissionKey[]> {
    const account = await this.prisma.account.findUnique({
      where: { id: accountId },
      select: {
        role: true,
        status: true,
        deletedAt: true,
        admin: { select: { deletedAt: true } },
        permissions: { select: { permission: { select: { key: true } } } },
      },
    });

    if (
      !account ||
      account.role !== AccountRole.ADMIN ||
      account.status !== AccountStatus.ACTIVE ||
      account.deletedAt ||
      !account.admin ||
      account.admin.deletedAt
    ) {
      return [];
    }

    return account.permissions
      .map(({ permission }) => permission.key)
      .filter(isPermissionKey);
  }

  async hasAll(accountId: string, required: readonly PermissionKey[]) {
    if (required.length === 0) return true;
    const effective = new Set(
      await this.resolveEffectivePermissions(accountId),
    );
    return required.every((permission) => effective.has(permission));
  }

  async assignPermissions(
    actorAccountId: string,
    targetAccountId: string,
    requestedKeys: readonly string[],
  ) {
    const keys = this.validateKeys(requestedKeys);
    this.assertNotSelf(actorAccountId, targetAccountId);

    return this.prisma.$transaction(async (tx) => {
      await this.assertActorCanManage(tx, actorAccountId, keys);
      await this.assertAdminTarget(tx, targetAccountId);

      const permissions = await tx.permission.findMany({
        where: { key: { in: keys } },
        select: { id: true, key: true },
      });
      if (permissions.length !== keys.length) {
        throw new BadRequestException(
          'Permission records are not seeded; run npm run permissions:seed',
        );
      }

      for (const permission of permissions) {
        await tx.accountPermission.upsert({
          where: {
            accountId_permissionId: {
              accountId: targetAccountId,
              permissionId: permission.id,
            },
          },
          update: {},
          create: {
            accountId: targetAccountId,
            permissionId: permission.id,
            grantedByAccountId: actorAccountId,
          },
        });
      }

      return this.resolveAssignedPermissions(tx, targetAccountId);
    });
  }

  async revokePermissions(
    actorAccountId: string,
    targetAccountId: string,
    requestedKeys: readonly string[],
  ) {
    const keys = this.validateKeys(requestedKeys);
    this.assertNotSelf(actorAccountId, targetAccountId);

    return this.prisma.$transaction(
      async (tx) => {
        await this.assertActorCanManage(tx, actorAccountId, []);
        await this.assertAdminTarget(tx, targetAccountId);

        if (keys.includes(Permissions.SYSTEM_USER_PERMISSION_MANAGE)) {
          const otherManagerCount = await tx.account.count({
            where: {
              id: { not: targetAccountId },
              role: AccountRole.ADMIN,
              status: AccountStatus.ACTIVE,
              deletedAt: null,
              admin: { is: { deletedAt: null } },
              permissions: {
                some: {
                  permission: {
                    key: Permissions.SYSTEM_USER_PERMISSION_MANAGE,
                  },
                },
              },
            },
          });
          if (otherManagerCount === 0) {
            throw new BadRequestException(
              'Cannot remove the last active permission manager',
            );
          }
        }

        await tx.accountPermission.deleteMany({
          where: {
            accountId: targetAccountId,
            permission: { key: { in: keys } },
          },
        });

        return this.resolveAssignedPermissions(tx, targetAccountId);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private validateKeys(requestedKeys: readonly string[]): PermissionKey[] {
    const keys = [...new Set(requestedKeys)];
    if (keys.length === 0) {
      throw new BadRequestException('At least one permission is required');
    }
    const unknown = keys.filter((key) => !isPermissionKey(key));
    if (unknown.length) {
      throw new BadRequestException(
        `Unknown permission key: ${unknown.join(', ')}`,
      );
    }
    return keys as PermissionKey[];
  }

  private assertNotSelf(actorAccountId: string, targetAccountId: string) {
    if (actorAccountId === targetAccountId) {
      throw new ForbiddenException(
        'Administrators cannot modify their own permissions',
      );
    }
  }

  private async assertActorCanManage(
    tx: Prisma.TransactionClient,
    actorAccountId: string,
    keysBeingGranted: readonly PermissionKey[],
  ) {
    const actor = await this.resolveAssignedPermissions(
      tx,
      actorAccountId,
      true,
    );
    const effective = new Set(actor);
    if (!effective.has(Permissions.SYSTEM_USER_PERMISSION_MANAGE)) {
      throw new ForbiddenException(
        'Permission management permission is required',
      );
    }
    const unowned = keysBeingGranted.filter((key) => !effective.has(key));
    if (unowned.length) {
      throw new ForbiddenException(
        `Cannot grant permissions you do not possess: ${unowned.join(', ')}`,
      );
    }
  }

  private async assertAdminTarget(
    tx: Prisma.TransactionClient,
    targetAccountId: string,
  ) {
    const target = await tx.account.findUnique({
      where: { id: targetAccountId },
      select: {
        role: true,
        deletedAt: true,
        admin: { select: { deletedAt: true } },
      },
    });
    if (!target) throw new NotFoundException('Target account not found');
    if (
      target.role !== AccountRole.ADMIN ||
      target.deletedAt ||
      !target.admin ||
      target.admin.deletedAt
    ) {
      throw new BadRequestException(
        'Admin permissions can only be assigned to an active Admin profile',
      );
    }
  }

  private async resolveAssignedPermissions(
    tx: Prisma.TransactionClient,
    accountId: string,
    requireActive = false,
  ): Promise<PermissionKey[]> {
    if (requireActive) {
      const account = await tx.account.findFirst({
        where: {
          id: accountId,
          role: AccountRole.ADMIN,
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          admin: { is: { deletedAt: null } },
        },
        select: { id: true },
      });
      if (!account)
        throw new ForbiddenException('Active Admin account is required');
    }

    const assignments = await tx.accountPermission.findMany({
      where: { accountId },
      select: { permission: { select: { key: true } } },
      orderBy: { permission: { key: 'asc' } },
    });
    return assignments
      .map(({ permission }) => permission.key)
      .filter(isPermissionKey);
  }
}
