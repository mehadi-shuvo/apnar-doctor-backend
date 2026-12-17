import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountRole, AccountStatus, DoctorStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AccountProfileResolverService {
  constructor(private readonly prisma: PrismaService) {}

  async resolvePatientIdForAccount(accountId: string): Promise<string> {
    const patient = await this.prisma.patient.findUnique({
      where: {
        accountId,
      },
      select: {
        id: true,
        deletedAt: true,
        account: {
          select: {
            deletedAt: true,
            role: true,
            status: true,
          },
        },
      },
    });

    if (!patient) {
      throw new NotFoundException('Patient profile not found');
    }

    if (
      patient.deletedAt ||
      patient.account.deletedAt ||
      patient.account.role !== AccountRole.PATIENT ||
      patient.account.status !== AccountStatus.ACTIVE
    ) {
      throw new ForbiddenException('Patient account is not active');
    }

    return patient.id;
  }

  async resolveDoctorIdForAccount(accountId: string): Promise<string> {
    const doctor = await this.prisma.doctor.findUnique({
      where: {
        accountId,
      },
      select: {
        id: true,
        deletedAt: true,
        availabilityStatus: true,
        account: {
          select: {
            deletedAt: true,
            role: true,
            status: true,
          },
        },
      },
    });

    if (!doctor) {
      throw new NotFoundException('Doctor profile not found');
    }

    if (
      doctor.deletedAt ||
      doctor.account.deletedAt ||
      doctor.account.role !== AccountRole.DOCTOR ||
      doctor.account.status !== AccountStatus.ACTIVE ||
      doctor.availabilityStatus !== DoctorStatus.ACTIVE
    ) {
      throw new ForbiddenException('Doctor account is not active');
    }

    return doctor.id;
  }
}
