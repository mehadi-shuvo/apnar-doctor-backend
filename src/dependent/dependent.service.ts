import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { CreateDependentDto } from './dto/create-dependent.dto';
import { UpdateDependentDto } from './dto/update-dependent.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { Prisma } from '@prisma/client';
import type { MulterUploadedFile } from '../common/types/uploaded-file.type';
import { AccountProfileResolverService } from '../common/services/account-profile-resolver.service';

@Injectable()
export class DependentService {
  constructor(
    private PrismaClient: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly accountProfileResolver: AccountProfileResolverService,
  ) {}

  async resolvePatientIdForAccount(accountId: string) {
    return this.accountProfileResolver.resolvePatientIdForAccount(accountId);
  }

  async addDependent(
    createDependentDto: CreateDependentDto,
    file?: MulterUploadedFile,
  ) {
    const patientId = createDependentDto.patientId?.trim();
    const fullNameEn = createDependentDto.fullNameEn?.trim();
    const fullNameBn = createDependentDto.fullNameBn?.trim();
    const relationBn = createDependentDto.relationBn?.trim();

    if (!patientId) {
      throw new BadRequestException('Patient id is required');
    }

    if (!fullNameEn) {
      throw new BadRequestException('Dependent fullNameEn is required');
    }

    const dateOfBirth = createDependentDto.dateOfBirth
      ? new Date(createDependentDto.dateOfBirth)
      : undefined;

    if (dateOfBirth && Number.isNaN(dateOfBirth.getTime())) {
      throw new BadRequestException('Invalid dateOfBirth');
    }

    if (dateOfBirth && dateOfBirth > new Date()) {
      throw new BadRequestException('dateOfBirth cannot be in the future');
    }

    try {
      const patient = await this.PrismaClient.patient.findUnique({
        where: {
          id: patientId,
        },
        select: {
          id: true,
          deletedAt: true,
          account: {
            select: {
              deletedAt: true,
              status: true,
            },
          },
        },
      });

      if (!patient) {
        throw new NotFoundException('Patient not found');
      }

      if (
        patient.deletedAt ||
        patient.account.deletedAt ||
        patient.account.status === 'DELETED'
      ) {
        throw new ConflictException(
          'Cannot add dependent for a deleted patient',
        );
      }

      if (patient.account.status === 'SUSPENDED') {
        throw new ConflictException(
          'Cannot add dependent for a suspended patient account',
        );
      }

      const existingDependent = await this.PrismaClient.dependent.findFirst({
        where: {
          patientId,
          fullNameEn: {
            equals: fullNameEn,
            mode: 'insensitive',
          },
          relationEn: createDependentDto.relationEn,
          deletedAt: null,
          ...(dateOfBirth ? { dateOfBirth } : { dateOfBirth: null }),
        },
        select: {
          id: true,
        },
      });

      if (existingDependent) {
        throw new ConflictException(
          'Dependent already exists for this patient',
        );
      }

      let photoUrl = createDependentDto.photoUrl?.trim();

      if (file) {
        const uploadedImage = await this.cloudinaryService.uploadImage(
          file,
          'apnar-doctor/dependents',
        );
        photoUrl = uploadedImage.secure_url;
      }

      const createData: Prisma.DependentUncheckedCreateInput = {
        patientId,
        fullNameEn,
        fullNameBn: fullNameBn || undefined,
        dateOfBirth,
        gender: createDependentDto.gender,
        bloodGroup: createDependentDto.bloodGroup,
        relationEn: createDependentDto.relationEn,
        relationBn: relationBn || undefined,
        photoUrl: photoUrl || undefined,
      };

      return await this.PrismaClient.dependent.create({
        data: createData,
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2003') {
          throw new NotFoundException('Patient not found');
        }
      }

      throw new InternalServerErrorException('Failed to add dependent');
    }
  }

