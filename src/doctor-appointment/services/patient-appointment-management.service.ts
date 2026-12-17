import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import {
  AppointmentStatus,
  NotificationChannel,
  NotificationType,
  OrderStatus,
  PaymentStatus,
  Prisma,
} from '@prisma/client';
import { CancelDoctorAppointmentDto } from '../dto/cancel-doctor-appointment.dto';
import { RescheduleDoctorAppointmentDto } from '../dto/reschedule-doctor-appointment.dto';
import { AppointmentSlotHelper } from '../helpers/appointment-slot.helper';
import {
  AppointmentDatabaseClient,
  AppointmentRepository,
} from '../repositories/appointment.repository';
import { AppointmentValidator } from '../validators/appointment.validator';
import { AppointmentQueryService } from './appointment-query.service';
import {
  HH_MM_TIME_FORMAT_MESSAGE,
  HH_MM_TIME_REGEX,
} from '../../common/constants/time.constants';
import { runSerializableTransactionWithRetry } from '../../common/prisma/transaction.util';

const PATIENT_MUTABLE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.SCHEDULED,
  AppointmentStatus.CONFIRMED,
];

const PATIENT_MUTABLE_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
];

const TRANSACTION_RETRIES = 3;

type AppointmentMutationAction = 'cancel' | 'reschedule';
type PatientAppointmentRecord = NonNullable<
  Prisma.PromiseReturnType<
    AppointmentRepository['findPatientAppointmentForMutation']
  >
>;

@Injectable()
export class PatientAppointmentManagementService {
  constructor(
    private readonly repository: AppointmentRepository,
    private readonly validator: AppointmentValidator,
    private readonly slotHelper: AppointmentSlotHelper,
    private readonly queryService: AppointmentQueryService,
  ) {}

  async cancelAppointment(
    appointmentId: string,
    payload: CancelDoctorAppointmentDto,
  ) {
    const normalizedAppointmentId = this.validator.normalizeRequiredString(
      appointmentId,
      'appointmentId',
    );
    const patientId = this.validator.normalizeRequiredString(
      payload.patientId,
      'patientId',
    );
    const reason = this.validator.normalizeRequiredString(
      payload.reason,
      'reason',
    );

    return this.runMutationTransaction('cancel', async (tx) => {
      const appointment = await this.getMutablePatientAppointment(
        tx,
        normalizedAppointmentId,
        patientId,
      );
      this.assertAppointmentCanBeChanged(appointment, 'cancel');

      await this.repository.cancelOrder(
        tx,
        appointment.order.id,
        reason,
        new Date(),
      );
      const cancelledAppointment = await this.repository.cancelAppointment(
        tx,
        appointment.id,
        reason,
      );
      const refund = await this.createRefundRequestWhenRequired(
        tx,
        appointment,
        patientId,
        reason,
      );

      await this.repository.createNotification(tx, {
        patientId,
        orderId: appointment.order.id,
        type: NotificationType.APPOINTMENT_CANCELLED,
        channel: NotificationChannel.IN_APP,
        titleEn: 'Appointment cancelled',
        titleBn: 'অ্যাপয়েন্টমেন্ট বাতিল হয়েছে',
        bodyEn: `Your appointment with Dr. ${appointment.doctor.fullNameEn} has been cancelled.`,
        dataPayload: {
          appointmentId: appointment.id,
          scheduledDate: this.slotHelper.toDateOnlyString(
            appointment.scheduledDate,
          ),
          slotStartTime: appointment.slotStartTime,
          refundRequested: refund !== null,
        },
      });

      return {
        appointment: cancelledAppointment,
        refund,
      };
    });
  }

