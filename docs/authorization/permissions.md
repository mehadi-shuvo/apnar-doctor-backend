# Role and Permission Authorization

## Model

`AccountRole` identifies the broad principal type: `ADMIN`, `DOCTOR`,
`DIAGNOSTIC_STAFF`, or `PATIENT`. Existing `@Roles()` checks remain in place.

Permissions are normalized `Permission` records assigned through
`AccountPermission`. They represent specific capabilities and are evaluated
from current database state on every protected request. An `ADMIN` role alone
does not imply any permission, and no permissions are embedded in API
responses or trusted from client input.

## Guard order

Permission-protected routes use this order:

```ts
@UseGuards(JwtAuthGuard, RolesGuard, PermissionsGuard)
@Roles(AccountRole.ADMIN)
@RequirePermissions(Permissions.DOCTOR_CREATE, Permissions.DOCTOR_UPDATE)
```

1. `JwtAuthGuard` verifies the token, session, and active account.
2. `RolesGuard` verifies the broad account identity.
3. `PermissionsGuard` applies an explicit **ALL required** policy.

A route without `@RequirePermissions()` is allowed by `PermissionsGuard` after
the preceding guards pass. Database failures propagate as server errors; they
are not disguised as authorization failures.

## Permission catalog

The canonical typed list is in
`src/auth/permissions/permissions.constants.ts`:

```text
system_user.create
system_user.view
system_user.update
system_user.suspend
system_user.reset_password
system_user.permission.manage
doctor.create
doctor.view
doctor.update
doctor.status.manage
doctor.schedule.manage
appointment.view_all
appointment.confirm
appointment.reschedule
appointment.cancel
provider.create
provider.view
provider.update
provider.staff.manage
test.create
test.view
test.update
test.price.manage
payment.view
payment.reconcile
refund.manage
support.manage
settings.manage
audit_log.view
```

To add a permission, add it to both the typed constants and the seed key list,
then create and run a migration if the data model changes. A synchronization
test prevents the two catalogs from drifting. Run the idempotent seed with:

```bash
npm run permissions:seed
```

The seed uses upserts, creates missing records, and never deletes custom
permissions or existing assignments.

## Bootstrap

Only the first Admin may be created outside the API:

```bash
npm run admin:bootstrap -- \
  --email='superadmin@example.com' \
  --password='StrongPassword123!' \
  --name='Super Admin'
```

This one-time command refuses to run when any Admin already exists. It seeds
the catalog and atomically assigns every built-in permission to the bootstrap
Admin. No later Admin receives permissions automatically.

If the first Admin was created before the permission migration, run the
following one-time recovery command with that Admin's credentials:

```bash
npm run admin:bootstrap-permissions -- \
  --email='superadmin@example.com' \
  --password='StrongPassword123!'
```

It works only when no active permission manager exists, verifies the target's
current password and active Admin state, and refuses all later use. This is the
only documented bootstrap exception to normal permission management.

## Creating and authorizing subsequent Admins

Create an Admin with an access token that has `system_user.create`:

```http
POST /api/v1/admin/accounts
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "email": "admin@example.com",
  "fullNameEn": "Operations Admin",
  "password": "TemporaryPassword123!"
}
```

Assign permissions with an access token that has
`system_user.permission.manage`:

```http
POST /api/v1/admin/accounts/<accountId>/permissions
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "permissions": ["doctor.view", "doctor.update"]
}
```

Revoke permissions using the same JSON body:

```http
DELETE /api/v1/admin/accounts/<accountId>/permissions
```

Permission changes are atomic. An Admin cannot modify their own assignments,
grant capabilities they do not possess, assign Admin permissions to a Patient,
Doctor, or Diagnostic Staff account, or remove the final active account's
`system_user.permission.manage` assignment. These rules prevent privilege
escalation and administrative lockout. Permission mutations are structured so
an audit-log write can be added to the same transaction in the audit feature.

## Migrating existing routes

Do not remove existing `@Roles()` checks. Migrate one route at a time by adding
`PermissionsGuard` after the existing guards and adding typed
`@RequirePermissions(...)` metadata. The Admin-account creation endpoint is the
initial reference implementation. Define any future ANY-required policy with a
separate explicit decorator/guard contract; the current decorator always means
ALL permissions.
