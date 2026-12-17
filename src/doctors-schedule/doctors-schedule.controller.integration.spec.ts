import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AccountRole, AccountStatus, DayOfWeek } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JwtTokenService } from '../auth/jwt-token.service';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { DoctorsScheduleController } from './doctors-schedule.controller';
import { DoctorsScheduleService } from './doctors-schedule.service';

type MutationCase = {
  name: string;
  method: 'post' | 'patch' | 'delete';
  path: string;
  payload: Record<string, unknown>;
  successStatus: number;
};

const weeklyPayload = {
  doctorId: 'doctor-target',
  dayOfWeek: DayOfWeek.MONDAY,
  startTime: '09:00',
  endTime: '12:00',
  slotDurationMin: 15,
  maxPatientsPerSlot: 1,
  bufferMinutes: 0,
};

const overridePayload = {
  overrideDate: '2030-01-01',
  isUnavailable: true,
};

const mutationCases: MutationCase[] = [
  {
    name: 'create weekly schedule',
    method: 'post',
    path: '/api/v1/doctors-schedule',
    payload: weeklyPayload,
    successStatus: 201,
  },
  {
    name: 'update weekly schedule',
    method: 'patch',
    path: '/api/v1/doctors-schedule/schedule-1',
    payload: { startTime: '10:00' },
    successStatus: 202,
  },
  {
    name: 'delete weekly schedule',
    method: 'delete',
    path: '/api/v1/doctors-schedule/schedule-1',
    payload: {},
    successStatus: 200,
  },
  {
    name: 'create override',
    method: 'post',
    path: '/api/v1/doctors-schedule/doctor-target/schedule-overrides',
    payload: overridePayload,
    successStatus: 201,
  },
  {
    name: 'update override',
    method: 'patch',
    path: '/api/v1/doctors-schedule/schedule-overrides/override-1',
    payload: { reason: 'Updated reason' },
    successStatus: 202,
  },
  {
    name: 'delete override',
    method: 'delete',
    path: '/api/v1/doctors-schedule/schedule-overrides/override-1',
    payload: {},
    successStatus: 200,
  },
];

describe('DoctorsScheduleController authorization integration', () => {
  let app: INestApplication<App>;
  let jwtTokenService: JwtTokenService;
  const sessions = new Map<
    string,
    { accountId: string; revokedAt: null; expiresAt: Date; account: object }
  >();
  const prisma = {
    session: {
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(sessions.get(where.id) ?? null),
      ),
    },
  };
  const service = {
    createSchedule: jest.fn().mockResolvedValue({ id: 'schedule-1' }),
    getDoctorSchedules: jest.fn().mockResolvedValue({ id: 'doctor-own' }),
    getPublicDoctorSchedules: jest.fn(),
    updateSchedule: jest.fn().mockResolvedValue({ id: 'schedule-1' }),
    deleteSchedule: jest.fn().mockResolvedValue({ id: 'schedule-1' }),
    createScheduleOverride: jest.fn().mockResolvedValue({ id: 'override-1' }),
    updateScheduleOverride: jest.fn().mockResolvedValue({ id: 'override-1' }),
    deleteScheduleOverride: jest.fn().mockResolvedValue({ id: 'override-1' }),
    resolveDoctorIdForAccount: jest.fn().mockResolvedValue('doctor-own'),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [DoctorsScheduleController],
      providers: [
        Reflector,
        JwtAuthGuard,
        RolesGuard,
        JwtTokenService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'JWT_ACCESS_SECRET'
                ? 'schedule-authorization-test-secret'
                : key === 'JWT_ACCESS_EXPIRES_IN_SECONDS'
                  ? 900
                  : undefined,
          },
        },
        { provide: PrismaService, useValue: prisma },
        { provide: DoctorsScheduleService, useValue: service },
      ],
    }).compile();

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
    jwtTokenService = module.get(JwtTokenService);
  });

  afterAll(async () => app.close());

  beforeEach(() => {
    jest.clearAllMocks();
    sessions.clear();
  });

  it.each(mutationCases)(
    'returns 401 when unauthenticated: $name',
    async (testCase) => {
      await send(app.getHttpServer(), testCase).expect(401);
    },
  );

  it.each([
    AccountRole.DOCTOR,
    AccountRole.PATIENT,
    AccountRole.DIAGNOSTIC_STAFF,
  ])(
    'returns 403 for every schedule mutation when role is %s',
    async (role) => {
      const token = issueToken(jwtTokenService, sessions, role);

      for (const testCase of mutationCases) {
        await send(app.getHttpServer(), testCase)
          .set('Authorization', `Bearer ${token}`)
          .expect(403);
      }
    },
  );

  it.each(mutationCases)(
    'allows an active Admin to perform $name',
    async (testCase) => {
      const token = issueToken(jwtTokenService, sessions, AccountRole.ADMIN);

      await send(app.getHttpServer(), testCase)
        .set('Authorization', `Bearer ${token}`)
        .expect(testCase.successStatus);
    },
  );

  it('derives adminAccountId from the JWT instead of the request body', async () => {
    const token = issueToken(jwtTokenService, sessions, AccountRole.ADMIN);

    await send(app.getHttpServer(), {
      ...mutationCases[0],
      payload: { ...weeklyPayload, adminAccountId: 'forged-admin-account' },
    })
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    expect(service.createSchedule).toHaveBeenCalledWith(
      expect.objectContaining({ adminAccountId: 'admin-account' }),
    );

    await send(app.getHttpServer(), {
      ...mutationCases[3],
      payload: { ...overridePayload, adminAccountId: 'forged-admin-account' },
    })
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    expect(service.createScheduleOverride).toHaveBeenCalledWith(
      'doctor-target',
      expect.objectContaining({ adminAccountId: 'admin-account' }),
    );
  });

  it('resolves a Doctor schedule read from the JWT account, ignoring a manipulated doctorId', async () => {
    const token = issueToken(jwtTokenService, sessions, AccountRole.DOCTOR);

    await request(app.getHttpServer())
      .get('/api/v1/doctors-schedule/doctor/another-doctor')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(service.resolveDoctorIdForAccount).toHaveBeenCalledWith(
      'doctor-account',
    );
    expect(service.getDoctorSchedules).toHaveBeenCalledWith('doctor-own');
  });
});

function issueToken(
  jwtTokenService: JwtTokenService,
  sessions: Map<
    string,
    { accountId: string; revokedAt: null; expiresAt: Date; account: object }
  >,
  role: AccountRole,
) {
  const accountId =
    role === AccountRole.DOCTOR ? 'doctor-account' : 'admin-account';
  const sessionId = `${role.toLowerCase()}-session`;
  sessions.set(sessionId, {
    accountId,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    account: {
      id: accountId,
      role,
      status: AccountStatus.ACTIVE,
      deletedAt: null,
    },
  });
  return jwtTokenService.signAccessToken({ id: accountId, role }, sessionId)
    .accessToken;
}

function send(server: App, testCase: MutationCase) {
  const requestBuilder = request(server)[testCase.method](testCase.path);
  return testCase.method === 'delete'
    ? requestBuilder.send(testCase.payload)
    : requestBuilder.send(testCase.payload);
}
