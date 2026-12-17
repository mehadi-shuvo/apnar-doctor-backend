import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { STRONG_PASSWORD_PATTERN } from './change-admin-password.dto';

export class CreateAdminDto {
  @ApiProperty({ example: 'newadmin@example.com' })
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ example: '+8801712345678' })
  @IsOptional()
  @IsString()
  mobileNumber?: string;

  @ApiProperty({ example: 'New Admin', maxLength: 150 })
  @IsString()
  @MaxLength(150)
  fullNameEn!: string;

  @ApiPropertyOptional({ example: 'নতুন অ্যাডমিন', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  fullNameBn?: string;

  @ApiProperty({ example: 'TemporaryPassword123!' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(STRONG_PASSWORD_PATTERN, {
    message:
      'password must contain uppercase, lowercase, number, and special characters',
  })
  password!: string;
}
