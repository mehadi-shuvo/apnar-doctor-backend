import { SocialProvider } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString } from 'class-validator';

export class SocialLoginDto {
  @ApiProperty({ enum: SocialProvider, example: SocialProvider.GOOGLE })
  @IsEnum(SocialProvider)
  provider!: SocialProvider;

  @ApiProperty({ example: 'firebase-id-token' })
  @IsString()
  @IsNotEmpty()
  idToken!: string;
}
