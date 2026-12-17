import { Injectable } from '@nestjs/common';
import {
  AppointmentStatus,
  DayOfWeek,
  OrderStatus,
  OrderType,
  PaymentStatus,
  Prisma,
  RefundStatus,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AppointmentDoctorRecord,
  AppointmentDoctorScheduleOverrideRecord,
  AppointmentDoctorScheduleRecord,
  AppointmentPatientRecord,
  AppointmentSlotBookingInput,
  DoctorTodayAppointmentRecord,
  PatientAppointmentRecord,
} from '../types/doctor-appointment.type';

export const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.SCHEDULED,
  AppointmentStatus.CONFIRMED,
  AppointmentStatus.IN_PROGRESS,
];

export type AppointmentDatabaseClient = Prisma.TransactionClient;

const ACTIVE_REFUND_STATUSES: RefundStatus[] = [
  RefundStatus.REQUESTED,
  RefundStatus.APPROVED,
  RefundStatus.PROCESSED,
];

const APPOINTMENT_MUTATION_SELECT =
  Prisma.validator<Prisma.AppointmentSelect>()({
    id: true,
    patientId: true,
    dependentId: true,
    scheduledDate: true,
    slotStartTime: true,
    slotEndTime: true,
    durationMinutes: true,
    status: true,
    consultationFee: true,
    chiefComplaint: true,
    roomLocation: true,
    cancelReason: true,
    updatedAt: true,
    doctor: {
      select: {
        id: true,
        fullNameEn: true,
        fullNameBn: true,
        photoUrl: true,
      },
    },
    order: {
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        discountAmount: true,
        netAmount: true,
        cancelReason: true,
        cancelledAt: true,
      },
    },
  });

const REFUND_SELECT = Prisma.validator<Prisma.RefundSelect>()({
  id: true,
  amount: true,
  reason: true,
  status: true,
  requestedAt: true,
});

const PATIENT_SELECT = Prisma.validator<Prisma.PatientSelect>()({
  id: true,
  deletedAt: true,
  profile: {
    select: {
      fullNameEn: true,
      fullNameBn: true,
      photoUrl: true,
    },
  },
  account: {
    select: {
      role: true,
      status: true,
      deletedAt: true,
    },
  },
});

const DOCTOR_SELECT = Prisma.validator<Prisma.DoctorSelect>()({
  id: true,
  fullNameEn: true,
  fullNameBn: true,
  photoUrl: true,
  consultationFee: true,
  availabilityStatus: true,
  deletedAt: true,
  account: {
    select: {
      role: true,
      status: true,
      deletedAt: true,
    },
  },
});

const DOCTOR_SCHEDULE_SELECT = Prisma.validator<Prisma.DoctorScheduleSelect>()({
  id: true,
  startTime: true,
  endTime: true,
  slotDurationMin: true,
  maxPatientsPerSlot: true,
  bufferMinutes: true,
  locationRoomEn: true,
  locationRoomBn: true,
  effectiveFrom: true,
  effectiveTo: true,
});

const DOCTOR_SCHEDULE_OVERRIDE_SELECT =
  Prisma.validator<Prisma.DoctorScheduleOverrideSelect>()({
    isUnavailable: true,
    customStartTime: true,
    customEndTime: true,
    reason: true,
  });

const PATIENT_APPOINTMENT_SELECT = Prisma.validator<Prisma.AppointmentSelect>()(
  {
    id: true,
    patientId: true,
    dependentId: true,
    scheduledDate: true,
    slotStartTime: true,
    slotEndTime: true,
    durationMinutes: true,
    status: true,
    consultationFee: true,
    chiefComplaint: true,
    followUpRequired: true,
    followUpNotes: true,
    roomLocation: true,
    checkInAt: true,
    startedAt: true,
    completedAt: true,
    cancelReason: true,
    createdAt: true,
    doctor: {
      select: {
        id: true,
        fullNameEn: true,
        fullNameBn: true,
        photoUrl: true,
        specializations: {
          where: { isPrimary: true },
          select: {
            specializationEn: true,
            specializationBn: true,
          },
          take: 1,
        },
      },
    },
    order: {
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        discountAmount: true,
        netAmount: true,
        dependent: {
          select: {
            id: true,
            fullNameEn: true,
            fullNameBn: true,
            relationEn: true,
            relationBn: true,
            photoUrl: true,
          },
        },
      },
    },
  },
);

