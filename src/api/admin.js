// TranspoHub's side of the mock API. Every function checks that an admin is signed in, and every
// change is logged with their name. A real server must enforce the same rules.
import { config } from '../config.ts';
import {
  PERMISSIONS, can, isAdminRole, isStaffRole,
} from '../constants/permissions.ts';
import { feeLedger } from '../domain/analytics.ts';
import { hasDeparted } from '../domain/booking.ts';
import { localDate } from '../domain/time.ts';
import {
  emailError, nameError, normalizeEmail, phoneError,
} from '../domain/validation.ts';
import { ADMIN_PAGE_SIZE, ASSIGNABLE_ROLES, SETTING_LIMITS } from '../types/admin.ts';
import { checkPayment, record, seedAgency } from './agency.js';
import { profileFor, stationsOf } from './company.js';
import { agencies, agenciesIn, findTrip } from './catalog.js';
import { ApiError } from './error.ts';
import { issueToken } from './mock.js';
import {
  failOnFields, load, logAdmin, randomId, requireTrip, requireUser, respond, save,
  snapshot, uniqueReference,
} from './store.js';

function open() {
  const db = load();
  const admin = requireUser(db);
  if (!isAdminRole(admin.role)) throw new ApiError('FORBIDDEN', 'Only admins can do this.');
  db.agencies ??= structuredClone(agenciesIn(db));
  db.adminLog ??= [];
  return { db, admin };
}

const log = ({ db, admin }, action, target) => logAdmin(db, admin, action, target);

function find(list, id) {
  const item = list.find((entry) => entry.id === id);
  if (!item) throw new ApiError('NOT_FOUND', 'There is no record like this.');
  return item;
}

const statusOf = (user) => user.status ?? (user.blocked ? 'suspended' : 'active');

/** A log entry as the audit log shows it. */
const auditEntry = (entry) => ({
  id: entry.id,
  at: entry.at,
  actorName: entry.by,
  actorRole: entry.role ?? null,
  action: entry.action,
  target: entry.target ?? '',
  details: '',
});

export async function getAdminOverview() {
  const { db } = open();
  const count = (test) => db.users.filter((user) => test(user.role)).length;
  return respond({
    stats: {
      applications: (db.applications ?? []).filter((item) => item.status === 'pending').length,
      agencies: db.agencies.length,
      suspended: db.agencies.filter((item) => item.suspended).length,
      travelers: count((role) => role === 'passenger'),
      staff: count(isStaffRole),
    },
    log: db.adminLog.slice(0, 10).map(auditEntry),
  });
}

// ---- Operators: applications to review, and the companies that sell tickets ----
// Passengers apply (mock.js), add documents (company.js), and an admin decides here, as in the
// backend. Admins can also add an operator themselves: see addAgency below.

const APPLICATION = 'application-';
const applicationId = (application) => `${APPLICATION}${application.userId}`;
/** The backend asks for a reason of at least five characters. */
const reasonError = (reason) => ((reason ?? '').trim().length >= 5 ? '' : 'reason');

function operatorOf(db, id) {
  if (id.startsWith(APPLICATION)) {
    const application = (db.applications ?? [])
      .find((item) => applicationId(item) === id && item.status !== 'approved');
    if (application) {
      application.documents ??= [];
      return { application, profile: application, status: application.status };
    }
  } else {
    const agency = db.agencies.find((item) => item.id === id);
    if (agency) {
      return {
        agency, profile: profileFor(db, agency), status: agency.suspended ? 'suspended' : 'approved',
      };
    }
  }
  throw new ApiError('NOT_FOUND', 'There is no operator like this.');
}

function summary(db, id) {
  const { agency, profile, status } = operatorOf(db, id);
  return {
    id,
    name: agency?.name ?? profile.name,
    status,
    city: profile.city ?? '',
    email: profile.email ?? '',
    phone: profile.phone ?? '',
    submittedAt: profile.submittedAt ?? null,
    documents: profile.documents.length,
  };
}

