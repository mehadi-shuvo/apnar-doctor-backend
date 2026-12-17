import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, PaymentStatus, Prisma } from '@prisma/client';
import { UpdateDoctorAppointmentClinicalNotesDto } from '../dto/update-doctor-appointment-clinical-notes.dto';
import { UpdateDoctorAppointmentFollowUpDto } from '../dto/update-doctor-appointment-follow-up.dto';
import { AppointmentSlotHelper } from '../helpers/appointment-slot.helper';
import {
  AppointmentDatabaseClient,
  AppointmentRepository,
} from '../repositories/appointment.repository';
import { AppointmentValidator } from '../validators/appointment.validator';
import { runSerializableTransactionWithRetry } from '../../common/prisma/transaction.util';

const DOCTOR_STARTABLE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.SCHEDULED,
  AppointmentStatus.CONFIRMED,
];

const DOCTOR_COMPLETABLE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.SCHEDULED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.IN_PROGRESS,
];

const DOCTOR_CONSULTATION_EDITABLE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.IN_PROGRESS,
  AppointmentStatus.COMPLETED,
];

const TRANSACTION_RETRIES = 3;

type DoctorAppointmentMutationRecord = NonNullable<
  Prisma.PromiseReturnType<
    AppointmentRepository['findDoctorAppointmentForManagement']
  >
>;

@Injectable()
export class DoctorAppointmentConsultationService {
  constructor(
    private readonly repository: AppointmentRepository,
    private readonly validator: AppointmentValidator,
    private readonly slotHelper: AppointmentSlotHelper,
  ) {}

  async markAppointmentInProgress(doctorId: string, appointmentId: string) {
    const normalizedDoctorId = this.validator.normalizeRequiredString(
      doctorId,
      'doctorId',
    );
    const normalizedAppointmentId = this.validator.normalizeRequiredString(
      appointmentId,
      'appointmentId',
    );

    return this.runMutationTransaction(async (tx) => {
      const appointment = await this.getMutableDoctorAppointment(
        tx,
        normalizedDoctorId,
        normalizedAppointmentId,
      );
      this.assertAppointmentCanStart(appointment);

      return this.repository.updateDoctorAppointmentForDoctorView(
        tx,
        appointment.id,
        {
          status: AppointmentStatus.IN_PROGRESS,
          startedAt: appointment.startedAt ?? new Date(),
          completedAt: null,
        },
      );
    }, 'Failed to mark doctor appointment in progress');
  }

  async markAppointmentCompleted(doctorId: string, appointmentId: string) {
    const normalizedDoctorId = this.validator.normalizeRequiredString(
      doctorId,
      'doctorId',
    );
    const normalizedAppointmentId = this.validator.normalizeRequiredString(
      appointmentId,
      'appointmentId',
    );

    return this.runMutationTransaction(async (tx) => {
      const appointment = await this.getMutableDoctorAppointment(
        tx,
        normalizedDoctorId,
        normalizedAppointmentId,
      );
      this.assertAppointmentCanComplete(appointment);

      const now = new Date();

      return this.repository.updateDoctorAppointmentForDoctorView(
        tx,
        appointment.id,
        {
          status: AppointmentStatus.COMPLETED,
          startedAt: appointment.startedAt ?? now,
          completedAt: now,
        },
      );
    }, 'Failed to mark doctor appointment completed');
  }

  async updateClinicalNotes(
    doctorId: string,
    appointmentId: string,
    payload: UpdateDoctorAppointmentClinicalNotesDto,
  ) {
    const normalizedDoctorId = this.validator.normalizeRequiredString(
      doctorId,
      'doctorId',
    );
    const normalizedAppointmentId = this.validator.normalizeRequiredString(
      appointmentId,
      'appointmentId',
    );
    const clinicalNotes = this.validator.normalizeRequiredString(
      payload.clinicalNotes,
      'clinicalNotes',
    );

    return this.runMutationTransaction(async (tx) => {
      const appointment = await this.getMutableDoctorAppointment(
        tx,
        normalizedDoctorId,
        normalizedAppointmentId,
      );
      this.assertAppointmentSupportsConsultationUpdates(
        appointment,
        'clinical notes',
      );

      return this.repository.updateDoctorAppointmentForDoctorView(
        tx,
        appointment.id,
        {
          clinicalNotes,
        },
      );
    }, 'Failed to update doctor appointment clinical notes');
  }

