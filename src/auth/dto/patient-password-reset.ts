import { AccountRole } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class patientPasswordResetDTO {
  @ApiPropertyOptional({ example: '+8801712345678' })
  @IsOptional()
  @IsString()
  mobileNumber?: string;

  @ApiPropertyOptional({ example: 'patient@example.com' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiProperty({ example: 'acc_123' })
  @IsString()
  accountId!: string;

  @ApiProperty({ enum: AccountRole, example: AccountRole.PATIENT })
  @IsString()
  @IsEnum(AccountRole)
  accountRole!: string;

  @ApiProperty({ example: 'NewStrongPassword123!' })
  @IsString()
  NewPassword!: string;
}
