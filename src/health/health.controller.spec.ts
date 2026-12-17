import { Test, TestingModule } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let controller: HealthController;
  const prisma = {
    $queryRawUnsafe: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: PrismaService, useValue: prisma }],
    }).compile();

    controller = module.get<HealthController>(HealthController);
  });

  it('reports that the API is healthy', () => {
    const response = controller.check();

    expect(response.statusCode).toBe(200);
    expect(response.isSuccess).toBe(true);
    expect(response.message).toBe('API is healthy');
    expect(response.data).toEqual(
      expect.objectContaining({
        status: 'ok',
        environment: process.env.NODE_ENV ?? 'development',
      }),
    );
    expect(response.data?.uptime).toEqual(expect.any(Number));
    expect(response.data?.timestamp).toEqual(expect.any(String));
  });

  it('reports ready when Prisma can execute a bounded read-only query', async () => {
    prisma.$queryRawUnsafe.mockResolvedValueOnce([{ '?column?': 1 }]);

    await expect(controller.ready()).resolves.toEqual(
      expect.objectContaining({
        statusCode: 200,
        isSuccess: true,
        data: { status: 'ok' },
      }),
    );
    expect(prisma.$queryRawUnsafe).toHaveBeenCalledWith('SELECT 1');
  });

  it('does not expose database failures through readiness', async () => {
    prisma.$queryRawUnsafe.mockRejectedValueOnce(new Error('database failure'));

    await expect(controller.ready()).rejects.toEqual(
      new ServiceUnavailableException('Service is not ready'),
    );
  });

  it('returns unavailable when readiness times out', async () => {
    const previousTimeout = process.env.HEALTH_READY_TIMEOUT_MS;
    process.env.HEALTH_READY_TIMEOUT_MS = '1';
    prisma.$queryRawUnsafe.mockImplementationOnce(
      () => new Promise(() => undefined),
    );

    await expect(controller.ready()).rejects.toEqual(
      new ServiceUnavailableException('Service is not ready'),
    );

    if (previousTimeout === undefined) {
      delete process.env.HEALTH_READY_TIMEOUT_MS;
    } else {
      process.env.HEALTH_READY_TIMEOUT_MS = previousTimeout;
    }
  });
});
