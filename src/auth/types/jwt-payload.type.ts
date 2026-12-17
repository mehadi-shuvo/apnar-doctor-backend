import { AccountRole } from '@prisma/client';

export interface AccessTokenPayload {
  sub: string;
  role: AccountRole;
  sessionId: string;
  iat: number;
  exp: number;
}
