// The demo's company profile, verification documents, stations, staff and agents.
// INTEGRATION PLACEHOLDER: the backend has these (operators, stations and agents modules), and
// live.ts uses it when VITE_API_BASE_URL is set. This file is only for the demo.
//
// Staff manage the company they work for. A passenger who applied manages their application
// and its documents, until it is approved.
import { PERMISSIONS, can, isStaffRole } from '../constants/permissions.ts';
import { normalizeEmail } from '../domain/validation.ts';
import { MAX_DOCUMENTS } from '../types/operator.ts';
import { agenciesIn, locations, profileOf, stationOf } from './catalog.js';
import { ApiError } from './error.ts';
import {
  failOnFields, load, randomId, requireUser, respond, save,
} from './store.js';

/**
 * The demo saves documents in the browser, which has little room. The backend's own limit is
 * set by MAX_DOCUMENT_SIZE_MB.
 */
const MAX_DEMO_FILE = 1024 * 1024;
const DOCUMENT_FILES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

/**
 * The forms' own rules, loaded when first needed so the form library stays out of the main
 * download. Load them before reading the saved data, so nothing else changes it meanwhile.
 */
const rules = () => import('../validators/operator.ts');

const forbidden = () => new ApiError('FORBIDDEN', 'Your account cannot do this.');

/** The demo's own details for a sample or admin-created agency, made once. */
export function profileFor(db, agency) {
  db.companies ??= {};
  if (!db.companies[agency.id]) {
    const city = locations.find(({ id }) => id === profileOf(agency.id).city)?.name ?? '';
    const owner = db.users.find((user) => user.agencyId === agency.id && user.role === 'operator');
    db.companies[agency.id] = {
      description: profileOf(agency.id).description?.en ?? '',
      email: owner?.email ?? '',
      phone: owner?.phone ?? '',
      street: '',
      city,
      region: '',
      registrationNumber: '',
      taxId: '',
      logo: null,
      documents: [],
      ownerId: owner?.id ?? null,
    };
  }
  return db.companies[agency.id];
}

/**
 * The signed-in person's company: the one a staff member works for, or the one a passenger applied
 * for. `permission` is checked for staff.
 */
function openCompany(permission = PERMISSIONS.OPERATOR_PROFILE_MANAGE) {
  const db = load();
  const user = requireUser(db);
  if (isStaffRole(user.role)) {
    if (!can(user, permission)) throw forbidden();
    const agency = agenciesIn(db).find((item) => item.id === user.agencyId);
    if (!agency) throw new ApiError('NOT_FOUND', 'Your company was not found.');
    const profile = profileFor(db, agency);
    return {
      db, user, agency, profile, applicant: false,
    };
  }
  const application = (db.applications ?? []).find((item) => item.userId === user.id);
  if (!application) throw new ApiError('NOT_FOUND', 'You have not applied.');
  application.documents ??= [];
  return {
    db, user, agency: null, profile: application, applicant: true,
  };
}

function companyView({
  user, agency, profile, applicant,
}) {
  return {
    id: agency?.id ?? 'application',
    name: agency?.name ?? profile.name,
    description: profile.description ?? '',
    email: profile.email ?? '',
    phone: profile.phone ?? '',
    street: profile.street ?? '',
    city: profile.city ?? '',
    region: profile.region ?? '',
    registrationNumber: profile.registrationNumber ?? '',
    taxId: profile.taxId ?? '',
    logo: profile.logo ?? null,
    status: applicant ? profile.status : agency.suspended ? 'suspended' : 'approved',
    rejectionReason: applicant ? profile.rejectionReason ?? null : null,
    suspensionReason: agency?.suspensionReason ?? null,
    submittedAt: applicant ? profile.submittedAt : profile.submittedAt ?? null,
    documents: profile.documents.map(({ data, ...document }) => document),
    isOwner: applicant || profile.ownerId === user.id,
  };
}

/** Like the backend: a suspended company changes nothing, and an approved one keeps its name. */
function requireEditable(context) {
  const view = companyView(context);
  if (view.status === 'suspended') throw new ApiError('AGENCY_SUSPENDED', 'Your company is suspended.');
  return view;
}

export async function getCompany() {
  const context = openCompany();
  save(context.db);
  return respond(companyView(context));
}

