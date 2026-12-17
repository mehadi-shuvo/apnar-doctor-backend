import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { AccountRole, AccountStatus, AdminRole, Prisma } from '@prisma/client';
import bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateAdminDto } from '../dto/create-admin.dto';

@Injectable()
export class AdminAccountService {
  constructor(private readonly prisma: PrismaService) {}

  async createAdmin(_creatorAccountId: string, dto: CreateAdminDto) {
    const email = dto.email.trim().toLowerCase();
    const mobileNumber = dto.mobileNumber
      ? this.normalizeBdPhone(dto.mobileNumber.trim())
      : undefined;
    const fullNameEn = dto.fullNameEn.trim();

    if (!fullNameEn)
      throw new BadRequestException('fullNameEn cannot be empty');
    if (mobileNumber && !/^\+8801[3-9]\d{8}$/.test(mobileNumber)) {
      throw new BadRequestException('Invalid Bangladesh mobile number');
    }

    try {
      const passwordHash = await bcrypt.hash(dto.password, 12);
      return await this.prisma.account.create({
        data: {
          email,
          mobileNumber,
          passwordHash,
          role: AccountRole.ADMIN,
          status: AccountStatus.ACTIVE,
          isEmailVerified: true,
          mustChangePassword: true,
          admin: {
            create: {
              fullNameEn,
              fullNameBn: dto.fullNameBn?.trim() || null,
              role: AdminRole.OPERATIONS_ADMIN,
            },
          },
        },
        select: {
          id: true,
          email: true,
          mobileNumber: true,
          role: true,
          status: true,
          mustChangePassword: true,
          createdAt: true,
          admin: {
            select: {
              id: true,
              fullNameEn: true,
              fullNameBn: true,
              role: true,
            },
          },
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Email or mobile number is already registered',
        );
      }
      throw new InternalServerErrorException('Failed to create Admin account');
    }
  }

  private normalizeBdPhone(phone: string) {
    if (phone.startsWith('+880')) return phone;
    if (phone.startsWith('880')) return `+${phone}`;
    if (phone.startsWith('01')) return `+88${phone}`;
    return phone;
  }
}
