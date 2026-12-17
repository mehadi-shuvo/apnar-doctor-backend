import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export const STRONG_PASSWORD_PATTERN =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;

export class ChangeAdminPasswordDto {
  @ApiProperty({ example: 'CurrentPassword123!' })
  @IsString()
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({
    example: 'NewStrongPassword123!',
    minLength: 8,
    maxLength: 128,
    description:
      'Must contain an uppercase letter, lowercase letter, number, and special character.',
  })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(STRONG_PASSWORD_PATTERN, {
    message:
      'newPassword must contain uppercase, lowercase, number, and special characters',
  })
  newPassword!: string;
}