  async rescheduleAppointment(
    appointmentId: string,
    payload: RescheduleDoctorAppointmentDto,
  ) {
    const normalizedAppointmentId = this.validator.normalizeRequiredString(
      appointmentId,
      'appointmentId',
    );
    const patientId = this.validator.normalizeRequiredString(
      payload.patientId,
      'patientId',
    );
    const scheduledDate = this.validator.parseDateOnly(
      payload.scheduledDate,
      'scheduledDate',
    );
    const slotStartTime = this.normalizeSlotStartTime(payload.slotStartTime);
    const reason = this.validator.normalizeOptionalString(payload.reason);

    return this.runMutationTransaction('reschedule', async (tx) => {
      const appointment = await this.getMutablePatientAppointment(
        tx,
        normalizedAppointmentId,
        patientId,
      );
      this.assertAppointmentCanBeChanged(appointment, 'reschedule');

      if (
        this.slotHelper.toDateOnlyString(appointment.scheduledDate) ===
          this.slotHelper.toDateOnlyString(scheduledDate) &&
        appointment.slotStartTime === slotStartTime
      ) {
        throw new BadRequestException(
          'The new appointment date and slot must be different',
        );
      }

      const duplicateAppointment =
        await this.repository.findDuplicateActiveAppointment(tx, {
          doctorId: appointment.doctorId,
          patientId,
          dependentId: appointment.dependentId,
          scheduledDate,
          excludedAppointmentId: appointment.id,
        });

      if (duplicateAppointment) {
        throw new ConflictException(
          'An active appointment already exists for this patient and doctor on the requested date',
        );
      }

      const slot = await this.resolveAvailableSlot(
        tx,
        appointment.doctorId,
        appointment.id,
        scheduledDate,
        slotStartTime,
      );
      const previousSchedule = {
        scheduledDate: this.slotHelper.toDateOnlyString(
          appointment.scheduledDate,
        ),
        slotStartTime: appointment.slotStartTime,
        slotEndTime: appointment.slotEndTime,
      };
      const rescheduledAppointment =
        await this.repository.rescheduleAppointment(tx, appointment.id, {
          scheduledDate,
          slotStartTime: slot.startTime,
          slotEndTime: slot.endTime,
          durationMinutes: slot.durationMinutes,
          roomLocation: slot.roomLocationEn,
        });

      await this.repository.createNotification(tx, {
        patientId,
        orderId: appointment.order.id,
        type: NotificationType.APPOINTMENT_RESCHEDULED,
        channel: NotificationChannel.IN_APP,
        titleEn: 'Appointment rescheduled',
        titleBn: 'অ্যাপয়েন্টমেন্টের সময় পরিবর্তন হয়েছে',
        bodyEn: `Your appointment with Dr. ${appointment.doctor.fullNameEn} has been rescheduled.`,
        dataPayload: {
          appointmentId: appointment.id,
          reason,
          previousSchedule,
          newSchedule: {
            scheduledDate: this.slotHelper.toDateOnlyString(scheduledDate),
            slotStartTime: slot.startTime,
            slotEndTime: slot.endTime,
          },
        },
      });

      return {
        appointment: rescheduledAppointment,
        previousSchedule,
      };
    });
  }

  private async getMutablePatientAppointment(
    tx: AppointmentDatabaseClient,
    appointmentId: string,
    patientId: string,
  ): Promise<PatientAppointmentRecord> {
    const patient = await this.repository.findPatientById(tx, patientId);
    this.validator.assertActivePatient(patient);

    const appointment = await this.repository.findPatientAppointmentForMutation(
      tx,
      appointmentId,
      patientId,
    );

    if (!appointment) {
      throw new NotFoundException(
        'Appointment not found for the selected patient',
      );
    }

    return appointment;
  }

