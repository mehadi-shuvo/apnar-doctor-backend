import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class CancelDoctorAppointmentDto {
  @ApiProperty({ example: 'patient_123' })
  @IsString()
  @IsNotEmpty()
  patientId!: string;

  @ApiProperty({
    example: 'Patient is unavailable at the scheduled time.',
    minLength: 3,
    maxLength: 500,
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
