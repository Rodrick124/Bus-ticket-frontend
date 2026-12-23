// The backend's notifications and preferences, in the shape the pages use.
import type {
  NotificationChanges, NotificationPreference, ServerNotification, ServerNotificationType,
} from '../types/api.ts';
import type {
  Notification, NotificationPreferences, NotificationTopic, NotificationType,
} from '../types/domain.ts';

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
};

/**
 * INTEGRATION PLACEHOLDER: `reference` stays null until the booking page uses the backend. The
 * notification's `data.bookingId` is what will open the booking.
 */
export const toNotification = (item: ServerNotification): Notification => ({
  id: item.id,
  type: types[item.type],
  at: item.createdAt,
  read: item.read,
  reference: null,
  body: item.body,
});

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
