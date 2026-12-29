// What the backend writes in its audit log, by area: `booking.cancel` is `cancel` of `booking`.
// The texts are under `auditAction`. A code that is not here is shown as it is.
export const AUDIT_ACTIONS: Record<string, readonly string[]> = {
  auth: ['login', 'login_failed', 'account_locked', 'password_changed', 'password_reset'],
  user: ['create', 'profile_updated', 'role_changed', 'status_changed', 'deleted_own_account'],
  operator: [
    'create', 'apply', 'resubmit', 'approve', 'reject', 'suspend', 'reactivate', 'update',
    'document_uploaded', 'document_removed', 'staff_added', 'staff_removed',
  ],
  agent: ['create', 'update'],
  station: ['create', 'update', 'archive'],
  bus: [
    'create', 'update', 'seat_layout_updated', 'image_added', 'image_removed', 'status_changed',
    'archive',
  ],
  route: ['create', 'update', 'stops_updated', 'status_changed', 'archive'],
  schedule: ['create', 'update', 'status_changed', 'trips_generated', 'archive'],
  trip: ['create', 'update', 'bus_reassigned', 'status_changed'],
  seat_lock: ['create', 'extend', 'release', 'release_by_staff'],
  booking: ['create', 'confirm', 'update', 'cancel'],
  ticket: ['issue', 'reissue', 'send', 'verify'],
  payment: ['initiate', 'reconcile', 'reference_mismatch', 'refund_due'],
  refund: ['create', 'complete', 'retry'],
  payment_account: ['create', 'update', 'verified', 'rejected', 'activate', 'suspend'],
  commission: ['adjust'],
  commission_rate: ['set', 'remove'],
  commission_settlement: ['submit', 'confirm', 'reject'],
  notification: ['preferences_update', 'delivery_failed'],
  settings: ['bookings_changed', 'security_changed'],
};
