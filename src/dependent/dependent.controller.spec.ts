import { AccountRole, Platform } from '@prisma/client';
import { AuthRequestUser } from '../auth/types/auth-request-user.type';
import { DependentController } from './dependent.controller';
import { DependentService } from './dependent.service';

describe('DependentController detail route ownership', () => {
  let service: {
    resolvePatientIdForAccount: jest.Mock;
    findOne: jest.Mock;
    addDependent: jest.Mock;
    updateDependent: jest.Mock;
    removeDependent: jest.Mock;
  };
  let controller: DependentController;

  beforeEach(() => {
    service = {
      resolvePatientIdForAccount: jest.fn(),
      findOne: jest.fn(),
      addDependent: jest.fn(),
      updateDependent: jest.fn(),
      removeDependent: jest.fn(),
    };
    controller = new DependentController(service as unknown as DependentService);
  });

  it('derives the patient owner from the JWT account before reading a dependent', async () => {
    const dependent = { id: 'dependent-1', patientId: 'patient-owner' };
    service.resolvePatientIdForAccount.mockResolvedValue('patient-owner');
    service.findOne.mockResolvedValue(dependent);

    const response = await controller.findOne(
      'dependent-1',
      createUser(AccountRole.PATIENT),
    );

    expect(service.resolvePatientIdForAccount).toHaveBeenCalledWith('account-1');
    expect(service.findOne).toHaveBeenCalledWith('dependent-1', 'patient-owner');
    expect(response.data).toEqual(dependent);
  });

  it('allows an admin to retrieve by dependent id without a patient override', async () => {
    service.findOne.mockResolvedValue({ id: 'dependent-1', patientId: 'patient-2' });

    await controller.findOne('dependent-1', createUser(AccountRole.ADMIN));

    expect(service.resolvePatientIdForAccount).not.toHaveBeenCalled();
    expect(service.findOne).toHaveBeenCalledWith('dependent-1', undefined);
  });

  it('continues to replace a create payload patientId with the JWT owner', async () => {
    service.resolvePatientIdForAccount.mockResolvedValue('patient-owner');
    service.addDependent.mockResolvedValue({ id: 'dependent-1' });

    await controller.addDependent(
      {
        patientId: 'patient-other',
        fullNameEn: 'Child',
        gender: 'MALE',
        relationEn: 'CHILD',
      },
      createUser(AccountRole.PATIENT),
    );

    expect(service.addDependent).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: 'patient-owner' }),
      undefined,
    );
  });

  it('continues to replace an update payload patientId with the JWT owner', async () => {
    service.resolvePatientIdForAccount.mockResolvedValue('patient-owner');
    service.updateDependent.mockResolvedValue({ id: 'dependent-1' });

    await controller.updateDependent(
      'dependent-1',
      { patientId: 'patient-other', fullNameEn: 'Updated Child' },
      createUser(AccountRole.PATIENT),
    );

    expect(service.updateDependent).toHaveBeenCalledWith(
      'dependent-1',
      expect.objectContaining({ patientId: 'patient-owner' }),
      undefined,
    );
  });

  it('continues to scope deletion to the JWT owner', async () => {
    service.resolvePatientIdForAccount.mockResolvedValue('patient-owner');
    service.removeDependent.mockResolvedValue({ id: 'dependent-1' });

    await controller.removeDependent(
      'dependent-1',
      createUser(AccountRole.PATIENT),
    );

    expect(service.removeDependent).toHaveBeenCalledWith(
      'dependent-1',
      'patient-owner',
    );
  });
});

function createUser(role: AccountRole): AuthRequestUser {
  return {
    accountId: 'account-1',
    role,
    sessionId: 'session-1',
    platform: Platform.MOBILE,
  };
}
