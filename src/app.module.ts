import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler'; // <-- Add this
import { APP_GUARD } from '@nestjs/core'; // <-- Add this
import { validate } from './config/env.validation';
import { PrismaModule } from './prisma/prisma.module';
import { AdminModule } from './admin/admin.module';
import { PatientModule } from './patient/patient.module';
import { CloudinaryModule } from './cloudinary/cloudinary.module';
import { DependentModule } from './dependent/dependent.module';
import { AuthModule } from './auth/auth.module';
import { DoctorModule } from './doctor/doctor.module';
import { DoctorsScheduleModule } from './doctors-schedule/doctors-schedule.module';
import { DoctorAppointmentModule } from './doctor-appointment/doctor-appointment.module';
import { HealthModule } from './health/health.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate,
      envFilePath: [
        `.env.${process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development'}.local`,
        `.env.${process.env.APP_ENV ?? process.env.NODE_ENV ?? 'development'}`,
        '.env',
      ],
    }),
    // Configure Throttler with specific named limiters
    ThrottlerModule.forRoot([
      {
        name: 'short', // For preventing rapid spamming
        ttl: 10000, // 10 seconds
        limit: 3,
      },
      {
        name: 'medium', // For preventing bulk generation/verification
        ttl: 60000, // 1 minute
        limit: 5,
      },
    ]),
    PrismaModule,
    AdminModule,
    PatientModule,
    CloudinaryModule,
    DependentModule,
    AuthModule,
    DoctorModule,
    DoctorsScheduleModule,
    DoctorAppointmentModule,
    HealthModule,
  ],
  providers: [
    // This activates the Throttler Guard globally across your entire app
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
