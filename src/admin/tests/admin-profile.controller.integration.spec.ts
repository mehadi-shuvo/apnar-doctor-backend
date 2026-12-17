import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  Injectable,
  UnauthorizedException,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import {
  AccountRole,
  AccountStatus,
  AdminRole,
  Language,
  Platform,
} from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AdminProfileController } from '../controllers/admin-profile.controller';
import { AdminProfileService } from '../services/admin-profile.service';

@Injectable()
class TestAuthenticationGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: Record<string, unknown>;
    }>();
    const role = request.headers['x-test-role'] as AccountRole | undefined;
    if (!role) throw new UnauthorizedException('Access token is required');
    request.user = {
      accountId: 'account-1',
      sessionId: 'session-1',
      role,
      platform: Platform.WEB,
    };
    return true;
  }
}

describe('AdminProfileController integration', () => {
  let app: INestApplication<App>;
  const profile = {
    id: 'account-1',
    email: 'admin@example.com',
    mobileNumber: '+8801712345678',
    role: AccountRole.ADMIN,
    status: AccountStatus.ACTIVE,
    preferredLang: Language.EN,
    admin: { id: 'admin-1', fullNameEn: 'Admin', role: AdminRole.SUPER_ADMIN },
  };
  const service = {
    getOwnProfile: jest.fn().mockResolvedValue(profile),
    updateOwnProfile: jest.fn().mockResolvedValue(profile),
    changePassword: jest.fn().mockResolvedValue({
      currentSessionRetained: true,
      revokedOtherSessions: 1,
    }),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AdminProfileController],
      providers: [
        Reflector,
        RolesGuard,
        { provide: AdminProfileService, useValue: service },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(TestAuthenticationGuard)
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

  beforeEach(() => jest.clearAllMocks());

  it('allows an Admin to retrieve only their own sanitized profile', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/admin/profile')
      .set('x-test-role', AccountRole.ADMIN)
      .expect(200);
    const body = response.body as { data: Record<string, unknown> };
    expect(service.getOwnProfile).toHaveBeenCalledWith('account-1');
    expect(body.data).not.toHaveProperty('passwordHash');
  });

  it.each([
    AccountRole.DOCTOR,
    AccountRole.PATIENT,
    AccountRole.DIAGNOSTIC_STAFF,
  ])('denies %s access', async (role) => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/profile')
      .set('x-test-role', role)
      .expect(403);
  });

  it('denies unauthenticated access', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/profile').expect(401);
  });

  it('updates allowed fields without accepting a target account', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/admin/profile')
      .set('x-test-role', AccountRole.ADMIN)
      .send({ fullNameEn: 'Updated Admin' })
      .expect(200);
    expect(service.updateOwnProfile).toHaveBeenCalledWith('account-1', {
      fullNameEn: 'Updated Admin',
    });
  });

  it.each(['role', 'status', 'accountId'])(
    'rejects forbidden profile field %s',
    async (field) => {
      await request(app.getHttpServer())
        .patch('/api/v1/admin/profile')
        .set('x-test-role', AccountRole.ADMIN)
        .send({ [field]: 'unsafe-value' })
        .expect(400);
      expect(service.updateOwnProfile).not.toHaveBeenCalled();
    },
  );

  it('rejects a weak new password before calling the service', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/admin/change-password')
      .set('x-test-role', AccountRole.ADMIN)
      .send({ currentPassword: 'CurrentPassword123!', newPassword: 'weak' })
      .expect(400);
    expect(service.changePassword).not.toHaveBeenCalled();
  });

  it('passes the authenticated account and current session to password change', async () => {
    const response = await request(app.getHttpServer())
      .patch('/api/v1/admin/change-password')
      .set('x-test-role', AccountRole.ADMIN)
      .send({
        currentPassword: 'CurrentPassword123!',
        newPassword: 'DifferentPassword456!',
      })
      .expect(200);
    const body = response.body as { data: Record<string, unknown> };
    expect(service.changePassword).toHaveBeenCalledWith(
      'account-1',
      'session-1',
      expect.any(Object),
    );
    expect(body.data).not.toHaveProperty('passwordHash');
  });
});
