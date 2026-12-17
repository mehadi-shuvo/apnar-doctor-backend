import { ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import {
  isSwaggerEnabled,
  parseCorsOrigins,
  resolveRuntimeEnvironment,
} from './config/env.validation';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const runtimeEnvironment = resolveRuntimeEnvironment(process.env);
  const allowedOrigins = parseCorsOrigins(process.env.CORS_ORIGINS);
  if (runtimeEnvironment === 'development' && allowedOrigins.length === 0) {
    allowedOrigins.push('http://localhost:3000');
  }

  // Global Prefix
  app.setGlobalPrefix('api');

  // API Versioning
  app.enableVersioning({
    type: VersioningType.URI,
  });

  // Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // CORS
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) {
        callback(null, true);
        return;
      }

      const normalizedOrigin = origin.replace(/\/+$/, '');
      callback(null, allowedOrigins.includes(normalizedOrigin));
    },
    credentials: true,
  });

  app.useGlobalFilters(new GlobalExceptionFilter());

  if (isSwaggerEnabled(process.env)) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('ApnarDoctor API')
      .setDescription('OpenAPI documentation for the ApnarDoctor backend')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, swaggerDocument);
  }

  const port = process.env.PORT || 5000;

  await app.listen(port);

  console.log(`Application running on port ${port}`);
}

void bootstrap();
