# Admin Foundation Audit

Audit date: 2026-08-03  
Scope: repository-wide static audit plus the requested command gate. No application behavior was changed.

## Executive summary

The backend has a usable **authentication foundation for pre-existing Admin accounts**, but it does not yet have an Admin Foundation API.

The shared authentication implementation is role-generic: an active `Account` with `role=ADMIN`, a password hash, and an `Admin` relation can log in on `WEB`, receive an access token and refresh-token session, call `GET /api/v1/auth/me`, revoke the current session, and revoke all sessions. Suspended, pending-verification, deleted, or soft-deleted Admin accounts are rejected by the same status checks used for other roles. These conclusions come from `AuthController`, `AuthService`, `JwtAuthGuard`, `JwtTokenService`, and the Prisma `Account`, `Admin`, and `Session` models—not from an Admin-specific integration test, because none exists.

The Admin module itself is a scaffold only. `AdminController` has no active methods and `AdminService` has no active operations. There are no Admin profile, password-change, system-user creation/update/suspension/reactivation/reset, permission-management, last-active-Super-Admin protection, or audit-log APIs/services. `AdminRole.SUPER_ADMIN` and diagnostic reviewer fields exist in Prisma, but authorization is enforced only at the broad `AccountRole` level. Therefore every `AccountRole.ADMIN` currently has the same controller access regardless of `Admin.role`.

The existing `Account` plus `Admin` one-to-one model is sufficient for the requested Admin profile endpoints: account-owned email/mobile/status and Admin-owned name/employee ID/Admin role are already represented. A separate `AdminProfile` model is **not justified by current requirements**. Add fields to `Admin` only when concrete profile requirements cannot fit the current model.

One critical pre-existing issue should be remediated before exposing user-management password operations: public `PATCH /api/v1/auth/patient/reset-password` does not require an OTP proof, trusts caller-supplied `accountId` and `accountRole`, does not compare the supplied email/mobile to the loaded account, and returns the updated Prisma Account including `passwordHash` (`AuthController.patientPasswordReset`, `AuthService.patientPasswordReset`).

Command gate result: Prisma generation, TypeScript checking, and lint pass. `npm run test` is missing from `package.json`. `npm run build` is blocked by `dist` files owned by `nobody:nogroup`. A direct diagnostic `npx jest --runInBand` passes 12 suites and 56 unit tests.

## Existing functionality

### Admin-capable shared authentication

- `POST /api/v1/auth/login` is active in `src/auth/auth.controller.ts` (`mobileOrEmailLogin`) and delegates to `AuthService.login`.
- `AuthService.login` queries `Account` and includes `admin: { select: { id: true } }`; it does not exclude `AccountRole.ADMIN`.
- `AuthService.assertPlatformAllowed` rejects non-patients on MOBILE and patients on WEB. Consequently ADMIN is permitted on WEB and rejected on MOBILE.
- `AuthService.assertAccountCanAuthenticate` requires `AccountStatus.ACTIVE` and rejects `deletedAt`/`DELETED`; this also rejects `SUSPENDED` and `PENDING_VERIFICATION`.
- `AuthService.buildLoginResponse` creates a `Session`, stores only a SHA-256 refresh-token hash, stores platform/device/IP/user-agent, signs a JWT whose `sub` is `Account.id`, and returns `adminId` when present.
- `GET /api/v1/auth/me` is protected by `JwtAuthGuard`; `AuthService.me` selects safe Admin fields (`id`, names, `role`) and excludes `passwordHash` from its response mapper.
- `POST /api/v1/auth/logout` revokes the authenticated `sessionId` only; `POST /api/v1/auth/logout-all` revokes all active sessions for the authenticated `Account.id`.
- `JwtAuthGuard` verifies the token, live session, Account ID/role match, session expiry/revocation, Account `deletedAt`, and `AccountStatus.ACTIVE` on every protected request.