/** Applications first, oldest first, so none waits too long. Then operators by name. */
/** One page of a list, in the shape the backend's lists have. */
function pageOf(all, page) {
  const pageCount = Math.max(1, Math.ceil(all.length / ADMIN_PAGE_SIZE));
  const current = Math.min(Math.max(1, Number(page) || 1), pageCount);
  return {
    items: all.slice((current - 1) * ADMIN_PAGE_SIZE, current * ADMIN_PAGE_SIZE),
    total: all.length,
    page: current,
    pageCount,
  };
}

/** The companies a new login can be for. */
export async function listCompanies() {
  const { db } = open();
  return respond([...db.agencies].map((agency) => summary(db, agency.id))
    .filter(({ status }) => status === 'approved')
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name)));
}

export async function listAdminOperators({ page = 1, status = '', search = '' } = {}) {
  const { db } = open();
  const applications = (db.applications ?? [])
    .filter((item) => item.status !== 'approved')
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
    .map((item) => summary(db, applicationId(item)));
  const operators = [...db.agencies]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((agency) => summary(db, agency.id));
  const wanted = search.trim().toLowerCase();
  save(db);
  return respond(pageOf([...applications, ...operators]
    .filter((item) => (!status || item.status === status)
      && `${item.name} ${item.city} ${item.email}`.toLowerCase().includes(wanted)), page));
}

const person = (user) => (user
  ? {
    id: user.id, name: user.name, email: user.email, phone: user.phone ?? '',
  }
  : null);

export async function getAdminOperator(id) {
  const { db } = open();
  const { agency, application, profile } = operatorOf(db, id);
  const owner = db.users.find((user) => user.id === (application?.userId ?? profile.ownerId));
  const stations = agency ? stationsOf(db, agency) : [];
  const workers = agency ? db.users.filter((user) => user.agencyId === agency.id) : [];
  save(db);
  return respond({
    ...summary(db, id),
    description: profile.description ?? '',
    street: profile.street ?? '',
    region: profile.region ?? '',
    registrationNumber: profile.registrationNumber ?? '',
    taxId: profile.taxId ?? '',
    logo: profile.logo ?? null,
    rejectionReason: application?.rejectionReason ?? null,
    suspensionReason: agency?.suspensionReason ?? null,
    documents: profile.documents.map(({ data, ...document }) => document),
    owner: person(owner),
    staff: workers.filter((user) => user.role === 'operator').map((user) => ({
      ...person(user), isOwner: user.id === owner?.id, active: statusOf(user) === 'active',
    })),
    stations: stations.map((station) => ({
      id: station.id,
      name: station.name,
      code: station.code,
      city: station.city,
      active: station.status === 'active',
    })),
    agents: workers.filter((user) => user.role === 'agent').map((user) => ({
      id: user.id,
      name: user.name,
      station: stations.find((station) => station.id === user.stationId)?.name ?? null,
      active: user.agentStatus !== 'inactive' && statusOf(user) === 'active',
    })),
    paymentInstructions: agency?.paymentInstructions ?? null,
  });
}

export async function openOperatorDocument(id, documentId) {
  const { db } = open();
  const document = operatorOf(db, id).profile.documents.find((item) => item.id === documentId);
  if (!document) throw new ApiError('NOT_FOUND', 'This document no longer exists.');
  const blob = await (await fetch(document.data)).blob();
  return { blob, name: document.name };
}

/**
 * Like the backend: only a pending application with documents is approved, and its applicant
 * becomes the owner of a new operator. Returns the operator, which has a new ID.
 */
