import type {
  AccountRole,
  AccountStatus,
  AppointmentStatus,
  DoctorStatus,
  PaymentStatus,
  Prisma,
  RefundStatus,
  OrderStatus,
} from '@prisma/client';

export type DoctorScheduleForBooking = {
  id: string;
  startTime: string;
  endTime: string;
  slotDurationMin: number;
  maxPatientsPerSlot: number;
  bufferMinutes: number;
  locationRoomEn: string | null;
  locationRoomBn: string | null;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
};

export type DoctorScheduleOverrideForBooking = {
  isUnavailable: boolean;
  customStartTime: string | null;
  customEndTime: string | null;
  reason: string | null;
};

export type AppointmentSlot = {
  scheduleId: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  maxPatients: number;
  roomLocationEn: string | null;
  roomLocationBn: string | null;
};

export type AvailableAppointmentSlot = AppointmentSlot & {
  bookedPatients: number;
  remainingCapacity: number;
};

export type NormalizedBookingPayload = {
  patientId: string;
  doctorId: string;
  dependentId: string | null;
  scheduledDate: Date;
  slotStartTime: string;
  chiefComplaint: string | null;
};

export type AppointmentSlotBookingInput = {
  doctorId: string;
  patientId: string;
  dependentId: string | null;
  scheduledDate: Date;
  chiefComplaint: string | null;
  slot: AppointmentSlot;
};

export type AppointmentAccessAccount = {
  deletedAt: Date | null;
  role: AccountRole;
  status: AccountStatus;
};

export type AppointmentPatientProfile = {
  fullNameEn: string;
  fullNameBn: string | null;
  photoUrl: string | null;
};

export type AppointmentPatientRecord = {
  id: string;
  deletedAt: Date | null;
  profile: AppointmentPatientProfile | null;
  account: AppointmentAccessAccount;
} | null;

export type AppointmentDoctorRecord = {
  id: string;
  fullNameEn: string;
  fullNameBn: string | null;
  photoUrl: string | null;
  consultationFee: Prisma.Decimal | null;
  availabilityStatus: DoctorStatus;
  deletedAt: Date | null;
  account: AppointmentAccessAccount;
} | null;

export type AppointmentDoctorScheduleRecord = DoctorScheduleForBooking;

export type AppointmentDoctorScheduleOverrideRecord =
  DoctorScheduleOverrideForBooking | null;

export type PatientAppointmentRecord = {
  id: string;
  patientId: string;
  dependentId: string | null;
  scheduledDate: Date;
  slotStartTime: string;
  slotEndTime: string;
  durationMinutes: number;
  status: AppointmentStatus;
  consultationFee: Prisma.Decimal;
  chiefComplaint: string | null;
  followUpRequired: boolean;
  followUpNotes: string | null;
  roomLocation: string | null;
  checkInAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
  doctor: {
    id: string;
    fullNameEn: string;
    fullNameBn: string | null;
    photoUrl: string | null;
    specializations: Array<{
      specializationEn: string;
      specializationBn: string | null;
    }>;
  };
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    totalAmount: Prisma.Decimal;
    discountAmount: Prisma.Decimal;
    netAmount: Prisma.Decimal;
    dependent: {
      id: string;
      fullNameEn: string;
      fullNameBn: string | null;
      relationEn: string;
      relationBn: string | null;
      photoUrl: string | null;
    } | null;
  };
};

export type DoctorTodayAppointmentRecord = {
  id: string;
  patientId: string;
  dependentId: string | null;
  scheduledDate: Date;
  slotStartTime: string;
  slotEndTime: string;
  durationMinutes: number;
  status: AppointmentStatus;
  consultationFee: Prisma.Decimal;
  chiefComplaint: string | null;
  clinicalNotes: string | null;
  followUpRequired: boolean;
  followUpNotes: string | null;
  roomLocation: string | null;
  checkInAt: Date | null;
  startedAt: Date | null;
  completedAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
  order: {
    id: string;
    orderNumber: string;
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    totalAmount: Prisma.Decimal;
    discountAmount: Prisma.Decimal;
    netAmount: Prisma.Decimal;
    isWalkIn: boolean;
    createdAt: Date;
    patient: {
      id: string;
      profile: AppointmentPatientProfile | null;
    };
    dependent: {
      id: string;
      fullNameEn: string;
      fullNameBn: string | null;
      relationEn: string;
      relationBn: string | null;
      photoUrl: string | null;
    } | null;
  };
};

export type AppointmentMutationRefundRecord = {
  id: string;
  amount: Prisma.Decimal;
  reason: string;
  status: RefundStatus;
  requestedAt: Date;
};