### Base models

- `Account`, `Session`, `Admin`, `Doctor`, `DiagnosticProvider`, `DiagnosticStaff`, `AuditLog`, and reviewer/result-review models exist in `prisma/modules`.
- `AccountRole`, `AccountStatus`, `AdminRole`, and `DiagnosticStaffRole` enums exist.
- `Doctor.accountId`, `Admin.accountId`, and `DiagnosticStaff.accountId` are unique one-to-one links to `Account.id`.
- `DiagnosticStaff.providerId` links staff to `DiagnosticProvider.id`.
- Reviewer representation exists through `DiagnosticStaff.role=REVIEWER`, `DiagnosticStaff.isReviewer`, `TestResult.reviewedById`, and `ResultReview.reviewerId`.

### Broad role authorization

- `@Roles(...AccountRole[])` stores route metadata in `src/auth/decorators/roles.decorator.ts`.
- `RolesGuard` reads that metadata and checks `request.user.role`.
- Existing patient, dependent, doctor, schedule, and appointment controllers use `JwtAuthGuard`, `RolesGuard`, and hard-coded `AccountRole.ADMIN` declarations.
- Schedule mutations additionally call `DoctorsScheduleService.ensureAdminCanManageSchedules`, which loads the Account by authenticated Account ID and requires an active, non-deleted ADMIN Account plus a non-deleted Admin row.

## Partial functionality

### Admin authentication is implemented generically, not proven end to end

The runtime logic supports Admin accounts, but `src/auth/auth.service.spec.ts` creates Doctor-role fixtures for login/refresh. There is no Admin-specific controller, integration, or e2e test proving login, `me`, logout, logout-all, Admin profile inclusion, WEB-only behavior, or suspended Admin rejection. The existing tests do cover generic inactive-account rejection and WEB/MOBILE role rules.

### Admin profile data exists, but no profile API exists

`Account` stores email, mobile, status, language, verification flags, and activity timestamps. `Admin` stores employee ID, names, Admin role, timestamps, and `deletedAt`. `AuthService.me` already returns a subset. This supports an Admin profile service without a new profile table, but there are no Admin DTOs or active controller/service methods.

### SUPER_ADMIN and reviewer concepts are data only

`AdminRole.SUPER_ADMIN` exists, but JWTs contain only `AccountRole`; neither `JwtAuthGuard` nor `RolesGuard` loads or evaluates `Admin.role`. No Admin-role decorator/guard, permission enum/table, capability resolver, or policy service exists. Similarly, reviewer fields and relations exist but there is no API or authorization rule that grants, revokes, or enforces reviewer capabilities.

### Audit and request context foundations exist, but no audit pipeline exists

`AuditLog` has actor/action/entity/change/IP/user-agent fields. Auth login and refresh extract IP/user-agent in `AuthController.getRequestContext` and persist them on `Session`. OTP and AuditLog models also have request-context fields, but `sendOtp` does not populate them and no code writes `AuditLog`. There is no audit service, interceptor, decorator, or authentication/admin event logger.

### Soft deletion exists, but conventions are inconsistent

`Account`, `Admin`, `Doctor`, `Patient`, `Dependent`, `DiagnosticProvider`, and `DiagnosticStaff` have `deletedAt`; `Account` also has `DELETED`; schedules additionally use `isDeleted`. Patient deletion updates Patient and Account and revokes sessions in a transaction. Dependents and schedules use soft deletion. In contrast, the route described as doctor-profile soft delete calls `prisma.doctor.delete`, which cascades through the Account relation direction and is inconsistent with the schema convention.

## Missing functionality

