import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateDoctorAppointmentFollowUpDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  followUpRequired!: boolean;

  @ApiPropertyOptional({
    example: 'Follow up after two weeks with test reports.',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  followUpNotes?: string;
}
