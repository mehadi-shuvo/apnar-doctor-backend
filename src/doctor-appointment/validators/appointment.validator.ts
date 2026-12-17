import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AccountRole, AccountStatus, DoctorStatus } from '@prisma/client';
import { BookDoctorAppointmentDto } from '../dto/book-doctor-appointment.dto';
import { AppointmentSlotHelper } from '../helpers/appointment-slot.helper';
import type {
  AppointmentDoctorRecord,
  AppointmentPatientRecord,
  NormalizedBookingPayload,
} from '../types/doctor-appointment.type';
import {
  HH_MM_TIME_FORMAT_MESSAGE,
  HH_MM_TIME_REGEX,
} from '../../common/constants/time.constants';

@Injectable()
export class AppointmentValidator {
  constructor(private readonly slotHelper: AppointmentSlotHelper) {}

  normalizeBookingPayload(
    payload: BookDoctorAppointmentDto,
  ): NormalizedBookingPayload {
    return {
      patientId: this.normalizeRequiredString(payload.patientId, 'patientId'),
      doctorId: this.normalizeRequiredString(payload.doctorId, 'doctorId'),
      dependentId: this.normalizeOptionalString(payload.dependentId),
      scheduledDate: this.parseDateOnly(payload.scheduledDate, 'scheduledDate'),
      slotStartTime: this.normalizeTime(payload.slotStartTime, 'slotStartTime'),
      chiefComplaint: this.normalizeOptionalString(payload.chiefComplaint),
    };
  }

  normalizeRequiredString(
    value: string | undefined,
    fieldName: string,
  ): string {
    const normalizedValue = value?.trim();

    if (!normalizedValue) {
      throw new BadRequestException(`${fieldName} is required`);
    }

    return normalizedValue;
  }

  normalizeOptionalString(value?: string): string | null {
    const normalizedValue = value?.trim();

    return normalizedValue || null;
  }

  parseDateOnly(value: string | undefined, fieldName: string): Date {
    const normalizedValue = this.normalizeRequiredString(value, fieldName);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedValue)) {
      throw new BadRequestException(
        `${fieldName} must be in YYYY-MM-DD format`,
      );
    }

    const date = new Date(`${normalizedValue}T00:00:00.000Z`);

    if (
      Number.isNaN(date.getTime()) ||
      this.slotHelper.toDateOnlyString(date) !== normalizedValue
    ) {
      throw new BadRequestException(`${fieldName} must be a valid date`);
    }

    return date;
  }

  assertActivePatient(
    patient: AppointmentPatientRecord,
  ): asserts patient is NonNullable<AppointmentPatientRecord> {
    if (!patient) {
      throw new NotFoundException('Patient profile not found');
    }

    if (
      patient.deletedAt ||
      patient.account.deletedAt ||
      patient.account.role !== AccountRole.PATIENT ||
      patient.account.status !== AccountStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'Only an active patient account can access appointments',
      );
    }
  }

  assertDependentExists(dependentId: string | null, exists: boolean): void {
    if (dependentId && !exists) {
      throw new NotFoundException(
        'Dependent not found for the selected patient',
      );
    }
  }

  assertBookableDoctor(
    doctor: AppointmentDoctorRecord,
  ): asserts doctor is NonNullable<AppointmentDoctorRecord> {
    if (!doctor) {
      throw new NotFoundException('Doctor profile not found');
    }

    if (
      doctor.deletedAt ||
      doctor.account.deletedAt ||
      doctor.account.role !== AccountRole.DOCTOR ||
      doctor.account.status !== AccountStatus.ACTIVE ||
      doctor.availabilityStatus !== DoctorStatus.ACTIVE
    ) {
      throw new ConflictException(
        'Doctor is not currently available for appointments',
      );
    }

    if (doctor.consultationFee === null) {
      throw new ConflictException(
        'Doctor consultation fee is not configured yet',
      );
    }
  }

  assertDoctorCanAccessAppointments(
    doctor: AppointmentDoctorRecord,
  ): asserts doctor is NonNullable<AppointmentDoctorRecord> {
    if (!doctor) {
      throw new NotFoundException('Doctor profile not found');
    }

    if (
      doctor.deletedAt ||
      doctor.account.deletedAt ||
      doctor.account.role !== AccountRole.DOCTOR ||
      doctor.account.status !== AccountStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'Only an active doctor account can access appointments',
      );
    }
  }

  private normalizeTime(value: string | undefined, fieldName: string): string {
    const normalizedValue = this.normalizeRequiredString(value, fieldName);

    if (!HH_MM_TIME_REGEX.test(normalizedValue)) {
      throw new BadRequestException(
        `${fieldName} ${HH_MM_TIME_FORMAT_MESSAGE}`,
      );
    }

    return normalizedValue;
  }
}