export async function approveOperator(id) {
  const context = open();
  const { db } = context;
  const { application, status } = operatorOf(db, id);
  if (!application || status !== 'pending') {
    throw new ApiError('CONFLICT', 'Only pending applications can be approved.');
  }
  if (!application.documents.length) {
    throw new ApiError('DOCUMENTS_REQUIRED', 'The applicant has not added any documents yet.');
  }
  const owner = db.users.find((user) => user.id === application.userId);
  if (!owner || statusOf(owner) !== 'active' || owner.role !== 'passenger') {
    throw new ApiError('CONFLICT', 'The applicant’s account cannot become an operator.');
  }
  const { name } = application;
  const agency = {
    id: `a${randomId().slice(0, 8)}`,
    name,
    paymentInstructions: {
      en: `Pay at the ${name} counter. Give them your booking reference.`,
      fr: `Payez au guichet ${name}. Donnez votre référence de réservation.`,
    },
    suspended: false,
  };
  db.agencies.push(agency);
  db.companies ??= {};
  db.companies[agency.id] = {
    description: application.description ?? '',
    email: application.email ?? owner.email,
    phone: application.phone ?? owner.phone ?? '',
    street: application.street ?? '',
    city: application.city ?? '',
    region: application.region ?? '',
    registrationNumber: application.registrationNumber ?? '',
    taxId: application.taxId ?? '',
    logo: application.logo ?? null,
    documents: application.documents,
    submittedAt: application.submittedAt,
    ownerId: owner.id,
  };
  Object.assign(owner, { role: 'operator', agencyId: agency.id, roleChanged: true });
  Object.assign(application, { status: 'approved', agencyId: agency.id, rejectionReason: null });
  log(context, 'operatorApproved', name);
  save(db);
  return getAdminOperator(agency.id);
}

export async function rejectOperator(id, reason = '') {
  const context = open();
  const { application, status } = operatorOf(context.db, id);
  if (!application || status !== 'pending') {
    throw new ApiError('CONFLICT', 'Only pending applications can be refused.');
  }
  failOnFields({ reason: reasonError(reason) });
  Object.assign(application, { status: 'rejected', rejectionReason: reason.trim() });
  log(context, 'operatorRejected', `${application.name} ${reason.trim()}`);
  save(context.db);
  return getAdminOperator(id);
}

/** Suspension stops new sales. The operator still serves passengers who have already booked. */
export async function suspendOperator(id, reason = '') {
  const context = open();
  const { agency, status } = operatorOf(context.db, id);
  if (status !== 'approved') throw new ApiError('CONFLICT', 'Only approved operators can be suspended.');
  failOnFields({ reason: reasonError(reason) });
  Object.assign(agency, { suspended: true, suspensionReason: reason.trim() });
  log(context, 'agencySuspended', `${agency.name} ${reason.trim()}`);
  save(context.db);
  return getAdminOperator(id);
}

export async function reactivateOperator(id) {
  const context = open();
  const { agency, status } = operatorOf(context.db, id);
  if (status !== 'suspended') throw new ApiError('CONFLICT', 'Only suspended operators can be reactivated.');
  Object.assign(agency, { suspended: false, suspensionReason: null });
  log(context, 'agencyRestored', agency.name);
  save(context.db);
  return getAdminOperator(id);
}

function agencyFields(db, id, { name = '', paymentEn = '', paymentFr = '' }) {
  const wanted = name.trim();
  const taken = db.agencies.some((item) =>
    item.id !== id && item.name.toLowerCase() === wanted.toLowerCase());
  return {
    values: { name: wanted, paymentInstructions: { en: paymentEn.trim(), fr: paymentFr.trim() } },
    errors: {
      name: !wanted || taken ? 'agencyName' : '',
      paymentEn: paymentEn.trim() ? '' : 'required',
      paymentFr: paymentFr.trim() ? '' : 'required',
    },
  };
}

/** A new login has no password. Its owner chooses one from the link they are sent. */
function newLogin(db, { email, name, phone = '' }, role, agencyId = null) {
  const user = {
    id: randomId(),
    email: normalizeEmail(email),
    name: name.trim(),
    phone: phone.trim(),
    verified: true,
    role,
    agencyId,
    createdAt: new Date().toISOString(),
  };
  db.users.push(user);
  return { user: adminUser(db, user), previewToken: issueToken(db, user, 'reset') };
}

