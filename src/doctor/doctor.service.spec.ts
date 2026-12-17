import { NotFoundException } from '@nestjs/common';
import { AccountRole } from '@prisma/client';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { PrismaService } from '../prisma/prisma.service';
import { DoctorService } from './doctor.service';

describe('DoctorService profile ids', () => {
  let doctorFindUnique: jest.Mock;
  let doctorFindFirst: jest.Mock;
  let doctorFindMany: jest.Mock;
  let doctorCount: jest.Mock;
  let service: DoctorService;

  beforeEach(() => {
    doctorFindUnique = jest.fn();
    doctorFindFirst = jest.fn();
    doctorFindMany = jest.fn();
    doctorCount = jest.fn();

    const prisma = {
      doctor: {
        findUnique: doctorFindUnique,
        findFirst: doctorFindFirst,
        findMany: doctorFindMany,
        count: doctorCount,
      },
      $transaction: jest.fn((operations: Array<Promise<unknown>>) =>
        Promise.all(operations),
      ),
    } as unknown as PrismaService;

    service = new DoctorService(prisma, {} as CloudinaryService);
  });

  it('fetches a doctor profile by doctor.id', async () => {
    const doctor = {
      id: 'doctor-1',
      specializations: [],
      qualifications: [],
    };
    doctorFindUnique.mockResolvedValue(doctor);

    await expect(service.getDoctorById(' doctor-1 ')).resolves.toBe(doctor);

    expect(doctorFindUnique).toHaveBeenCalledWith({
      where: { id: 'doctor-1' },
      include: {
        specializations: {
          orderBy: [{ isPrimary: 'desc' }, { specializationEn: 'asc' }],
        },
        qualifications: {
          orderBy: [{ year: 'desc' }, { degreeEn: 'asc' }],
        },
      },
    });
  });

  it('returns 404 for a missing doctor.id', async () => {
    doctorFindUnique.mockResolvedValue(null);

    await expect(service.getDoctorById('missing-doctor')).rejects.toThrow(
      new NotFoundException('Doctor profile not found'),
    );
  });

  it('returns 404 when a public doctor is deleted or inactive', async () => {
    doctorFindFirst.mockResolvedValue(null);

    await expect(service.getPublicDoctorById('doctor-1')).rejects.toThrow(
      new NotFoundException('Doctor profile not found'),
    );
  });

  it('returns a bounded, deterministic active doctor catalog', async () => {
    doctorFindMany.mockResolvedValue([{ id: 'doctor-1' }]);
    doctorCount.mockResolvedValue(1);

    await expect(
      service.getDoctorCatalog({
        search: 'rahman',
        specialization: 'cardio',
        language: 'Bangla',
        page: 2,
        limit: 20,
      }),
    ).resolves.toEqual({
      doctors: [{ id: 'doctor-1' }],
      pagination: { page: 2, limit: 20, total: 1, totalPages: 1 },
    });

    expect(doctorFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ fullNameEn: 'asc' }, { id: 'asc' }],
        skip: 20,
        take: 20,
      }),
    );
    expect(JSON.stringify(doctorFindMany.mock.calls)).not.toContain(
      '"accountId"',
    );
  });

  it('resolves authenticated doctor account id to doctor.id', async () => {
    doctorFindUnique.mockResolvedValue({
      id: 'doctor-1',
      account: {
        role: AccountRole.DOCTOR,
        status: 'ACTIVE',
        deletedAt: null,
      },
    });

    await expect(service.getDoctorIdForAccount(' account-1 ')).resolves.toBe(
      'doctor-1',
    );

    expect(doctorFindUnique).toHaveBeenCalledWith({
      where: { accountId: 'account-1' },
      include: { account: true },
    });
  });
});