const DOCTOR_TODAY_APPOINTMENT_SELECT =
  Prisma.validator<Prisma.AppointmentSelect>()({
    id: true,
    patientId: true,
    dependentId: true,
    scheduledDate: true,
    slotStartTime: true,
    slotEndTime: true,
    durationMinutes: true,
    status: true,
    consultationFee: true,
    chiefComplaint: true,
    clinicalNotes: true,
    followUpRequired: true,
    followUpNotes: true,
    roomLocation: true,
    checkInAt: true,
    startedAt: true,
    completedAt: true,
    cancelReason: true,
    createdAt: true,
    updatedAt: true,
    order: {
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        discountAmount: true,
        netAmount: true,
        isWalkIn: true,
        createdAt: true,
        patient: {
          select: {
            id: true,
            profile: {
              select: {
                fullNameEn: true,
                fullNameBn: true,
                photoUrl: true,
              },
            },
          },
        },
        dependent: {
          select: {
            id: true,
            fullNameEn: true,
            fullNameBn: true,
            relationEn: true,
            relationBn: true,
            photoUrl: true,
          },
        },
      },
    },
  });

@Injectable()
export class AppointmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  get database(): AppointmentDatabaseClient {
    return this.prisma;
  }

  runSerializableTransaction<T>(
    operation: (tx: AppointmentDatabaseClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(operation, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  findPatientById(
    db: AppointmentDatabaseClient,
    patientId: string,
  ): Promise<AppointmentPatientRecord> {
    return db.patient.findUnique({
      where: { id: patientId },
      select: PATIENT_SELECT,
    });
  }

  findPatientByAccountId(accountId: string) {
    return this.prisma.patient.findUnique({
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
  }

  findDoctorByAccountId(accountId: string) {
    return this.prisma.doctor.findUnique({
      where: {
        accountId,
      },
      select: {
        id: true,
        deletedAt: true,
        availabilityStatus: true,
        account: {
          select: {
            deletedAt: true,
            status: true,
            role: true,
          },
        },
      },
    });
  }

  async dependentBelongsToPatient(
    db: AppointmentDatabaseClient,
    patientId: string,
    dependentId: string | null,
  ): Promise<boolean> {
    if (!dependentId) {
      return true;
    }

    const dependent = await db.dependent.findFirst({
      where: {
        id: dependentId,
        patientId,
        deletedAt: null,
      },
      select: { id: true },
    });

    return Boolean(dependent);
  }

  findDoctorById(
    db: AppointmentDatabaseClient,
    doctorId: string,
  ): Promise<AppointmentDoctorRecord> {
    return db.doctor.findUnique({
      where: { id: doctorId },
      select: DOCTOR_SELECT,
    });
  }

  findDoctorSchedules(
    db: AppointmentDatabaseClient,
    doctorId: string,
    dayOfWeek: DayOfWeek,
  ): Promise<AppointmentDoctorScheduleRecord[]> {
    return db.doctorSchedule.findMany({
      where: {
        doctorId,
        dayOfWeek,
        isActive: true,
        isDeleted: false,
        deletedAt: null,
      },
      select: DOCTOR_SCHEDULE_SELECT,
      orderBy: { startTime: 'asc' },
    });
  }

  findDoctorScheduleOverride(
    db: AppointmentDatabaseClient,
    doctorId: string,
    scheduledDate: Date,
  ): Promise<AppointmentDoctorScheduleOverrideRecord> {
    return db.doctorScheduleOverride.findFirst({
      where: {
        doctorId,
        overrideDate: scheduledDate,
        isDeleted: false,
        deletedAt: null,
      },
      select: DOCTOR_SCHEDULE_OVERRIDE_SELECT,
    });
  }

  findDuplicateActiveAppointment(
    db: AppointmentDatabaseClient,
    input: {
      doctorId: string;
      patientId: string;
      dependentId: string | null;
      scheduledDate: Date;
      excludedAppointmentId?: string;
    },
  ) {
    const { excludedAppointmentId, ...appointment } = input;

    return db.appointment.findFirst({
      where: {
        ...appointment,
        ...(excludedAppointmentId
          ? { id: { not: excludedAppointmentId } }
          : {}),
        status: { in: ACTIVE_APPOINTMENT_STATUSES },
      },
      select: { id: true },
    });
  }

  countActiveAppointmentsInSlot(
    db: AppointmentDatabaseClient,
    doctorId: string,
    scheduledDate: Date,
    slotStartTime: string,
    excludedAppointmentId?: string,
  ) {
    return db.appointment.count({
      where: {
        doctorId,
        scheduledDate,
        slotStartTime,
        ...(excludedAppointmentId
          ? { id: { not: excludedAppointmentId } }
          : {}),
        status: { in: ACTIVE_APPOINTMENT_STATUSES },
      },
    });
  }

  async getBookedPatientsByStartTime(
    db: AppointmentDatabaseClient,
    doctorId: string,
    scheduledDate: Date,
    slotStartTimes: string[],
  ): Promise<Map<string, number>> {
    if (slotStartTimes.length === 0) {
      return new Map();
    }

    const appointments = await db.appointment.groupBy({
      by: ['slotStartTime'],
      where: {
        doctorId,
        scheduledDate,
        slotStartTime: { in: slotStartTimes },
        status: { in: ACTIVE_APPOINTMENT_STATUSES },
      },
      _count: { _all: true },
    });

    return new Map(
      appointments.map((appointment) => [
        appointment.slotStartTime,
        appointment._count._all,
      ]),
    );
  }

  createAppointmentOrder(
    db: AppointmentDatabaseClient,
    input: AppointmentSlotBookingInput & {
      consultationFee: Prisma.Decimal;
      orderNumber: string;
    },
  ) {
    const isFreeAppointment = input.consultationFee.isZero();

    return db.order.create({
      data: {
        orderNumber: input.orderNumber,
        patientId: input.patientId,
        dependentId: input.dependentId,
        orderType: OrderType.APPOINTMENT,
        status: isFreeAppointment ? OrderStatus.CONFIRMED : OrderStatus.PENDING,
        paymentStatus: isFreeAppointment
          ? PaymentStatus.WAIVED
          : PaymentStatus.PENDING,
        totalAmount: input.consultationFee,
        netAmount: input.consultationFee,
        items: {
          create: {
            unitPrice: input.consultationFee,
            netPrice: input.consultationFee,
          },
        },
        appointment: {
          create: {
            doctorId: input.doctorId,
            patientId: input.patientId,
            dependentId: input.dependentId,
            scheduledDate: input.scheduledDate,
            slotStartTime: input.slot.startTime,
            slotEndTime: input.slot.endTime,
            durationMinutes: input.slot.durationMinutes,
            status: isFreeAppointment
              ? AppointmentStatus.CONFIRMED
              : AppointmentStatus.SCHEDULED,
            consultationFee: input.consultationFee,
            chiefComplaint: input.chiefComplaint,
            roomLocation: input.slot.roomLocationEn,
          },
        },
      },
      select: {
        id: true,
        orderNumber: true,
        orderType: true,
        status: true,
        paymentStatus: true,
        totalAmount: true,
        netAmount: true,
        createdAt: true,
        appointment: {
          select: {
            id: true,
            patientId: true,
            dependentId: true,
            scheduledDate: true,
            slotStartTime: true,
            slotEndTime: true,
            durationMinutes: true,
            status: true,
            consultationFee: true,
            chiefComplaint: true,
            roomLocation: true,
            doctor: {
              select: {
                id: true,
                fullNameEn: true,
                fullNameBn: true,
                photoUrl: true,
              },
            },
          },
        },
      },
    });
  }

  findPatientAppointmentForMutation(
    db: AppointmentDatabaseClient,
    appointmentId: string,
    patientId: string,
  ) {
    return db.appointment.findFirst({
      where: {
        id: appointmentId,
        patientId,
      },
      select: {
        id: true,
        doctorId: true,
        patientId: true,
        dependentId: true,
        scheduledDate: true,
        slotStartTime: true,
        slotEndTime: true,
        status: true,
        checkInAt: true,
        startedAt: true,
        order: {
          select: {
            id: true,
            status: true,
            paymentStatus: true,
            netAmount: true,
            refunds: {
              where: {
                status: { in: ACTIVE_REFUND_STATUSES },
              },
              select: REFUND_SELECT,
              take: 1,
            },
          },
        },
        doctor: {
          select: {
            fullNameEn: true,
          },
        },
      },
    });
  }

  cancelOrder(
    db: AppointmentDatabaseClient,
    orderId: string,
    reason: string,
    cancelledAt: Date,
  ) {
    return db.order.update({
      where: { id: orderId },
      data: {
        status: OrderStatus.CANCELLED,
        cancelReason: reason,
        cancelledAt,
      },
    });
  }

  cancelAppointment(
    db: AppointmentDatabaseClient,
    appointmentId: string,
    reason: string,
  ) {
    return db.appointment.update({
      where: { id: appointmentId },
      data: {
        status: AppointmentStatus.CANCELLED,
        cancelReason: reason,
      },
      select: APPOINTMENT_MUTATION_SELECT,
    });
  }

  rescheduleAppointment(
    db: AppointmentDatabaseClient,
    appointmentId: string,
    input: {
      scheduledDate: Date;
      slotStartTime: string;
      slotEndTime: string;
      durationMinutes: number;
      roomLocation: string | null;
    },
  ) {
    return db.appointment.update({
      where: { id: appointmentId },
      data: {
        ...input,
        cancelReason: null,
      },
      select: APPOINTMENT_MUTATION_SELECT,
    });
  }

  createRefundRequest(
    db: AppointmentDatabaseClient,
    input: {
      orderId: string;
      patientId: string;
      amount: Prisma.Decimal;
      reason: string;
    },
  ) {
    return db.refund.create({
      data: {
        orderId: input.orderId,
        requestedBy: input.patientId,
        amount: input.amount,
        reason: input.reason,
      },
      select: REFUND_SELECT,
    });
  }

  createNotification(
    db: AppointmentDatabaseClient,
    data: Prisma.NotificationUncheckedCreateInput,
  ) {
    return db.notification.create({ data });
  }

  findPatientAppointments(
    where: Prisma.AppointmentWhereInput,
    page: number,
    limit: number,
  ): Promise<[PatientAppointmentRecord[], number]> {
    return this.prisma.$transaction([
      this.prisma.appointment.findMany({
        where,
        select: PATIENT_APPOINTMENT_SELECT,
        orderBy: [{ scheduledDate: 'desc' }, { slotStartTime: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.appointment.count({ where }),
    ]);
  }

  findDoctorAppointmentsByDate(
    doctorId: string,
    scheduledDate: Date,
  ): Promise<DoctorTodayAppointmentRecord[]> {
    return this.prisma.appointment.findMany({
      where: {
        doctorId,
        scheduledDate,
      },
      select: DOCTOR_TODAY_APPOINTMENT_SELECT,
      orderBy: [{ slotStartTime: 'asc' }, { createdAt: 'asc' }],
    });
  }

  findDoctorAppointmentById(
    doctorId: string,
    appointmentId: string,
  ): Promise<DoctorTodayAppointmentRecord | null> {
    return this.prisma.appointment.findFirst({
      where: {
        id: appointmentId,
        doctorId,
      },
      select: DOCTOR_TODAY_APPOINTMENT_SELECT,
    });
  }

  findDoctorAppointmentForManagement(
    db: AppointmentDatabaseClient,
    appointmentId: string,
    doctorId: string,
  ) {
    return db.appointment.findFirst({
      where: {
        id: appointmentId,
        doctorId,
      },
      select: {
        id: true,
        doctorId: true,
        scheduledDate: true,
        slotStartTime: true,
        slotEndTime: true,
        status: true,
        clinicalNotes: true,
        followUpRequired: true,
        followUpNotes: true,
        checkInAt: true,
        startedAt: true,
        completedAt: true,
        order: {
          select: {
            id: true,
            paymentStatus: true,
            netAmount: true,
          },
        },
      },
    });
  }

  updateDoctorAppointmentForDoctorView(
    db: AppointmentDatabaseClient,
    appointmentId: string,
    data: Prisma.AppointmentUpdateInput,
  ): Promise<DoctorTodayAppointmentRecord> {
    return db.appointment.update({
      where: { id: appointmentId },
      data,
      select: DOCTOR_TODAY_APPOINTMENT_SELECT,
    });
  }
}