- `GET /api/v1/admin/profile`
- `PATCH /api/v1/admin/profile`
- `PATCH /api/v1/admin/change-password`
- Creation of Doctor, Admin, or Diagnostic Staff system accounts by an authorized Admin
- Safe temporary credential issuance and a `passwordChangeRequired` field/workflow
- Atomic Account + Doctor/Admin/DiagnosticStaff creation services
- System-user listing/detail/update APIs
- Account suspension and reactivation APIs with immediate session revocation
- Admin-initiated safe password reset workflow
- Doctor Account-to-Doctor profile management APIs
- Diagnostic Staff-to-provider management APIs
- Reviewer capability assignment/revocation APIs
- Fine-grained Admin roles/permissions enforcement
- SUPER_ADMIN-only routes and last-active-Super-Admin safeguards
- Protection against an Admin modifying their own role/permissions
- Audit-log service/interceptor and Admin/auth event writes
- Admin-specific integration/e2e tests

## Endpoint matrix

| Requirement | Existing endpoint/module | Status: COMPLETE / PARTIAL / MISSING | Evidence: file paths and methods | Recommended action |
|---|---|---|---|---|
| Admin login | `POST /api/v1/auth/login` | COMPLETE | `src/auth/auth.controller.ts:mobileOrEmailLogin`; `src/auth/auth.service.ts:login`, `buildLoginResponse`; Admin relation included and no Admin exclusion | Retain shared endpoint; add Admin-specific integration/e2e tests. |
| Admin information from `auth/me` | `GET /api/v1/auth/me` | COMPLETE | `AuthController.me`; `AuthService.me` selects Admin id/names/role and `toAccountResponse` omits password hash | Add a typed Swagger response and an Admin fixture test. |
| Admin current-session logout | `POST /api/v1/auth/logout` | COMPLETE | `AuthController.logout`; `AuthService.logout` filters by session ID and Account ID | Add Admin HTTP test. |
| Admin all-session logout | `POST /api/v1/auth/logout-all` | COMPLETE | `AuthController.logoutAll`; `AuthService.logoutAll` revokes all non-revoked sessions by Account ID | Add Admin HTTP test and concurrent-session fixture. |
| Admin WEB login | Shared login | COMPLETE | `LoginDto.platform`; `AuthService.assertPlatformAllowed`: WEB rejects only PATIENT; MOBILE accepts only PATIENT | Add explicit Admin WEB allow/MOBILE deny tests. |
| Suspended/inactive Admin rejection | Shared login/guard/refresh | COMPLETE | `AuthService.assertAccountCanAuthenticate`; `JwtAuthGuard.canActivate`; refresh rechecks Account status | Add Admin-specific tests for SUSPENDED, PENDING_VERIFICATION, DELETED, and `deletedAt`. |
| Admin profile read | No Admin route | MISSING | `src/admin/admin.controller.ts` has all methods commented; `AdminService` empty | Implement protected `GET /api/v1/admin/profile` based on JWT Account ID. |
| Admin profile update | No Admin route | MISSING | No active Admin DTO/controller/service update | Permit only profile fields; never accept Account role/Admin role/status in the self-profile DTO. |
| Admin change password | No Admin route | MISSING | No current-password DTO/service; only unsafe public patient reset exists | Implement authenticated current-password verification, strong new-password validation, hash replacement, and a deliberate session-revocation policy. |
| Supporting Admin data | `Account` + `Admin` models | COMPLETE | `prisma/modules/auth.prisma:Account`; `prisma/modules/admin.prisma:Admin` | Use current one-to-one models; do not add `AdminProfile` without new requirements. |
| Separate `AdminProfile` model | None | MISSING (not currently necessary) | Existing fields cover identity/contact/name/employee ID/role | Keep current model; document ownership of fields between Account and Admin. |
| Create Doctor account | No system-user endpoint | MISSING | Public signup permits DOCTOR, but there is no Admin-only creation workflow; `AuthService.signup` nests a minimal Doctor with blank name | Implement Admin-only transactional creation with validated profile data and credential delivery. Consider whether public Doctor signup should remain allowed. |
| Create Admin account | No active endpoint | MISSING | `AdminController`/`AdminService` methods commented; stale `CreateAdminDto` accepts `passwordHash` directly and does not match models | Replace scaffold with safe DTO and transactional Account+Admin creation restricted by fine-grained policy. |
| Create Diagnostic Staff account | No module/endpoint | MISSING | Prisma models exist; no diagnostic controller/service/module under `src` | Implement after provider ownership and permission rules are defined. |
| Assign reviewer capability | Schema only | PARTIAL | `DiagnosticStaffRole.REVIEWER`, `DiagnosticStaff.isReviewer`, `TestResult.reviewedById`, `ResultReview.reviewerId` | Choose one canonical capability representation, then implement guarded assignment and audit logging. |
| Update system-user data | None | MISSING | No system-user controller/service/DTO | Define editable fields by target type and prevent broad Prisma payload pass-through. |
| Suspend/reactivate accounts | Schema only | PARTIAL | `AccountStatus.SUSPENDED/ACTIVE`; auth/guards enforce ACTIVE; no mutation workflow | Add protected transitions, revoke all sessions atomically on suspension, log changes, and protect last active Super Admin. |
| Admin reset system-user password | None | MISSING | Only `patient/reset-password`, which is public and unsafe | Build a separate privileged reset/temporary-credential flow; never reuse the current public method. |
| Link Doctor Account to Doctor profile | Prisma relation plus signup nesting | PARTIAL | `Doctor.accountId @unique`; `AuthService.signup` nested Doctor creation; no Admin management service | Create Account and Doctor atomically and standardize Account ID vs Doctor ID contracts. |
| Link Diagnostic Staff to provider | Prisma relation only | PARTIAL | `DiagnosticStaff.accountId`, `providerId`, and `provider` relation | Validate active provider and create Account+Staff atomically. |
| Broad Account roles | Prisma enum | COMPLETE | `AccountRole`: PATIENT, ADMIN, DOCTOR, DIAGNOSTIC_STAFF | Continue using for top-level principals only. |
| `@Roles` and `RolesGuard` | Shared auth | COMPLETE | `roles.decorator.ts`; `roles.guard.ts`; guard unit spec | Retain for broad roles; do not overload it with fine-grained Admin permissions without a clear design. |
| Fine-grained permission system | None | MISSING | No permission enum/model/decorator/guard/service found | Decide RBAC (AdminRole-to-capabilities) versus stored permissions before system-user endpoints. |
| SUPER_ADMIN | Prisma enum only | PARTIAL | `AdminRole.SUPER_ADMIN`; not in JWT/request user and never checked in source | Add an Admin authorization context/policy and safeguards; avoid trusting role claims without current DB validation. |
| Hard-coded Admin authorization | Existing feature controllers/services | PARTIAL | `@Roles(AccountRole.ADMIN)` throughout patient/dependent/doctor/schedule/appointment controllers; schedule service has `ensureAdminCanManageSchedules` | Inventory desired capabilities and migrate sensitive actions to fine-grained checks while preserving broad role gates. |
| AuditLog storage | Prisma model | PARTIAL | `prisma/modules/audit.prisma:AuditLog`; Account relation exists | Keep model, validate actor semantics, add indexes/retention as required. |
| Audit service/interceptor | None | MISSING | No `audit` module/service/interceptor under `src`; no `prisma.auditLog` writes | Implement an explicit transactional audit service for mutations; use an interceptor only for supplemental request metadata. |
| Admin action logs | None | MISSING | No AuditLog write in Admin or feature services | Log actor Account/Admin IDs, action, target, before/after values, IP/user-agent, and outcome as appropriate. |
| Authentication event logs | Session metadata only | PARTIAL | Login/refresh store IP/user-agent on Session; no login success/failure/logout AuditLog events | Define privacy-safe auth events; avoid storing credentials/tokens. |
| Password-change-required state | None | MISSING | No Prisma field or auth response/guard enforcement found | Add only if temporary passwords are part of approved provisioning design. |

