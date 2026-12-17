import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus, Prisma } from '@prisma/client';
import { PatientAppointmentsQueryDto } from '../dto/patient-appointments-query.dto';
import { AppointmentSlotHelper } from '../helpers/appointment-slot.helper';
import {
  AppointmentDatabaseClient,
  AppointmentRepository,
} from '../repositories/appointment.repository';
import type { DoctorTodayAppointmentRecord } from '../types/doctor-appointment.type';
import { AppointmentValidator } from '../validators/appointment.validator';

@Injectable()
export class AppointmentQueryService {
  constructor(
    private readonly repository: AppointmentRepository,
    private readonly validator: AppointmentValidator,
    private readonly slotHelper: AppointmentSlotHelper,
  ) {}

  async getAvailableSlots(doctorId: string, date: string) {
    const normalizedDoctorId = this.validator.normalizeRequiredString(
      doctorId,
      'doctorId',
    );
    const scheduledDate = this.validator.parseDateOnly(date, 'date');

    this.slotHelper.ensureDateIsNotPast(scheduledDate);

    try {
      const context = await this.getSlotContext(
        this.repository.database,
        normalizedDoctorId,
        scheduledDate,
      );
      const bookedByStartTime =
        await this.repository.getBookedPatientsByStartTime(
          this.repository.database,
          normalizedDoctorId,
          scheduledDate,
          context.slots.map((slot) => slot.startTime),
        );
      const availableSlots = this.slotHelper.addAvailability(
        context.slots,
        bookedByStartTime,
      );

      return {
        doctor: context.doctor,
        date: this.slotHelper.toDateOnlyString(scheduledDate),
        overrideReason: context.override?.reason ?? null,
        slots: availableSlots.filter((slot) => slot.remainingCapacity > 0),
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Failed to get doctor appointment slots',
      );
    }
  }

  async getPatientAppointments(
    patientId: string,
    query: PatientAppointmentsQueryDto,
  ) {
    const normalizedPatientId = this.validator.normalizeRequiredString(
      patientId,
      'patientId',
    );
    const dependentId = this.validator.normalizeOptionalString(
      query.dependentId,
    );
    const fromDate = query.fromDate
      ? this.validator.parseDateOnly(query.fromDate, 'fromDate')
      : null;
    const toDate = query.toDate
      ? this.validator.parseDateOnly(query.toDate, 'toDate')
      : null;

    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      throw new BadRequestException(
        'fromDate must be before or equal to toDate',
      );
    }