  async updateFollowUp(
    doctorId: string,
    appointmentId: string,
    payload: UpdateDoctorAppointmentFollowUpDto,
  ) {
    const normalizedDoctorId = this.validator.normalizeRequiredString(
      doctorId,
      'doctorId',
    );
    const normalizedAppointmentId = this.validator.normalizeRequiredString(
      appointmentId,
      'appointmentId',
    );
    const followUpNotes = this.validator.normalizeOptionalString(
      payload.followUpNotes,
    );

    if (payload.followUpRequired && !followUpNotes) {
      throw new BadRequestException(
        'followUpNotes is required when followUpRequired is true',
      );
    }

    return this.runMutationTransaction(async (tx) => {
      const appointment = await this.getMutableDoctorAppointment(
        tx,
        normalizedDoctorId,
        normalizedAppointmentId,
      );
      this.assertAppointmentSupportsConsultationUpdates(
        appointment,
        'follow-up details',
      );

      return this.repository.updateDoctorAppointmentForDoctorView(
        tx,
        appointment.id,
        {
          followUpRequired: payload.followUpRequired,
          followUpNotes: payload.followUpRequired ? followUpNotes : null,
        },
      );
    }, 'Failed to update doctor appointment follow-up');
  }

  private async getMutableDoctorAppointment(
    tx: AppointmentDatabaseClient,
    doctorId: string,
    appointmentId: string,
  ): Promise<DoctorAppointmentMutationRecord> {
    const doctor = await this.repository.findDoctorById(tx, doctorId);
    this.validator.assertDoctorCanAccessAppointments(doctor);

    const appointment =
      await this.repository.findDoctorAppointmentForManagement(
        tx,
        appointmentId,
        doctorId,
      );

    if (!appointment) {
      throw new NotFoundException(
        'Appointment not found for the selected doctor',
      );
    }

    return appointment;
  }

  private assertAppointmentCanStart(
    appointment: DoctorAppointmentMutationRecord,
  ): void {
    if (!DOCTOR_STARTABLE_APPOINTMENT_STATUSES.includes(appointment.status)) {
      throw new ConflictException(
        'Only scheduled or confirmed appointments can be marked in progress',
      );
    }

    this.assertAppointmentPaymentSettledForConsultation(appointment);

    if (
      !this.slotHelper.hasSlotStarted(
        appointment.scheduledDate,
        appointment.slotStartTime,
      )
    ) {
      throw new ConflictException(
        'Appointment cannot be marked in progress before its scheduled slot starts',
      );
    }
  }

  private assertAppointmentCanComplete(
    appointment: DoctorAppointmentMutationRecord,
  ): void {
    if (!DOCTOR_COMPLETABLE_APPOINTMENT_STATUSES.includes(appointment.status)) {
      throw new ConflictException(
        'Only scheduled, confirmed, or in-progress appointments can be marked completed',
      );
    }

    this.assertAppointmentPaymentSettledForConsultation(appointment);

    if (
      !appointment.startedAt &&
      !this.slotHelper.hasSlotStarted(
        appointment.scheduledDate,
        appointment.slotStartTime,
      )
    ) {
      throw new ConflictException(
        'Appointment cannot be marked completed before its scheduled slot starts',
      );
    }
  }

  private assertAppointmentPaymentSettledForConsultation(
    appointment: DoctorAppointmentMutationRecord,
  ): void {
    if (
      appointment.order.paymentStatus === PaymentStatus.SUCCESS ||
      appointment.order.paymentStatus === PaymentStatus.WAIVED ||
      appointment.order.netAmount.isZero()
    ) {
      return;
    }

    throw new ConflictException(
      'Appointment payment must be successful or waived before consultation can start or complete',
    );
  }

  private assertAppointmentSupportsConsultationUpdates(
    appointment: DoctorAppointmentMutationRecord,
    fieldLabel: string,
  ): void {
    if (
      !DOCTOR_CONSULTATION_EDITABLE_APPOINTMENT_STATUSES.includes(
        appointment.status,
      )
    ) {
      throw new ConflictException(
        `Only in-progress or completed appointments can update ${fieldLabel}`,
      );
    }
  }

  private async runMutationTransaction<T>(
    operation: (tx: AppointmentDatabaseClient) => Promise<T>,
    failureMessage: string,
  ): Promise<T> {
    return runSerializableTransactionWithRetry({
      runTransaction: (transactionOperation) =>
        this.repository.runSerializableTransaction(transactionOperation),
      operation: (tx: AppointmentDatabaseClient) => operation(tx),
      retries: TRANSACTION_RETRIES,
      retryFailureMessage:
        'The appointment was updated by another request. Please try again',
      handleError: (error) => this.handleMutationError(error, failureMessage),
    });
  }

  private handleMutationError(error: unknown, failureMessage: string): never {
    if (error instanceof HttpException) {
      throw error;
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2034') {
        throw new ConflictException(
          'The appointment was updated by another request. Please try again',
        );
      }

      if (error.code === 'P2025') {
        throw new NotFoundException(
          'Appointment not found for the selected doctor',
        );
      }
    }

    throw new InternalServerErrorException(failureMessage);
  }
}
