import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { HH_MM_TIME_REGEX } from '../../common/constants/time.constants';

export class RescheduleDoctorAppointmentDto {
  @ApiProperty({ example: 'patient_123' })
  @IsString()
  @IsNotEmpty()
  patientId!: string;

  @ApiProperty({ example: '2026-07-18' })
  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduledDate must be in YYYY-MM-DD format',
  })
  scheduledDate!: string;

  @ApiProperty({ example: '11:00' })
  @IsString()
  @Matches(HH_MM_TIME_REGEX, {
    message: 'slotStartTime must be in HH:mm format',
  })
  slotStartTime!: string;

  @ApiPropertyOptional({
    example: 'Patient requested a later appointment.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
