import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CompleteDoctorProfileDto } from './dto/completeDoctorProfile.dto';
import {
  DoctorQualificationInputDto,
  DoctorSpecializationInputDto,
  UpdateDoctorProfessionalInfoDto,
} from './dto/update-doctor-professional-info.dto';
import {
  Account,
  AccountRole,
  AccountStatus,
  DoctorStatus,
  Prisma,
} from '@prisma/client';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import type { MulterUploadedFile } from '../common/types/uploaded-file.type';
import { DoctorCatalogQueryDto } from './dto/doctor-catalog-query.dto';

const PUBLIC_DOCTOR_SELECT = Prisma.validator<Prisma.DoctorSelect>()({
  id: true,
  fullNameEn: true,
  fullNameBn: true,
  availabilityStatus: true,
  photoUrl: true,
  bioEn: true,
  bioBn: true,
  registrationNo: true,
  yearsOfExperience: true,
  consultationFee: true,
  languagesSpoken: true,
  specializations: {
    select: {
      id: true,
      specializationEn: true,
      specializationBn: true,
      isPrimary: true,
    },
    orderBy: [{ isPrimary: 'desc' }, { specializationEn: 'asc' }],
  },
  qualifications: {
    select: {
      id: true,
      degreeEn: true,
      degreeBn: true,
      institution: true,
      year: true,
    },
    orderBy: [{ year: 'desc' }, { degreeEn: 'asc' }],
  },
});

type NormalizedSpecialization = {
  id?: string;
  specializationEn: string;
  specializationBn?: string | null;
  isPrimary?: boolean;
};

type NormalizedQualification = {
  id?: string;
  degreeEn: string;
  degreeBn?: string | null;
  institution?: string | null;
  year?: number;
};

