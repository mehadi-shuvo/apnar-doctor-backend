import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateDoctorAppointmentClinicalNotesDto {
  @ApiProperty({
    example: 'Patient is stable. Prescribed medication for seven days.',
    maxLength: 5000,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  clinicalNotes!: string;
}
