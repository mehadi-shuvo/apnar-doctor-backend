# Canonical Identifier Contract

**Task:** AD-002 · **Status:** DONE · **Last updated:** 2026-11-18

## Canonical meanings

| Field | Canonical model key | Meaning |
|---|---|---|
| `accountId` | `Account.id` | Authentication, session, and role identity. Derived from the validated JWT; clients must not use it as a profile ID. |
| `patientId` | `Patient.id` | Primary patient profile and owner of dependents/orders/appointments. |
| `doctorId` | `Doctor.id` | Doctor domain profile, schedules, and appointments. Not `Account.id`. |
| `dependentId` | `Dependent.id` | A dependent linked to `Dependent.patientId`; never an account or login identity. |
| `appointmentId` | `Appointment.id` | Appointment domain record. |

Appointment semantics are fixed: `patientId` identifies the primary account-holder patient; optional `dependentId` identifies the care recipient when booked for a dependent. A dependent must belong to that `patientId`.

## Appointment referential integrity

Development migration `20261118070642_add_appointment_identity_foreign_keys` adds `Appointment.patientId → Patient.id` and `Appointment.dependentId → Dependent.id`, both with `ON DELETE RESTRICT`, plus `Appointment(dependentId)` indexing. `Order.dependentId` was changed from `SET NULL` to `RESTRICT` in the same reviewed migration so hard deletion cannot erase a historical appointment/order care-recipient identity. Application deletion remains soft deletion.

## Route and authorization convention

Patient callers derive their `patientId` from the authenticated JWT `accountId`; supplied route/body patient IDs cannot select another patient. Dependent detail reads use `Dependent.id` and query ownership in the service/database lookup. Admin callers retain existing administrative target-ID access.

## Auth response compatibility

No response field was removed or renamed. Login exposes flat role IDs (`patientId`, `doctorId`, `adminId`, `diagnosticStaffId`); refresh exposes tokens only; `GET /auth/me` exposes profile IDs nested under `patient.id`, `doctor.id`, `admin.id`, and `diagnosticStaff.id`. Each means the corresponding domain-model ID above. Dashboard now hydrates `/auth/me` before committing login/signup state, and Mobile accepts both its login `patientId` and restored nested `patient.id` representations.

## Acceptance evidence

- Backend focused verification: 6 suites/28 tests, TypeScript, Prisma validation, and six development-database integrity checks all passed.
- QA operator manual validation: Dashboard 8/8 PASS; Mobile 8/8 PASS.
- Dashboard automated auth/session coverage and full cross-repository E2E regression remain broader technical debt; neither changes the accepted API contract.
