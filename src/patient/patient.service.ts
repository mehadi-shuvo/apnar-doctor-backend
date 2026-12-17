import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpdatePatientDto } from './dto/update-patient.dto';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import type { MulterUploadedFile } from '../common/types/uploaded-file.type';

@Injectable()
export class PatientService {
  constructor(
    private PrismaClient: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  async resolvePatientIdForAccount(accountId: string) {
    const patient = await this.PrismaClient.patient.findUnique({
      where: {
        accountId,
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
      throw new NotFoundException('Patient profile not found');
    }

    if (
      patient.deletedAt ||
      patient.account.deletedAt ||
      patient.account.status !== 'ACTIVE'
    ) {
      throw new ConflictException('Patient account is not active');
    }

    return patient.id;
  }

  async patientProfileUpdate(
    patientId: string,
    payload: UpdatePatientDto,
    file?: MulterUploadedFile,
  ) {
    try {
      let imageUrl: string | undefined;

      if (file) {
        const uploadedImage = await this.cloudinaryService.uploadImage(file);
        imageUrl = uploadedImage.secure_url;
      }

      const existingProfile = await this.PrismaClient.patientProfile.findUnique(
        {
          where: { patientId },
        },
      );

      const fullNameEn = payload.fullNameEn?.trim();

      if (payload.fullNameEn !== undefined && !fullNameEn) {
        throw new BadRequestException('fullNameEn cannot be empty');
      }

      if (payload.dateOfBirth !== undefined && !payload.dateOfBirth.trim()) {
        throw new BadRequestException('dateOfBirth cannot be empty');
      }

      const dateOfBirth =
        payload.dateOfBirth !== undefined
          ? new Date(payload.dateOfBirth)
          : undefined;

      if (dateOfBirth && Number.isNaN(dateOfBirth.getTime())) {
        throw new BadRequestException('Invalid dateOfBirth');
      }

      const updateData: Prisma.PatientProfileUpdateInput = {
        ...(fullNameEn ? { fullNameEn } : {}),
        ...(payload.fullNameBn !== undefined
          ? { fullNameBn: payload.fullNameBn }
          : {}),
        ...(payload.dateOfBirth !== undefined ? { dateOfBirth } : {}),
        ...(payload.gender !== undefined ? { gender: payload.gender } : {}),
        ...(payload.bloodGroup !== undefined
          ? { bloodGroup: payload.bloodGroup }
          : {}),
        ...(payload.address !== undefined ? { address: payload.address } : {}),
        ...(payload.cityEn !== undefined ? { cityEn: payload.cityEn } : {}),
        ...(payload.cityBn !== undefined ? { cityBn: payload.cityBn } : {}),
        ...(payload.areaBn !== undefined ? { areaBn: payload.areaBn } : {}),
        ...(imageUrl ? { photoUrl: imageUrl } : {}),
      };

      if (Object.keys(updateData).length === 0) {
        throw new BadRequestException('No profile data provided for update');
      }

      if (existingProfile) {
        return this.PrismaClient.patientProfile.update({
          where: { patientId },
          data: updateData,
        });
      }

      if (!fullNameEn || !payload.gender) {
        throw new BadRequestException(
          'fullNameEn and gender are required to create a patient profile',
        );
      }

      const createData: Prisma.PatientProfileUncheckedCreateInput = {
        patientId,
        fullNameEn,
        gender: payload.gender,
        fullNameBn: payload.fullNameBn,
        dateOfBirth,
        bloodGroup: payload.bloodGroup,
        address: payload.address,
        cityEn: payload.cityEn,
        cityBn: payload.cityBn,
        areaBn: payload.areaBn,
        ...(imageUrl ? { photoUrl: imageUrl } : {}),
      };

      return this.PrismaClient.patientProfile.create({
        data: createData,
      });
    } catch (error) {
      // Bubble up our custom BadRequestException
      if (error instanceof BadRequestException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Failed to update or create patient profile',
      );
    }
  }

  async getPatientProfile(patientId: string) {
    try {
      const isPatientExist = await this.PrismaClient.patient.findFirst({
        where: { id: patientId },
        include: {
          profile: true,
        },
      });

      if (!isPatientExist) {
        throw new NotFoundException('Patient is not exist');
      }

      return isPatientExist;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException('Failed to get patient profile');
    }
  }

  async softDeletePatient(patientId: string) {
    if (!patientId?.trim()) {
      throw new BadRequestException('Patient id is required');
    }

    const normalizedPatientId = patientId.trim();

    try {
      const patient = await this.PrismaClient.patient.findUnique({
        where: {
          id: normalizedPatientId,
        },
        select: {
          id: true,
          accountId: true,
          deletedAt: true,
          account: {
            select: {
              id: true,
              status: true,
              deletedAt: true,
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
        throw new ConflictException('Patient has already been deleted');
      }

      const deletedAt = new Date();

      const result = await this.PrismaClient.$transaction(async (tx) => {
        const deletedPatient = await tx.patient.update({
          where: {
            id: patient.id,
          },
          data: {
            deletedAt,
          },
          select: {
            id: true,
            accountId: true,
            deletedAt: true,
            updatedAt: true,
          },
        });

        const deletedAccount = await tx.account.update({
          where: {
            id: patient.accountId,
          },
          data: {
            status: 'DELETED',
            deletedAt,
          },
          select: {
            id: true,
            status: true,
            deletedAt: true,
            updatedAt: true,
          },
        });

        const revokedSessions = await tx.session.updateMany({
          where: {
            accountId: patient.accountId,
            revokedAt: null,
          },
          data: {
            revokedAt: deletedAt,
          },
        });

        return {
          patient: deletedPatient,
          account: deletedAccount,
          revokedSessionsCount: revokedSessions.count,
        };
      });

      return result;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Patient not found');
        }
      }

      throw new InternalServerErrorException('Failed to delete patient');
    }
  }
}
