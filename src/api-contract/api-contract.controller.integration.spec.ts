import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AccountRole, Platform } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { DependentController } from '../dependent/dependent.controller';
import { DependentService } from '../dependent/dependent.service';
import { DoctorAppointmentController } from '../doctor-appointment/doctor-appointment.controller';
import { DoctorAppointmentService } from '../doctor-appointment/doctor-appointment.service';
import { PatientController } from '../patient/patient.controller';
import { PatientService } from '../patient/patient.service';

describe('API contract status and envelope integration', () => {
  let app: INestApplication<App>;

  const authService = {
    verifyOtp: jest.fn().mockResolvedValue({ verified: true }),
  };
  const patientService = {
    resolvePatientIdForAccount: jest.fn().mockResolvedValue('patient-own'),
    getPatientProfile: jest.fn().mockResolvedValue({ id: 'patient-own' }),
    patientProfileUpdate: jest.fn().mockResolvedValue({ id: 'profile-1' }),
  };
  const dependentService = {
    resolvePatientIdForAccount: jest.fn().mockResolvedValue('patient-own'),
    findAll: jest.fn().mockResolvedValue([{ id: 'dependent-1' }]),
    updateDependent: jest.fn().mockResolvedValue({ id: 'dependent-1' }),
  };
  const appointmentService = {
    resolvePatientIdForAccount: jest.fn().mockResolvedValue('patient-own'),
    cancelAppointment: jest.fn().mockResolvedValue(undefined),
    rescheduleAppointment: jest.fn().mockResolvedValue(undefined),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [
        AuthController,
        PatientController,
        DependentController,
        DoctorAppointmentController,
      ],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: PatientService, useValue: patientService },
        { provide: DependentService, useValue: dependentService },
        { provide: DoctorAppointmentService, useValue: appointmentService },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: {
          switchToHttp: () => { getRequest: () => object };
        }) {
          Object.assign(context.switchToHttp().getRequest(), {
            user: {
              accountId: 'account-own',
              sessionId: 'session-own',
              role: AccountRole.PATIENT,
              platform: Platform.MOBILE,
            },
          });
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => app.close());

  it.each([
    [
      'verifies OTP',
      'post',
      '/api/v1/auth/verify-otp',
      {
        target: 'patient@example.com',
        code: '123456',
        purpose: 'REGISTRATION',
      },
    ],
    [
      'reads a patient profile',
      'get',
      '/api/v1/patient/profile/patient-forged',
      undefined,
    ],
    [
      'updates a patient profile',
      'patch',
      '/api/v1/patient/profile-update/patient-forged',
      { fullNameEn: 'Patient Name' },
    ],
    [
      'lists dependents in the standard envelope',
      'get',
      '/api/v1/dependent',
      undefined,
    ],
    [
      'updates a dependent',
      'patch',
      '/api/v1/dependent/dependent-1',
      { fullNameEn: 'Dependent Name' },
    ],
    [
      'cancels an appointment',
      'patch',
      '/api/v1/doctor-appointments/appointment-1/cancel',
      { patientId: 'patient-forged', reason: 'Unavailable' },
    ],
    [
      'reschedules an appointment',
      'patch',
      '/api/v1/doctor-appointments/appointment-1/reschedule',
      {
        patientId: 'patient-forged',
        scheduledDate: '2030-01-01',
        slotStartTime: '10:00',
      },
    ],
  ] as const)(
    '%s with matching HTTP and envelope status',
    async (_name, method, path, payload) => {
      const agent = request(app.getHttpServer())[method](path);
      if (payload) agent.send(payload);

      const response = await agent.expect(200);
      expect(response.body).toEqual(
        expect.objectContaining({ statusCode: 200, isSuccess: true }),
      );
    },
  );

  it('continues to resolve patient-owned mutations from the authenticated account', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/doctor-appointments/appointment-1/cancel')
      .send({ patientId: 'patient-forged', reason: 'Unavailable' })
      .expect(200);

    expect(appointmentService.cancelAppointment).toHaveBeenCalledWith(
      'appointment-1',
      expect.objectContaining({ patientId: 'patient-own' }),
    );
  });
});
