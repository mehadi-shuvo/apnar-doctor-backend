import type { Request } from 'express';

import { BadRequestException } from '@nestjs/common';
import type { MulterUploadedFile } from '../types/uploaded-file.type';

export const imageFileFilter = (
  _req: Request,
  file: MulterUploadedFile,
  callback: (error: Error | null, acceptFile: boolean) => void,
): void => {
  const allowedMimeTypes = [
    'image/jpeg',
    'image/png',
    'image/jpg',
    'image/webp',
  ];

  if (!allowedMimeTypes.includes(file.mimetype)) {
    callback(
      new BadRequestException(
        'Only jpg, jpeg, png, and webp images are allowed',
      ),
      false,
    );

    return;
  }

  callback(null, true);
};
