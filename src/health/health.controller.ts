import {
  Controller,
  Get,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { successResponse } from '../common/utils/api-response.util';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('Health')
@SkipThrottle()
@Controller({
  path: 'health',
  version: '1',
})
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Check whether the API is running' })
  @ApiResponse({ status: 200, description: 'The API is healthy.' })
  check() {
    return successResponse(HttpStatus.OK, 'API is healthy', {
      status: 'ok',
      uptime: process.uptime(),
      environment: process.env.NODE_ENV ?? 'development',
      timestamp: new Date().toISOString(),
    });
  }

  @Get('ready')
  @ApiOperation({ summary: 'Check whether the database is reachable' })
  @ApiResponse({ status: 200, description: 'The API is ready.' })
  @ApiResponse({ status: 503, description: 'The API is not ready.' })
  async ready() {
    const timeoutMs = Number(process.env.HEALTH_READY_TIMEOUT_MS ?? 1_000);
    let timeout: NodeJS.Timeout | undefined;

    try {
      await Promise.race([
        this.prisma.$queryRawUnsafe('SELECT 1'),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error('Database readiness check timed out')),
            timeoutMs,
          );
        }),
      ]);

      return successResponse(HttpStatus.OK, 'API is ready', {
        status: 'ok',
      });
    } catch {
      throw new ServiceUnavailableException('Service is not ready');
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }
}
