import { AccountRole, AdminRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminAccountService } from '../services/admin-account.service';

describe('AdminAccountService', () => {
  const prisma = {
    account: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  };
  const service = new AdminAccountService(prisma as unknown as PrismaService);
  const dto = {
    email: 'newadmin@example.com',
    fullNameEn: 'New Admin',
    password: 'TemporaryPassword123!',
  };

  beforeEach(() => jest.clearAllMocks());

  it('creates an Admin with no implicit permissions', async () => {
    prisma.account.create.mockResolvedValue({ id: 'new-account-1' });

    await expect(service.createAdmin('creator-1', dto)).resolves.toEqual({
      id: 'new-account-1',
    });
    // Jest's untyped mock call storage is `any`; cast only at this assertion boundary.
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    const call = prisma.account.create.mock.calls[0]?.[0] as unknown as {
      data: {
        role: AccountRole;
        mustChangePassword: boolean;
        admin: { create: { role: AdminRole } };
        permissions?: unknown;
      };
    };
    expect(call.data.role).toBe(AccountRole.ADMIN);
    expect(call.data.mustChangePassword).toBe(true);
    expect(call.data.admin.create.role).toBe(AdminRole.OPERATIONS_ADMIN);
    expect(call.data.permissions).toBeUndefined();
  });
});
