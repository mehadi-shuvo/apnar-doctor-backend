import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsString } from 'class-validator';
import { ALL_PERMISSIONS } from '../../auth/permissions/permissions.constants';

export class ManagePermissionsDto {
  @ApiProperty({
    type: [String],
    enum: ALL_PERMISSIONS,
    example: ['doctor.view', 'doctor.update'],
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  permissions!: string[];
}
