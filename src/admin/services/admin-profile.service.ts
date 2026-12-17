import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AccountRole, AccountStatus, Prisma } from '@prisma/client';
import bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { ChangeAdminPasswordDto } from '../dto/change-admin-password.dto';
import { UpdateAdminProfileDto } from '../dto/update-admin-profile.dto';

const ADMIN_PROFILE_SELECT = Prisma.validator<Prisma.AccountSelect>()({
  id: true,
  email: true,
  mobileNumber: true,
  role: true,
  status: true,
  preferredLang: true,
  isMobileVerified: true,
  isEmailVerified: true,
  lastLoginAt: true,
  passwordChangedAt: true,
  mustChangePassword: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  admin: {
    select: {
      id: true,
      employeeId: true,
      fullNameEn: true,
      fullNameBn: true,
      role: true,
      createdAt: true,
      updatedAt: true,
      deletedAt: true,
    },
  },
});

type AdminProfileRecord = Prisma.AccountGetPayload<{
  select: typeof ADMIN_PROFILE_SELECT;
}>;

@Injectable()
export class AdminProfileService {
  constructor(private readonly prisma: PrismaService) {}

  async getOwnProfile(accountId: string) {
    const account = await this.prisma.account.findUnique({
      where: { id: this.normalizeRequiredId(accountId) },
      select: ADMIN_PROFILE_SELECT,
    });

    return this.toProfileResponse(this.assertActiveAdminProfile(account));
  }

  async updateOwnProfile(accountId: string, dto: UpdateAdminProfileDto) {
    const normalizedAccountId = this.normalizeRequiredId(accountId);
    const current = await this.prisma.account.findUnique({
      where: { id: normalizedAccountId },
      select: ADMIN_PROFILE_SELECT,
    });
    this.assertActiveAdminProfile(current);

    const fullNameEn = dto.fullNameEn?.trim();
    if (dto.fullNameEn !== undefined && !fullNameEn) {
      throw new BadRequestException('fullNameEn cannot be empty');
    }

    const email = dto.email?.trim().toLowerCase();
    const mobileNumber = dto.mobileNumber
      ? this.normalizeBdPhone(dto.mobileNumber.trim())
      : undefined;

    if (mobileNumber && !/^\+8801[3-9]\d{8}$/.test(mobileNumber)) {
      throw new BadRequestException('Invalid Bangladesh mobile number');
    }

    if (Object.keys(dto).length === 0) {
      throw new BadRequestException('No profile data provided for update');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        if (
          email !== undefined ||
          mobileNumber !== undefined ||
          dto.preferredLang !== undefined
        ) {
          await tx.account.update({
            where: { id: normalizedAccountId },
            data: {
              ...(email !== undefined ? { email } : {}),
              ...(mobileNumber !== undefined ? { mobileNumber } : {}),
              ...(dto.preferredLang !== undefined
                ? { preferredLang: dto.preferredLang }
                : {}),
            },
          });
        }

        if (dto.fullNameEn !== undefined || dto.fullNameBn !== undefined) {
          await tx.admin.update({
            where: { accountId: normalizedAccountId },
            data: {
              ...(fullNameEn !== undefined ? { fullNameEn } : {}),
              ...(dto.fullNameBn !== undefined
                ? { fullNameBn: dto.fullNameBn.trim() || null }
                : {}),
            },
          });
        }

        const updated = await tx.account.findUnique({
          where: { id: normalizedAccountId },
          select: ADMIN_PROFILE_SELECT,
        });

        return this.toProfileResponse(this.assertActiveAdminProfile(updated));
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          if (this.isUniqueTarget(error, 'email')) {
            throw new ConflictException('Email is already registered');
          }
          if (this.isUniqueTarget(error, 'mobileNumber')) {
            throw new ConflictException('Mobile number is already registered');
          }
          throw new ConflictException('Profile conflicts with existing data');
        }
        if (error.code === 'P2025') {
          throw new NotFoundException('Admin profile not found');
        }
      }

      throw new InternalServerErrorException('Failed to update Admin profile');
    }
  }

  async changePassword(
    accountId: string,
    currentSessionId: string,
    dto: ChangeAdminPasswordDto,
  ) {
    const normalizedAccountId = this.normalizeRequiredId(accountId);
    const account = await this.prisma.account.findUnique({
      where: { id: normalizedAccountId },
      include: { admin: true },
    });

    this.assertActiveAdminAccount(account);

    if (
      !account.passwordHash ||
      !(await bcrypt.compare(dto.currentPassword, account.passwordHash))
    ) {
      throw new UnauthorizedException('Current credentials are invalid');
    }

    if (await bcrypt.compare(dto.newPassword, account.passwordHash)) {
      throw new BadRequestException(
        'New password must be different from the current password',
      );
    }

    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    const passwordChangedAt = new Date();

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await tx.account.update({
          where: { id: normalizedAccountId },
          data: {
            passwordHash,
            passwordChangedAt,
            mustChangePassword: false,
          },
        });

        const revoked = await tx.session.updateMany({
          where: {
            accountId: normalizedAccountId,
            id: { not: currentSessionId },
            revokedAt: null,
          },
          data: { revokedAt: passwordChangedAt },
        });

        return { revokedOtherSessions: revoked.count };
      });

      return {
        passwordChangedAt,
        currentSessionRetained: true,
        ...result,
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('Admin account not found');
      }
      throw new InternalServerErrorException('Failed to change password');
    }
  }

  private assertActiveAdminProfile(
    account: AdminProfileRecord | null,
  ): AdminProfileRecord {
    this.assertActiveAdminAccount(account);
    return account;
  }

  private toProfileResponse(account: AdminProfileRecord) {
    const { deletedAt: accountDeletedAt, admin, ...safeAccount } = account;
    const { deletedAt: adminDeletedAt, ...safeAdmin } = admin!;
    void accountDeletedAt;
    void adminDeletedAt;
    return { ...safeAccount, admin: safeAdmin };
  }

  private assertActiveAdminAccount<
    T extends {
      role: AccountRole;
      status: AccountStatus;
      deletedAt?: Date | null;
      admin: { deletedAt?: Date | null } | null;
    },
  >(account: T | null): asserts account is T {
    if (!account || !account.admin) {
      throw new NotFoundException('Admin profile not found');
    }
    if (
      account.role !== AccountRole.ADMIN ||
      account.status !== AccountStatus.ACTIVE ||
      account.deletedAt ||
      account.admin.deletedAt
    ) {
      throw new ForbiddenException('Active Admin account is required');
    }
  }

  private normalizeRequiredId(accountId: string) {
    const value = accountId?.trim();
    if (!value) {
      throw new UnauthorizedException('Authenticated account is required');
    }
    return value;
  }

  private normalizeBdPhone(phone: string) {
    if (phone.startsWith('+880')) return phone;
    if (phone.startsWith('880')) return `+${phone}`;
    if (phone.startsWith('01')) return `+88${phone}`;
    return phone;
  }

  private isUniqueTarget(
    error: Prisma.PrismaClientKnownRequestError,
    field: string,
  ) {
    const target = error.meta?.target;
    return Array.isArray(target) && target.includes(field);
  }
}
