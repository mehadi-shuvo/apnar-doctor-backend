import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthRequestUser } from '../types/auth-request-user.type';

type RequestWithOptionalUser = Request & {
  user?: AuthRequestUser;
};

export const CurrentUser = createParamDecorator(
  (
    data: keyof AuthRequestUser | undefined,
    context: ExecutionContext,
  ): AuthRequestUser | AuthRequestUser[keyof AuthRequestUser] | undefined => {
    const request = context
      .switchToHttp()
      .getRequest<RequestWithOptionalUser>();

    if (!data) {
      return request.user;
    }

    return request.user?.[data];
  },
);