@Injectable()
export class DoctorService {
  constructor(
    private readonly PrismaClient: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  async getDoctorCatalog(query: DoctorCatalogQueryDto) {
    const search = query.search?.trim();
    const specialization = query.specialization?.trim();
    const language = query.language?.trim();
    const where: Prisma.DoctorWhereInput = {
      deletedAt: null,
      availabilityStatus: DoctorStatus.ACTIVE,
      account: {
        role: AccountRole.DOCTOR,
        status: AccountStatus.ACTIVE,
        deletedAt: null,
      },
      ...(search
        ? {
            OR: [
              { fullNameEn: { contains: search, mode: 'insensitive' } },
              { fullNameBn: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(specialization
        ? {
            specializations: {
              some: {
                OR: [
                  {
                    specializationEn: {
                      contains: specialization,
                      mode: 'insensitive',
                    },
                  },
                  {
                    specializationBn: {
                      contains: specialization,
                      mode: 'insensitive',
                    },
                  },
                ],
              },
            },
          }
        : {}),
      ...(language ? { languagesSpoken: { has: language } } : {}),
    };
    const [doctors, total] = await this.PrismaClient.$transaction([
      this.PrismaClient.doctor.findMany({
        where,
        select: PUBLIC_DOCTOR_SELECT,
        orderBy: [{ fullNameEn: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.PrismaClient.doctor.count({ where }),
    ]);

    return {
      doctors,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getPublicDoctorById(doctorId: string) {
    const normalizedDoctorId = doctorId?.trim();

    if (!normalizedDoctorId) {
      throw new BadRequestException('Doctor id is required');
    }

    const doctor = await this.PrismaClient.doctor.findFirst({
      where: {
        id: normalizedDoctorId,
        deletedAt: null,
        availabilityStatus: DoctorStatus.ACTIVE,
        account: {
          role: AccountRole.DOCTOR,
          status: AccountStatus.ACTIVE,
          deletedAt: null,
        },
      },
      select: PUBLIC_DOCTOR_SELECT,
    });

    if (!doctor) {
      throw new NotFoundException('Doctor profile not found');
    }

    return doctor;
  }

  async getDoctorIdForAccount(accountId: string) {
    const normalizedAccountId = accountId?.trim();

    if (!normalizedAccountId) {
      throw new BadRequestException('Account id is required');
    }

    const doctor = await this.PrismaClient.doctor.findUnique({
      where: {
        accountId: normalizedAccountId,
      },
      include: {
        account: true,
      },
    });

    if (!doctor) {
      throw new NotFoundException('Doctor profile not found');
    }

    this.assertDoctorAccountCanManageProfile(doctor.account);

    return doctor.id;
  }

  async updateProfile(
    doctorId: string,
    dto: CompleteDoctorProfileDto,
    file?: MulterUploadedFile,
  ) {
    const normalizedDoctorId = doctorId?.trim();

    if (!normalizedDoctorId) {
      throw new BadRequestException('Doctor id is required');
    }

    const fullNameEn = dto.fullNameEn?.trim();

    if (dto.fullNameEn !== undefined && !fullNameEn) {
      throw new BadRequestException('fullNameEn cannot be empty');
    }

    try {
      const doctor = await this.PrismaClient.doctor.findUnique({
        where: {
          id: normalizedDoctorId,
        },
        include: {
          account: true,
        },
      });

      if (!doctor) {
        throw new NotFoundException('Doctor profile not found');
      }

      this.assertDoctorAccountCanManageProfile(doctor.account);

      let imageUrl: string | undefined;

      if (file) {
        const uploadedImage = await this.cloudinaryService.uploadImage(file);
        imageUrl = uploadedImage.secure_url;
      }

      const profileData = {
        ...(fullNameEn ? { fullNameEn } : {}),
        ...(dto.fullNameBn !== undefined
          ? { fullNameBn: dto.fullNameBn.trim() || null }
          : {}),
        ...(dto.registrationNo !== undefined
          ? { registrationNo: dto.registrationNo.trim() || null }
          : {}),
        ...(dto.bioEn !== undefined ? { bioEn: dto.bioEn.trim() || null } : {}),
        ...(dto.bioBn !== undefined ? { bioBn: dto.bioBn.trim() || null } : {}),
        ...(dto.yearsOfExperience !== undefined
          ? { yearsOfExperience: dto.yearsOfExperience }
          : {}),
        ...(dto.consultationFee !== undefined
          ? { consultationFee: dto.consultationFee }
          : {}),
        ...(imageUrl || dto.photoUrl
          ? { photoUrl: imageUrl ?? dto.photoUrl?.trim() }
          : {}),
        ...(dto.languagesSpoken !== undefined
          ? {
              languagesSpoken: dto.languagesSpoken
                .map((language) => language.trim())
                .filter(Boolean),
            }
          : {}),
      };

      if (Object.keys(profileData).length === 0) {
        throw new BadRequestException('No profile data provided for update');
      }

      return this.PrismaClient.doctor.update({
        where: {
          id: doctor.id,
        },
        data: profileData,
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          if (this.isPrismaUniqueTarget(error, 'registrationNo')) {
            throw new ConflictException(
              'Doctor registration number is already used',
            );
          }

          if (this.isPrismaUniqueTarget(error, 'employeeId')) {
            throw new ConflictException('Doctor employee id is already used');
          }

          if (this.isPrismaUniqueTarget(error, 'accountId')) {
            throw new ConflictException('Doctor profile already exists');
          }

          throw new ConflictException(
            'Doctor profile conflicts with existing data',
          );
        }

        if (error.code === 'P2025') {
          throw new NotFoundException('Doctor profile not found');
        }
      }

      throw new InternalServerErrorException('Failed to update doctor profile');
    }
  }

  async deleteProfile(doctorId: string) {
    const normalizedDoctorId = doctorId?.trim();

    if (!normalizedDoctorId) {
      throw new BadRequestException('Doctor id is required');
    }

    try {
      const doctor = await this.PrismaClient.doctor.findUnique({
        where: {
          id: normalizedDoctorId,
        },
        include: {
          account: true,
        },
      });

      if (!doctor) {
        throw new NotFoundException('Doctor profile not found');
      }

      this.assertDoctorAccountCanManageProfile(doctor.account);

      return this.PrismaClient.doctor.delete({
        where: {
          id: doctor.id,
        },
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Doctor profile not found');
        }
      }

      throw new InternalServerErrorException('Failed to delete doctor profile');
    }
  }

  async getDoctorById(doctorId: string) {
    const normalizedDoctorId = doctorId?.trim();

    if (!normalizedDoctorId) {
      throw new BadRequestException('Doctor id is required');
    }

    try {
      const doctor = await this.PrismaClient.doctor.findUnique({
        where: {
          id: normalizedDoctorId,
        },
        include: {
          specializations: {
            orderBy: [{ isPrimary: 'desc' }, { specializationEn: 'asc' }],
          },
          qualifications: {
            orderBy: [{ year: 'desc' }, { degreeEn: 'asc' }],
          },
        },
      });

      if (!doctor) {
        throw new NotFoundException('Doctor profile not found');
      }

      return doctor;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Doctor profile not found');
        }
      }

      throw new InternalServerErrorException('Failed to get doctor profile');
    }
  }

  async updateProfessionalInfo(
    doctorId: string,
    dto: UpdateDoctorProfessionalInfoDto,
  ) {
    const normalizedDoctorId = doctorId?.trim();

    if (!normalizedDoctorId) {
      throw new BadRequestException('Doctor id is required');
    }

    try {
      const specializations = this.normalizeSpecializations(
        dto.specializations,
      );
      const qualifications = this.normalizeQualifications(dto.qualifications);

      if (specializations.length === 0 && qualifications.length === 0) {
        throw new BadRequestException(
          'At least one specialization or qualification is required',
        );
      }

      this.validateUniqueIds(
        specializations.map((specialization) => specialization.id),
        'specialization id',
      );
      this.validateUniqueIds(
        qualifications.map((qualification) => qualification.id),
        'qualification id',
      );

      const primarySpecializationCount = specializations.filter(
        (specialization) => specialization.isPrimary,
      ).length;

      if (primarySpecializationCount > 1) {
        throw new BadRequestException(
          'Only one specialization can be marked as primary',
        );
      }

      const doctor = await this.PrismaClient.doctor.findUnique({
        where: {
          id: normalizedDoctorId,
        },
        include: {
          account: true,
        },
      });

      if (!doctor) {
        throw new NotFoundException('Doctor profile not found');
      }

      this.assertDoctorAccountCanManageProfile(doctor.account);

      return this.PrismaClient.$transaction(async (tx) => {
        await this.ensureSpecializationsBelongToDoctor(
          tx,
          doctor.id,
          specializations,
        );
        await this.ensureQualificationsBelongToDoctor(
          tx,
          doctor.id,
          qualifications,
        );
        await this.ensureNoDuplicateProfessionalInfo(
          tx,
          doctor.id,
          specializations,
          qualifications,
        );

        if (primarySpecializationCount === 1) {
          await tx.doctorSpecialization.updateMany({
            where: {
              doctorId: doctor.id,
              isPrimary: true,
            },
            data: {
              isPrimary: false,
            },
          });
        }

        for (const specialization of specializations) {
          const specializationData = {
            specializationEn: specialization.specializationEn,
            specializationBn: specialization.specializationBn,
            ...(specialization.isPrimary !== undefined
              ? { isPrimary: specialization.isPrimary }
              : {}),
          };

          if (specialization.id) {
            await tx.doctorSpecialization.update({
              where: {
                id: specialization.id,
              },
              data: specializationData,
            });

            continue;
          }

          await tx.doctorSpecialization.create({
            data: {
              doctorId: doctor.id,
              ...specializationData,
            },
          });
        }

        for (const qualification of qualifications) {
          const qualificationData = {
            degreeEn: qualification.degreeEn,
            degreeBn: qualification.degreeBn,
            institution: qualification.institution,
            ...(qualification.year !== undefined
              ? { year: qualification.year }
              : {}),
          };

          if (qualification.id) {
            await tx.doctorQualification.update({
              where: {
                id: qualification.id,
              },
              data: qualificationData,
            });

            continue;
          }

          await tx.doctorQualification.create({
            data: {
              doctorId: doctor.id,
              ...qualificationData,
            },
          });
        }

        return tx.doctor.findUniqueOrThrow({
          where: {
            id: doctor.id,
          },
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
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Doctor professional info not found');
        }
      }

      throw new InternalServerErrorException(
        'Failed to update doctor professional info',
      );
    }
  }

  async deleteProfessionalInfo(
    doctorId: string,
    specializationIds: string[] = [],
    qualificationIds: string[] = [],
  ) {
    const normalizedDoctorId = doctorId?.trim();

    if (!normalizedDoctorId) {
      throw new BadRequestException('Doctor id is required');
    }

    if (!specializationIds.length && !qualificationIds.length) {
      throw new BadRequestException(
        'At least one specialization or qualification id is required',
      );
    }

    try {
      const doctorProfile = await this.PrismaClient.doctor.findUnique({
        where: { id: normalizedDoctorId },
        include: { account: true },
      });

      if (!doctorProfile) {
        throw new NotFoundException('Doctor profile not found');
      }

      this.assertDoctorAccountCanManageProfile(doctorProfile.account);

      return this.PrismaClient.$transaction(async (tx) => {
        const deletedSpecializations = specializationIds.length
          ? await tx.doctorSpecialization.deleteMany({
              where: {
                doctorId: doctorProfile.id,
                id: {
                  in: specializationIds,
                },
              },
            })
          : { count: 0 };

        const deletedQualifications = qualificationIds.length
          ? await tx.doctorQualification.deleteMany({
              where: {
                doctorId: doctorProfile.id,
                id: {
                  in: qualificationIds,
                },
              },
            })
          : { count: 0 };

        const doctor = await tx.doctor.findUniqueOrThrow({
          where: {
            id: doctorProfile.id,
          },
          include: {
            specializations: {
              orderBy: [{ isPrimary: 'desc' }, { specializationEn: 'asc' }],
            },
            qualifications: {
              orderBy: [{ year: 'desc' }, { degreeEn: 'asc' }],
            },
          },
        });

        return {
          deletedSpecializations: deletedSpecializations.count,
          deletedQualifications: deletedQualifications.count,
          doctor,
        };
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Failed to delete doctor professional info',
      );
    }
  }
  private isPrismaUniqueTarget(
    error: Prisma.PrismaClientKnownRequestError,
    field: string,
  ) {
    const target = error.meta?.target;

    return Array.isArray(target) && target.includes(field);
  }

  private assertDoctorAccountCanManageProfile(
    account: Pick<Account, 'deletedAt' | 'role' | 'status'>,
  ) {
    if (account.deletedAt || account.status === 'DELETED') {
      throw new BadRequestException('Account has been deleted');
    }

    if (account.role !== AccountRole.DOCTOR) {
      throw new BadRequestException(
        'Only doctor account can manage doctor profile',
      );
    }
  }

  private normalizeSpecializations(
    specializations?: DoctorSpecializationInputDto[],
  ): NormalizedSpecialization[] {
    return (specializations ?? []).map((specialization, index) => {
      const id = specialization.id?.trim();
      const specializationEn = specialization.specializationEn?.trim();
      const specializationBn = specialization.specializationBn?.trim();

      if (specialization.id !== undefined && !id) {
        throw new BadRequestException(
          `specializations[${index}].id cannot be empty`,
        );
      }

      if (!specializationEn) {
        throw new BadRequestException(
          `specializations[${index}].specializationEn is required`,
        );
      }

      return {
        ...(id ? { id } : {}),
        specializationEn,
        specializationBn: specializationBn || null,
        ...(specialization.isPrimary !== undefined
          ? { isPrimary: specialization.isPrimary }
          : {}),
      };
    });
  }

  private normalizeQualifications(
    qualifications?: DoctorQualificationInputDto[],
  ): NormalizedQualification[] {
    return (qualifications ?? []).map((qualification, index) => {
      const id = qualification.id?.trim();
      const degreeEn = qualification.degreeEn?.trim();
      const degreeBn = qualification.degreeBn?.trim();
      const institution = qualification.institution?.trim();

      if (qualification.id !== undefined && !id) {
        throw new BadRequestException(
          `qualifications[${index}].id cannot be empty`,
        );
      }

      if (!degreeEn) {
        throw new BadRequestException(
          `qualifications[${index}].degreeEn is required`,
        );
      }

      return {
        ...(id ? { id } : {}),
        degreeEn,
        degreeBn: degreeBn || null,
        institution: institution || null,
        ...(qualification.year !== undefined
          ? { year: qualification.year }
          : {}),
      };
    });
  }

  private validateUniqueIds(ids: Array<string | undefined>, fieldName: string) {
    const normalizedIds = ids.filter((id): id is string => Boolean(id));
    const uniqueIds = new Set(normalizedIds);

    if (uniqueIds.size !== normalizedIds.length) {
      throw new BadRequestException(`Duplicate ${fieldName} found in payload`);
    }
  }

  private async ensureNoDuplicateProfessionalInfo(
    tx: Prisma.TransactionClient,
    doctorId: string,
    specializations: NormalizedSpecialization[],
    qualifications: NormalizedQualification[],
  ) {
    this.ensureNoDuplicateSpecializationsInPayload(specializations);
    this.ensureNoDuplicateQualificationsInPayload(qualifications);

    await this.ensureNoExistingSpecializationDuplicate(
      tx,
      doctorId,
      specializations,
    );
    await this.ensureNoExistingQualificationDuplicate(
      tx,
      doctorId,
      qualifications,
    );
  }

  private ensureNoDuplicateSpecializationsInPayload(
    specializations: NormalizedSpecialization[],
  ) {
    const seenSpecializations = new Map<string, string>();

    for (const specialization of specializations) {
      const key = this.getSpecializationKey(specialization.specializationEn);
      const existingSpecialization = seenSpecializations.get(key);

      if (existingSpecialization) {
        throw new ConflictException(
          `Duplicate specialization "${existingSpecialization}" found in payload`,
        );
      }

      seenSpecializations.set(key, specialization.specializationEn);
    }
  }

  private ensureNoDuplicateQualificationsInPayload(
    qualifications: NormalizedQualification[],
  ) {
    const seenQualifications = new Map<string, string>();

    for (const qualification of qualifications) {
      const key = this.getQualificationKey(qualification);
      const qualificationLabel = this.getQualificationLabel(qualification);
      const existingQualification = seenQualifications.get(key);

      if (existingQualification) {
        throw new ConflictException(
          `Duplicate qualification "${existingQualification}" found in payload`,
        );
      }

      seenQualifications.set(key, qualificationLabel);
    }
  }

  private async ensureNoExistingSpecializationDuplicate(
    tx: Prisma.TransactionClient,
    doctorId: string,
    specializations: NormalizedSpecialization[],
  ) {
    if (specializations.length === 0) {
      return;
    }

    const existingSpecializations = await tx.doctorSpecialization.findMany({
      where: {
        doctorId,
      },
      select: {
        id: true,
        specializationEn: true,
      },
    });

    for (const specialization of specializations) {
      const duplicateSpecialization = existingSpecializations.find(
        (existingSpecialization) =>
          existingSpecialization.id !== specialization.id &&
          this.getSpecializationKey(existingSpecialization.specializationEn) ===
            this.getSpecializationKey(specialization.specializationEn),
      );

      if (duplicateSpecialization) {
        throw new ConflictException(
          `Specialization "${specialization.specializationEn}" already exists for this doctor`,
        );
      }
    }
  }

  private async ensureNoExistingQualificationDuplicate(
    tx: Prisma.TransactionClient,
    doctorId: string,
    qualifications: NormalizedQualification[],
  ) {
    if (qualifications.length === 0) {
      return;
    }

    const existingQualifications = await tx.doctorQualification.findMany({
      where: {
        doctorId,
      },
      select: {
        id: true,
        degreeEn: true,
        institution: true,
        year: true,
      },
    });

    for (const qualification of qualifications) {
      const duplicateQualification = existingQualifications.find(
        (existingQualification) =>
          existingQualification.id !== qualification.id &&
          this.getQualificationKey(existingQualification) ===
            this.getQualificationKey(qualification),
      );

      if (duplicateQualification) {
        throw new ConflictException(
          `Qualification "${this.getQualificationLabel(
            qualification,
          )}" already exists for this doctor`,
        );
      }
    }
  }

  private getSpecializationKey(specializationEn: string) {
    return specializationEn.trim().toLowerCase();
  }

  private getQualificationKey(qualification: {
    degreeEn: string;
    institution?: string | null;
    year?: number | null;
  }) {
    return [
      qualification.degreeEn.trim().toLowerCase(),
      qualification.institution?.trim().toLowerCase() ?? '',
      qualification.year?.toString() ?? '',
    ].join('|');
  }

  private getQualificationLabel(qualification: {
    degreeEn: string;
    institution?: string | null;
    year?: number | null;
  }) {
    return [
      qualification.degreeEn,
      qualification.institution,
      qualification.year?.toString(),
    ]
      .filter(Boolean)
      .join(', ');
  }

  private async ensureSpecializationsBelongToDoctor(
    tx: Prisma.TransactionClient,
    doctorId: string,
    specializations: NormalizedSpecialization[],
  ) {
    const ids = specializations
      .map((specialization) => specialization.id)
      .filter((id): id is string => Boolean(id));

    if (ids.length === 0) {
      return;
    }

    const existingSpecializations = await tx.doctorSpecialization.findMany({
      where: {
        doctorId,
        id: {
          in: ids,
        },
      },
      select: {
        id: true,
      },
    });

    if (existingSpecializations.length !== ids.length) {
      throw new NotFoundException(
        'One or more doctor specializations were not found',
      );
    }
  }

  private async ensureQualificationsBelongToDoctor(
    tx: Prisma.TransactionClient,
    doctorId: string,
    qualifications: NormalizedQualification[],
  ) {
    const ids = qualifications
      .map((qualification) => qualification.id)
      .filter((id): id is string => Boolean(id));

    if (ids.length === 0) {
      return;
    }

    const existingQualifications = await tx.doctorQualification.findMany({
      where: {
        doctorId,
        id: {
          in: ids,
        },
      },
      select: {
        id: true,
      },
    });

    if (existingQualifications.length !== ids.length) {
      throw new NotFoundException(
        'One or more doctor qualifications were not found',
      );
    }
  }
}
