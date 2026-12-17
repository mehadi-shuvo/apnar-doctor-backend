import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AccountProfileResolverService } from '../common/services/account-profile-resolver.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { DependentService } from './dependent.service';

describe('DependentService.findOne', () => {
  let findFirst: jest.Mock;
  let service: DependentService;

  beforeEach(() => {
    findFirst = jest.fn();
    service = new DependentService(
      { dependent: { findFirst } } as unknown as PrismaService,
      {} as CloudinaryService,
      {} as AccountProfileResolverService,
    );
  });

  it('returns an active dependent constrained to its owner', async () => {
    const dependent = { id: 'dependent-1', patientId: 'patient-owner' };
    findFirst.mockResolvedValue(dependent);

    await expect(
      service.findOne(' dependent-1 ', 'patient-owner'),
    ).resolves.toEqual(dependent);

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'dependent-1',
          deletedAt: null,
          patientId: 'patient-owner',
        },
      }),
    );
  });

  it('does not disclose another patient’s dependent', async () => {
    findFirst.mockResolvedValue(null);

    await expect(
      service.findOne('dependent-other', 'patient-owner'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ patientId: 'patient-owner' }),
      }),
    );
  });

  it('returns not found for a missing dependent', async () => {
    findFirst.mockResolvedValue(null);

    await expect(service.findOne('missing-dependent')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('permits the existing admin path without an owner filter', async () => {
    findFirst.mockResolvedValue({ id: 'dependent-1', patientId: 'patient-2' });

    await service.findOne('dependent-1');

    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'dependent-1', deletedAt: null },
      }),
    );
  });

  it('rejects an empty dependent identifier before querying', async () => {
    await expect(service.findOne('  ')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(findFirst).not.toHaveBeenCalled();
  });
});
