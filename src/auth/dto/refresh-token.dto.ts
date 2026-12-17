import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class RefreshTokenDto {
  @ApiPropertyOptional({
    description: 'Optional when the refreshToken httpOnly cookie is present.',
    example: 'refresh-token-value',
  })
  @IsString()
  @IsOptional()
  refreshToken?: string;
}