const loginErrors = (db, email, name) => ({
  email: emailError(email)
    || (db.users.some((user) => user.email === normalizeEmail(email)) ? 'emailUsed' : ''),
  staffName: nameError(name),
});

/**
 * INTEGRATION PLACEHOLDER: an operator added by an admin, with the login of its first staff
 * member, for companies checked offline. The backend has no endpoint for this yet (POST /operators
 * is the passenger's application), so the pages offer it only in the demo.
 */
export async function addAgency(form) {
  const context = open();
  const { db } = context;
  const { values, errors } = agencyFields(db, null, form);
  failOnFields({ ...errors, ...loginErrors(db, form.email, form.staffName) });
  const agency = { id: `a${randomId().slice(0, 8)}`, ...values, suspended: false };
  db.agencies.push(agency);
  const login = newLogin(db, { email: form.email, name: form.staffName }, 'operator', agency.id);
  profileFor(db, agency);
  log(context, 'agencyAdded', agency.name);
  save(db);
  return respond({ agency, previewToken: login.previewToken });
}

/** INTEGRATION PLACEHOLDER: the demo's name and payment instructions of an operator. */
export async function updateAgency(id, form) {
  const context = open();
  const agency = find(context.db.agencies, id);
  const { values, errors } = agencyFields(context.db, id, form);
  failOnFields(errors);
  Object.assign(agency, values);
  log(context, 'agencyEdited', agency.name);
  save(context.db);
  return respond(agency);
}

// ---- Accounts ----

function adminUser(db, user) {
  const agency = db.agencies.find((item) => item.id === user.agencyId);
  return {
    id: user.id,
    name: user.name ?? '',
    email: user.email,
    phone: user.phone ?? '',
    role: user.role,
    status: statusOf(user),
    operatorId: user.agencyId ?? null,
    operatorName: agency?.name ?? null,
    emailVerified: Boolean(user.verified),
    phoneVerified: Boolean(user.phoneVerified),
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt ?? null,
  };
}

/** One page of accounts, newest first, like GET /users. `search` looks in names and emails. */
export async function listAdminUsers({
  page = 1, role = '', status = '', search = '',
} = {}) {
  const { db, admin } = open();
  const wanted = search.trim().toLowerCase();
  const found = [...db.users].reverse().filter((user) => (!role || user.role === role)
    && (!status || statusOf(user) === status)
    && `${user.name} ${user.email}`.toLowerCase().includes(wanted));
  const shown = pageOf(found, page);
  return respond({
    ...shown, items: shown.items.map((user) => adminUser(db, user)), you: admin.id,
  });
}

export async function getAdminUser(id) {
  const { db } = open();
  return respond(adminUser(db, find(db.users, id)));
}

/** Like the backend: nobody changes their own account here, and only a super admin manages admins. */
function manageable(context, id) {
  const user = find(context.db.users, id);
  if (user.id === context.admin.id) {
    throw new ApiError('OWN_ACCOUNT', 'You cannot change your own account here.');
  }
  if (isAdminRole(user.role) && !can(context.admin, PERMISSIONS.ADMINS_MANAGE)) {
    throw new ApiError('FORBIDDEN', 'Only a super admin manages admins.');
  }
  return user;
}

const STATUS_ACTIONS = {
  active: 'userActivated', suspended: 'userSuspended', deactivated: 'userDeactivated',
};

/** A suspended or closed account is signed out, and cannot sign in until it is active again. */
export async function setUserStatus(id, status, reason = '') {
  const context = open();
  const user = manageable(context, id);
  if (!STATUS_ACTIONS[status]) throw new ApiError('VALIDATION', 'Choose a status.', { fields: { status: 'required' } });
  user.status = status;
  user.blocked = status !== 'active';
  log(context, STATUS_ACTIONS[status], `${user.email} ${reason.trim()}`.trim());
  save(context.db);
  return respond(adminUser(context.db, user));
}

