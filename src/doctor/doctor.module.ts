import { Module } from '@nestjs/common';
import { DoctorService } from './doctor.service';
import { DoctorController } from './doctor.controller';
import { CloudinaryModule } from '../cloudinary/cloudinary.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule, CloudinaryModule],
  controllers: [DoctorController],
  providers: [DoctorService],
})
export class DoctorModule {}
