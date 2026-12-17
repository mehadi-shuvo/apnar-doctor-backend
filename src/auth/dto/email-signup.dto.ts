import { AccountRole } from '@prisma/client';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';

export class SignupDto {
  @ApiPropertyOptional({ example: '+8801712345678' })
  @IsOptional()
  @IsString()
  mobileNumber?: string;

  @ApiPropertyOptional({ example: 'doctor@example.com' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiProperty({ example: 'StrongPassword123!' })
  @IsString()
  password!: string;

  @ApiProperty({ enum: AccountRole, example: AccountRole.DOCTOR })
  @IsEnum(AccountRole)
  role!: AccountRole;
}
