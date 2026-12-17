import { Module } from '@nestjs/common';
import { PatientService } from './patient.service';
import { PatientController } from './patient.controller';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule, CloudinaryModule],
  controllers: [PatientController],
  providers: [PatientService],
})
export class PatientModule {}
