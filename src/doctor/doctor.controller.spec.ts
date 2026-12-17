import { ForbiddenException } from '@nestjs/common';
import { AccountRole, Platform } from '@prisma/client';
import { AuthRequestUser } from '../auth/types/auth-request-user.type';
import { DoctorController } from './doctor.controller';
import { DoctorService } from './doctor.service';

type DoctorServiceMock = {
  getDoctorCatalog: jest.Mock;
  getDoctorIdForAccount: jest.Mock;
  getDoctorById: jest.Mock;
  getPublicDoctorById: jest.Mock;
  updateProfile: jest.Mock;
  deleteProfile: jest.Mock;
  updateProfessionalInfo: jest.Mock;
  deleteProfessionalInfo: jest.Mock;
};

describe('DoctorController profile route ids', () => {
  let doctorService: DoctorServiceMock;
  let controller: DoctorController;

  beforeEach(() => {
    doctorService = {
      getDoctorCatalog: jest.fn(),
      getDoctorIdForAccount: jest.fn(),
      getDoctorById: jest.fn(),
      getPublicDoctorById: jest.fn(),
      updateProfile: jest.fn(),
      deleteProfile: jest.fn(),
      updateProfessionalInfo: jest.fn(),
      deleteProfessionalInfo: jest.fn(),
    };

    controller = new DoctorController(
      doctorService as unknown as DoctorService,
    );
  });

  it('lets admin fetch a profile using doctor.id', async () => {
    const profile = { id: 'doctor-1' };
    doctorService.getDoctorById.mockResolvedValue(profile);

    await controller.getDoctorById('doctor-1', createUser(AccountRole.ADMIN));

    expect(doctorService.getDoctorById).toHaveBeenCalledWith('doctor-1');
    expect(doctorService.getDoctorIdForAccount).not.toHaveBeenCalled();
  });

  it('lets a patient fetch only the public profile using doctor.id', async () => {
    const profile = { id: 'doctor-1' };
    doctorService.getPublicDoctorById.mockResolvedValue(profile);

    await controller.getDoctorById('doctor-1', createUser(AccountRole.PATIENT));

    expect(doctorService.getPublicDoctorById).toHaveBeenCalledWith('doctor-1');
    expect(doctorService.getDoctorById).not.toHaveBeenCalled();
  });

  it('returns the patient-facing doctor catalog', async () => {
    doctorService.getDoctorCatalog.mockResolvedValue({
      doctors: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });

    await controller.getDoctorCatalog({ page: 1, limit: 20 });

    expect(doctorService.getDoctorCatalog).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
    });
  });

  it('lets a doctor fetch their own profile by matching doctor.id', async () => {
    const profile = { id: 'doctor-1' };
    doctorService.getDoctorIdForAccount.mockResolvedValue('doctor-1');
    doctorService.getDoctorById.mockResolvedValue(profile);

    await controller.getDoctorById('doctor-1', createUser(AccountRole.DOCTOR));

    expect(doctorService.getDoctorIdForAccount).toHaveBeenCalledWith(
      'account-1',
    );
    expect(doctorService.getDoctorById).toHaveBeenCalledWith('doctor-1');
  });

  it('rejects a doctor fetching another doctor profile', async () => {
    doctorService.getDoctorIdForAccount.mockResolvedValue('doctor-own');

    await expect(
      controller.getDoctorById('doctor-other', createUser(AccountRole.DOCTOR)),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(doctorService.getDoctorById).not.toHaveBeenCalled();
  });

  it('rejects a doctor updating another doctor profile', async () => {
    doctorService.getDoctorIdForAccount.mockResolvedValue('doctor-own');

    await expect(
      controller.updateProfile(
        {},
        'doctor-other',
        createUser(AccountRole.DOCTOR),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(doctorService.updateProfile).not.toHaveBeenCalled();
  });
});

function createUser(role: AccountRole): AuthRequestUser {
  return {
    accountId: 'account-1',
    role,
    sessionId: 'session-1',
    platform: Platform.WEB,
  };
}
