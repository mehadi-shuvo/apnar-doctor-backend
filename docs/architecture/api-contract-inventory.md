# Backend API Contract Inventory

**Task:** AD-004.1 · **Status:** DONE · **Last reviewed:** 2026-12-16  
**Scope:** 53 registered HTTP controller operations in `src/app.module.ts` only. This is an implementation inventory, not a list of planned TRD APIs.

## Shared contracts

- **Base path:** `http(s)://<host>:<port>/api/v1`; `main.ts` sets the `api` global prefix and URI versioning. Swagger UI is served at `/api/docs` (not versioned).
- **Authentication:** protected routes require `Authorization: Bearer <accessToken>` unless noted. Login and refresh also set `accessToken` and `refreshToken` as HTTP-only cookies. Refresh accepts an optional body `refreshToken` or the refresh-token cookie.
- **Success envelope:** `{ statusCode, message, data, time, isSuccess: true }`. `time` is an ISO-8601 timestamp. `data` is endpoint-specific or `null`.
- **Error envelope:** `{ statusCode, message, data: null, time, isSuccess: false }`. `message` can be a string or the validation error string array produced by Nest's validation pipe. Unknown errors become `500` / `Internal server error`.
- **Validation:** global `ValidationPipe` transforms input, whitelists DTO fields, and rejects unknown fields (`400`). All unprotected and protected requests remain subject to the global throttler unless a route is explicitly skipped.
- **Pagination:** only `GET /doctor-appointments/patient/:patientId` declares `page` (default `1`) and `limit` (default `20`, maximum `100`). Doctor catalogue declares `page` default `1` and `limit` default `20`, maximum `50`.
- **Dates/times:** date-only fields use `YYYY-MM-DD`; schedule time fields are documented/validated as strings, with appointment slot times validated as `HH:mm`. Response timestamps are ISO-8601 strings.
- **Uploads:** patient and dependent mutation routes, plus doctor profile update, accept `multipart/form-data` with optional field `image`; in-memory upload limit is 5 MiB and the shared image filter applies. Other DTO fields are submitted as multipart fields. Doctor profile uses `photoUrl` in its DTO despite the uploaded file field being named `image`.
- **Identifiers:** use the canonical meanings in [identifier-contract.md](identifier-contract.md): `accountId` = `Account.id`, `patientId` = `Patient.id`, `doctorId` = `Doctor.id`, `dependentId` = `Dependent.id`, and `appointmentId` = `Appointment.id`. An authenticated PATIENT's supplied patient route/body ID is resolved from JWT identity; a DOCTOR's own doctor route ID is likewise resolved from JWT identity where the controller supports doctor ownership.

### Authentication response compatibility