/** Operator staff and agents belong to a company, which manages them. */
export async function setUserRole(id, role) {
  const context = open();
  const user = manageable(context, id);
  if (!ASSIGNABLE_ROLES.includes(role)) {
    throw new ApiError('VALIDATION', 'Choose a role.', { fields: { role: 'required' } });
  }
  if (isStaffRole(user.role)) {
    throw new ApiError('STAFF_ROLE', 'This account is managed by its company.');
  }
  if (isAdminRole(role) && !can(context.admin, PERMISSIONS.ADMINS_MANAGE)) {
    throw new ApiError('FORBIDDEN', 'Only a super admin makes admins.');
  }
  if (user.role !== role) {
    Object.assign(user, { role, roleChanged: true });
    log(context, 'roleChanged', `${user.email}: ${role}`);
    save(context.db);
  }
  return respond(adminUser(context.db, user));
}

/**
 * Staff, agent and admin logins. Passengers register themselves. Only a super admin adds admins,
 * as in the backend.
 */
export async function addLogin({
  name = '', email = '', phone = '', role = '', operatorId = '',
}) {
  const context = open();
  const { db } = context;
  const forOperator = isStaffRole(role);
  const adminRole = isAdminRole(role) && can(context.admin, PERMISSIONS.ADMINS_MANAGE);
  const { staffName, ...errors } = loginErrors(db, email, name);
  failOnFields({
    ...errors,
    name: staffName,
    phone: phoneError(phone)
      || (db.users.some((user) => user.phone && user.phone === phone.trim()) ? 'phoneUsed' : ''),
    role: forOperator || adminRole ? '' : 'required',
    operatorId: !forOperator || db.agencies.some((item) => item.id === operatorId && !item.suspended)
      ? '' : 'required',
  });
  const login = newLogin(db, { email, name, phone }, role, forOperator ? operatorId : null);
  log(context, 'loginAdded', login.user.email);
  save(db);
  return respond(login);
}

// ---- Audit log ----

/** Newest first. `action` is the exact action, as in the backend. Dates are Cameroon days. */
export async function listAuditLog({
  page = 1, action = '', from = '', to = '',
} = {}) {
  const { db } = open();
  const found = db.adminLog.filter((entry) => {
    const day = localDate(entry.at);
    return (!action.trim() || entry.action.toLowerCase() === action.trim().toLowerCase())
      && (!from || day >= from) && (!to || day <= to);
  });
  const shown = pageOf(found, page);
  return respond({ ...shown, items: shown.items.map(auditEntry) });
}

// ---- Settings ----
// INTEGRATION PLACEHOLDER: the backend has no settings module yet. The demo keeps the settings,
// but bookings still follow src/config.ts.

const defaultSettings = () => ({
  rules: {
    serviceFeePercent: Math.round(config.serviceFeeRate * 1000) / 10,
    paymentDeadlineHours: config.paymentWindowHours,
    cancellationCutoffHours: config.paymentCutoffHours,
    refundPercent: 100,
    holdMinutes: config.seatHoldMinutes,
  },
  templates: {
    bookingConfirmed: {
      en: 'Hello {name}, your booking {reference} for {trip} is confirmed.',
      fr: 'Bonjour {name}, votre réservation {reference} pour {trip} est confirmée.',
    },
    paymentReminder: {
      en: 'Hello {name}, please pay for booking {reference} before {deadline}.',
      fr: 'Bonjour {name}, veuillez payer la réservation {reference} avant le {deadline}.',
    },
    tripCancelled: {
      en: 'Hello {name}, your trip {trip} is cancelled. Choose another trip or a refund.',
      fr: 'Bonjour {name}, votre voyage {trip} est annulé. Choisissez un autre voyage ou un remboursement.',
    },
  },
  security: {
    maxFailedSignIns: 5, lockMinutes: 15, sessionDays: 7, adminPhoneCheck: true,
  },
  updatedAt: null,
  updatedBy: null,
});

