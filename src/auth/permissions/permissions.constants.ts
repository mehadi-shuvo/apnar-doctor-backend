export const Permissions = {
  SYSTEM_USER_CREATE: 'system_user.create',
  SYSTEM_USER_VIEW: 'system_user.view',
  SYSTEM_USER_UPDATE: 'system_user.update',
  SYSTEM_USER_SUSPEND: 'system_user.suspend',
  SYSTEM_USER_RESET_PASSWORD: 'system_user.reset_password',
  SYSTEM_USER_PERMISSION_MANAGE: 'system_user.permission.manage',
  DOCTOR_CREATE: 'doctor.create',
  DOCTOR_VIEW: 'doctor.view',
  DOCTOR_UPDATE: 'doctor.update',
  DOCTOR_STATUS_MANAGE: 'doctor.status.manage',
  DOCTOR_SCHEDULE_MANAGE: 'doctor.schedule.manage',
  APPOINTMENT_VIEW_ALL: 'appointment.view_all',
  APPOINTMENT_CONFIRM: 'appointment.confirm',
  APPOINTMENT_RESCHEDULE: 'appointment.reschedule',
  APPOINTMENT_CANCEL: 'appointment.cancel',
  PROVIDER_CREATE: 'provider.create',
  PROVIDER_VIEW: 'provider.view',
  PROVIDER_UPDATE: 'provider.update',
  PROVIDER_STAFF_MANAGE: 'provider.staff.manage',
  TEST_CREATE: 'test.create',
  TEST_VIEW: 'test.view',
  TEST_UPDATE: 'test.update',
  TEST_PRICE_MANAGE: 'test.price.manage',
  PAYMENT_VIEW: 'payment.view',
  PAYMENT_RECONCILE: 'payment.reconcile',
  REFUND_MANAGE: 'refund.manage',
  SUPPORT_MANAGE: 'support.manage',
  SETTINGS_MANAGE: 'settings.manage',
  AUDIT_LOG_VIEW: 'audit_log.view',
} as const;

export type PermissionKey = (typeof Permissions)[keyof typeof Permissions];

export const ALL_PERMISSIONS = Object.freeze(
  Object.values(Permissions),
) as readonly PermissionKey[];

const permissionSet = new Set<string>(ALL_PERMISSIONS);

export function isPermissionKey(value: string): value is PermissionKey {
  return permissionSet.has(value);
}
