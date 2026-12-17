import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { HH_MM_TIME_REGEX } from '../../common/constants/time.constants';

export class BookDoctorAppointmentDto {
  @ApiProperty({ example: 'patient_123' })
  @IsString()
  patientId!: string;

  @ApiProperty({ example: 'doctor_123' })
  @IsString()
  doctorId!: string;

  @ApiProperty({ example: '2026-07-15' })
  @IsDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'scheduledDate must be in YYYY-MM-DD format',
  })
  scheduledDate!: string;

  @ApiProperty({ example: '10:30' })
  @IsString()
  @Matches(HH_MM_TIME_REGEX, {
    message: 'slotStartTime must be in HH:mm format',
  })
  slotStartTime!: string;

  @ApiPropertyOptional({ example: 'dependent_123' })
  @IsOptional()
  @IsString()
  dependentId?: string;

  @ApiPropertyOptional({
    example: 'Fever and headache for two days.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  chiefComplaint?: string;
}
