import { AccountRole, Platform } from '@prisma/client';

export interface AuthRequestUser {
  accountId: string;
  role: AccountRole;
  sessionId: string;
  platform: Platform;
}
