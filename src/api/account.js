// The demo's version of what the passenger dashboard needs.
// - Account details, photo, password, phone check, notifications and their preferences: with a
//   backend, live.ts replaces these.
// - INTEGRATION PLACEHOLDER: backend module 9 (listPayments, getPaymentRecord). When it is
//   connected, add the same functions to src/api/live.ts and delete them here.
import { currentTrips, holdsSeats, isTicket } from '../domain/booking.ts';
import { NOTIFICATION_PAGE_SIZE } from '../domain/notifications.ts';
import { addHours } from '../domain/time.ts';
import { passwordError } from '../domain/validation.ts';
import { ApiError } from './error.ts';
import {
  failOnFields, load, publicBooking, publicUser, randomId, requireUser, respond, save,
} from './store.js';

// ---- Payments and refunds ----

const onlineReceipt = (id) => `ONLINE-${id.slice(0, 8).toUpperCase()}`;

/** Online payments, and those agency staff recorded at the counter, newest first. */
function paymentsOf(db, user) {
  const bookings = db.bookings.filter((item) => item.userId === user.id);
  const byReference = new Map(bookings.map((item) => [item.reference, item]));

  const online = (db.payments ?? [])
    .filter((item) => item.userId === user.id && byReference.has(item.reference))
    .map((item) => {
      const booking = publicBooking(byReference.get(item.reference));
      const paid = item.status === 'successful';
      return {
        id: item.id,
        reference: item.reference,
        transaction: onlineReceipt(item.id),
        method: item.method,
        amount: item.amount,
        status: item.status,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        paidAt: paid ? item.updatedAt : null,
        refund: paid ? booking.refund : null,
        booking,
      };
    });

  const atAgency = bookings
    // A payment staff recorded by mistake and reversed is not the passenger's payment.
    .filter((item) => !item.paymentMethod
      && (item.payment ? !item.payment.reversed || item.refundDue || item.refundedAt : item.paidAt))
    .map((item) => {
      const paidAt = item.payment?.receivedAt ?? item.paidAt;
      return {
        id: `agency-${item.reference}`,
        reference: item.reference,
        transaction: item.payment?.receipt ?? null,
        method: 'agency',
        amount: item.payment?.amount ?? item.total,
        status: 'successful',
        createdAt: paidAt,
        updatedAt: paidAt,
        paidAt,
        refund: publicBooking(item).refund,
        booking: publicBooking(item),
      };
    });

  return [...online, ...atAgency].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listPayments() {
  const db = load();
  return respond(paymentsOf(db, requireUser(db)));
}

/** One payment, for its receipt. */
export async function getPaymentRecord(id) {
  const db = load();
  const payment = paymentsOf(db, requireUser(db)).find((item) => item.id === id);
  if (!payment) throw new ApiError('NOT_FOUND', 'There is no payment like this.');
  return respond(payment);
}

// ---- Notifications ----

const REMINDER_HOURS = 24;

/**
 * The demo works notifications out from the bookings instead of saving them, so they always match.
 * Only which ones were read is saved.
 */
function notificationsOf(db, user, now = new Date().toISOString()) {
  const found = [];
  const read = new Set(db.readNotifications?.[user.id] ?? []);
  function add(type, booking, at, amount = booking.total) {
    if (!at || at > now) return;
    const id = `${type}:${booking.reference}:${at}`;
    found.push({
      id,
      type,
      at,
      read: read.has(id),
      reference: booking.reference,
      from: booking.trip.from.name,
      to: booking.trip.to.name,
      operator: booking.trip.agency.name,
      departure: booking.trip.departure,
      amount,
    });
  }

  for (const booking of db.bookings.filter((item) => item.userId === user.id)) {
    const history = booking.history ?? [];
    const last = (action) => history.findLast((item) => item.action === action)?.at;
    add('booked', booking, booking.createdAt);
    add('paid', booking, booking.paidAt);
    for (const { action, at } of history) {
      if (action === 'tripChanged' || action === 'moved') add('changed', booking, at);
    }
    if (booking.tripCancelled) add('tripCancelled', booking, last('tripCancelled'));
    if (booking.status === 'cancelled') {
      add(
        'cancelled',
        booking,
        booking.cancelledAt ?? last('cancelled') ?? last('reversed') ?? booking.createdAt,
      );
    }
    if (booking.status === 'expired') add('expired', booking, booking.paymentDeadline);
    if (booking.refundDue) {
      add('refundDue', booking, booking.cancelledAt ?? last('lateRefund') ?? last('reversed'));
    }
    add('refunded', booking, booking.refundedAt);
    if (isTicket(booking) && holdsSeats(booking.status)) {
      const reminder = addHours(booking.trip.departure, -REMINDER_HOURS);
      add('reminder', booking, reminder > booking.paidAt ? reminder : booking.paidAt);
    }
  }
  for (const payment of db.payments ?? []) {
    if (payment.userId !== user.id || payment.status !== 'failed') continue;
    const booking = db.bookings.find((item) => item.reference === payment.reference);
    if (booking) add('paymentFailed', booking, payment.updatedAt, payment.amount);
  }
  return found.sort((a, b) => b.at.localeCompare(a.at));
}

function notificationPage(db, user, { page = 1, onlyUnread = false } = {}) {
  const all = notificationsOf(db, user);
  const unread = all.filter((item) => !item.read);
  const shown = onlyUnread ? unread : all;
  return {
    items: shown.slice((page - 1) * NOTIFICATION_PAGE_SIZE, page * NOTIFICATION_PAGE_SIZE),
    total: shown.length,
    page,
    pageCount: Math.max(1, Math.ceil(shown.length / NOTIFICATION_PAGE_SIZE)),
    unread: unread.length,
  };
}

/** One page, newest first, with how many are unread on all of them. */
export async function listNotifications(query) {
  const db = load();
  return respond(notificationPage(db, requireUser(db), query));
}

/** Mark some notifications as read, or all of them. Returns the first page. */
export async function markNotificationsRead(ids = null) {
  const db = load();
  const user = requireUser(db);
  const all = notificationsOf(db, user).map((item) => item.id);
  const already = db.readNotifications?.[user.id] ?? [];
  const wanted = new Set([...already, ...(ids ?? all)]);
  // Forget the ones that no longer exist.
  db.readNotifications = {
    ...db.readNotifications, [user.id]: all.filter((id) => wanted.has(id)),
  };
  save(db);
  return respond(notificationPage(db, user));
}

const defaultPreferences = {
  bookings: { email: true, sms: false },
  reminders: { email: true, sms: false },
  changes: { email: true, sms: true },
};

export async function getNotificationPreferences() {
  const user = requireUser(load());
  return respond({ ...defaultPreferences, ...user.notificationPreferences });
}

export async function saveNotificationPreferences(preferences) {
  const db = load();
  const user = requireUser(db);
  user.notificationPreferences = Object.fromEntries(Object.keys(defaultPreferences)
    .map((topic) => [topic, {
      email: Boolean(preferences[topic]?.email), sms: Boolean(preferences[topic]?.sms),
    }]));
  save(db);
  return respond(user.notificationPreferences);
}

// ---- Account ----

const readAsDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

export async function uploadAvatar(blob) {
  const avatar = await readAsDataUrl(blob);
  const db = load();
  const user = requireUser(db);
  user.avatar = avatar;
  save(db);
  return respond(publicUser(user));
}

export async function deleteAvatar() {
  const db = load();
  const user = requireUser(db);
  user.avatar = null;
  save(db);
  return respond(publicUser(user));
}

/** The demo never saves passwords, so any well-formed current password is accepted. */
export async function changePassword({ currentPassword, newPassword }) {
  const user = requireUser(load());
  failOnFields({
    currentPassword: passwordError(currentPassword) ? 'currentPassword' : '',
    newPassword: passwordError(newPassword),
  });
  return respond(publicUser(user));
}

/** Removes the account and its details from this browser. Bookings stay for the demo's agencies. */
export async function deleteAccount(currentPassword) {
  const db = load();
  const user = requireUser(db);
  if (user.role !== 'passenger') throw new ApiError('FORBIDDEN', 'Only passengers can do this.');
  failOnFields({ currentPassword: passwordError(currentPassword) ? 'currentPassword' : '' });
  const bookings = db.bookings.filter((item) => item.userId === user.id);
  if (currentTrips(bookings).length > 0) {
    throw new ApiError('ACCOUNT_HAS_BOOKING', 'You still have a booking for a coming trip.');
  }
  if ((db.payments ?? []).some((item) => item.userId === user.id && item.status === 'pending')) {
    throw new ApiError('ACCOUNT_HAS_PAYMENT', 'A payment is still in progress.');
  }
  if (bookings.some((item) => item.refundDue)) {
    throw new ApiError('ACCOUNT_HAS_REFUND', 'You are still owed a refund.');
  }
  if ((db.applications ?? []).some((item) => item.userId === user.id && item.status === 'pending')) {
    throw new ApiError('ACCOUNT_HAS_APPLICATION', 'Your application is being reviewed.');
  }
  for (const booking of bookings) {
    booking.contact = { name: '-', phone: '', email: '' };
    booking.passengers = booking.passengers?.map((item) => ({ ...item, name: '-' }));
  }
  db.users = db.users.filter((item) => item.id !== user.id);
  db.tokens = db.tokens.filter((item) => item.userId !== user.id);
  db.sessionUserId = null;
  save(db);
  return respond(null);
}

/** Nothing is texted, so the demo returns the code for the page to show. */
export async function sendPhoneCode() {
  const db = load();
  const user = requireUser(db);
  const previewCode = String(parseInt(randomId().slice(0, 8), 16) % 1_000_000).padStart(6, '0');
  user.phoneCode = previewCode;
  save(db);
  return respond({ previewCode });
}

export async function verifyPhone(code) {
  const db = load();
  const user = requireUser(db);
  failOnFields({ code: user.phoneCode && code === user.phoneCode ? '' : 'code' });
  user.phoneCode = null;
  user.phoneVerified = true;
  save(db);
  return respond(publicUser(user));
}

/** The demo has only this device. */
export async function logoutAll() {
  const db = load();
  db.sessionUserId = null;
  save(db);
  return respond(null);
}
