import { Request } from 'express';
import { AuthRequestUser } from './auth-request-user.type';

export interface AuthenticatedRequest extends Request {
  user: AuthRequestUser;
}
