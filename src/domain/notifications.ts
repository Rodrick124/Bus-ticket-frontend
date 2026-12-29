// The backend's notifications and preferences, in the shape the pages use.
import type {
  NotificationChanges, NotificationPreference, ServerNotification, ServerNotificationType,
} from '../types/api.ts';
import type {
  EmailChoice, Notification, NotificationPreferences, NotificationTopic, NotificationType, Role,
} from '../types/domain.ts';

export const NOTIFICATION_PAGE_SIZE = 15;

const types: Record<ServerNotificationType, NotificationType> = {
  welcome: 'welcome',
  booking_confirmed: 'confirmed',
  payment_successful: 'paid',
  payment_failed: 'paymentFailed',
  ticket_issued: 'ticketReady',
  trip_reminder: 'reminder',
  trip_changed: 'changed',
  trip_cancelled: 'tripCancelled',
  refund_completed: 'refunded',
  operator_new_booking: 'newBooking',
  operator_booking_cancelled: 'paidCancelled',
  operator_refund_due: 'payoutDue',
  operator_status_changed: 'companyStatus',
  admin_application: 'application',
  admin_payment_account: 'accountReview',
  admin_settlement: 'settlement',
};

const idIn = (item: ServerNotification, name: string) => {
  const id = item.data?.[name];
  return typeof id === 'string' ? id : null;
};

export const toNotification = (item: ServerNotification): Notification => ({
  id: item.id,
  type: types[item.type],
  at: item.createdAt,
  read: item.read,
  reference: null,
  bookingId: idIn(item, 'bookingId'),
  refundId: idIn(item, 'refundId'),
  operatorId: idIn(item, 'operatorId'),
  // Only the backend's title says what was decided about the company.
  body: item.type === 'operator_status_changed' ? `${item.title}. ${item.body}` : item.body,
});

/** The page about a notification, or null when there is none. */
export function notificationPath(item: Notification, role?: Role): string | null {
  if (item.reference !== null) return `/bookings/${item.reference}`;
  switch (item.type) {
    case 'newBooking':
    case 'paidCancelled':
      return item.bookingId && `/operator/reservations/${item.bookingId}`;
    case 'payoutDue':
      return item.refundId && `/operator/refunds/${item.refundId}`;
    case 'companyStatus':
      // The owner is still a passenger until the company is approved.
      return role === 'operator' ? '/operator/company' : '/apply-operator';
    case 'application':
      return item.operatorId && `/admin/operators/${item.operatorId}`;
    case 'accountReview':
      return '/admin/payment-accounts?state=checking';
    case 'settlement':
      return '/admin/fees';
    default:
      return item.bookingId && `/bookings/${item.bookingId}`;
  }
}

/** Where someone reads their notifications. Ticket agents have no page of their own. */
export function inboxPath(role?: Role) {
  if (role === 'operator') return '/operator/notifications';
  return role === 'admin' || role === 'super_admin' ? '/admin/notifications' : '/passenger/notifications';
}

/** Companies and administrators choose for each type, and are never sent text messages. */
export const toEmailChoices = (list: NotificationPreference[]): EmailChoice[] =>
  list.map((item) => ({ type: types[item.type], email: item.channels.email }));

/** Only what changed. Null for nothing. */
export function emailChanges(list: NotificationPreference[], choices: EmailChoice[]) {
  const wanted = new Map(choices.map(({ type, email }) => [type, email]));
  const changes: NotificationChanges = {};
  for (const { type, channels: now } of list) {
    const email = wanted.get(types[type]);
    if (email !== undefined && email !== now.email) changes[type] = { email };
  }
  return Object.keys(changes).length ? changes : null;
}

/** The page offers three topics. Each covers some of the backend's types. */
const topics: Record<NotificationTopic, ServerNotificationType[]> = {
  bookings: [
    'booking_confirmed', 'payment_successful', 'payment_failed', 'ticket_issued', 'refund_completed',
  ],
  reminders: ['trip_reminder'],
  changes: ['trip_changed', 'trip_cancelled'],
};
const topicNames = Object.keys(topics) as NotificationTopic[];
const channels = ['email', 'sms'] as const;

/** A topic is on when any of its types is on. */
export function toPreferences(list: NotificationPreference[]) {
  const isOn = (topic: NotificationTopic, channel: 'email' | 'sms') => list.some((item) =>
    topics[topic].includes(item.type) && item.channels[channel]);
  return Object.fromEntries(topicNames.map((topic) => [topic, {
    email: isOn(topic, 'email'), sms: isOn(topic, 'sms'),
  }])) as NotificationPreferences;
}

/** Only what the user changed, so choices the page can't show stay as they are. Null for nothing. */
export function preferenceChanges(before: NotificationPreferences, after: NotificationPreferences) {
  const changes: NotificationChanges = {};
  for (const topic of topicNames) {
    for (const channel of channels) {
      if (before[topic][channel] === after[topic][channel]) continue;
      for (const type of topics[topic]) {
        changes[type] = { ...changes[type], [channel]: after[topic][channel] };
      }
    }
  }
  return Object.keys(changes).length ? changes : null;
}
