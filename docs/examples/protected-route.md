# Protected Route Example

This example shows how to combine `JwtAuthGuard`, `RolesGuard`, and the
`@Roles()` decorator for a role-restricted route.

```ts
import { Controller, Get, UseGuards } from '@nestjs/common';
import { AccountRole } from '@prisma/client';
import { Roles } from '../../src/auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../../src/auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../src/auth/guards/roles.guard';

@Controller('protected-route-example')
export class ProtectedRouteExampleController {
  @Get('admin-only')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(AccountRole.ADMIN)
  adminOnlyExample() {
    return {
      ok: true,
    };
  }
}
```

Register guards and controllers in real feature modules rather than keeping
example controllers under `src/`.