  private assertAppointmentCanBeChanged(
    appointment: PatientAppointmentRecord,
    action: AppointmentMutationAction,
  ): void {
    const pastTenseAction = action === 'cancel' ? 'cancelled' : 'rescheduled';

    if (!PATIENT_MUTABLE_APPOINTMENT_STATUSES.includes(appointment.status)) {
      throw new ConflictException(
        `Only scheduled or confirmed appointments can be ${pastTenseAction}`,
      );
    }

    if (!PATIENT_MUTABLE_ORDER_STATUSES.includes(appointment.order.status)) {
      throw new ConflictException(
        `The appointment order cannot be ${pastTenseAction} in its current state`,
      );
    }

    if (appointment.order.paymentStatus === PaymentStatus.REFUNDED) {
      throw new ConflictException('A refunded appointment cannot be changed');
    }

    if (
      appointment.checkInAt ||
      appointment.startedAt ||
      this.slotHelper.hasSlotStarted(
        appointment.scheduledDate,
        appointment.slotStartTime,
      )
    ) {
      throw new ConflictException(
        `An appointment cannot be ${pastTenseAction} after its slot has started`,
      );
    }
  }

  private async resolveAvailableSlot(
    tx: AppointmentDatabaseClient,
    doctorId: string,
    appointmentId: string,
    scheduledDate: Date,
    slotStartTime: string,
  ) {
    this.slotHelper.ensureDateIsNotPast(scheduledDate);

    const context = await this.queryService.getSlotContext(
      tx,
      doctorId,
      scheduledDate,
    );
    const selectedSlot = context.slots.find(
      (slot) => slot.startTime === slotStartTime,
    );

    if (!selectedSlot) {
      throw new BadRequestException(
        'The requested time is not a valid appointment slot for this doctor and date',
      );
    }

    const bookedPatients = await this.repository.countActiveAppointmentsInSlot(
      tx,
      doctorId,
      scheduledDate,
      selectedSlot.startTime,
      appointmentId,
    );

    if (bookedPatients >= selectedSlot.maxPatients) {
      throw new ConflictException(
        'The requested appointment slot is fully booked',
      );
    }

    return selectedSlot;
  }

  private async createRefundRequestWhenRequired(
    tx: AppointmentDatabaseClient,
    appointment: PatientAppointmentRecord,
    patientId: string,
    reason: string,
  ) {
    if (
      appointment.order.paymentStatus !== PaymentStatus.SUCCESS ||
      appointment.order.netAmount.isZero()
    ) {
      return null;
    }

    const existingRefund = appointment.order.refunds[0];

    if (existingRefund) {
      return existingRefund;
    }

    return this.repository.createRefundRequest(tx, {
      orderId: appointment.order.id,
      patientId,
      amount: appointment.order.netAmount,
      reason: `Appointment cancellation: ${reason}`,
    });
  }

  private normalizeSlotStartTime(value: string | undefined): string {
    const normalizedValue = this.validator.normalizeRequiredString(
      value,
      'slotStartTime',
    );

    if (!HH_MM_TIME_REGEX.test(normalizedValue)) {
      throw new BadRequestException(
        `slotStartTime ${HH_MM_TIME_FORMAT_MESSAGE}`,
      );
    }

    return normalizedValue;
  }

  private async runMutationTransaction<T>(
    action: AppointmentMutationAction,
    operation: (tx: AppointmentDatabaseClient) => Promise<T>,
  ): Promise<T> {
    return runSerializableTransactionWithRetry({
      runTransaction: (transactionOperation) =>
        this.repository.runSerializableTransaction(transactionOperation),
      operation: (tx: AppointmentDatabaseClient) => operation(tx),
      retries: TRANSACTION_RETRIES,
      retryFailureMessage: `The appointment changed while trying to ${action} it. Please try again`,
      handleError: (error) => this.handleMutationError(error, action),
    });
  }

  private handleMutationError(
    error: unknown,
    action: AppointmentMutationAction,
  ): never {
    if (error instanceof HttpException) {
      throw error;
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2034') {
        throw new ConflictException(
          `The appointment changed while trying to ${action} it. Please try again`,
        );
      }

      if (error.code === 'P2025') {
        throw new NotFoundException('Appointment or order not found');
      }

      if (error.code === 'P2003') {
        throw new NotFoundException(
          'Patient, appointment, or order reference not found',
        );
      }
    }

    throw new InternalServerErrorException(
      `Failed to ${action} doctor appointment`,
    );
  }
}