## Prisma model findings

### Account and Session

`prisma/modules/auth.prisma` provides a sound identity/session base:

- `Account.id` is the authentication identity and JWT subject.
- Unique nullable email and mobile identifiers are available.
- Passwords are represented by nullable `passwordHash`; no plaintext password field exists.
- `Account.role` is broad principal type; `status` supports ACTIVE, SUSPENDED, PENDING_VERIFICATION, and DELETED.
- One-to-one optional profile relations exist for Patient, Admin, Doctor, and Diagnostic Staff.
- Session refresh tokens are persisted as hashes, with platform/device/IP/user-agent/expiry/revocation metadata.

Missing for an Admin provisioning design: `passwordChangeRequired` (or equivalent), temporary credential expiry/issued-at if temporary passwords are used, and possibly who created/suspended the Account. Those may be represented in AuditLog rather than duplicated columns, except enforcement state such as `passwordChangeRequired`, which must be directly queryable.

### Admin and profile design

`prisma/modules/admin.prisma:Admin` is already the role-specific profile. It owns employee ID, names, `AdminRole`, lifecycle timestamps, and `deletedAt`; `Account` owns credentials, contacts, broad role/status, verification, and login timestamps. A second `AdminProfile` would duplicate this split. The implementation should treat:

- Account fields: email, mobile, password, status, preferred language, verification and security state.
- Admin fields: display names, employee ID, fine-grained Admin role.