/** Only super admins see and change them, as with the backend. */
function openSettings() {
  const context = open();
  if (!can(context.admin, PERMISSIONS.SETTINGS_MANAGE)) {
    throw new ApiError('FORBIDDEN', 'Only a super admin changes the settings.');
  }
  return context;
}

export async function getPlatformSettings() {
  const { db } = openSettings();
  return respond(db.settings ?? defaultSettings());
}

const TEMPLATE_LIMIT = 500;

export async function savePlatformSettings(section, values) {
  const context = openSettings();
  const { db, admin } = context;
  const settings = db.settings ?? defaultSettings();
  if (!['rules', 'templates', 'security'].includes(section)) throw new ApiError('NOT_FOUND', 'No such settings.');
  const errors = {};
  const next = {};
  for (const [key, current] of Object.entries(settings[section])) {
    const value = values[key];
    if (section === 'templates') {
      next[key] = { en: (value?.en ?? '').trim(), fr: (value?.fr ?? '').trim() };
      for (const language of ['en', 'fr']) {
        const text = next[key][language];
        errors[`${key}.${language}`] = !text ? 'message' : text.length > TEMPLATE_LIMIT ? 'tooLong' : '';
      }
    } else if (typeof current === 'boolean') {
      next[key] = Boolean(value);
    } else {
      const number = Number(value);
      const [low, high] = SETTING_LIMITS[key];
      next[key] = number;
      errors[key] = value !== '' && Number.isFinite(number) && number >= low && number <= high
        ? '' : 'outOfRange';
    }
  }
  failOnFields(errors);
  db.settings = {
    ...settings, [section]: next, updatedAt: new Date().toISOString(), updatedBy: admin.name,
  };
  log(context, 'settingsSaved', section);
  save(db);
  return respond(db.settings);
}

// ---- Bookings, payments and refunds ----

export async function listAllBookings() {
  const { db } = open();
  seedAgency(db, agencies[0].id);
  save(db);
  return respond({
    bookings: db.bookings.map(({
      userId, idempotencyKey, requestHash, ...booking
    }) => booking),
    agencies: db.agencies.map(({ id, name }) => ({ id, name })),
  });
}

function openBooking(reference) {
  const context = open();
  const booking = context.db.bookings.find((item) => item.reference === reference);
  if (!booking) throw new ApiError('BOOKING_NOT_FOUND', 'No booking has this reference.');
  return { ...context, booking };
}

function note({ db, admin }, booking, action, reason) {
  record(booking, admin, action, { reason });
  logAdmin(db, admin, action, `${booking.reference} ${reason}`.trim());
  save(db);
}

/**
 * Undo a payment that should not have been recorded. The booking is cancelled. `received` says
 * the passenger did hand over money, which then has to be returned.
 */
export async function reversePayment(reference, { reason = '', received = false } = {}) {
  const context = openBooking(reference);
  const { booking, admin } = context;
  failOnFields({ reason: reason.trim() ? '' : 'reason' });
  if (booking.status !== 'paid') {
    throw new ApiError('INVALID_STATUS', 'Only a paid booking has a payment to reverse.');
  }
  // Payment records are kept, and marked as reversed.
  booking.payment = { ...booking.payment, reversed: true, reversedBy: admin.name };
  booking.status = 'cancelled';
  booking.paidAt = null;
  booking.boarded = false;
  booking.needsSeats = false;
  booking.refundDue = Boolean(received);
  note(context, booking, 'reversed', reason.trim());
  return respond(booking);
}

