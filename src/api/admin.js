// TranspoHub's side of the mock API. Every function checks that an admin is signed in, and every
// change is logged with their name. A real server must enforce the same rules.
import {
  emailError, nameError, normalizeEmail,
} from '../domain/validation.js';
import { agenciesIn } from './catalog.js';
import { ApiError } from './error.js';
import { issueToken } from './mock.js';
import {
  failOnFields, load, publicUser, randomId, requireUser, respond, save,
} from './store.js';

function open() {
  const db = load();
  const admin = requireUser(db);
  if (admin.role !== 'admin') throw new ApiError('FORBIDDEN', 'Only admins can do this.');
  db.agencies ??= structuredClone(agenciesIn(db));
  db.adminLog ??= [];
  return { db, admin };
}

function log({ db, admin }, action, target) {
  db.adminLog.unshift({
    id: randomId(), at: new Date().toISOString(), by: admin.name, action, target,
  });
}

function find(list, id) {
  const item = list.find((entry) => entry.id === id);
  if (!item) throw new ApiError('NOT_FOUND', 'There is no record like this.');
  return item;
}

const roleOf = (user) => user.role ?? 'traveler';

// The ID is needed to change an account. Nothing secret is stored with it.
const adminUser = (user) => ({ id: user.id, ...publicUser(user), blocked: Boolean(user.blocked) });

export async function getAdminOverview() {
  const { db } = open();
  const count = (role) => db.users.filter((user) => roleOf(user) === role).length;
  return respond({
    stats: {
      agencies: db.agencies.length,
      suspended: db.agencies.filter((item) => item.suspended).length,
      travelers: count('traveler'),
      staff: count('agency'),
    },
    log: db.adminLog.slice(0, 20),
  });
}

export async function listAdminAgencies() {
  const { db } = open();
  return respond(db.agencies.map((agency) => ({
    ...agency,
    staff: db.users.filter((user) => user.agencyId === agency.id).length,
  })));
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
function newLogin(db, { email, name }, role, agencyId = null) {
  const user = {
    id: randomId(), email: normalizeEmail(email), name: name.trim(), phone: '', verified: true, role, agencyId,
  };
  db.users.push(user);
  return { user: adminUser(user), previewToken: issueToken(db, user, 'reset') };
}

const loginErrors = (db, email, name) => ({
  email: emailError(email)
    || (db.users.some((user) => user.email === normalizeEmail(email)) ? 'emailUsed' : ''),
  staffName: nameError(name),
});

/** Add an agency that has been checked offline, with the login of its first staff member. */
export async function addAgency(form) {
  const context = open();
  const { db } = context;
  const { values, errors } = agencyFields(db, null, form);
  failOnFields({ ...errors, ...loginErrors(db, form.email, form.staffName) });
  const agency = { id: `a${randomId().slice(0, 8)}`, ...values, suspended: false };
  db.agencies.push(agency);
  const login = newLogin(db, { email: form.email, name: form.staffName }, 'agency', agency.id);
  log(context, 'agencyAdded', agency.name);
  save(db);
  return respond({ agency, previewToken: login.previewToken });
}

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

/** Suspension stops new sales. The agency still serves passengers who have already booked. */
export async function setAgencySuspended(id, suspended, reason = '') {
  const context = open();
  const agency = find(context.db.agencies, id);
  failOnFields({ reason: suspended && !reason.trim() ? 'reason' : '' });
  agency.suspended = Boolean(suspended);
  log(context, suspended ? 'agencySuspended' : 'agencyRestored', `${agency.name} ${reason.trim()}`.trim());
  save(context.db);
  return respond(agency);
}

export async function listAdminUsers() {
  const { db, admin } = open();
  return respond({
    you: admin.id,
    users: db.users.map(adminUser),
    agencies: db.agencies.map(({ id, name }) => ({ id, name })),
  });
}

/** Staff and admin logins. Travelers register themselves. */
export async function addLogin({
  email, staffName, role, agencyId,
}) {
  const context = open();
  const { db } = context;
  const forAgency = role === 'agency';
  failOnFields({
    ...loginErrors(db, email, staffName),
    role: forAgency || role === 'admin' ? '' : 'required',
    agencyId: !forAgency || db.agencies.some((item) => item.id === agencyId) ? '' : 'required',
  });
  const login = newLogin(db, { email, name: staffName }, role, forAgency ? agencyId : null);
  log(context, 'loginAdded', login.user.email);
  save(db);
  return respond(login);
}

/** A blocked account is signed out and cannot sign in again until unblocked. */
export async function setUserBlocked(id, blocked) {
  const context = open();
  const user = find(context.db.users, id);
  if (user.id === context.admin.id) {
    throw new ApiError('OWN_ACCOUNT', 'You cannot block your own account.');
  }
  user.blocked = Boolean(blocked);
  log(context, user.blocked ? 'userBlocked' : 'userUnblocked', user.email);
  save(context.db);
  return respond(adminUser(user));
}