export async function saveCompany(form) {
  const { companySchema, fieldCodes } = await rules();
  const context = openCompany();
  const view = requireEditable(context);
  const result = companySchema.safeParse(form);
  const fields = fieldCodes(result);
  const renamed = result.success && result.data.name !== view.name;
  if (renamed && view.status === 'approved') fields.name = 'nameLocked';
  failOnFields(fields);
  const { name, ...details } = result.data;
  Object.assign(context.profile, details);
  if (renamed) context.profile.name = name;
  save(context.db);
  return respond(companyView(context));
}

/** `photo` is already a small square JPEG (src/services/avatar.ts). */
export async function uploadCompanyLogo(photo) {
  const context = openCompany();
  requireEditable(context);
  context.profile.logo = await readAsDataUrl(photo);
  save(context.db);
  return respond(companyView(context));
}

export async function addCompanyDocument(type, file) {
  const context = openCompany();
  requireEditable(context);
  failOnFields({ type: type ? '' : 'documentType' });
  if (!DOCUMENT_FILES.includes(file.type)) {
    throw new ApiError('DOCUMENT_TYPE', 'Choose a PDF, JPEG, PNG or WebP file.');
  }
  if (file.size > MAX_DEMO_FILE) throw new ApiError('FILE_TOO_LARGE', 'This file is too large.');
  if (context.profile.documents.length >= MAX_DOCUMENTS) {
    throw new ApiError('DOCUMENT_LIMIT', 'Remove a document first.');
  }
  const data = await readAsDataUrl(file);
  context.profile.documents.push({
    id: randomId(), type, name: file.name, size: file.size, uploadedAt: new Date().toISOString(), data,
  });
  save(context.db);
  return respond(companyView(context));
}

function findDocument(profile, id) {
  const document = profile.documents.find((item) => item.id === id);
  if (!document) throw new ApiError('NOT_FOUND', 'This document no longer exists.');
  return document;
}

export async function openCompanyDocument(id) {
  const { profile } = openCompany();
  const document = findDocument(profile, id);
  const blob = await (await fetch(document.data)).blob();
  return { blob, name: document.name };
}

/** Like the backend: only an administrator removes the documents of an approved company. */
export async function removeCompanyDocument(id) {
  const context = openCompany();
  const view = requireEditable(context);
  if (view.status === 'approved') throw forbidden();
  findDocument(context.profile, id);
  context.profile.documents = context.profile.documents.filter((item) => item.id !== id);
  save(context.db);
  return respond(companyView(context));
}

/** A refused application goes back for review. */
export async function resubmitApplication() {
  const context = openCompany();
  if (!context.applicant || context.profile.status !== 'rejected') {
    throw new ApiError('CONFLICT', 'Only a refused application can be sent again.');
  }
  Object.assign(context.profile, {
    status: 'pending', rejectionReason: null, submittedAt: new Date().toISOString(),
  });
  save(context.db);
  return respond(companyView(context));
}

// Stations. The sample agencies start with one in every city, like their trips.

export function stationsOf(db, agency) {
  db.companyStations ??= {};
  db.companyStations[agency.id] ??= locations.map(({ id, name }) => ({
    ...stationOf(agency, id),
    code: id.toUpperCase(),
    city: name,
    region: '',
    address: '',
    phone: '',
    status: 'active',
  }));
  const stations = db.companyStations[agency.id];
  // A sample agent who was never given a station works at the head office.
  const city = (profileOf(agency.id).city ?? '').toUpperCase();
  const head = stations.find((item) => item.code === city && item.status === 'active');
  db.users
    .filter((user) => user.agencyId === agency.id && user.role === 'agent' && user.stationId === undefined)
    .forEach((user) => { user.stationId = head?.id ?? null; });
  return stations;
}

/** The company's counters, for paying in cash, in the city where the trip starts. */
export async function listOffices(agencyId, cityId) {
  const db = load();
  const agency = agenciesIn(db).find((item) => item.id === agencyId);
  if (!agency) return respond([]);
  const here = locations.find(({ id }) => id === cityId)?.name;
  return respond(stationsOf(db, agency)
    .filter((item) => item.status === 'active' && item.type !== 'stop' && item.city === here)
    .map(({
      id, name, city, address, phone,
    }) => ({
      id, name, city, address, phone,
    })));
}

