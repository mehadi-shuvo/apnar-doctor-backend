import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AccountRole, AccountStatus, DoctorStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountProfileResolverService } from './account-profile-resolver.service';

describe('AccountProfileResolverService', () => {
  let patientFindUnique: jest.Mock;
  let doctorFindUnique: jest.Mock;
  let service: AccountProfileResolverService;

  beforeEach(() => {
    patientFindUnique = jest.fn();
    doctorFindUnique = jest.fn();

    const prisma = {
      patient: {
        findUnique: patientFindUnique,
      },
      doctor: {
        findUnique: doctorFindUnique,
      },
    } as unknown as PrismaService;

    service = new AccountProfileResolverService(prisma);
  });

  it('resolves an active patient account to patient.id', async () => {
    patientFindUnique.mockResolvedValue({
      id: 'patient-1',
      deletedAt: null,
      account: {
        deletedAt: null,
        role: AccountRole.PATIENT,
        status: AccountStatus.ACTIVE,
      },
    });

    await expect(service.resolvePatientIdForAccount('account-1')).resolves.toBe(
      'patient-1',
    );
  });

  it('throws consistently for inactive patient accounts', async () => {
    patientFindUnique.mockResolvedValue({
      id: 'patient-1',
      deletedAt: null,
      account: {
        deletedAt: null,
        role: AccountRole.PATIENT,
        status: AccountStatus.SUSPENDED,
      },
    });

    await expect(
      service.resolvePatientIdForAccount('account-1'),
    ).rejects.toThrow(new ForbiddenException('Patient account is not active'));
  });

  it('throws 404 when a patient profile does not exist', async () => {
    patientFindUnique.mockResolvedValue(null);

    await expect(
      service.resolvePatientIdForAccount('account-1'),
    ).rejects.toThrow(new NotFoundException('Patient profile not found'));
  });

  it('resolves an active doctor account to doctor.id', async () => {
    doctorFindUnique.mockResolvedValue({
      id: 'doctor-1',
      deletedAt: null,
      availabilityStatus: DoctorStatus.ACTIVE,
      account: {
        deletedAt: null,
        role: AccountRole.DOCTOR,
        status: AccountStatus.ACTIVE,
      },
    });

    await expect(service.resolveDoctorIdForAccount('account-1')).resolves.toBe(
      'doctor-1',
    );
  });

  it('throws consistently for inactive doctor accounts', async () => {
    doctorFindUnique.mockResolvedValue({
      id: 'doctor-1',
      deletedAt: null,
      availabilityStatus: DoctorStatus.INACTIVE,
      account: {
        deletedAt: null,
        role: AccountRole.DOCTOR,
        status: AccountStatus.ACTIVE,
      },
    });

    await expect(
      service.resolveDoctorIdForAccount('account-1'),
    ).rejects.toThrow(new ForbiddenException('Doctor account is not active'));
  });
});