  async findPatientDependents(patientId: string) {
    const normalizedPatientId = patientId?.trim();

    if (!normalizedPatientId) {
      throw new BadRequestException('Patient id is required');
    }

    try {
      const patient = await this.PrismaClient.patient.findUnique({
        where: {
          id: normalizedPatientId,
        },
        select: {
          id: true,
          deletedAt: true,
          account: {
            select: {
              deletedAt: true,
              status: true,
            },
          },
        },
      });

      if (!patient) {
        throw new NotFoundException('Patient not found');
      }

      if (
        patient.deletedAt ||
        patient.account.deletedAt ||
        patient.account.status === 'DELETED'
      ) {
        throw new ConflictException(
          'Cannot get dependents for a deleted patient',
        );
      }

      if (patient.account.status === 'SUSPENDED') {
        throw new ConflictException(
          'Cannot get dependents for a suspended patient account',
        );
      }

      return await this.PrismaClient.dependent.findMany({
        where: {
          patientId: normalizedPatientId,
          deletedAt: null,
        },
        select: {
          id: true,
          patientId: true,
          fullNameEn: true,
          fullNameBn: true,
          dateOfBirth: true,
          gender: true,
          bloodGroup: true,
          relationEn: true,
          relationBn: true,
          photoUrl: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: {
          createdAt: 'desc',
        },
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Failed to get patient dependents',
      );
    }
  }

  findAll() {
    return `This action returns all dependent`;
  }

  async findOne(id: string, ownerPatientId?: string) {
    const dependentId = id?.trim();

    if (!dependentId) {
      throw new BadRequestException('Dependent id is required');
    }

    try {
      const dependent = await this.PrismaClient.dependent.findFirst({
        where: {
          id: dependentId,
          deletedAt: null,
          ...(ownerPatientId ? { patientId: ownerPatientId } : {}),
        },
        select: {
          id: true,
          patientId: true,
          fullNameEn: true,
          fullNameBn: true,
          dateOfBirth: true,
          gender: true,
          bloodGroup: true,
          relationEn: true,
          relationBn: true,
          photoUrl: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (!dependent) {
        throw new NotFoundException('Dependent not found');
      }

      return dependent;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException('Failed to get dependent');
    }
  }

  async updateDependent(
    id: string,
    updateDependentDto: UpdateDependentDto,
    file?: MulterUploadedFile,
  ) {
    const dependentId = id?.trim();

    if (!dependentId) {
      throw new BadRequestException('Dependent id is required');
    }

    const patientId = updateDependentDto.patientId?.trim();
    const fullNameEn = updateDependentDto.fullNameEn?.trim();
    const fullNameBn = updateDependentDto.fullNameBn?.trim();
    const relationBn = updateDependentDto.relationBn?.trim();
    const photoUrl = updateDependentDto.photoUrl?.trim();

    if (updateDependentDto.fullNameEn !== undefined && !fullNameEn) {
      throw new BadRequestException('Dependent fullNameEn cannot be empty');
    }

    const dateOfBirth =
      updateDependentDto.dateOfBirth !== undefined
        ? new Date(updateDependentDto.dateOfBirth)
        : undefined;

    if (dateOfBirth && Number.isNaN(dateOfBirth.getTime())) {
      throw new BadRequestException('Invalid dateOfBirth');
    }

    if (dateOfBirth && dateOfBirth > new Date()) {
      throw new BadRequestException('dateOfBirth cannot be in the future');
    }

    try {
      const dependent = await this.PrismaClient.dependent.findUnique({
        where: {
          id: dependentId,
        },
        include: {
          patient: {
            select: {
              id: true,
              deletedAt: true,
              account: {
                select: {
                  deletedAt: true,
                  status: true,
                },
              },
            },
          },
        },
      });

      if (!dependent || dependent.deletedAt) {
        throw new NotFoundException('Dependent not found');
      }

      if (patientId && patientId !== dependent.patientId) {
        throw new BadRequestException(
          'Dependent cannot be moved to another patient',
        );
      }

      if (
        dependent.patient.deletedAt ||
        dependent.patient.account.deletedAt ||
        dependent.patient.account.status === 'DELETED'
      ) {
        throw new ConflictException(
          'Cannot update dependent for a deleted patient',
        );
      }

      if (dependent.patient.account.status === 'SUSPENDED') {
        throw new ConflictException(
          'Cannot update dependent for a suspended patient account',
        );
      }

      const nextFullNameEn = fullNameEn ?? dependent.fullNameEn;
      const nextRelationEn =
        updateDependentDto.relationEn ?? dependent.relationEn;
      const nextDateOfBirth =
        updateDependentDto.dateOfBirth !== undefined
          ? dateOfBirth
          : dependent.dateOfBirth;

      const existingDependent = await this.PrismaClient.dependent.findFirst({
        where: {
          id: {
            not: dependentId,
          },
          patientId: dependent.patientId,
          fullNameEn: {
            equals: nextFullNameEn,
            mode: 'insensitive',
          },
          relationEn: nextRelationEn,
          deletedAt: null,
          ...(nextDateOfBirth
            ? { dateOfBirth: nextDateOfBirth }
            : { dateOfBirth: null }),
        },
        select: {
          id: true,
        },
      });

      if (existingDependent) {
        throw new ConflictException(
          'Dependent already exists for this patient',
        );
      }

      let uploadedPhotoUrl: string | undefined;

      if (file) {
        const uploadedImage = await this.cloudinaryService.uploadImage(
          file,
          'apnar-doctor/dependents',
        );
        uploadedPhotoUrl = uploadedImage.secure_url;
      }

      const updateData: Prisma.DependentUncheckedUpdateInput = {
        ...(fullNameEn ? { fullNameEn } : {}),
        ...(updateDependentDto.fullNameBn !== undefined
          ? { fullNameBn: fullNameBn || null }
          : {}),
        ...(updateDependentDto.dateOfBirth !== undefined
          ? { dateOfBirth }
          : {}),
        ...(updateDependentDto.gender !== undefined
          ? { gender: updateDependentDto.gender }
          : {}),
        ...(updateDependentDto.bloodGroup !== undefined
          ? { bloodGroup: updateDependentDto.bloodGroup }
          : {}),
        ...(updateDependentDto.relationEn !== undefined
          ? { relationEn: updateDependentDto.relationEn }
          : {}),
        ...(updateDependentDto.relationBn !== undefined
          ? { relationBn: relationBn || null }
          : {}),
        ...(uploadedPhotoUrl ? { photoUrl: uploadedPhotoUrl } : {}),
        ...(!uploadedPhotoUrl && updateDependentDto.photoUrl !== undefined
          ? { photoUrl: photoUrl || null }
          : {}),
      };

      if (Object.keys(updateData).length === 0) {
        throw new BadRequestException('No dependent data provided for update');
      }

      return await this.PrismaClient.dependent.update({
        where: {
          id: dependentId,
        },
        data: updateData,
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Dependent not found');
        }
      }

      throw new InternalServerErrorException('Failed to update dependent');
    }
  }

  async removeDependent(id: string, ownerPatientId?: string) {
    const dependentId = id?.trim();

    if (!dependentId) {
      throw new BadRequestException('Dependent id is required');
    }

    try {
      const dependent = await this.PrismaClient.dependent.findUnique({
        where: {
          id: dependentId,
        },
        include: {
          patient: {
            select: {
              deletedAt: true,
              account: {
                select: {
                  deletedAt: true,
                  status: true,
                },
              },
            },
          },
        },
      });

      if (!dependent) {
        throw new NotFoundException('Dependent not found');
      }

      if (ownerPatientId && dependent.patientId !== ownerPatientId) {
        throw new NotFoundException('Dependent not found');
      }

      if (dependent.deletedAt) {
        throw new ConflictException('Dependent has already been deleted');
      }

      if (
        dependent.patient.deletedAt ||
        dependent.patient.account.deletedAt ||
        dependent.patient.account.status === 'DELETED'
      ) {
        throw new ConflictException(
          'Cannot delete dependent for a deleted patient',
        );
      }

      if (dependent.patient.account.status === 'SUSPENDED') {
        throw new ConflictException(
          'Cannot delete dependent for a suspended patient account',
        );
      }

      return await this.PrismaClient.dependent.update({
        where: {
          id: dependentId,
        },
        data: {
          deletedAt: new Date(),
        },
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Dependent not found');
        }
      }

      throw new InternalServerErrorException('Failed to delete dependent');
    }
  }
}