/** `receipt` is the proof that the passenger got their money back. */
export async function markRefunded(reference, { receipt = '' } = {}) {
  const context = openBooking(reference);
  const { booking } = context;
  failOnFields({ receipt: receipt.trim() ? '' : 'receipt' });
  if (!booking.refundDue) throw new ApiError('INVALID_STATUS', 'No refund is due.');
  booking.refundDue = false;
  booking.refundedAt = new Date().toISOString();
  note(context, booking, 'refunded', receipt.trim().toUpperCase());
  return respond(booking);
}

/**
 * Money that arrived after a booking expired. If the trip still has room, make a new paid booking.
 * Otherwise flag a refund. The expired booking is never reopened.
 */
export async function handleLatePayment(reference, form) {
  const context = openBooking(reference);
  const { db, admin, booking } = context;
  const reason = form.reason?.trim() ?? '';
  failOnFields({ reason: reason ? '' : 'reason' });
  if (booking.status !== 'expired' || booking.lateHandled) {
    throw new ApiError('INVALID_STATUS', 'This booking has no late payment to handle.');
  }
  const ofAgency = db.bookings.filter((item) => item.trip.agency.id === booking.trip.agency.id);
  const payment = checkPayment(booking, ofAgency, admin, form);

  const current = findTrip(booking.trip.id, db);
  const trip = current && !current.cancelled && !current.agency.suspended && !hasDeparted(current)
    ? requireTrip(db, current.id) : null;
  const free = trip?.seats.filter((seat) => seat.status === 'free').map(({ id }) => id) ?? [];
  booking.lateHandled = true;

  if (free.length < booking.seats.length) {
    booking.payment = payment;
    booking.refundDue = true;
    note(context, booking, 'lateRefund', reason);
    return respond(booking);
  }
  const now = new Date().toISOString();
  const kept = booking.seats.every((seat) => free.includes(seat));
  const replacement = {
    reference: uniqueReference(db),
    userId: booking.userId,
    source: booking.source ?? 'online',
    trip: snapshot(trip),
    seats: kept ? booking.seats : free.slice(0, booking.seats.length),
    contact: booking.contact,
    subtotal: booking.subtotal,
    fee: booking.fee,
    total: booking.total,
    status: 'paid',
    createdAt: now,
    paymentDeadline: now,
    paidAt: now,
    payment,
  };
  db.bookings.push(replacement);
  record(replacement, admin, 'lateRebooked', { reason: `${booking.reference} ${reason}` });
  note(context, booking, 'lateRebooked', `${replacement.reference} ${reason}`);
  return respond(booking);
}

// ---- Service fees ----

export async function getFees() {
  const { db } = open();
  seedAgency(db, agencies[0].id);
  save(db);
  return respond({
    rows: feeLedger(db.bookings, db.feeReceipts),
    agencies: db.agencies.map(({ id, name }) => ({ id, name })),
  });
}

/** `amount` is what the admin saw as outstanding, so a changed total is not accepted unseen. */
export async function markFeeReceived({
  agencyId, month, amount, receipt = '',
}) {
  const context = open();
  const { db, admin } = context;
  const number = receipt.trim().toUpperCase();
  failOnFields({
    receipt: !number || db.feeReceipts?.some((item) => item.receipt === number) ? 'feeReceipt' : '',
  });
  const row = feeLedger(db.bookings, db.feeReceipts)
    .find((item) => item.agencyId === agencyId && item.month === month);
  if (!row || row.outstanding <= 0 || row.outstanding !== amount) {
    throw new ApiError('FEE_CHANGED', 'The amount owed has changed. Reload the page.');
  }
  db.feeReceipts = [...(db.feeReceipts ?? []), {
    agencyId, month, amount, receipt: number, at: new Date().toISOString(), by: admin.name,
  }];
  log(context, 'feeReceived', `${find(db.agencies, agencyId).name} ${month} ${amount} ${number}`);
  save(db);
  return respond(null);
}
