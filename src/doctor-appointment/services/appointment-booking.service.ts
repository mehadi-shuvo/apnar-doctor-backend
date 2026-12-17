import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { BookDoctorAppointmentDto } from '../dto/book-doctor-appointment.dto';
import { AppointmentSlotHelper } from '../helpers/appointment-slot.helper';
import {
  AppointmentDatabaseClient,
  AppointmentRepository,
} from '../repositories/appointment.repository';
import { NormalizedBookingPayload } from '../types/doctor-appointment.type';
import { AppointmentValidator } from '../validators/appointment.validator';
import { AppointmentQueryService } from './appointment-query.service';
import { runSerializableTransactionWithRetry } from '../../common/prisma/transaction.util';

const BOOKING_TRANSACTION_RETRIES = 3;

@Injectable()
export class AppointmentBookingService {
  constructor(
    private readonly repository: AppointmentRepository,
    private readonly validator: AppointmentValidator,
    private readonly slotHelper: AppointmentSlotHelper,
    private readonly queryService: AppointmentQueryService,
  ) {}

  async bookAppointment(payload: BookDoctorAppointmentDto) {
    const booking = this.validator.normalizeBookingPayload(payload);
    this.slotHelper.ensureDateIsNotPast(booking.scheduledDate);

    return runSerializableTransactionWithRetry({
      runTransaction: (operation) =>
        this.repository.runSerializableTransaction(operation),
      operation: (tx: AppointmentDatabaseClient) =>
        this.createAppointmentBooking(tx, booking),
      retries: BOOKING_TRANSACTION_RETRIES,
      retryFailureMessage:
        'The selected slot was just booked. Please choose another slot',
      handleError: (error) => this.handleBookingError(error),
    });
  }

  private async createAppointmentBooking(
    tx: AppointmentDatabaseClient,
    booking: NormalizedBookingPayload,
  ) {
    const patient = await this.repository.findPatientById(
      tx,
      booking.patientId,
    );
    this.validator.assertActivePatient(patient);

    const dependentExists = await this.repository.dependentBelongsToPatient(
      tx,
      booking.patientId,
      booking.dependentId,
    );
    this.validator.assertDependentExists(booking.dependentId, dependentExists);

    const duplicateAppointment =
      await this.repository.findDuplicateActiveAppointment(tx, {
        doctorId: booking.doctorId,
        patientId: booking.patientId,
        dependentId: booking.dependentId,
        scheduledDate: booking.scheduledDate,
      });

    if (duplicateAppointment) {
      throw new ConflictException(
        'An active appointment already exists for this patient and doctor on the selected date',
      );
    }

    const context = await this.queryService.getSlotContext(
      tx,
      booking.doctorId,
      booking.scheduledDate,
    );
    const selectedSlot = context.slots.find(
      (slot) => slot.startTime === booking.slotStartTime,
    );

    if (!selectedSlot) {
      throw new BadRequestException(
        'The selected time is not a valid appointment slot for this doctor and date',
      );
    }

    const bookedPatients = await this.repository.countActiveAppointmentsInSlot(
      tx,
      booking.doctorId,
      booking.scheduledDate,
      selectedSlot.startTime,
    );

    if (bookedPatients >= selectedSlot.maxPatients) {
      throw new ConflictException(
        'The selected appointment slot is fully booked',
      );
    }

    if (context.doctor.consultationFee === null) {
      throw new ConflictException(
        'Doctor consultation fee is not configured yet',
      );
    }

    return this.repository.createAppointmentOrder(tx, {
      doctorId: booking.doctorId,
      patientId: booking.patientId,
      dependentId: booking.dependentId,
      scheduledDate: booking.scheduledDate,
      chiefComplaint: booking.chiefComplaint,
      slot: selectedSlot,
      consultationFee: context.doctor.consultationFee,
      orderNumber: this.createAppointmentOrderNumber(booking.scheduledDate),
    });
  }

  private createAppointmentOrderNumber(scheduledDate: Date): string {
    const datePart = this.slotHelper
      .toDateOnlyString(scheduledDate)
      .replaceAll('-', '');
    const randomPart = randomUUID()
      .replaceAll('-', '')
      .slice(0, 10)
      .toUpperCase();

    return `APT-${datePart}-${randomPart}`;
  }

  private handleBookingError(error: unknown): never {
    if (error instanceof HttpException) {
      throw error;
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2034') {
        throw new ConflictException(
          'The selected slot was just booked. Please choose another slot',
        );
      }

      if (error.code === 'P2002') {
        throw new ConflictException('Appointment booking already exists');
      }

      if (error.code === 'P2003') {
        throw new NotFoundException(
          'Patient, dependent, or doctor profile not found',
        );
      }
    }

    throw new InternalServerErrorException('Failed to book doctor appointment');
  }
}
