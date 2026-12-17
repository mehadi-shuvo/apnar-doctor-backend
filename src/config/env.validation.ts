import { plainToInstance } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  validateSync,
} from 'class-validator';

enum Environment {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

enum AppEnvironment {
  Development = 'development',
  Staging = 'staging',
  Production = 'production',
}

type RuntimeEnvironment = 'development' | 'staging' | 'production';

class EnvironmentVariables {
  @IsEnum(Environment)
  NODE_ENV!: Environment;

  @IsOptional()
  @IsEnum(AppEnvironment)
  APP_ENV?: AppEnvironment;

  @IsNumber()
  PORT!: number;

  @IsString()
  DATABASE_URL!: string;

  @IsOptional()
  @IsString()
  FIREBASE_SERVICE_ACCOUNT_BASE64?: string;

  @IsOptional()
  @IsString()
  FIREBASE_PROJECT_ID?: string;

  @IsOptional()
  @IsString()
  FIREBASE_CLIENT_EMAIL?: string;

  @IsOptional()
  @IsString()
  FIREBASE_PRIVATE_KEY?: string;

  @IsString()
  JWT_ACCESS_SECRET!: string;

  @IsString()
  OTP_HMAC_SECRET!: string;

  @IsInt()
  @Min(60)
  @Max(86_400)
  JWT_ACCESS_EXPIRES_IN_SECONDS!: number;

  @IsInt()
  @Min(1)
  @Max(365)
  JWT_REFRESH_EXPIRES_IN_DAYS!: number;

  @IsOptional()
  @IsString()
  CORS_ORIGINS?: string;

  @IsOptional()
  @IsString()
  SWAGGER_ENABLED?: string;

  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(10_000)
  HEALTH_READY_TIMEOUT_MS?: number;

  @IsString()
  CLOUDINARY_CLOUD_NAME!: string;

  @IsString()
  CLOUDINARY_API_KEY!: string;

  @IsString()
  CLOUDINARY_API_SECRET!: string;
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  const runtimeEnvironment: string =
    validatedConfig.APP_ENV ?? validatedConfig.NODE_ENV;
  const jwtSecret = validatedConfig.JWT_ACCESS_SECRET.trim();
  const otpHmacSecret = validatedConfig.OTP_HMAC_SECRET.trim();

  if (!jwtSecret || isUnsafeSecret(jwtSecret)) {
    throw new Error('JWT_ACCESS_SECRET must be a non-placeholder secret');
  }

  if (
    !otpHmacSecret ||
    isUnsafeSecret(otpHmacSecret) ||
    otpHmacSecret.length < 32
  ) {
    throw new Error(
      'OTP_HMAC_SECRET must be a non-placeholder secret of at least 32 characters',
    );
  }

  if (
    (runtimeEnvironment === 'staging' || runtimeEnvironment === 'production') &&
    jwtSecret.length < 32
  ) {
    throw new Error(
      'JWT_ACCESS_SECRET must be at least 32 characters for staging and production',
    );
  }

  validateRuntimeEnvironment(
    runtimeEnvironment,
    validatedConfig.NODE_ENV,
    validatedConfig.CORS_ORIGINS,
  );

  if (
    validatedConfig.SWAGGER_ENABLED !== undefined &&
    !['true', 'false'].includes(String(validatedConfig.SWAGGER_ENABLED))
  ) {
    throw new Error('SWAGGER_ENABLED must be true or false');
  }

  return validatedConfig;
}

function validateRuntimeEnvironment(
  runtimeEnvironment: string,
  nodeEnvironment: string,
  corsOrigins?: string,
) {
  if (
    (runtimeEnvironment === 'staging' || runtimeEnvironment === 'production') &&
    nodeEnvironment !== 'production'
  ) {
    throw new Error(
      'NODE_ENV must be production when APP_ENV is staging or production',
    );
  }

  const origins = parseCorsOrigins(corsOrigins);
  if (origins.some((origin) => origin === '*')) {
    throw new Error('CORS_ORIGINS must not include wildcard origins');
  }

  if (
    (runtimeEnvironment === 'staging' || runtimeEnvironment === 'production') &&
    origins.length === 0
  ) {
    throw new Error('CORS_ORIGINS is required for staging and production');
  }
}

export function parseCorsOrigins(value?: string): string[] {
  return (value ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function resolveRuntimeEnvironment(config: {
  APP_ENV?: string;
  NODE_ENV?: string;
}): RuntimeEnvironment {
  return (config.APP_ENV ??
    config.NODE_ENV ??
    'development') as RuntimeEnvironment;
}

export function isSwaggerEnabled(config: {
  SWAGGER_ENABLED?: string | boolean;
  APP_ENV?: string;
  NODE_ENV?: string;
}): boolean {
  if (typeof config.SWAGGER_ENABLED === 'boolean') {
    return config.SWAGGER_ENABLED;
  }

  if (config.SWAGGER_ENABLED === 'true') return true;
  if (config.SWAGGER_ENABLED === 'false') return false;

  return resolveRuntimeEnvironment(config) === 'development';
}

function isUnsafeSecret(secret: string): boolean {
  const normalized = secret.toLowerCase();
  return (
    normalized.length < 16 ||
    /^(change|replace|example|default|test|secret|password|xxx)/.test(
      normalized,
    )
  );
}