/** The signed-in agent's own record, like GET /agents/me. */
export async function getMyAgent() {
  const db = load();
  const user = requireUser(db);
  if (user.role !== 'agent') throw forbidden();
  const agency = agenciesIn(db).find((item) => item.id === user.agencyId);
  if (!agency) throw new ApiError('NOT_FOUND', 'Your company was not found.');
  const station = stationsOf(db, agency).find((item) => item.id === user.stationId);
  save(db);
  return respond({
    employeeId: user.employeeId ?? '',
    status: user.agentStatus === 'inactive' ? 'inactive' : 'active',
    operatorName: agency.name,
    station: station
      ? {
        id: station.id, name: station.name, code: station.code, city: station.city,
      }
      : null,
  });
}

function openStations() {
  const context = openCompany(PERMISSIONS.STATIONS_MANAGE);
  if (context.applicant) throw forbidden();
  requireEditable(context);
  return { ...context, stations: stationsOf(context.db, context.agency) };
}

const stationView = ({
  id, name, code, type, city, region, address, phone, status,
}) => ({
  id, name, code, type, city, region, address, phone, status,
});

export async function listOwnStations() {
  const context = openCompany(PERMISSIONS.STATIONS_MANAGE);
  if (context.applicant) throw forbidden();
  const stations = stationsOf(context.db, context.agency);
  save(context.db);
  return respond(stations.map(stationView));
}

/** A new station when `id` is empty. Codes are unique within the company. */
export async function saveStation(form, id = '') {
  const { stationSchema, fieldCodes } = await rules();
  const { db, stations } = openStations();
  const result = stationSchema.safeParse(form);
  const fields = fieldCodes(result);
  if (result.success && stations.some((item) => item.code === result.data.code && item.id !== id)) {
    fields.code = 'codeUsed';
  }
  failOnFields(fields);
  let station = stations.find((item) => item.id === id);
  if (id && !station) throw new ApiError('NOT_FOUND', 'This station no longer exists.');
  if (!station) {
    station = { id: randomId(), status: 'active' };
    stations.push(station);
  }
  Object.assign(station, result.data);
  save(db);
  return respond(stationView(station));
}

const agentsAt = (db, stationId) =>
  db.users.filter((user) => user.role === 'agent' && user.stationId === stationId
    && user.agentStatus !== 'inactive');

export async function setStationStatus(id, status) {
  const { db, stations } = openStations();
  const station = stations.find((item) => item.id === id);
  if (!station) throw new ApiError('NOT_FOUND', 'This station no longer exists.');
  station.status = status === 'inactive' ? 'inactive' : 'active';
  save(db);
  return respond(stationView(station));
}

/** Like the backend, a station with active agents stays until they move. */
export async function archiveStation(id) {
  const context = openStations();
  const { db, stations } = context;
  if (!stations.some((item) => item.id === id)) {
    throw new ApiError('NOT_FOUND', 'This station no longer exists.');
  }
  if (agentsAt(db, id).length) throw new ApiError('IN_USE', 'Agents still work at this station.');
  db.companyStations[context.agency.id] = stations.filter((item) => item.id !== id);
  save(db);
  return respond(null);
}

// Staff and agents. The demo's accounts are its users, as in admin.js.

const contactErrors = (db, { email, phone }, except) => ({
  email: db.users.some((user) => user.id !== except && user.email === normalizeEmail(email))
    ? 'emailUsed' : '',
  phone: db.users.some((user) => user.id !== except && user.phone && user.phone === phone.trim())
    ? 'phoneUsed' : '',
});

function newAccount(db, form, role, agencyId, extra = {}) {
  const user = {
    id: randomId(),
    email: normalizeEmail(form.email),
    name: form.name.trim(),
    phone: form.phone.trim(),
    verified: false,
    role,
    agencyId,
    ...extra,
  };
  db.users.push(user);
  return user;
}

function staffView(user, ownerId, you) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? '',
    isOwner: user.id === ownerId,
    isYou: user.id === you.id,
  };
}

function openStaff() {
  const context = openCompany();
  if (context.applicant) throw forbidden();
  return context;
}

export async function listStaff() {
  const {
    db, user, agency, profile,
  } = openStaff();
  save(db);
  return respond(db.users
    .filter((item) => item.agencyId === agency.id && item.role === 'operator' && !item.blocked)
    .map((item) => staffView(item, profile.ownerId, user)));
}