`POST /auth/login` returns tokens plus a flat account/profile representation; `POST /auth/refresh` returns tokens only; `GET /auth/me` returns the canonical account with nested domain profiles. See [identifier-contract.md](identifier-contract.md#auth-response-compatibility). Clients must not expect a profile object in refresh responses.

### DTO notation

Fields listed in **bold** are required by the DTO. `opt.` means optional. Field validation follows the named source DTO; enum values are Prisma/application enum values and are not reproduced here. All routes use the success/error envelopes above unless explicitly noted.

## Endpoint inventory

### Health (2)

| Operation | Route | Auth / access | Input and identifiers | Success / errors |
| --- | --- | --- | --- | --- |
| Health check | `GET /api/v1/health` | Public; throttle skipped | None | `200`, `data: { status: 'ok', uptime, environment, timestamp }`; no dependency/readiness check |
| Readiness check | `GET /api/v1/health/ready` | Public; throttle skipped | None | `200`, `data: { status: 'ok' }` when a bounded non-destructive Prisma query succeeds; `503` with the standard error envelope on database failure/timeout |

### Auth (12)

| Operation | Route | Auth / access | Request DTO | Success / relevant errors |
| --- | --- | --- | --- | --- |
| Sign up | `POST /api/v1/auth/signup` | Public | `SignupDto`: **password**, **role**, opt. `mobileNumber`, `email` | `201`; `400` validation/business failure |
| Password login | `POST /api/v1/auth/login` | Public | `LoginDto`: **identifier**, **password**, **platform**, opt. `deviceId` | `200`, data includes login result/tokens; sets cookies; `401` |
| Refresh session | `POST /api/v1/auth/refresh` | Public with valid refresh token | `RefreshTokenDto`: opt. `refreshToken` (or cookie) | `200`, token-only result; sets cookies; `401` |
| Logout current session | `POST /api/v1/auth/logout` | JWT, any authenticated account | None | `200`; `401` |
| Logout all sessions | `POST /api/v1/auth/logout-all` | JWT, any authenticated account | None | `200`; `401` |
| Current account | `GET /api/v1/auth/me` | JWT, any authenticated account | None | `200`, nested profiles; `401` |
| Send OTP | `POST /api/v1/auth/send-otp` | Public; route throttle | `SendOtpDto`: **target**, **purpose**, opt. `accountId` | `201`; `429`, validation/business errors |
| Verify OTP | `POST /api/v1/auth/verify-otp` | Public; route throttle | `VerifyOtpDto`: **target**, **code**, **purpose**, opt. `accountId` | `200`; returns masked target plus a 5-minute opaque `verificationGrant` for a successfully consumed HMAC-backed challenge. Grant is purpose/identity-bound and single-use; `400`, `429` |
| Patient password reset | `PATCH /api/v1/auth/patient/reset-password` | Public; route throttle | Existing DTO is accepted for compatibility but is not trusted or processed | **Temporarily disabled:** controlled `503`; no account lookup or password mutation until secure OTP consumption/session revocation is implemented |
| Social login | `POST /api/v1/auth/social-login` | Public | `SocialLoginDto`: **provider**, **idToken** | `200`; `401` |
| Google/Facebook sign-up | `POST /api/v1/auth/google-signup`, `POST /api/v1/auth/facebook-signup` | Public | `SocialSignupDto`: **idToken** | `201`; `400` |

### Patient and dependents (9)

| Operation | Route | Auth / role / ownership | Request, parameters, canonical IDs | Success / relevant errors |
| --- | --- | --- | --- | --- |
| Read patient profile | `GET /api/v1/patient/profile/:id` | PATIENT or ADMIN. PATIENT route ID is replaced by JWT-derived `Patient.id`; ADMIN targets supplied `Patient.id`. | Path `id` = `patientId` | `200`; `401`, `403`, `404` |
| Update patient profile | `PATCH /api/v1/patient/profile-update/:id` | PATIENT or ADMIN; same ownership rule | Path `id` = `patientId`; multipart `UpdatePatientDto`, all optional: names, DOB, gender, blood group, image/address/city/area fields; opt. `image` file | `200`; `401`, `403`, validation/upload errors |
| Soft-delete patient | `DELETE /api/v1/patient/:id` | ADMIN only | Path `id` = `patientId` | `200`; `401`, `403`, `404` |
| Create dependent | `POST /api/v1/dependent` | PATIENT or ADMIN. PATIENT `patientId` is replaced from JWT; ADMIN may target supplied `Patient.id`. | multipart `CreateDependentDto`: **patientId**, **fullNameEn**, **gender**, **relationEn**; opt. Bengali name/relation, DOB, blood group, photo URL; opt. `image` file | `201`; `401`, `403`, `400` |
| List all dependents | `GET /api/v1/dependent` | ADMIN only | None | `200`, standard envelope containing the existing service payload; `401`, `403` |
| List a patient's dependents | `GET /api/v1/dependent/patient/:patientId` | PATIENT or ADMIN; PATIENT ID is JWT-derived | Path `patientId` = `Patient.id` | `200`; `401`, `403`, `404` |
| Read dependent | `GET /api/v1/dependent/:id` | PATIENT or ADMIN. PATIENT ownership is enforced by service/database lookup from JWT-derived owner `Patient.id`; ADMIN targets supplied dependent. | Path `id` = `dependentId` | `200`; `401`, `403`, `404`/unauthorized-not-found behavior |
| Update dependent | `PATCH /api/v1/dependent/:id` | PATIENT or ADMIN. PATIENT owner is JWT-derived; ADMIN may update supplied fields. | Path `id` = `dependentId`; multipart `UpdateDependentDto` (all `CreateDependentDto` fields optional); opt. `image` file | `200`; `401`, `403`, validation/ownership errors |
| Delete dependent | `DELETE /api/v1/dependent/:id` | PATIENT or ADMIN; PATIENT ownership is enforced in service lookup | Path `id` = `dependentId` | `200`; `401`, `403`, `404`/ownership errors |

### Doctor catalogue and profile (6)

| Operation | Route | Auth / role / ownership | Request, parameters, canonical IDs | Success / relevant errors |
| --- | --- | --- | --- | --- |
| Browse active doctors | `GET /api/v1/doctor` | PATIENT, DOCTOR, ADMIN | Query `DoctorCatalogQueryDto`: opt. `search`, `specialization`, `language`, `page`, `limit` | `200`; `400`, `401`, `403` |
| Update doctor profile | `PATCH /api/v1/doctor/profile-update/:id` | DOCTOR or ADMIN. DOCTOR must use their JWT-derived `Doctor.id`; ADMIN targets supplied ID. | Path `id` = `doctorId`; multipart `CompleteDoctorProfileDto`, all optional: names, registration, bios, experience, fee, photo URL, languages; opt. `image` file | `202`; `401`, `403`, validation/upload errors |
| Read doctor profile | `GET /api/v1/doctor/profile/:id` | PATIENT, DOCTOR, ADMIN. PATIENT receives public profile; DOCTOR can access only own profile; ADMIN targets any `Doctor.id`. | Path `id` = `doctorId` | `200`; `401`, `403`, `404` |
| Soft-delete doctor profile | `DELETE /api/v1/doctor/profile-delete/:id` | ADMIN only | Path `id` = `doctorId` | `200`; `401`, `403`, `404` |
| Update professional data | `PATCH /api/v1/doctor/professional-info-update/:id` | DOCTOR or ADMIN; DOCTOR restricted to own `Doctor.id` | Path `id` = `doctorId`; `UpdateDoctorProfessionalInfoDto`: opt. specializations and qualifications arrays | `202`; `401`, `403`, validation errors |
| Delete professional data | `DELETE /api/v1/doctor/professional-info-delete/:id` | DOCTOR or ADMIN; DOCTOR restricted to own `Doctor.id` | Path `id` = `doctorId`; `DeleteDoctorProfessionalInfoDto`: opt. `specializationIds`, `qualificationIds` | `200`; `401`, `403`, validation errors |

### Doctor schedules (7)

All schedule routes require JWT plus roles. Write routes are ADMIN only and overwrite any client `adminAccountId` with JWT `Account.id`; clients should omit it.

| Operation | Route | Auth / role / ownership | Request, parameters, canonical IDs | Success / relevant errors |
| --- | --- | --- | --- | --- |
| Create weekly schedule | `POST /api/v1/doctors-schedule` | ADMIN | `CreateDoctorScheduleDto`: **doctorId**, **dayOfWeek**, **startTime**, **endTime**; opt. room, durations/capacity/buffer, location, active/effective dates | `201`; `401`, `403`, validation/conflict errors |
| Read doctor schedules/overrides | `GET /api/v1/doctors-schedule/doctor/:doctorId` | PATIENT, DOCTOR, ADMIN. DOCTOR route ID resolves to own `Doctor.id`; PATIENT receives public data. | Path `doctorId` = `Doctor.id` | `200`; `401`, `403`, `404` |
| Update weekly schedule | `PATCH /api/v1/doctors-schedule/:scheduleId` | ADMIN | Path `scheduleId`; `UpdateDoctorScheduleDto`, all fields optional | `202`; `401`, `403`, validation/conflict/not-found errors |
| Delete weekly schedule | `DELETE /api/v1/doctors-schedule/:scheduleId` | ADMIN | Path `scheduleId`; optional `DeleteDoctorScheduleDto.adminAccountId` ignored/replaced | `200`; `401`, `403`, conflict/not-found errors |
| Create date override | `POST /api/v1/doctors-schedule/:doctorId/schedule-overrides` | ADMIN | Path `doctorId` = `Doctor.id`; `CreateDoctorScheduleOverrideDto`: **overrideDate**; opt. unavailable/custom times/reason | `201`; `401`, `403`, validation/conflict errors |
| Update date override | `PATCH /api/v1/doctors-schedule/schedule-overrides/:overrideId` | ADMIN | Path `overrideId`; `UpdateDoctorScheduleOverrideDto`, all fields optional | `202`; `401`, `403`, validation/conflict/not-found errors |
| Delete date override | `DELETE /api/v1/doctors-schedule/schedule-overrides/:overrideId` | ADMIN | Path `overrideId`; optional `DeleteDoctorScheduleOverrideDto.adminAccountId` ignored/replaced | `200`; `401`, `403`, conflict/not-found errors |

### Doctor appointments (11)

| Operation | Route | Auth / role / ownership | Request, parameters, canonical IDs | Success / relevant errors |
| --- | --- | --- | --- | --- |
| Available slots | `GET /api/v1/doctor-appointments/available-slots/:doctorId` | PATIENT, DOCTOR, ADMIN | Path `doctorId` = `Doctor.id`; query **date** | `200`; `400`, `401`, `403`, `404` |
| Book | `POST /api/v1/doctor-appointments/book` | PATIENT only; supplied `patientId` is JWT-derived. Dependent ownership is validated in service. | `BookDoctorAppointmentDto`: **patientId**, **doctorId**, **scheduledDate**, **slotStartTime**; opt. `dependentId`, `chiefComplaint` | `201`; `401`, `403`, validation/conflict errors |
| List patient appointments | `GET /api/v1/doctor-appointments/patient/:patientId` | PATIENT or ADMIN; PATIENT ID is JWT-derived | Path `patientId` = `Patient.id`; opt. query `dependentId`, `status`, date range, pagination | `200`; `401`, `403`, validation errors |
| Doctor's appointments today | `GET /api/v1/doctor-appointments/doctor/:doctorId/today` | DOCTOR or ADMIN; DOCTOR ID is JWT-derived | Path `doctorId` = `Doctor.id` | `200`; `401`, `403`, `404` |
| Doctor appointment detail | `GET /api/v1/doctor-appointments/doctor/:doctorId/appointments/:appointmentId` | DOCTOR or ADMIN; DOCTOR ID is JWT-derived | `doctorId`, `appointmentId` | `200`; `401`, `403`, `404` |
| Cancel | `PATCH /api/v1/doctor-appointments/:appointmentId/cancel` | PATIENT or ADMIN; PATIENT is JWT-derived | Path `appointmentId`; `CancelDoctorAppointmentDto`: **patientId**, **reason** | `200`; `401`, `403`, validation/ownership/conflict errors |
| Reschedule | `PATCH /api/v1/doctor-appointments/:appointmentId/reschedule` | PATIENT or ADMIN; PATIENT is JWT-derived | Path `appointmentId`; `RescheduleDoctorAppointmentDto`: **patientId**, **scheduledDate**, **slotStartTime**; opt. `reason` | `200`; `401`, `403`, validation/ownership/conflict errors |
| Mark in progress | `PATCH /api/v1/doctor-appointments/doctor/:doctorId/appointments/:appointmentId/in-progress` | DOCTOR or ADMIN; DOCTOR ID is JWT-derived | `doctorId`, `appointmentId` | `200`; `401`, `403`, `404`/state errors |
| Mark completed | `PATCH /api/v1/doctor-appointments/doctor/:doctorId/appointments/:appointmentId/completed` | DOCTOR or ADMIN; DOCTOR ID is JWT-derived | `doctorId`, `appointmentId` | `200`; `401`, `403`, `404`/state errors |
| Update clinical notes | `PATCH /api/v1/doctor-appointments/doctor/:doctorId/appointments/:appointmentId/clinical-notes` | DOCTOR or ADMIN; DOCTOR ID is JWT-derived | `doctorId`, `appointmentId`; `UpdateDoctorAppointmentClinicalNotesDto`: **clinicalNotes** | `200`; `401`, `403`, `404`/state errors |
| Update follow-up | `PATCH /api/v1/doctor-appointments/doctor/:doctorId/appointments/:appointmentId/follow-up` | DOCTOR or ADMIN; DOCTOR ID is JWT-derived | `doctorId`, `appointmentId`; `UpdateDoctorAppointmentFollowUpDto`: **followUpRequired**, opt. `followUpNotes` | `200`; `401`, `403`, `404`/state errors |

### Admin accounts and profile (6)

All routes require active ADMIN role plus JWT. Account-management routes additionally require the named permission.

| Operation | Route | Permission / identifiers | Request DTO | Success / relevant errors |
| --- | --- | --- | --- | --- |
| Create Admin | `POST /api/v1/admin/accounts` | `system_user.create`; actor is JWT `Account.id` | `CreateAdminDto`: **email**, **fullNameEn**, **password**; opt. mobile/name Bengali | `201`; `401`, `403`, validation/conflict errors |
| Assign Admin permissions | `POST /api/v1/admin/accounts/:accountId/permissions` | `system_user.permission.manage`; path `accountId` = target `Account.id` | `ManagePermissionsDto`: **permissions** array | `200`; `401`, `403`, validation/not-found errors |
| Revoke Admin permissions | `DELETE /api/v1/admin/accounts/:accountId/permissions` | `system_user.permission.manage`; path `accountId` = target `Account.id` | `ManagePermissionsDto`: **permissions** array | `200`; `401`, `403`, validation/not-found errors |
| Read own Admin profile | `GET /api/v1/admin/profile` | JWT account only; no target ID | None | `200`; `401`, `403`, `404` |
| Update own Admin profile | `PATCH /api/v1/admin/profile` | JWT account only; no target ID | `UpdateAdminProfileDto`, all optional: names, email, mobile, preferred language | `200`; `401`, `403`, `400`, `404`, `409` |
| Change own Admin password | `PATCH /api/v1/admin/change-password` | JWT account/session only; no target ID | `ChangeAdminPasswordDto`: **currentPassword**, **newPassword** | `200`; `401`, `403`, `400`, `404`, `409` |

## Remaining contract limitation

**Swagger has no explicit response schemas/envelopes for these controllers.** It documents tags, operations and selected status descriptions, but not a generated, typed success/error body contract. Swagger is therefore insufficient as a client schema source. AD-004.3 normalized the previously documented status/envelope drifts and the raw Admin dependent-list response; focused HTTP contract tests verify the corrected `200` status and envelope consistency.

## Verification basis and limits

- Cross-checked `AppModule` imports, every registered controller, their route/guard decorators, DTO decorators, `main.ts`, `successResponse`, global exception filter, and the identifier contract.
- AD-004.4 fetched local `GET /api/docs-json`: OpenAPI 3.0 reported 45 paths/52 operations, all under `/api/v1`; protected operations declare Bearer security and the expected ten Auth/Health routes are public. Corrected endpoint response statuses match this inventory. Direct local `GET /api/v1/health` returned HTTP 200 with the standard envelope.
- AD-005.2 adds `GET /api/v1/health/ready`, raising the source inventory to 53 operations. Source decorators document `200`/`503`, and the focused controller test verifies those runtime behaviors with mocked Prisma. The running local process was not restarted, so generated OpenAPI re-verification is pending the next controlled development restart.
- Runtime middleware/proxy behavior, complete service-level business error sets, and broad client response projections were not independently exercised.
- Planned but unregistered capabilities (diagnostics, payments, QR, prescriptions/results/EHR, membership, notifications, support, jobs/reporting) are deliberately absent from this inventory.