### Doctor

`prisma/modules/doctor.prisma:Doctor.accountId` is unique and links to Account with cascade-on-delete. Doctor-domain relations reference `Doctor.id`. Existing public signup atomically nests a minimal Doctor record in `AuthService.signup`, but it accepts only PATIENT/DOCTOR and creates a Doctor with `fullNameEn: ''`. There is no Admin-quality provisioning workflow with complete profile validation.

### Diagnostic provider/staff/reviewer

`DiagnosticProvider` and `DiagnosticStaff` have the necessary relations. Staff has both a role enum containing REVIEWER and an `isReviewer` flag; using both can produce contradictory states unless one is declared authoritative. Result models also reference reviewer staff but do not encode assignment policy. No source module enforces active provider/staff status or reviewer eligibility.

### AuditLog

The model supports generic actor/action/entity/change/request metadata. `actorType` and `action` are free-form strings; this is flexible but typo-prone. Before implementation, define application constants/enums and clarify whether `actorId` means Account ID or role-profile ID. `accountId` already offers a stable nullable Account relation.

### Soft delete

Soft-delete fields are widespread but not uniformly applied. Define per-aggregate behavior before system-user management:

- Suspending should set `Account.status=SUSPENDED` and revoke sessions, without setting `deletedAt`.
- Reactivating should require non-deleted Account/profile rows.
- Deleting should consistently set Account/profile `deletedAt`, `Account.status=DELETED`, and revoke sessions transactionally.
- Hard deletion should be reserved for explicit retention-policy operations, not ordinary Admin endpoints.

## Authorization findings

1. **Broad roles work.** JWT includes `AccountRole`; guard reloads the current session and Account and rejects stale role/status claims.
2. **Admin subtype roles do not work as authorization.** `AdminRole` never enters the authenticated request context and is not queried by `RolesGuard`.
3. **All Admins currently share access.** A SUPPORT_ADMIN, FINANCIAL_ADMIN, OPERATIONS_ADMIN, and SUPER_ADMIN are indistinguishable to current controllers because each is only `AccountRole.ADMIN` at the guard layer.
4. **SUPER_ADMIN is not implemented beyond schema.** No decorator, guard, policy, bootstrap/seed invariant, or last-active-admin check exists.
5. **Schedule authorization is unusually strict.** In addition to route `@Roles(ADMIN)`, schedule services require an active Admin profile. Other Admin-enabled feature services generally rely on controller guards and do not repeat this profile check.
6. **Self-role mutation is not currently possible only because no endpoint exists.** New self-profile DTOs must exclude `Account.role`, `Admin.role`, Account status, IDs, and permissions.
7. **ID domains are distinct.** JWT/request context carries `Account.id`; Doctor APIs generally accept `Doctor.id`. Shared resolvers convert Account ID to Doctor/Patient ID for self-access. Admin system-user APIs should make `accountId`, `adminId`, `doctorId`, `staffId`, and `providerId` explicit and tested.

