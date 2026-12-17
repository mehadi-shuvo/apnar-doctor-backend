import { ConflictException } from '@nestjs/common';
import { AccountRole, AccountStatus, DoctorStatus } from '@prisma/client';
import { AccountProfileResolverService } from '../common/services/account-profile-resolver.service';
import { DoctorsScheduleService } from './doctors-schedule.service';

describe('DoctorsScheduleService appointment conflict protection', () => {
  it('rejects a leave override that conflicts with an active appointment', async () => {
    const prisma = {
      account: {
        findUnique: jest.fn().mockResolvedValue({
          role: AccountRole.ADMIN,
          status: AccountStatus.ACTIVE,
          deletedAt: null,
          admin: { id: 'admin-profile-1', deletedAt: null },
        }),
      },
      doctor: {
        findUnique: jest.fn().mockResolvedValue({
          deletedAt: null,
          availabilityStatus: DoctorStatus.ACTIVE,
          account: {
            role: AccountRole.DOCTOR,
            status: AccountStatus.ACTIVE,
            deletedAt: null,
          },
        }),
      },
      doctorScheduleOverride: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      appointment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'appointment-1',
            slotStartTime: '09:00',
            slotEndTime: '09:15',
          },
        ]),
      },
    };
    const service = new DoctorsScheduleService(
      prisma as unknown as ConstructorParameters<
        typeof DoctorsScheduleService
      >[0],
      {} as AccountProfileResolverService,
    );

    await expect(
      service.createScheduleOverride('doctor-1', {
        adminAccountId: 'admin-account-1',
        overrideDate: '2030-01-01',
        isUnavailable: true,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.doctorScheduleOverride.create).not.toHaveBeenCalled();
  });
});