/** Only the owner adds staff. The new person gets an email to choose a password. */
export async function addStaff(form) {
  const { staffSchema, fieldCodes } = await rules();
  const context = openStaff();
  const { db, user, profile } = context;
  if (!profile.ownerId || profile.ownerId !== user.id) throw forbidden();
  requireEditable(context);
  const result = staffSchema.safeParse(form);
  failOnFields({ ...contactErrors(db, form), ...fieldCodes(result) });
  const added = newAccount(db, result.data, 'operator', context.agency.id);
  save(db);
  return respond(staffView(added, profile.ownerId, user));
}

/** Like the backend, a removed account is closed, not deleted. */
export async function removeStaff(id) {
  const context = openStaff();
  const { db, user, profile } = context;
  if (!profile.ownerId || profile.ownerId !== user.id) throw forbidden();
  requireEditable(context);
  const member = db.users.find((item) =>
    item.id === id && item.agencyId === context.agency.id && item.role === 'operator');
  if (!member) throw new ApiError('NOT_FOUND', 'This person is no longer on your staff.');
  if (member.id === profile.ownerId) throw new ApiError('CONFLICT', 'The owner stays.');
  member.blocked = true;
  save(db);
  return respond(null);
}

function openAgents(permission) {
  const context = openCompany(permission);
  if (context.applicant) throw forbidden();
  return { ...context, stations: stationsOf(context.db, context.agency) };
}

function agentView(user, stations) {
  const station = stations.find((item) => item.id === user.stationId);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? '',
    employeeId: user.employeeId ?? '',
    station: station ? { id: station.id, name: station.name } : null,
    status: user.agentStatus === 'inactive' ? 'inactive' : 'active',
    lastLoginAt: user.lastLoginAt ?? null,
  };
}

const agentsOf = (db, agencyId) =>
  db.users.filter((user) => user.agencyId === agencyId && user.role === 'agent');

export async function listAgents() {
  const { db, agency, stations } = openAgents(PERMISSIONS.AGENTS_READ);
  save(db);
  return respond(agentsOf(db, agency.id).map((user) => agentView(user, stations)));
}

/** Employee numbers are unique within the company. Only active stations take agents. */
function agentErrors(db, agencyId, stations, { employeeId = '', stationId = '' }, except) {
  const number = employeeId.trim();
  const station = stations.find((item) => item.id === stationId);
  return {
    employeeId: number && agentsOf(db, agencyId)
      .some((user) => user.id !== except && user.employeeId === number) ? 'employeeIdUsed' : '',
    stationId: stationId && station?.status !== 'active' ? 'station' : '',
  };
}

export async function createAgent(form) {
  const { agentSchema, fieldCodes } = await rules();
  const context = openAgents(PERMISSIONS.AGENTS_MANAGE);
  const { db, agency, stations } = context;
  requireEditable(context);
  const result = agentSchema.safeParse(form);
  failOnFields({
    ...contactErrors(db, form),
    ...agentErrors(db, agency.id, stations, form),
    ...fieldCodes(result),
  });
  const agent = newAccount(db, result.data, 'agent', agency.id, {
    employeeId: result.data.employeeId, stationId: result.data.stationId || null,
  });
  save(db);
  return respond(agentView(agent, stations));
}

function findAgent(db, agencyId, id) {
  const agent = agentsOf(db, agencyId).find((user) => user.id === id);
  if (!agent) throw new ApiError('NOT_FOUND', 'This agent no longer works for your company.');
  return agent;
}

/** Changes the station and employee number. Name, email and phone are the agent's own. */
export async function updateAgent(id, { employeeId = '', stationId = '' }) {
  const context = openAgents(PERMISSIONS.AGENTS_MANAGE);
  const { db, agency, stations } = context;
  requireEditable(context);
  const agent = findAgent(db, agency.id, id);
  failOnFields({
    ...agentErrors(db, agency.id, stations, { employeeId, stationId }, id),
    employeeId: employeeId.trim().length > 50 ? 'tooLong' : '',
  });
  Object.assign(agent, { employeeId: employeeId.trim(), stationId: stationId || null });
  save(db);
  return respond(agentView(agent, stations));
}

/** An inactive agent can no longer sign in to sell tickets. */
export async function setAgentStatus(id, status) {
  const context = openAgents(PERMISSIONS.AGENTS_MANAGE);
  const { db, agency, stations } = context;
  requireEditable(context);
  const agent = findAgent(db, agency.id, id);
  agent.agentStatus = status === 'inactive' ? 'inactive' : 'active';
  save(db);
  return respond(agentView(agent, stations));
}