## Security findings

### Critical

**Unsafe public patient password reset**

- `AuthController.patientPasswordReset` is public and accepts `accountId`, `accountRole`, email/mobile, and a new password.
- `AuthService.patientPasswordReset` loads solely by caller-supplied Account ID.
- It checks only that one contact field is present; it never compares that contact to the loaded Account.
- It does not require an OTP record, verified reset token, current password, or authenticated principal.
- The caller-supplied role only has to equal the target's actual role, which is enumerable from a four-value enum.
- Prisma `account.update` returns all scalar Account fields by default, so the endpoint returns the new `passwordHash` through `successResponse`.
- It does not revoke existing sessions after password replacement.

Recommended priority: replace this with a short-lived, single-use, purpose-bound reset proof and a selected safe response before implementing Admin password resets.

### High

- **No last-active-Super-Admin safeguard:** once role/status mutation exists, the system could suspend, demote, or delete the final privileged Admin.
- **No fine-grained permission enforcement:** every broad Admin can currently access every route decorated with `AccountRole.ADMIN`.
- **No audit trail:** sensitive Admin/system-user actions would be untraceable despite the model existing.
- **Account/profile provisioning has no implemented transaction:** future system-user creation must atomically create Account + role profile and avoid orphan Accounts. Existing nested public signup is atomic, but it is not an Admin provisioning service.
- **Potential role/capability contradiction:** `DiagnosticStaff.role=REVIEWER` and `isReviewer=false` (or inverse) are both representable.
- **Temporary-password design absent:** the stale Admin DTO accepts a field named `passwordHash`, which invites clients to supply hashes. Server APIs must accept a password only over TLS, hash server-side, never persist plaintext, and preferably issue a one-time activation/reset flow rather than return a reusable temporary password.

### Medium

- Login uses a dummy bcrypt hash and the same credential error for unknown identifiers/wrong passwords, reducing direct enumeration. Status/platform failures occur only after a correct password and reveal account state/role to someone who already knows the password.
- OTP account resolution returns `Patient account not found`, allowing patient-target enumeration; `sendOtp` also logs the raw OTP and returns it in development. This is outside Admin Foundation but relevant to security baseline.
- Login/refresh capture request IP and user-agent, but proxy trust configuration is not visible in `main.ts`; `request.ip` may represent the proxy unless deployment config handles trust appropriately.
- Password hashes are safely removed from signup/login/me response mappers, except the unsafe password-reset response described above.
- Doctor profile “soft delete” performs a hard delete, showing that lifecycle semantics are not yet stable enough for system-user deletion.
- There are no Admin-specific integration/e2e tests, so route wiring and actual database behavior remain unproven.

## Command results

The scripts were inspected first in `package.json`. The lint script includes `--fix`; it ran without modifying tracked source files. The pre-existing `.gitignore` modification was preserved.

| Command | Exit code | Actual result |
|---|---:|---|
| `npm run prisma:generate` | 0 | Prisma config and schema loaded; Prisma Client v7.8.0 generated to `./node_modules/@prisma/client` in 441 ms. |
| `npx tsc -p tsconfig.json --noEmit --incremental false` | 0 | No output; TypeScript check passed. |
| `npm run lint` | 0 | ESLint executed `eslint "{src,apps,libs,test}/**/*.ts" --fix`; no errors or warnings printed. |
| `npm run test` | 1 | `npm error Missing script: "test"`. npm also reported it could not write logs under `/home/shuvo/.npm/_logs`. |
| `npm run build` | 1 | `EACCES: permission denied, unlink '.../dist/prisma.config.d.ts'`. `dist` is owned by `nobody:nogroup` (`755` directory, `644` file). |

