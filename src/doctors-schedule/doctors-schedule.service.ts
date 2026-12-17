import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  AppointmentStatus,
  AccountRole,
  AccountStatus,
  DayOfWeek,
  DoctorStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDoctorScheduleDto } from './dto/create-doctor-schedule.dto';
import { CreateDoctorScheduleOverrideDto } from './dto/create-doctor-schedule-override.dto';
import { UpdateDoctorScheduleDto } from './dto/update-doctor-schedule.dto';
import { DeleteDoctorScheduleDto } from './dto/delete-doctor-schedule.dto';
import { UpdateDoctorScheduleOverrideDto } from './dto/update-doctor-schedule-override.dto';
import { DeleteDoctorScheduleOverrideDto } from './dto/delete-doctor-schedule-override.dto';
import {
  DoctorScheduleOverrideRecord,
  DoctorScheduleRecord,
  NormalizedSchedule,
  NormalizedScheduleOverride,
  ScheduleAppointment,
} from './types/schedule.type';
import { AccountProfileResolverService } from '../common/services/account-profile-resolver.service';
import {
  HH_MM_TIME_FORMAT_MESSAGE,
  HH_MM_TIME_REGEX,
} from '../common/constants/time.constants';

@Injectable()
export class DoctorsScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountProfileResolver: AccountProfileResolverService,
  ) {}

  async resolveDoctorIdForAccount(accountId: string) {
    return this.accountProfileResolver.resolveDoctorIdForAccount(accountId);
  }

  async createSchedule(payload: CreateDoctorScheduleDto) {
    const schedule = this.normalizeCreatePayload(payload);

    try {
      await this.ensureAdminCanManageSchedules(schedule.adminAccountId);
      await this.ensureDoctorCanBeScheduled(schedule.doctorId);
      await this.ensureNoScheduleConflict(schedule);

      return this.prisma.doctorSchedule.create({
        data: {
          doctorId: schedule.doctorId,
          dayOfWeek: schedule.dayOfWeek,
          startTime: schedule.startTime,
          endTime: schedule.endTime,
          slotDurationMin: schedule.slotDurationMin,
          maxPatientsPerSlot: schedule.maxPatientsPerSlot,
          bufferMinutes: schedule.bufferMinutes,
          locationRoomEn: schedule.locationRoomEn,
          locationRoomBn: schedule.locationRoomBn,
          isActive: schedule.isActive,
          effectiveFrom: schedule.effectiveFrom,
          effectiveTo: schedule.effectiveTo,
        },
        include: {
          doctor: {
            select: {
              id: true,
              accountId: true,
              fullNameEn: true,
              fullNameBn: true,
              availabilityStatus: true,
            },
          },
        },
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException(
            'A schedule already exists for this doctor, day, start time, and effective date',
          );
        }

        if (error.code === 'P2003') {
          throw new NotFoundException('Doctor profile not found');
        }
      }

      throw new InternalServerErrorException(
        'Failed to create doctor schedule',
      );
    }
  }

  async getDoctorSchedules(doctorId: string) {
    const normalizedDoctorId = this.normalizeRequiredString(
      doctorId,
      'doctorId',
    );

    try {
      const doctor = await this.prisma.doctor.findFirst({
        where: {
          id: normalizedDoctorId,
          deletedAt: null,
        },
        select: {
          id: true,
          accountId: true,
          fullNameEn: true,
          fullNameBn: true,
          availabilityStatus: true,
          schedules: {
            where: {
              isDeleted: false,
              deletedAt: null,
            },
            orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          },
          scheduleOverrides: {
            where: {
              isDeleted: false,
              deletedAt: null,
            },
            orderBy: {
              overrideDate: 'asc',
            },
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

      throw new InternalServerErrorException('Failed to get doctor schedules');
    }
  }

  async getPublicDoctorSchedules(doctorId: string) {
    const normalizedDoctorId = this.normalizeRequiredString(
      doctorId,
      'doctorId',
    );
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    try {
      const doctor = await this.prisma.doctor.findFirst({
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
        select: {
          id: true,
          fullNameEn: true,
          fullNameBn: true,
          availabilityStatus: true,
          schedules: {
            where: {
              isActive: true,
              isDeleted: false,
              deletedAt: null,
            },
            select: {
              id: true,
              dayOfWeek: true,
              startTime: true,
              endTime: true,
              slotDurationMin: true,
              locationRoomEn: true,
              locationRoomBn: true,
              effectiveFrom: true,
              effectiveTo: true,
            },
            orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          },
          scheduleOverrides: {
            where: {
              overrideDate: { gte: today },
              isDeleted: false,
              deletedAt: null,
            },
            select: {
              id: true,
              overrideDate: true,
              isUnavailable: true,
              customStartTime: true,
              customEndTime: true,
            },
            orderBy: {
              overrideDate: 'asc',
            },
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

      throw new InternalServerErrorException(
        'Failed to get public doctor schedules',
      );
    }
  }

  async updateSchedule(scheduleId: string, payload: UpdateDoctorScheduleDto) {
    const normalizedScheduleId = this.normalizeRequiredString(
      scheduleId,
      'scheduleId',
    );
    const adminAccountId = this.normalizeRequiredString(
      payload.adminAccountId,
      'adminAccountId',
    );

    try {
      await this.ensureAdminCanManageSchedules(adminAccountId);

      const existingSchedule =
        await this.findScheduleOrThrow(normalizedScheduleId);
      const schedule = this.normalizeUpdatePayload(existingSchedule, {
        ...payload,
        adminAccountId,
      });

      await this.ensureDoctorCanBeScheduled(schedule.doctorId);
      await this.ensureNoScheduleConflict(schedule, existingSchedule.id);
      await this.ensureScheduleUpdateDoesNotBreakAppointments(
        existingSchedule,
        schedule,
      );

      return this.prisma.doctorSchedule.update({
        where: {
          id: existingSchedule.id,
        },
        data: {
          dayOfWeek: schedule.dayOfWeek,
          startTime: schedule.startTime,
          endTime: schedule.endTime,
          slotDurationMin: schedule.slotDurationMin,
          maxPatientsPerSlot: schedule.maxPatientsPerSlot,
          bufferMinutes: schedule.bufferMinutes,
          locationRoomEn: schedule.locationRoomEn,
          locationRoomBn: schedule.locationRoomBn,
          isActive: schedule.isActive,
          effectiveFrom: schedule.effectiveFrom,
          effectiveTo: schedule.effectiveTo,
        },
        include: {
          doctor: {
            select: {
              id: true,
              accountId: true,
              fullNameEn: true,
              fullNameBn: true,
              availabilityStatus: true,
            },
          },
        },
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException(
            'A schedule already exists for this doctor, day, start time, and effective date',
          );
        }

        if (error.code === 'P2025') {
          throw new NotFoundException('Doctor schedule not found');
        }
      }

      throw new InternalServerErrorException(
        'Failed to update doctor schedule',
      );
    }
  }

  async deleteSchedule(scheduleId: string, payload: DeleteDoctorScheduleDto) {
    const normalizedScheduleId = this.normalizeRequiredString(
      scheduleId,
      'scheduleId',
    );
    const adminAccountId = this.normalizeRequiredString(
      payload.adminAccountId,
      'adminAccountId',
    );

    try {
      await this.ensureAdminCanManageSchedules(adminAccountId);

      const schedule = await this.findScheduleOrThrow(normalizedScheduleId);

      await this.ensureScheduleDeleteDoesNotBreakAppointments(schedule);

      return this.prisma.doctorSchedule.update({
        where: {
          id: schedule.id,
        },
        data: {
          isDeleted: true,
          deletedAt: new Date(),
        },
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Doctor schedule not found');
        }
      }

      throw new InternalServerErrorException(
        'Failed to delete doctor schedule',
      );
    }
  }

  async createScheduleOverride(
    doctorId: string,
    payload: CreateDoctorScheduleOverrideDto,
  ) {
    const override = this.normalizeOverridePayload(doctorId, payload);

    try {
      await this.ensureAdminCanManageSchedules(override.adminAccountId);
      await this.ensureDoctorCanBeScheduled(override.doctorId);
      await this.ensureNoDuplicateOverride(
        override.doctorId,
        override.overrideDate,
      );
      await this.ensureOverrideDoesNotConflictWithAppointments(override);

      return this.prisma.doctorScheduleOverride.create({
        data: {
          doctorId: override.doctorId,
          overrideDate: override.overrideDate,
          isUnavailable: override.isUnavailable,
          customStartTime: override.customStartTime,
          customEndTime: override.customEndTime,
          reason: override.reason,
        },
        include: {
          doctor: {
            select: {
              id: true,
              accountId: true,
              fullNameEn: true,
              fullNameBn: true,
              availabilityStatus: true,
            },
          },
        },
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException(
            'A schedule override already exists for this doctor and date',
          );
        }

        if (error.code === 'P2003') {
          throw new NotFoundException('Doctor profile not found');
        }
      }

      throw new InternalServerErrorException(
        'Failed to create doctor schedule override',
      );
    }
  }

  async updateScheduleOverride(
    overrideId: string,
    payload: UpdateDoctorScheduleOverrideDto,
  ) {
    const normalizedOverrideId = this.normalizeRequiredString(
      overrideId,
      'overrideId',
    );
    const adminAccountId = this.normalizeRequiredString(
      payload.adminAccountId,
      'adminAccountId',
    );

    try {
      await this.ensureAdminCanManageSchedules(adminAccountId);

      const existingOverride =
        await this.findScheduleOverrideOrThrow(normalizedOverrideId);
      const override = this.normalizeUpdateOverridePayload(existingOverride, {
        ...payload,
        adminAccountId,
      });
      const affectsAvailability = this.hasOverrideAvailabilityChange(
        existingOverride,
        override,
      );

      await this.ensureDoctorCanBeScheduled(override.doctorId);
      await this.ensureNoDuplicateOverride(
        override.doctorId,
        override.overrideDate,
        existingOverride.id,
      );

      if (affectsAvailability) {
        await this.ensureOverrideUpdateDoesNotBreakAppointments(
          existingOverride,
          override,
        );
        await this.ensureOverrideDoesNotConflictWithAppointments(override);
      }

      return this.prisma.doctorScheduleOverride.update({
        where: {
          id: existingOverride.id,
        },
        data: {
          overrideDate: override.overrideDate,
          isUnavailable: override.isUnavailable,
          customStartTime: override.customStartTime,
          customEndTime: override.customEndTime,
          reason: override.reason,
        },
        include: {
          doctor: {
            select: {
              id: true,
              accountId: true,
              fullNameEn: true,
              fullNameBn: true,
              availabilityStatus: true,
            },
          },
        },
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException(
            'A schedule override already exists for this doctor and date',
          );
        }

        if (error.code === 'P2025') {
          throw new NotFoundException('Doctor schedule override not found');
        }
      }

      throw new InternalServerErrorException(
        'Failed to update doctor schedule override',
      );
    }
  }

  async deleteScheduleOverride(
    overrideId: string,
    payload: DeleteDoctorScheduleOverrideDto,
  ) {
    const normalizedOverrideId = this.normalizeRequiredString(
      overrideId,
      'overrideId',
    );
    const adminAccountId = this.normalizeRequiredString(
      payload.adminAccountId,
      'adminAccountId',
    );

    try {
      await this.ensureAdminCanManageSchedules(adminAccountId);

      const override =
        await this.findScheduleOverrideOrThrow(normalizedOverrideId);

      await this.ensureOverrideDeleteDoesNotBreakAppointments(override);

      return this.prisma.doctorScheduleOverride.update({
        where: {
          id: override.id,
        },
        data: {
          isDeleted: true,
          deletedAt: new Date(),
        },
      });
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Doctor schedule override not found');
        }
      }

      throw new InternalServerErrorException(
        'Failed to delete doctor schedule override',
      );
    }
  }

  private normalizeCreatePayload(payload: CreateDoctorScheduleDto) {
    const adminAccountId = this.normalizeRequiredString(
      payload.adminAccountId,
      'adminAccountId',
    );
    const doctorId = this.normalizeRequiredString(payload.doctorId, 'doctorId');
    const startTime = this.normalizeTime(payload.startTime, 'startTime');
    const endTime = this.normalizeTime(payload.endTime, 'endTime');
    const startMinutes = this.timeToMinutes(startTime);
    const endMinutes = this.timeToMinutes(endTime);
    const slotDurationMin = payload.slotDurationMin ?? 15;
    const maxPatientsPerSlot = payload.maxPatientsPerSlot ?? 1;
    const bufferMinutes = payload.bufferMinutes ?? 0;
    const locationRoomEn = this.normalizeRoomNumber(
      payload.roomNumber,
      payload.locationRoomEn,
    );
    const effectiveFrom = this.parseOptionalDate(
      payload.effectiveFrom,
      'effectiveFrom',
      'start',
    );
    const effectiveTo = this.parseOptionalDate(
      payload.effectiveTo,
      'effectiveTo',
      'end',
    );

    this.validateScheduleRange(
      startMinutes,
      endMinutes,
      slotDurationMin,
      effectiveFrom,
      effectiveTo,
    );

    return {
      adminAccountId,
      doctorId,
      dayOfWeek: payload.dayOfWeek,
      startTime,
      endTime,
      startMinutes,
      endMinutes,
      slotDurationMin,
      maxPatientsPerSlot,
      bufferMinutes,
      locationRoomEn,
      locationRoomBn: this.normalizeOptionalString(payload.locationRoomBn),
      isActive: payload.isActive ?? true,
      effectiveFrom,
      effectiveTo,
    };
  }

  private normalizeUpdatePayload(
    existingSchedule: DoctorScheduleRecord,
    payload: UpdateDoctorScheduleDto & { adminAccountId: string },
  ): NormalizedSchedule {
    const hasScheduleData = [
      payload.dayOfWeek,
      payload.startTime,
      payload.endTime,
      payload.slotDurationMin,
      payload.maxPatientsPerSlot,
      payload.bufferMinutes,
      payload.roomNumber,
      payload.locationRoomEn,
      payload.locationRoomBn,
      payload.isActive,
      payload.effectiveFrom,
      payload.effectiveTo,
    ].some((value) => value !== undefined);

    if (!hasScheduleData) {
      throw new BadRequestException('No schedule data provided for update');
    }

    const dayOfWeek = payload.dayOfWeek ?? existingSchedule.dayOfWeek;
    const startTime =
      payload.startTime !== undefined
        ? this.normalizeTime(payload.startTime, 'startTime')
        : existingSchedule.startTime;
    const endTime =
      payload.endTime !== undefined
        ? this.normalizeTime(payload.endTime, 'endTime')
        : existingSchedule.endTime;
    const startMinutes = this.timeToMinutes(startTime);
    const endMinutes = this.timeToMinutes(endTime);
    const slotDurationMin =
      payload.slotDurationMin ?? existingSchedule.slotDurationMin;
    const maxPatientsPerSlot =
      payload.maxPatientsPerSlot ?? existingSchedule.maxPatientsPerSlot;
    const bufferMinutes =
      payload.bufferMinutes ?? existingSchedule.bufferMinutes;
    const isActive = payload.isActive ?? existingSchedule.isActive;
    const locationRoomEn = this.normalizeUpdatedRoomNumber(
      existingSchedule.locationRoomEn,
      isActive,
      payload.roomNumber,
      payload.locationRoomEn,
    );
    const effectiveFrom =
      payload.effectiveFrom !== undefined
        ? this.parseOptionalDate(
            payload.effectiveFrom,
            'effectiveFrom',
            'start',
          )
        : existingSchedule.effectiveFrom;
    const effectiveTo =
      payload.effectiveTo !== undefined
        ? this.parseOptionalDate(payload.effectiveTo, 'effectiveTo', 'end')
        : existingSchedule.effectiveTo;

    this.validateScheduleRange(
      startMinutes,
      endMinutes,
      slotDurationMin,
      effectiveFrom,
      effectiveTo,
    );

    return {
      id: existingSchedule.id,
      adminAccountId: payload.adminAccountId,
      doctorId: existingSchedule.doctorId,
      dayOfWeek,
      startTime,
      endTime,
      startMinutes,
      endMinutes,
      slotDurationMin,
      maxPatientsPerSlot,
      bufferMinutes,
      locationRoomEn,
      locationRoomBn:
        payload.locationRoomBn !== undefined
          ? this.normalizeOptionalString(payload.locationRoomBn)
          : existingSchedule.locationRoomBn,
      isActive,
      effectiveFrom,
      effectiveTo,
    };
  }

  private normalizeOverridePayload(
    doctorId: string,
    payload: CreateDoctorScheduleOverrideDto,
  ): NormalizedScheduleOverride {
    const normalizedDoctorId = this.normalizeRequiredString(
      doctorId,
      'doctorId',
    );
    const adminAccountId = this.normalizeRequiredString(
      payload.adminAccountId,
      'adminAccountId',
    );
    const overrideDate = this.parseRequiredDateOnly(
      payload.overrideDate,
      'overrideDate',
    );
    const isUnavailable = payload.isUnavailable ?? true;
    const customStartTime =
      payload.customStartTime !== undefined
        ? this.normalizeTime(payload.customStartTime, 'customStartTime')
        : null;
    const customEndTime =
      payload.customEndTime !== undefined
        ? this.normalizeTime(payload.customEndTime, 'customEndTime')
        : null;

    if (isUnavailable && (customStartTime || customEndTime)) {
      throw new BadRequestException(
        'Leave override cannot include customStartTime or customEndTime',
      );
    }

    if (!isUnavailable && (!customStartTime || !customEndTime)) {
      throw new BadRequestException(
        'customStartTime and customEndTime are required for time override',
      );
    }

    const customStartMinutes = customStartTime
      ? this.timeToMinutes(customStartTime)
      : null;
    const customEndMinutes = customEndTime
      ? this.timeToMinutes(customEndTime)
      : null;

    if (
      customStartMinutes !== null &&
      customEndMinutes !== null &&
      customStartMinutes >= customEndMinutes
    ) {
      throw new BadRequestException(
        'customStartTime must be before customEndTime',
      );
    }

    return {
      adminAccountId,
      doctorId: normalizedDoctorId,
      overrideDate,
      isUnavailable,
      customStartTime,
      customEndTime,
      customStartMinutes,
      customEndMinutes,
      reason: this.normalizeOptionalString(payload.reason),
    };
  }

  private normalizeUpdateOverridePayload(
    existingOverride: DoctorScheduleOverrideRecord,
    payload: UpdateDoctorScheduleOverrideDto & { adminAccountId: string },
  ): NormalizedScheduleOverride {
    const hasOverrideData = [
      payload.overrideDate,
      payload.isUnavailable,
      payload.customStartTime,
      payload.customEndTime,
      payload.reason,
    ].some((value) => value !== undefined);

    if (!hasOverrideData) {
      throw new BadRequestException(
        'No schedule override data provided for update',
      );
    }

    const overrideDate =
      payload.overrideDate !== undefined
        ? this.parseRequiredDateOnly(payload.overrideDate, 'overrideDate')
        : existingOverride.overrideDate;
    const isUnavailable =
      payload.isUnavailable ?? existingOverride.isUnavailable;
    let customStartTime: string | null = null;
    let customEndTime: string | null = null;

    if (isUnavailable) {
      if (
        payload.customStartTime !== undefined ||
        payload.customEndTime !== undefined
      ) {
        throw new BadRequestException(
          'Leave override cannot include customStartTime or customEndTime',
        );
      }
    } else {
      customStartTime =
        payload.customStartTime !== undefined
          ? this.normalizeTime(payload.customStartTime, 'customStartTime')
          : existingOverride.customStartTime;
      customEndTime =
        payload.customEndTime !== undefined
          ? this.normalizeTime(payload.customEndTime, 'customEndTime')
          : existingOverride.customEndTime;

      if (!customStartTime || !customEndTime) {
        throw new BadRequestException(
          'customStartTime and customEndTime are required for time override',
        );
      }
    }

    const customStartMinutes = customStartTime
      ? this.timeToMinutes(customStartTime)
      : null;
    const customEndMinutes = customEndTime
      ? this.timeToMinutes(customEndTime)
      : null;

    if (
      customStartMinutes !== null &&
      customEndMinutes !== null &&
      customStartMinutes >= customEndMinutes
    ) {
      throw new BadRequestException(
        'customStartTime must be before customEndTime',
      );
    }

    return {
      adminAccountId: payload.adminAccountId,
      doctorId: existingOverride.doctorId,
      overrideDate,
      isUnavailable,
      customStartTime,
      customEndTime,
      customStartMinutes,
      customEndMinutes,
      reason:
        payload.reason !== undefined
          ? this.normalizeOptionalString(payload.reason)
          : existingOverride.reason,
    };
  }

  private async ensureAdminCanManageSchedules(adminAccountId: string) {
    const account = await this.prisma.account.findUnique({
      where: {
        id: adminAccountId,
      },
      include: {
        admin: true,
      },
    });

    if (!account) {
      throw new NotFoundException('Admin account not found');
    }

    if (
      account.role !== AccountRole.ADMIN ||
      account.status !== AccountStatus.ACTIVE ||
      account.deletedAt
    ) {
      throw new ForbiddenException(
        'Only active admin accounts can create doctor schedules',
      );
    }

    if (!account.admin || account.admin.deletedAt) {
      throw new ForbiddenException('Active admin profile is required');
    }
  }

  private async ensureDoctorCanBeScheduled(doctorId: string) {
    const doctor = await this.prisma.doctor.findUnique({
      where: {
        id: doctorId,
      },
      include: {
        account: true,
      },
    });

    if (!doctor) {
      throw new NotFoundException('Doctor profile not found');
    }

    if (
      doctor.deletedAt ||
      doctor.availabilityStatus !== DoctorStatus.ACTIVE ||
      doctor.account.deletedAt ||
      doctor.account.status !== AccountStatus.ACTIVE ||
      doctor.account.role !== AccountRole.DOCTOR
    ) {
      throw new BadRequestException('Doctor profile is not active');
    }
  }

  private async findScheduleOrThrow(scheduleId: string) {
    const schedule = await this.prisma.doctorSchedule.findFirst({
      where: {
        id: scheduleId,
        isDeleted: false,
        deletedAt: null,
      },
      select: {
        id: true,
        doctorId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        slotDurationMin: true,
        maxPatientsPerSlot: true,
        bufferMinutes: true,
        locationRoomEn: true,
        locationRoomBn: true,
        isActive: true,
        effectiveFrom: true,
        effectiveTo: true,
      },
    });

    if (!schedule) {
      throw new NotFoundException('Doctor schedule not found');
    }

    return schedule;
  }

  private async findScheduleOverrideOrThrow(overrideId: string) {
    const override = await this.prisma.doctorScheduleOverride.findFirst({
      where: {
        id: overrideId,
        isDeleted: false,
        deletedAt: null,
      },
      select: {
        id: true,
        doctorId: true,
        overrideDate: true,
        isUnavailable: true,
        customStartTime: true,
        customEndTime: true,
        reason: true,
      },
    });

    if (!override) {
      throw new NotFoundException('Doctor schedule override not found');
    }

    return override;
  }

  private async ensureScheduleUpdateDoesNotBreakAppointments(
    existingSchedule: DoctorScheduleRecord,
    nextSchedule: NormalizedSchedule,
  ) {
    const impactedAppointment = await this.findFirstImpactedFutureAppointment(
      existingSchedule,
      (appointment) => {
        return !this.appointmentFitsSchedule(appointment, nextSchedule);
      },
    );

    if (impactedAppointment) {
      throw new ConflictException(
        'Schedule update conflicts with future active appointments. Cancel or reschedule those appointments first',
      );
    }
  }

  private async ensureScheduleDeleteDoesNotBreakAppointments(
    schedule: DoctorScheduleRecord,
  ) {
    const impactedAppointment =
      await this.findFirstImpactedFutureAppointment(schedule);

    if (impactedAppointment) {
      throw new ConflictException(
        'Schedule has future active appointments. Cancel or reschedule them before deleting this schedule',
      );
    }
  }

  private async findFirstImpactedFutureAppointment(
    schedule: DoctorScheduleRecord,
    extraPredicate?: (appointment: ScheduleAppointment) => boolean,
  ) {
    const appointments = await this.prisma.appointment.findMany({
      where: {
        doctorId: schedule.doctorId,
        scheduledDate: {
          gte: this.getTodayDateOnly(),
        },
        status: {
          in: [
            AppointmentStatus.SCHEDULED,
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.IN_PROGRESS,
          ],
        },
      },
      select: {
        id: true,
        scheduledDate: true,
        slotStartTime: true,
        slotEndTime: true,
      },
      orderBy: {
        scheduledDate: 'asc',
      },
    });

    return appointments.find((appointment) => {
      if (!this.appointmentFitsSchedule(appointment, schedule)) {
        return false;
      }

      return extraPredicate ? extraPredicate(appointment) : true;
    });
  }

  private appointmentFitsSchedule(
    appointment: ScheduleAppointment,
    schedule: DoctorScheduleRecord | NormalizedSchedule,
  ) {
    if (!schedule.isActive) {
      return false;
    }

    if (
      this.getDayOfWeekFromDate(appointment.scheduledDate) !==
      schedule.dayOfWeek
    ) {
      return false;
    }

    if (
      !this.dateRangesOverlap(
        schedule.effectiveFrom,
        schedule.effectiveTo,
        appointment.scheduledDate,
        appointment.scheduledDate,
      )
    ) {
      return false;
    }

    const scheduleStart =
      'startMinutes' in schedule
        ? schedule.startMinutes
        : this.timeToMinutes(schedule.startTime);
    const scheduleEnd =
      'endMinutes' in schedule
        ? schedule.endMinutes
        : this.timeToMinutes(schedule.endTime);
    const appointmentStart = this.timeToMinutes(appointment.slotStartTime);
    const appointmentEnd = this.timeToMinutes(appointment.slotEndTime);

    return appointmentStart >= scheduleStart && appointmentEnd <= scheduleEnd;
  }

  private async ensureNoScheduleConflict(
    schedule: NormalizedSchedule,
    excludedScheduleId?: string,
  ) {
    const existingSchedules = await this.prisma.doctorSchedule.findMany({
      where: {
        dayOfWeek: schedule.dayOfWeek,
        isDeleted: false,
        deletedAt: null,
      },
      select: {
        id: true,
        doctorId: true,
        startTime: true,
        endTime: true,
        locationRoomEn: true,
        effectiveFrom: true,
        effectiveTo: true,
        isActive: true,
        doctor: {
          select: {
            fullNameEn: true,
          },
        },
      },
    });

    for (const existingSchedule of existingSchedules) {
      if (existingSchedule.id === excludedScheduleId) {
        continue;
      }

      const isSameDoctor = existingSchedule.doctorId === schedule.doctorId;

      if (
        isSameDoctor &&
        existingSchedule.startTime === schedule.startTime &&
        this.areDatesEqual(
          existingSchedule.effectiveFrom,
          schedule.effectiveFrom,
        )
      ) {
        throw new ConflictException(
          'A schedule already exists for this doctor, day, start time, and effective date',
        );
      }

      if (!schedule.isActive || !existingSchedule.isActive) {
        continue;
      }

      const existingStart = this.timeToMinutes(existingSchedule.startTime);
      const existingEnd = this.timeToMinutes(existingSchedule.endTime);
      const hasDateConflict = this.dateRangesOverlap(
        schedule.effectiveFrom,
        schedule.effectiveTo,
        existingSchedule.effectiveFrom,
        existingSchedule.effectiveTo,
      );
      const hasTimeConflict = this.timeRangesOverlap(
        schedule.startMinutes,
        schedule.endMinutes,
        existingStart,
        existingEnd,
      );

      if (!hasDateConflict || !hasTimeConflict) {
        continue;
      }

      if (isSameDoctor) {
        throw new ConflictException(
          'Schedule overlaps with an existing active schedule for this doctor',
        );
      }

      if (
        this.getRoomKey(existingSchedule.locationRoomEn) ===
        this.getRoomKey(schedule.locationRoomEn)
      ) {
        throw new ConflictException(
          `Room ${schedule.locationRoomEn} already has a schedule at this time${
            existingSchedule.doctor.fullNameEn
              ? ` for Dr. ${existingSchedule.doctor.fullNameEn}`
              : ''
          }`,
        );
      }
    }
  }

  private async ensureNoDuplicateOverride(
    doctorId: string,
    overrideDate: Date,
    excludedOverrideId?: string,
  ) {
    const existingOverride = await this.prisma.doctorScheduleOverride.findFirst(
      {
        where: {
          doctorId,
          overrideDate,
          isDeleted: false,
          deletedAt: null,
        },
        select: {
          id: true,
        },
      },
    );

    if (existingOverride && existingOverride.id !== excludedOverrideId) {
      throw new ConflictException(
        'A schedule override already exists for this doctor and date',
      );
    }
  }

  private async ensureOverrideDoesNotConflictWithAppointments(
    override: NormalizedScheduleOverride,
  ) {
    const appointments = await this.prisma.appointment.findMany({
      where: {
        doctorId: override.doctorId,
        scheduledDate: override.overrideDate,
        status: {
          in: [
            AppointmentStatus.SCHEDULED,
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.IN_PROGRESS,
          ],
        },
      },
      select: {
        id: true,
        slotStartTime: true,
        slotEndTime: true,
      },
    });

    if (appointments.length === 0) {
      return;
    }

    if (override.isUnavailable) {
      throw new ConflictException(
        'Doctor has active appointments on this date. Cancel or reschedule them before adding leave',
      );
    }

    const conflictingAppointment = appointments.find((appointment) => {
      const appointmentStart = this.timeToMinutes(appointment.slotStartTime);
      const appointmentEnd = this.timeToMinutes(appointment.slotEndTime);

      return (
        override.customStartMinutes === null ||
        override.customEndMinutes === null ||
        appointmentStart < override.customStartMinutes ||
        appointmentEnd > override.customEndMinutes
      );
    });

    if (conflictingAppointment) {
      throw new ConflictException(
        'Doctor has active appointments outside the requested override time. Cancel or reschedule conflicting appointments first',
      );
    }
  }

  private async ensureOverrideUpdateDoesNotBreakAppointments(
    existingOverride: DoctorScheduleOverrideRecord,
    nextOverride: NormalizedScheduleOverride,
  ) {
    if (
      this.areDatesEqual(
        existingOverride.overrideDate,
        nextOverride.overrideDate,
      )
    ) {
      return;
    }

    await this.ensureOverrideDeleteDoesNotBreakAppointments(existingOverride);
  }

  private async ensureOverrideDeleteDoesNotBreakAppointments(
    override: DoctorScheduleOverrideRecord,
  ) {
    if (override.isUnavailable) {
      return;
    }

    const impactedAppointment =
      await this.findFirstAppointmentNotCoveredByRecurringSchedule(
        override.doctorId,
        override.overrideDate,
      );

    if (impactedAppointment) {
      throw new ConflictException(
        'Schedule override has active appointments that are not covered by the recurring schedule. Cancel or reschedule them before changing this override',
      );
    }
  }

  private async findFirstAppointmentNotCoveredByRecurringSchedule(
    doctorId: string,
    scheduledDate: Date,
  ) {
    const appointments = await this.findActiveAppointmentsForDoctorDate(
      doctorId,
      scheduledDate,
    );

    if (appointments.length === 0) {
      return undefined;
    }

    const schedules = await this.prisma.doctorSchedule.findMany({
      where: {
        doctorId,
        dayOfWeek: this.getDayOfWeekFromDate(scheduledDate),
        isActive: true,
        isDeleted: false,
        deletedAt: null,
      },
      select: {
        id: true,
        doctorId: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        slotDurationMin: true,
        maxPatientsPerSlot: true,
        bufferMinutes: true,
        locationRoomEn: true,
        locationRoomBn: true,
        isActive: true,
        effectiveFrom: true,
        effectiveTo: true,
      },
    });

    return appointments.find((appointment) => {
      return !schedules.some((schedule) =>
        this.appointmentFitsSchedule(appointment, schedule),
      );
    });
  }

  private async findActiveAppointmentsForDoctorDate(
    doctorId: string,
    scheduledDate: Date,
  ) {
    return this.prisma.appointment.findMany({
      where: {
        doctorId,
        scheduledDate,
        status: {
          in: [
            AppointmentStatus.SCHEDULED,
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.IN_PROGRESS,
          ],
        },
      },
      select: {
        id: true,
        scheduledDate: true,
        slotStartTime: true,
        slotEndTime: true,
      },
      orderBy: {
        slotStartTime: 'asc',
      },
    });
  }

  private hasOverrideAvailabilityChange(
    existingOverride: DoctorScheduleOverrideRecord,
    nextOverride: NormalizedScheduleOverride,
  ) {
    return (
      !this.areDatesEqual(
        existingOverride.overrideDate,
        nextOverride.overrideDate,
      ) ||
      existingOverride.isUnavailable !== nextOverride.isUnavailable ||
      existingOverride.customStartTime !== nextOverride.customStartTime ||
      existingOverride.customEndTime !== nextOverride.customEndTime
    );
  }

  private normalizeRequiredString(
    value: string | undefined,
    fieldName: string,
  ) {
    const normalizedValue = value?.trim();

    if (!normalizedValue) {
      throw new BadRequestException(`${fieldName} is required`);
    }

    return normalizedValue;
  }

  private normalizeOptionalString(value?: string) {
    const normalizedValue = value?.trim();

    return normalizedValue || null;
  }

  private normalizeRoomNumber(
    roomNumber?: string,
    locationRoomEn?: string,
  ): string {
    const normalizedRoomNumber = roomNumber?.trim();
    const normalizedLocationRoom = locationRoomEn?.trim();
    const resolvedRoomNumber = normalizedRoomNumber ?? normalizedLocationRoom;

    if (!resolvedRoomNumber) {
      throw new BadRequestException('roomNumber is required');
    }

    if (
      normalizedRoomNumber &&
      normalizedLocationRoom &&
      this.getRoomKey(normalizedRoomNumber) !==
        this.getRoomKey(normalizedLocationRoom)
    ) {
      throw new BadRequestException(
        'roomNumber and locationRoomEn must match when both are provided',
      );
    }

    return resolvedRoomNumber;
  }

  private normalizeUpdatedRoomNumber(
    existingRoomNumber: string | null,
    isActive: boolean,
    roomNumber?: string,
    locationRoomEn?: string,
  ) {
    const normalizedRoomNumber = roomNumber?.trim();
    const normalizedLocationRoom = locationRoomEn?.trim();

    if (roomNumber !== undefined || locationRoomEn !== undefined) {
      if (
        normalizedRoomNumber &&
        normalizedLocationRoom &&
        this.getRoomKey(normalizedRoomNumber) !==
          this.getRoomKey(normalizedLocationRoom)
      ) {
        throw new BadRequestException(
          'roomNumber and locationRoomEn must match when both are provided',
        );
      }

      const resolvedRoomNumber =
        normalizedRoomNumber || normalizedLocationRoom || null;

      if (isActive && !resolvedRoomNumber) {
        throw new BadRequestException('roomNumber is required');
      }

      return resolvedRoomNumber;
    }

    const resolvedRoomNumber = existingRoomNumber?.trim() || null;

    if (isActive && !resolvedRoomNumber) {
      throw new BadRequestException('roomNumber is required');
    }

    return resolvedRoomNumber;
  }

  private validateScheduleRange(
    startMinutes: number,
    endMinutes: number,
    slotDurationMin: number,
    effectiveFrom: Date | null,
    effectiveTo: Date | null,
  ) {
    if (startMinutes >= endMinutes) {
      throw new BadRequestException('startTime must be before endTime');
    }

    if (slotDurationMin > endMinutes - startMinutes) {
      throw new BadRequestException(
        'slotDurationMin must fit inside the schedule time range',
      );
    }

    if (
      effectiveFrom &&
      effectiveTo &&
      effectiveFrom.getTime() > effectiveTo.getTime()
    ) {
      throw new BadRequestException('effectiveFrom must be before effectiveTo');
    }
  }

  private normalizeTime(value: string | undefined, fieldName: string) {
    const normalizedValue = this.normalizeRequiredString(value, fieldName);

    if (!HH_MM_TIME_REGEX.test(normalizedValue)) {
      throw new BadRequestException(
        `${fieldName} ${HH_MM_TIME_FORMAT_MESSAGE}`,
      );
    }

    return normalizedValue;
  }

  private parseOptionalDate(
    value: string | undefined,
    fieldName: string,
    boundary: 'start' | 'end',
  ) {
    const normalizedValue = value?.trim();

    if (!normalizedValue) {
      return null;
    }

    const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;
    const date = dateOnlyPattern.test(normalizedValue)
      ? new Date(
          `${normalizedValue}T${
            boundary === 'start' ? '00:00:00.000Z' : '23:59:59.999Z'
          }`,
        )
      : new Date(normalizedValue);

    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException(`${fieldName} must be a valid date`);
    }

    return date;
  }

  private parseRequiredDateOnly(value: string | undefined, fieldName: string) {
    const normalizedValue = this.normalizeRequiredString(value, fieldName);
    const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;

    if (!dateOnlyPattern.test(normalizedValue)) {
      throw new BadRequestException(
        `${fieldName} must be in YYYY-MM-DD format`,
      );
    }

    const date = new Date(`${normalizedValue}T00:00:00.000Z`);

    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== normalizedValue
    ) {
      throw new BadRequestException(`${fieldName} must be a valid date`);
    }

    return date;
  }

  private timeToMinutes(time: string) {
    const [hours, minutes] = time.split(':').map(Number);

    return hours * 60 + minutes;
  }

  private areDatesEqual(left: Date | null, right: Date | null) {
    if (!left && !right) {
      return true;
    }

    if (!left || !right) {
      return false;
    }

    return left.getTime() === right.getTime();
  }

  private dateRangesOverlap(
    firstStart: Date | null,
    firstEnd: Date | null,
    secondStart: Date | null,
    secondEnd: Date | null,
  ) {
    const firstStartTime = firstStart?.getTime() ?? Number.NEGATIVE_INFINITY;
    const firstEndTime = firstEnd?.getTime() ?? Number.POSITIVE_INFINITY;
    const secondStartTime = secondStart?.getTime() ?? Number.NEGATIVE_INFINITY;
    const secondEndTime = secondEnd?.getTime() ?? Number.POSITIVE_INFINITY;

    return firstStartTime <= secondEndTime && secondStartTime <= firstEndTime;
  }

  private timeRangesOverlap(
    firstStart: number,
    firstEnd: number,
    secondStart: number,
    secondEnd: number,
  ) {
    return firstStart < secondEnd && secondStart < firstEnd;
  }

  private getRoomKey(roomNumber: string | null) {
    return roomNumber?.trim().toLowerCase() ?? '';
  }

  private getTodayDateOnly() {
    return new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
  }

  private getDayOfWeekFromDate(date: Date) {
    const days: DayOfWeek[] = [
      DayOfWeek.SUNDAY,
      DayOfWeek.MONDAY,
      DayOfWeek.TUESDAY,
      DayOfWeek.WEDNESDAY,
      DayOfWeek.THURSDAY,
      DayOfWeek.FRIDAY,
      DayOfWeek.SATURDAY,
    ];

    return days[date.getUTCDay()];
  }
}
