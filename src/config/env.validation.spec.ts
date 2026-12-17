import 'reflect-metadata';

import { isSwaggerEnabled, parseCorsOrigins, validate } from './env.validation';

const validConfig = {
  NODE_ENV: 'development',
  APP_ENV: 'development',
  PORT: '5000',
  DATABASE_URL: 'postgresql://local-user:local-password@localhost:5432/app',
  JWT_ACCESS_SECRET: 'development-only-secret-with-safe-length',
  OTP_HMAC_SECRET: 'development-otp-hmac-secret-with-safe-length',
  JWT_ACCESS_EXPIRES_IN_SECONDS: '900',
  JWT_REFRESH_EXPIRES_IN_DAYS: '30',
  CLOUDINARY_CLOUD_NAME: 'cloud-name',
  CLOUDINARY_API_KEY: 'api-key',
  CLOUDINARY_API_SECRET: 'api-secret',
};

describe('environment validation', () => {
  it('accepts a valid development configuration', () => {
    expect(() => validate(validConfig)).not.toThrow();
  });

  it('rejects a missing JWT signing secret at startup', () => {
    const configWithoutSecret: Record<string, string> = { ...validConfig };
    delete configWithoutSecret.JWT_ACCESS_SECRET;

    expect(() => validate(configWithoutSecret)).toThrow();
  });

  it('rejects unsafe production secret placeholders', () => {
    expect(() =>
      validate({
        ...validConfig,
        NODE_ENV: 'production',
        APP_ENV: 'production',
        CORS_ORIGINS: 'https://app.example.test',
        JWT_ACCESS_SECRET: 'replace-with-a-long-random-app-secret',
      }),
    ).toThrow('JWT_ACCESS_SECRET must be a non-placeholder secret');
  });

  it('rejects staging and production without explicit non-wildcard CORS', () => {
    expect(() =>
      validate({
        ...validConfig,
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        JWT_ACCESS_SECRET: 'staging-secret-with-at-least-thirty-two-characters',
        CORS_ORIGINS: '*',
      }),
    ).toThrow('CORS_ORIGINS must not include wildcard origins');
  });

  it('accepts a valid staging configuration', () => {
    expect(() =>
      validate({
        ...validConfig,
        NODE_ENV: 'production',
        APP_ENV: 'staging',
        JWT_ACCESS_SECRET: 'staging-secret-with-at-least-thirty-two-characters',
        CORS_ORIGINS: 'https://staging.example.test',
        SWAGGER_ENABLED: 'false',
      }),
    ).not.toThrow();
  });

  it('defaults Swagger to development only and parses configured CORS origins', () => {
    expect(isSwaggerEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(isSwaggerEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(
      isSwaggerEnabled({
        NODE_ENV: 'production',
        SWAGGER_ENABLED: 'true',
      }),
    ).toBe(true);
    expect(parseCorsOrigins('https://a.example/, https://b.example')).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });
});