Additional diagnostic: `npx jest --runInBand` exited 0 with **12/12 suites and 56/56 unit tests passing**. This does not make `npm run test` pass and does not provide Admin integration/e2e coverage.

## Recommended implementation sequence

1. **Fix the stabilization gate first:** repair `dist` ownership, add deterministic `test`/e2e scripts, and make the five required commands pass in CI.
2. **Remediate the unsafe public password reset:** implement proof-bound reset semantics, safe responses, session revocation, and tests before adding any Admin reset capability.
3. **Define the authorization architecture:** map `AdminRole` to explicit capabilities, decide whether assignments are enum-based or stored, add a policy/decorator/guard, and define the last-active-Super-Admin invariant.
4. **Implement Admin self-profile:** read/update only safe Account/Admin profile fields using authenticated Account ID; do not add `AdminProfile` unless concrete new fields justify it.
5. **Implement authenticated change-password:** verify current password, validate/hash new password, define current/all-session handling, and log the event.
6. **Implement audit infrastructure:** create an AuditService with typed actions and request context; write audit records in the same transaction as sensitive mutations where atomicity is required.
7. **Implement a transactional system-user service:** create Account plus Doctor/Admin/DiagnosticStaff profile atomically, enforce unique identifiers, validate provider links, and return no hashes/secrets.
8. **Implement lifecycle operations:** update safe user fields, suspend/reactivate with session revocation, and enforce self-modification and last-active-Super-Admin protections.
9. **Resolve reviewer representation:** make either role or capability authoritative and prevent contradictory records; add assignment/audit APIs.
10. **Add integration/e2e coverage:** Admin login/me/logout, fine-grained authorization, creation rollback, suspension/session invalidation, password flows, audit writes, ID-domain mistakes, and lockout safeguards.
11. **Complete Swagger and operational docs:** typed request/response/error schemas, capability requirements, identifier semantics, and secure initial-Admin provisioning procedure.

## Files expected to change

This is a forecast, not work performed by this audit.

### Existing files likely to change

- `package.json` — test/e2e scripts and possibly non-mutating lint script.
- `src/admin/admin.module.ts`
- `src/admin/admin.controller.ts`
- `src/admin/admin.service.ts`
- `src/admin/dto/create-admin.dto.ts` — replace stale client-supplied `passwordHash` design.
- `src/admin/dto/update-admin.dto.ts`
- `src/auth/auth.service.ts` — secure reset/change-password helpers and possibly Admin authorization context.
- `src/auth/auth.controller.ts` — secure reset contract only as a separately reviewed fix.
- `src/auth/types/auth-request-user.type.ts` — only if resolved Admin role/capabilities belong in request context.
- `src/auth/guards/roles.guard.ts` or a new dedicated Admin policy guard.
- `src/app.module.ts`
- `prisma/modules/auth.prisma` — if password-change-required/security state is approved.
- `prisma/modules/admin.prisma` — only for concrete missing Admin profile/provisioning fields.
- `prisma/modules/diagnostic.prisma` — only after reviewer capability authority is decided.
- `prisma/modules/audit.prisma` — typed/structural refinements if needed.
- `README.md` and Swagger decorators/DTOs.

### New files/modules likely to be added

- Admin profile, change-password, system-user create/update/status/reset DTOs.
- Fine-grained Admin permission constants/types, decorator, policy service, and guard.
- Audit module/service, typed audit actions, and request-context helper/interceptor.
- System-user provisioning/lifecycle service or focused submodule.
- Prisma migration(s) for approved schema changes.
- Admin controller/service unit tests and database-backed integration/e2e tests.