    try {
      const patient = await this.repository.findPatientById(
        this.repository.database,
        normalizedPatientId,
      );
      this.validator.assertActivePatient(patient);

      const dependentExists = await this.repository.dependentBelongsToPatient(
        this.repository.database,
        normalizedPatientId,
        dependentId,
      );
      this.validator.assertDependentExists(dependentId, dependentExists);

      const where: Prisma.AppointmentWhereInput = {
        patientId: normalizedPatientId,
        ...(dependentId ? { dependentId } : {}),
        ...(query.status ? { status: query.status } : {}),
        ...(fromDate || toDate
          ? {
              scheduledDate: {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
              },
            }
          : {}),
      };
      const page = query.page;
      const limit = query.limit;
      const [appointments, total] =
        await this.repository.findPatientAppointments(where, page, limit);

      return {
        appointments: appointments.map((appointment) => {
          const { order, ...appointmentData } = appointment;
          const { dependent, ...orderData } = order;

          return {
            ...appointmentData,
            order: orderData,
            bookedFor: dependent
              ? {
                  type: 'DEPENDENT' as const,
                  ...dependent,
                }
              : {
                  type: 'PATIENT' as const,
                  id: patient.id,
                  fullNameEn: patient.profile?.fullNameEn ?? null,
                  fullNameBn: patient.profile?.fullNameBn ?? null,
                  photoUrl: patient.profile?.photoUrl ?? null,
                },
          };
        }),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Failed to get patient appointments',
      );
    }
  }

  async getDoctorTodayAppointments(doctorId: string) {
    const normalizedDoctorId = this.validator.normalizeRequiredString(
      doctorId,
      'doctorId',
    );
    const today = this.slotHelper.getBangladeshToday();

    try {
      const doctor = await this.repository.findDoctorById(
        this.repository.database,
        normalizedDoctorId,
      );
      this.validator.assertDoctorCanAccessAppointments(doctor);

      const appointments = await this.repository.findDoctorAppointmentsByDate(
        normalizedDoctorId,
        today,
      );

      return {
        doctor: {
          id: doctor.id,
          fullNameEn: doctor.fullNameEn,
          fullNameBn: doctor.fullNameBn,
          photoUrl: doctor.photoUrl,
          consultationFee: doctor.consultationFee,
          availabilityStatus: doctor.availabilityStatus,
        },
        date: this.slotHelper.toDateOnlyString(today),
        summary: this.buildDoctorAppointmentSummary(appointments),
        appointments: appointments.map((appointment) =>
          this.buildDoctorAppointmentView(appointment),
        ),
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        "Failed to get doctor's today appointments",
      );
    }
  }

  async getDoctorAppointmentDetails(doctorId: string, appointmentId: string) {
    const normalizedDoctorId = this.validator.normalizeRequiredString(
      doctorId,
      'doctorId',
    );
    const normalizedAppointmentId = this.validator.normalizeRequiredString(
      appointmentId,
      'appointmentId',
    );

    try {
      const doctor = await this.repository.findDoctorById(
        this.repository.database,
        normalizedDoctorId,
      );
      this.validator.assertDoctorCanAccessAppointments(doctor);

      const appointment = await this.repository.findDoctorAppointmentById(
        normalizedDoctorId,
        normalizedAppointmentId,
      );

      if (!appointment) {
        throw new NotFoundException(
          'Appointment not found for the selected doctor',
        );
      }

      return {
        doctor: {
          id: doctor.id,
          fullNameEn: doctor.fullNameEn,
          fullNameBn: doctor.fullNameBn,
          photoUrl: doctor.photoUrl,
          consultationFee: doctor.consultationFee,
          availabilityStatus: doctor.availabilityStatus,
        },
        appointment: this.buildDoctorAppointmentView(appointment),
      };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      throw new InternalServerErrorException(
        'Failed to get doctor appointment details',
      );
    }
  }

  async getSlotContext(
    db: AppointmentDatabaseClient,
    doctorId: string,
    scheduledDate: Date,
  ) {
    const doctor = await this.repository.findDoctorById(db, doctorId);
    this.validator.assertBookableDoctor(doctor);

    const schedules = await this.repository.findDoctorSchedules(
      db,
      doctorId,
      this.slotHelper.getDayOfWeek(scheduledDate),
    );
    const effectiveSchedules = schedules.filter((schedule) =>
      this.slotHelper.isScheduleEffectiveOnDate(schedule, scheduledDate),
    );

    if (effectiveSchedules.length === 0) {
      throw new NotFoundException(
        'Doctor has no active schedule on the selected date',
      );
    }

    const override = await this.repository.findDoctorScheduleOverride(
      db,
      doctorId,
      scheduledDate,
    );

    if (override?.isUnavailable) {
      throw new ConflictException(
        override.reason
          ? `Doctor is unavailable on this date: ${override.reason}`
          : 'Doctor is unavailable on the selected date',
      );
    }

    return {
      doctor: {
        id: doctor.id,
        fullNameEn: doctor.fullNameEn,
        fullNameBn: doctor.fullNameBn,
        photoUrl: doctor.photoUrl,
        consultationFee: doctor.consultationFee,
      },
      override,
      slots: this.slotHelper.buildSlots(
        effectiveSchedules,
        override,
        scheduledDate,
      ),
    };
  }

  private buildDoctorAppointmentSummary(
    appointments: Array<{
      status: AppointmentStatus;
    }>,
  ) {
    return appointments.reduce(
      (summary, appointment) => {
        summary.total += 1;

        switch (appointment.status) {
          case AppointmentStatus.SCHEDULED:
            summary.scheduled += 1;
            break;
          case AppointmentStatus.CONFIRMED:
            summary.confirmed += 1;
            break;
          case AppointmentStatus.IN_PROGRESS:
            summary.inProgress += 1;
            break;
          case AppointmentStatus.COMPLETED:
            summary.completed += 1;
            break;
          case AppointmentStatus.CANCELLED:
            summary.cancelled += 1;
            break;
        }

        return summary;
      },
      {
        total: 0,
        scheduled: 0,
        confirmed: 0,
        inProgress: 0,
        completed: 0,
        cancelled: 0,
      },
    );
  }

  private buildDoctorAppointmentView(
    appointment: DoctorTodayAppointmentRecord,
  ) {
    const { order, ...appointmentData } = appointment;
    const patientProfile = order.patient.profile;

    return {
      ...appointmentData,
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        totalAmount: order.totalAmount,
        discountAmount: order.discountAmount,
        netAmount: order.netAmount,
        isWalkIn: order.isWalkIn,
        createdAt: order.createdAt,
      },
      patient: {
        id: order.patient.id,
        fullNameEn: patientProfile?.fullNameEn ?? null,
        fullNameBn: patientProfile?.fullNameBn ?? null,
        photoUrl: patientProfile?.photoUrl ?? null,
      },
      bookedFor: order.dependent
        ? {
            type: 'DEPENDENT' as const,
            ...order.dependent,
          }
        : {
            type: 'PATIENT' as const,
            id: order.patient.id,
            fullNameEn: patientProfile?.fullNameEn ?? null,
            fullNameBn: patientProfile?.fullNameBn ?? null,
            photoUrl: patientProfile?.photoUrl ?? null,
          },
    };
  }
}