No separate `AdminProfile` model/file is expected at this stage.

## Exact files inspected

The repository inventory and cross-cutting searches covered all files under `src/`, `prisma/`, and `test/`. The following files were read in detail or directly used as evidence:

- `package.json`
- `tsconfig.json`
- `tsconfig.build.json`
- `src/main.ts`
- `src/app.module.ts`
- `src/admin/admin.module.ts`
- `src/admin/admin.controller.ts`
- `src/admin/admin.service.ts`
- `src/admin/dto/create-admin.dto.ts`
- `src/admin/dto/update-admin.dto.ts`
- `src/admin/entities/admin.entity.ts`
- `src/auth/auth.module.ts`
- `src/auth/auth.controller.ts`
- `src/auth/auth.service.ts`
- `src/auth/auth.service.spec.ts`
- `src/auth/jwt-token.service.ts`
- `src/auth/dto/login.dto.ts`
- `src/auth/dto/email-signup.dto.ts`
- `src/auth/dto/patient-password-reset.ts`
- `src/auth/dto/refresh-token.dto.ts`
- `src/auth/dto/send-otp.dto.ts`
- `src/auth/dto/verify-otp.dto.ts`
- `src/auth/decorators/current-user.decorator.ts`
- `src/auth/decorators/roles.decorator.ts`
- `src/auth/guards/jwt-auth.guard.ts`
- `src/auth/guards/jwt-auth.guard.spec.ts`
- `src/auth/guards/roles.guard.ts`
- `src/auth/guards/roles.guard.spec.ts`
- `src/auth/types/auth-request-user.type.ts`
- `src/auth/types/authenticated-request.type.ts`
- `src/auth/types/jwt-payload.type.ts`
- `src/auth/types/request-context.type.ts`
- `src/common/services/account-profile-resolver.service.ts`
- `src/common/services/account-profile-resolver.service.spec.ts`
- `src/common/prisma/transaction.util.ts`
- `src/common/prisma/transaction.util.spec.ts`
- `src/common/filters/global-exception.filter.ts`
- `src/config/env.validation.ts`
- `src/doctor/doctor.controller.ts`
- `src/doctor/doctor.service.ts`
- `src/doctors-schedule/doctors-schedule.controller.ts`
- `src/doctors-schedule/doctors-schedule.service.ts`
- `src/patient/patient.controller.ts`
- `src/patient/patient.service.ts`
- `src/dependent/dependent.controller.ts`
- `src/dependent/dependent.service.ts`
- `src/doctor-appointment/doctor-appointment.controller.ts`
- `src/doctor-appointment/doctor-appointment.service.ts`
- `src/doctor-appointment/repositories/appointment.repository.ts`
- `src/doctor-appointment/services/appointment-booking.service.ts`
- `src/doctor-appointment/services/appointment-query.service.ts`
- `src/doctor-appointment/services/patient-appointment-management.service.ts`
- `src/doctor-appointment/services/doctor-appointment-consultation.service.ts`
- `prisma/schema.prisma`
- `prisma.config.ts`
- `prisma/modules/auth.prisma`
- `prisma/modules/admin.prisma`
- `prisma/modules/doctor.prisma`
- `prisma/modules/diagnostic.prisma`
- `prisma/modules/audit.prisma`
- `prisma/modules/test.prisma`
- `prisma/modules/enums.prisma`
- All SQL files under `prisma/migrations/`, searched for historical Account/Admin/Session/status relationships.
- `test/app.e2e-spec.ts`
- `test/jest-e2e.json`
- All `*.spec.ts` files under `src/`, inventoried and searched for Admin/auth/permission/audit coverage.
- `README.md`
- `.env.example`
- `Dockerfile`
- `docker-compose.yml`

The existing user modification to `.gitignore` was observed and not changed.
