// The parts of the page API that the backend serves. They return the same shapes as the demo
// (src/api/mock.js), so pages work with either. Booking a trip is in liveBooking.ts, what staff do
// with buses, routes, schedules and trips in liveOperations.ts, and selling at the counter in
// liveCounter.ts, and the administrators' payments and refunds in liveAdmin.ts.
import { authApi } from '../services/auth.api.ts';
import {
  emailChanges, NOTIFICATION_PAGE_SIZE, preferenceChanges, toEmailChoices, toNotification, toPreferences,
} from '../domain/notifications.ts';
import { placeId } from '../domain/search.ts';
import { addHours, toUtc } from '../domain/time.ts';
import { analyticsApi } from '../services/analytics.api.ts';
import { agentsApi } from '../services/agents.api.ts';
import { setAccessToken } from '../services/api.ts';
import { auditApi } from '../services/audit.api.ts';
import { notificationsApi } from '../services/notifications.api.ts';
import { commissionsApi } from '../services/commissions.api.ts';
import { operatorsApi } from '../services/operators.api.ts';
import { paymentAccountsApi } from '../services/paymentAccounts.api.ts';
import { routesApi } from '../services/routes.api.ts';
import { stationsApi } from '../services/stations.api.ts';
import { settingsApi } from '../services/settings.api.ts';
import { usersApi } from '../services/users.api.ts';
import type { BookingRules, PlatformRules, SecurityRules } from '../types/settings.ts';
import {
  ADMIN_PAGE_SIZE, type AccountStatus, type AddCompanyForm, type AdminUser, type AssignableRole, type AuditEntry,
  type AuditFilters, type LoginForm, type OperatorReview, type OperatorSummary, type Page,
  type UserFilters,
} from '../types/admin.ts';
import type {
  AgentView, ApplyOperatorInput, AuditLogEntry, Language, OperatorDetail, OperatorStatus, OperatorView,
  PaginationMeta, PublicUser, StationView,
} from '../types/api.ts';
import type { MyAgent } from '../types/agent.ts';
import type {
  EmailChoice, NotificationPage, NotificationPreferences, Office, Role, User,
} from '../types/domain.ts';
import type {
  Agent, AgentForm, Company, CompanyForm, DocumentType, StaffForm, StaffMember, Station,
  StationForm,
} from '../types/operator.ts';
import { ApiError, type RequestError } from './error.ts';
import { isAdminRole } from '../constants/permissions.ts';
import { rememberViewer } from './liveBooking.ts';
import {
  everyPage, forCompany, ofCompany, optional, renamingFields, type FieldRule,
} from './liveHelpers.ts';
import { paymentState } from './liveAdmin.ts';
import { methodOf } from './liveCounter.ts';
import { currentViewer } from './liveViewer.ts';

export {
  boardTicket, cancelBooking, createBooking, extendHold, findPayment, getBooking, getHold,
  getPayment, getPaymentRecord, getTrip, holdSeats, listBoardingTrips, listBookings, listLocations,
  listPopularRoutes,
  listPayments, listTickets, previewSettlePayment, releaseHold, searchTrips, startPayment,
  verifyTicket,
} from './liveBooking.ts';
export {
  addTrip, archiveBus, archiveRoute, archiveSchedule, changeTripBus, getBusPlan, listDepartures,
  listFleet, listRouteStations, listRoutes, listSchedules, makeTrips, removeBusPhoto, saveBus,
  saveBusPlan, saveRoute, saveSchedule, saveTripFares, setBusStatus, setRouteStatus,
  setScheduleStatus, setTripSales, setTripStatus, uploadBusPhoto,
} from './liveOperations.ts';
export {
  checkPayment, countFailedRefunds, getRefundBooking, listCompanies, searchPayments, searchRefunds,
} from './liveAdmin.ts';
export {
  activatePaymentAccount, adjustCommission, confirmSettlement, getAdminCommission,
  getCommissionStatement, getOwnCommission, listAccountsToReview, listPaymentAccounts,
  rejectPaymentAccount, rejectSettlement, removeCommissionRate, saveCommissionRate, savePlatformCommission,
  savePaymentAccount, submitSettlement, suspendPaymentAccount, verifyPaymentAccount,
} from './liveFinance.ts';
export {
  cancelReservation, findReservations, finishRefund, getAgentSales, getCounterTrip, getManifest,
  getOperatorCharts, getOperatorOverview, getOperatorReport, getPlatformCharts, getReservation, payReservation, refundPayment, retryRefund,
  sellAtCounter,
  updateReservation,
} from './liveCounter.ts';

function toUser(user: PublicUser): User {
  const result: User = {
    name: user.fullName,
    email: user.email,
    phone: user.phone,
    verified: user.emailVerified,
    role: user.role,
    // Only the demo's staff have one.
    agencyId: null,
    operatorId: user.operatorId,
    avatar: user.profileImage,
    phoneVerified: user.phoneVerified,
    language: user.language,
  };
  rememberViewer(user);
  return result;
}

/** The forms call the new password `newPassword`. */
async function renamingPassword<T>(work: Promise<T>) {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ApiError && error.fields.password) {
      const { password, ...fields } = error.fields;
      error.fields = { ...fields, newPassword: password };
    }
    throw error;
  }
}

export async function me() {
  try {
    const user = await authApi.currentSession();
    return user && toUser(user);
  } catch (error) {
    if ((error as RequestError).code === 'UNAUTHENTICATED') return null;
    throw error;
  }
}

export async function login({ email, password }: { email: string; password: string }) {
  return toUser(await authApi.login({ email: email.trim(), password }));
}

export async function register({
  name, email, phone, password, language,
}: { name: string; email: string; phone: string; password: string; language?: Language }) {
  const user = await renamingPassword(authApi.register({
    fullName: name.trim(), email: email.trim(), phone: phone.trim(), password, language,
  }));
  return toUser(user);
}

export async function logout() {
  await authApi.logout();
}

/** Signs out on every device, this one included. */
export async function logoutAll() {
  await authApi.logoutAll();
}

/** Verifying does not sign anyone in: this returns the user only if they already were. */
export async function verifyEmail({ token }: { token: string }) {
  await authApi.verifyEmail(token);
  return me();
}

/** The backend sends the link to the signed-in user's own email. */
export async function resendVerification() {
  await authApi.resendVerification();
  return { previewToken: null };
}

export async function forgotPassword({ email }: { email: string }) {
  await authApi.forgotPassword(email.trim());
  return { previewToken: null };
}

export async function resetPassword({ token, password }: { token: string; password: string }) {
  await renamingPassword(authApi.resetPassword(token, password));
  return null;
}

export interface ProfileForm {
  name: string;
  email: string;
  phone: string;
  /** Needed to change the email or the phone. */
  currentPassword?: string;
}

/** A new email or phone starts unverified. The backend emails a link to the new address. */
export async function updateMe({
  name, email, phone, currentPassword,
}: ProfileForm) {
  const current = await authApi.me();
  const newEmail = email.trim().toLowerCase();
  const newPhone = phone.trim();
  const emailChanged = newEmail !== current.email;
  const phoneChanged = newPhone.replace(/[\s().-]/g, '') !== current.phone;
  return toUser(await usersApi.updateMe({
    fullName: name.trim(),
    ...(emailChanged && { email: newEmail }),
    ...(phoneChanged && { phone: newPhone }),
    ...((emailChanged || phoneChanged) && currentPassword && { currentPassword }),
  }));
}

/** The language of the emails, text messages, notifications and tickets sent from now on. */
export async function saveMessageLanguage(language: Language) {
  return toUser(await usersApi.updateMe({ language }));
}

export async function uploadAvatar(photo: Blob) {
  return toUser(await usersApi.uploadAvatar(photo));
}

export async function deleteAvatar() {
  return toUser(await usersApi.deleteAvatar());
}

/** Other devices are signed out. This one stays signed in. */
export async function changePassword({
  currentPassword, newPassword,
}: { currentPassword: string; newPassword: string }) {
  return toUser(await authApi.changePassword(currentPassword, newPassword));
}

/** For good. Refused while a trip, payment, refund or application is still open. */
export async function deleteAccount(currentPassword: string) {
  await usersApi.deleteMe(currentPassword);
  setAccessToken(null);
}

/** Texts a six-digit code to the user's phone. */
export async function sendPhoneCode(): Promise<{ previewCode: string | null }> {
  await authApi.sendPhoneCode();
  return { previewCode: null };
}

export async function verifyPhone(code: string) {
  return toUser(await authApi.verifyPhone(code));
}

export interface ApplicationForm {
  companyName: string;
  email: string;
  phone: string;
  city: string;
  description: string;
  registrationNumber: string;
}

/** What the passenger sees of their own application. */
const toApplication = (operator: Record<string, unknown>) => ({
  name: operator.name as string,
  status: operator.status as string,
  submittedAt: (operator.submittedAt as string | undefined) ?? null,
  rejectionReason: (operator.rejectionReason as string | null | undefined) ?? null,
});

/** The operator the user applied for or works for, or null. */
export async function getMyApplication() {
  try {
    return toApplication(await operatorsApi.getMine());
  } catch (error) {
    if ((error as RequestError).code === 'NOT_FOUND') return null;
    throw error;
  }
}

export async function applyAsOperator(form: ApplicationForm) {
  const input: ApplyOperatorInput = {
    name: form.companyName.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    address: { city: form.city.trim() },
    ...(form.description.trim() && { description: form.description.trim() }),
    ...(form.registrationNumber.trim() && { registrationNumber: form.registrationNumber.trim() }),
  };
  try {
    return toApplication(await operatorsApi.apply(input));
  } catch (error) {
    // The form's names differ from the backend's.
    if (error instanceof ApiError && Object.keys(error.fields).length) {
      const { name, 'address.city': city, ...fields } = error.fields;
      error.fields = {
        ...fields,
        ...(name && { companyName: error.details.status === 409 ? 'agencyName' : 'companyName' }),
        ...(city && { city: 'city' }),
      };
    }
    throw error;
  }
}

// Public information about operators and stations. Prices belong to trips, so routes have none.

export async function listOperators() {
  const items = await everyPage((query) => operatorsApi.list({ ...query, sort: 'name' }));
  return items.map((operator) => ({
    id: operator.id,
    name: operator.name,
    description: operator.description ?? null,
    city: operator.address?.city ?? null,
    logo: operator.logo ?? null,
    routeCount: null,
  }));
}

export async function getOperator(id: string) {
  const [operator, routes] = await Promise.all([
    operatorsApi.get(id),
    everyPage((query) => routesApi.listPublic({ ...query, operator: id })),
  ]);
  return {
    id: operator.id,
    name: operator.name,
    description: operator.description ?? null,
    city: operator.address?.city ?? null,
    logo: operator.logo ?? null,
    routeCount: routes.length,
    routes: routes.map((route) => ({
      from: placeId(route.origin.city),
      to: placeId(route.destination.city),
      fromName: route.origin.city,
      toName: route.destination.city,
      durationMinutes: route.estimatedDurationMinutes,
      price: null,
    })),
  };
}

export async function listStations() {
  const items = await everyPage((query) => stationsApi.listPublic(query));
  return items.map((station) => ({
    id: station.id, name: station.name, city: placeId(station.city), type: station.type,
  }));
}

/** The company's counters, for paying in cash: those in the city where the trip starts, or else all. */
export async function listOffices(operatorId: string, cityId: string): Promise<Office[]> {
  const items = await everyPage((query) =>
    stationsApi.listPublic({ ...query, operator: operatorId, sort: 'city,name' }));
  const offices = items.filter((station) => station.type !== 'stop').map((station) => ({
    id: station.id, name: station.name, city: station.city, address: station.address ?? '', phone: station.phone ?? '',
  }));
  const here = offices.filter((office) => placeId(office.city) === cityId);
  return here.length > 0 ? here : offices;
}

// The operator's company, stations, staff and agents. The backend checks who may change what; the
// pages show only what the role can use.

const used = (field: string, usedCode: string, otherCode: string) =>
  (status: number): [string, string] => [field, status === 409 ? usedCode : otherCode];

const companyFields: Record<string, FieldRule> = {
  name: used('name', 'agencyName', 'companyName'),
  'address.city': ['city', 'city'],
  'address.street': ['street', 'tooLong'],
  'address.region': ['region', 'tooLong'],
  registrationNumber: ['registrationNumber', 'registrationNumber'],
  taxId: ['taxId', 'tooLong'],
  description: ['description', 'description'],
};

const stationFields: Record<string, FieldRule> = {
  name: ['name', 'stationName'],
  code: used('code', 'codeUsed', 'stationCode'),
  type: ['type', 'required'],
  city: ['city', 'city'],
  region: ['region', 'tooLong'],
  address: ['address', 'tooLong'],
};

const agentFields: Record<string, FieldRule> = {
  employeeId: used('employeeId', 'employeeIdUsed', 'tooLong'),
  stationId: ['stationId', 'station'],
};

function toCompany(operator: OperatorDetail, userId: string): Company {
  return {
    id: operator.id,
    name: operator.name,
    description: operator.description ?? '',
    email: operator.email,
    phone: operator.phone,
    street: operator.address.street ?? '',
    city: operator.address.city ?? '',
    region: operator.address.region ?? '',
    registrationNumber: operator.registrationNumber ?? '',
    taxId: operator.taxId ?? '',
    logo: operator.logo,
    status: operator.status,
    rejectionReason: operator.rejectionReason,
    suspensionReason: operator.suspensionReason,
    submittedAt: operator.submittedAt,
    documents: operator.documents.map((document) => ({
      id: document.id,
      type: document.type,
      name: document.originalName,
      size: document.size,
      uploadedAt: document.uploadedAt,
    })),
    isOwner: operator.owner === userId,
  };
}

/** The company the user works for or applied for, and who they are. */
async function mine() {
  const [operator, user] = await Promise.all([
    operatorsApi.getMine() as Promise<OperatorDetail>,
    authApi.me(),
  ]);
  return { operator, user };
}

export async function getCompany() {
  const { operator, user } = await mine();
  return toCompany(operator, user.id);
}

/** Staff of an approved company cannot rename it, so the name is only sent when it changed. */
export async function saveCompany(form: CompanyForm) {
  const { operator, user } = await mine();
  const name = form.name.trim();
  const saved = await renamingFields(operatorsApi.update(operator.id, {
    ...(name !== operator.name && { name }),
    description: form.description.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    address: {
      street: form.street.trim(), city: form.city.trim(), region: form.region.trim(),
    },
    registrationNumber: form.registrationNumber.trim(),
    taxId: form.taxId.trim(),
  }) as Promise<OperatorDetail>, companyFields);
  return toCompany(saved, user.id);
}

export async function uploadCompanyLogo(photo: Blob) {
  const { operator, user } = await mine();
  return toCompany(await operatorsApi.uploadLogo(operator.id, photo) as OperatorDetail, user.id);
}

export async function addCompanyDocument(type: DocumentType, file: File) {
  const { operator, user } = await mine();
  const saved = await operatorsApi.uploadDocument(operator.id, type, file) as OperatorDetail;
  return toCompany(saved, user.id);
}

export async function openCompanyDocument(id: string) {
  const { operator } = await mine();
  const blob = await operatorsApi.downloadDocument(operator.id, id);
  const name = operator.documents.find((document) => document.id === id)?.originalName ?? id;
  return { blob, name };
}

export async function removeCompanyDocument(id: string) {
  const { operator, user } = await mine();
  const saved = await operatorsApi.removeDocument(operator.id, id) as OperatorDetail;
  return toCompany(saved, user.id);
}

export async function resubmitApplication() {
  const { operator, user } = await mine();
  return toCompany(await operatorsApi.resubmit(operator.id) as OperatorDetail, user.id);
}

const toStation = (station: StationView): Station => ({
  id: station.id,
  name: station.name,
  code: station.code ?? '',
  type: station.type,
  city: station.city,
  region: station.region ?? '',
  address: station.address ?? '',
  phone: station.phone ?? '',
  status: station.status ?? 'active',
});

/**
 * INTEGRATION PLACEHOLDER: the first 100, the most the backend sends at once. The pages that use
 * this need to ask for more.
 */
/** Administrators give a company. Without one, they get the stations every company shares. */
export async function listOwnStations(company = '') {
  const stations = await everyPage((query) =>
    stationsApi.listManaged({ ...query, sort: 'city,name', ...ofCompany(company) }));
  const isShared = isAdminRole(currentViewer()?.role) && !company;
  return stations.filter((station) => !isShared || !station.operatorId).map(toStation);
}

/** Empty fields are left out of a new station, and cleared on an existing one. */
export async function saveStation(form: StationForm, id = '', company = '') {
  const text = (value: string) => value.trim() || (id ? null : undefined);
  const input = {
    name: form.name.trim(),
    code: form.code.trim().toUpperCase(),
    type: form.type,
    city: form.city.trim(),
    region: text(form.region),
    address: text(form.address),
    phone: text(form.phone),
  };
  const saved = id
    ? stationsApi.update(id, input)
    : stationsApi.create({ ...input, ...forCompany(company) } as Parameters<typeof stationsApi.create>[0]);
  return toStation(await renamingFields(saved, stationFields));
}

export async function setStationStatus(id: string, status: 'active' | 'inactive') {
  return toStation(await stationsApi.update(id, { status }));
}

export async function archiveStation(id: string) {
  await stationsApi.archive(id);
  return null;
}

export async function listStaff(): Promise<StaffMember[]> {
  const { operator, user } = await mine();
  const staff = await operatorsApi.listStaff(operator.id);
  // Removed staff stay in the list as closed accounts.
  return staff.filter((member) => member.status === 'active').map((member) => ({
    id: member.id,
    name: member.fullName,
    email: member.email,
    phone: member.phone,
    isOwner: member.isOwner,
    isYou: member.id === user.id,
  }));
}

/** The new person gets an email to choose a password. */
export async function addStaff(form: StaffForm): Promise<StaffMember> {
  const { operator } = await mine();
  const member = await operatorsApi.addStaff(operator.id, {
    fullName: form.name.trim(), email: form.email.trim(), phone: form.phone.trim(),
  });
  return {
    id: member.id,
    name: member.fullName,
    email: member.email,
    phone: member.phone,
    isOwner: false,
    isYou: false,
  };
}

export async function removeStaff(id: string) {
  const { operator } = await mine();
  await operatorsApi.removeStaff(operator.id, id);
  return null;
}

const toAgent = (agent: AgentView): Agent => ({
  id: agent.id,
  name: agent.user?.fullName ?? '',
  email: agent.user?.email ?? '',
  phone: agent.user?.phone ?? '',
  employeeId: agent.employeeId ?? '',
  station: agent.station ? { id: agent.station.id, name: agent.station.name } : null,
  status: agent.status,
  lastLoginAt: agent.user?.lastLoginAt ?? null,
});

/** The signed-in agent's own record and station. */
export async function getMyAgent(): Promise<MyAgent> {
  const agent = await agentsApi.getMine();
  return {
    employeeId: agent.employeeId ?? '',
    status: agent.status,
    operatorName: agent.operator?.name ?? '',
    station: agent.station
      ? {
        id: agent.station.id, name: agent.station.name, code: agent.station.code, city: agent.station.city,
      }
      : null,
  };
}

export async function listAgents(company = '') {
  return (await everyPage((query) =>
    agentsApi.list({ ...query, sort: 'createdAt', ...ofCompany(company) }))).map(toAgent);
}

export async function createAgent(form: AgentForm, company = '') {
  const agent = agentsApi.create({
    ...forCompany(company),
    fullName: form.name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    ...(form.employeeId.trim() && { employeeId: form.employeeId.trim() }),
    ...(form.stationId && { stationId: form.stationId }),
  });
  return toAgent(await renamingFields(agent, agentFields));
}

export async function updateAgent(id: string, { employeeId, stationId }: Pick<AgentForm, 'employeeId' | 'stationId'>) {
  const agent = agentsApi.update(id, {
    employeeId: employeeId.trim(),
    stationId: stationId || null,
  });
  return toAgent(await renamingFields(agent, agentFields));
}

export async function setAgentStatus(id: string, status: 'active' | 'inactive') {
  return toAgent(await agentsApi.update(id, { status }));
}

// ---- Administrators: operators, accounts and the audit log ----

const pageOf = <T>(items: T[], meta: PaginationMeta): Page<T> => ({
  items, total: meta.total, page: meta.page, pageCount: Math.max(1, meta.totalPages),
});

const toSummary = (operator: OperatorView): OperatorSummary => ({
  id: operator.id,
  name: operator.name,
  status: operator.status ?? 'approved',
  city: operator.address?.city ?? '',
  email: operator.email ?? '',
  phone: operator.phone ?? '',
  submittedAt: (operator.submittedAt as string | null | undefined) ?? null,
  documents: Array.isArray(operator.documents) ? operator.documents.length : null,
});

export async function listAdminOperators({ page = 1, status = '', search = '' } = {}) {
  const { items, meta } = await operatorsApi.list({
    page,
    limit: ADMIN_PAGE_SIZE,
    ...(status && { status: status as OperatorStatus }),
    ...(search.trim() && { search: search.trim() }),
  });
  return pageOf(items.map(toSummary), meta);
}

const addCompanyFields: Record<string, FieldRule> = {
  'company.name': used('companyName', 'agencyName', 'companyName'),
  'company.email': ['companyEmail', 'email'],
  'company.phone': ['companyPhone', 'phone'],
  'company.address.city': ['city', 'city'],
  'company.registrationNumber': ['registrationNumber', 'registrationNumber'],
  'owner.fullName': ['ownerName', 'name'],
  'owner.email': used('ownerEmail', 'emailUsed', 'email'),
  'owner.phone': used('ownerPhone', 'phoneUsed', 'phone'),
};

/** For a company that was checked already. It is approved at once, and its owner gets an email. */
export async function addCompany(form: AddCompanyForm): Promise<{ id: string }> {
  const registrationNumber = form.registrationNumber.trim();
  const { id } = await renamingFields(operatorsApi.add({
    company: {
      name: form.companyName.trim(),
      email: form.companyEmail.trim(),
      phone: form.companyPhone.trim(),
      address: { city: form.city.trim() },
      ...(registrationNumber && { registrationNumber }),
    },
    owner: {
      fullName: form.ownerName.trim(), email: form.ownerEmail.trim(), phone: form.ownerPhone.trim(),
    },
  }), addCompanyFields);
  return { id };
}

const toPerson = (user: Pick<PublicUser, 'id' | 'fullName' | 'email' | 'phone'>) => ({
  id: user.id, name: user.fullName, email: user.email, phone: user.phone,
});

/** A missing part, such as the staff of a pending application, leaves its list empty. */
const orEmpty = <T>(work: Promise<T>, empty: T) => work.catch(() => empty);

export async function getAdminOperator(id: string): Promise<OperatorReview> {
  const operator = await operatorsApi.get(id) as OperatorDetail;
  // Only an approved or suspended operator has staff, stations and agents.
  const working = operator.status === 'approved' || operator.status === 'suspended';
  const [owner, staff, stations, agents] = await Promise.all([
    orEmpty(usersApi.get(operator.owner), null),
    working ? orEmpty(operatorsApi.listStaff(id), []) : [],
    working ? orEmpty(everyPage((query) => stationsApi.listManaged({ ...query, operator: id })), []) : [],
    working ? orEmpty(everyPage((query) => agentsApi.list({ ...query, operator: id })), []) : [],
  ]);
  const { isOwner, ...company } = toCompany(operator, '');
  return {
    ...company,
    owner: owner && toPerson(owner),
    staff: staff.map((member) => ({
      ...toPerson(member), isOwner: member.isOwner, active: member.status === 'active',
    })),
    stations: stations.map((station) => ({
      id: station.id,
      name: station.name,
      code: station.code ?? '',
      city: station.city,
      active: station.status !== 'inactive',
    })),
    agents: agents.map((agent) => ({
      id: agent.id,
      name: agent.user?.fullName ?? '',
      station: agent.station?.name ?? null,
      active: agent.status === 'active',
    })),
    paymentInstructions: null,
  };
}

export async function openOperatorDocument(id: string, documentId: string) {
  const [operator, blob] = await Promise.all([
    operatorsApi.get(id) as Promise<OperatorDetail>,
    operatorsApi.downloadDocument(id, documentId),
  ]);
  const name = operator.documents.find((document) => document.id === documentId)?.originalName;
  return { blob, name: name ?? documentId };
}

const reasonFields: Record<string, FieldRule> = { reason: ['reason', 'reason'] };

export async function approveOperator(id: string) {
  await operatorsApi.approve(id);
  return getAdminOperator(id);
}

export async function rejectOperator(id: string, reason: string) {
  await renamingFields(operatorsApi.reject(id, reason.trim()), reasonFields);
  return getAdminOperator(id);
}

export async function suspendOperator(id: string, reason: string) {
  await renamingFields(operatorsApi.suspend(id, reason.trim()), reasonFields);
  return getAdminOperator(id);
}

export async function reactivateOperator(id: string) {
  await operatorsApi.reactivate(id);
  return getAdminOperator(id);
}

const toAdminUser = (user: PublicUser, operatorName: string | null = null): AdminUser => ({
  id: user.id,
  name: user.fullName,
  email: user.email,
  phone: user.phone,
  role: user.role,
  status: user.status,
  operatorId: user.operatorId,
  operatorName,
  emailVerified: user.emailVerified,
  phoneVerified: user.phoneVerified,
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
});

export async function listAdminUsers({
  page = 1, role = '', status = '', search = '',
}: Partial<UserFilters> = {}) {
  const [{ items, meta }, me, operators] = await Promise.all([
    usersApi.list({
      page,
      limit: ADMIN_PAGE_SIZE,
      ...(role && { role }),
      ...(status && { status }),
      ...(search.trim() && { search: search.trim() }),
    }),
    authApi.me(),
    orEmpty(everyPage((query) => operatorsApi.list(query)), []),
  ]);
  const names = new Map(operators.map((operator) => [operator.id, operator.name]));
  const users = items.map((user) => toAdminUser(user, user.operatorId ? names.get(user.operatorId) : null));
  return { ...pageOf(users, meta), you: me.id };
}

export async function getAdminUser(id: string) {
  const user = await usersApi.get(id);
  const operator = user.operatorId ? await orEmpty(operatorsApi.get(user.operatorId), null) : null;
  return toAdminUser(user, operator?.name ?? null);
}

export async function setUserStatus(id: string, status: AccountStatus, reason = '') {
  return toAdminUser(await usersApi.setStatus(id, status, reason.trim() || undefined));
}

export async function setUserRole(id: string, role: AssignableRole) {
  return toAdminUser(await usersApi.setRole(id, role));
}

const loginFields: Record<string, FieldRule> = {
  fullName: ['name', 'name'],
  email: used('email', 'emailUsed', 'email'),
  phone: used('phone', 'phoneUsed', 'phone'),
};

/**
 * Admins are made with POST /users, agents with POST /agents, and operator staff with the
 * operator's staff list. Each gets an email to choose a password.
 */
export async function addLogin(form: LoginForm) {
  const person = { fullName: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() };
  if ((form.role === 'operator' || form.role === 'agent') && !form.operatorId) {
    throw new ApiError('VALIDATION', 'Choose a company.', { fields: { operatorId: 'required' } });
  }
  let work: Promise<unknown>;
  if (form.role === 'agent') work = agentsApi.create({ ...person, operatorId: form.operatorId });
  else if (form.role === 'operator') work = operatorsApi.addStaff(form.operatorId, person);
  else work = usersApi.create({ ...person, role: form.role });
  const made = await renamingFields(work, loginFields);
  return { user: form.role === 'agent' ? null : toAdminUser(made as PublicUser), previewToken: null };
}

function toAuditEntry(entry: AuditLogEntry): AuditEntry {
  const actor = entry.actor as { fullName?: string; email?: string; role?: Role } | null | undefined;
  const details = entry.details && typeof entry.details === 'object'
    ? Object.entries(entry.details as Record<string, unknown>)
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([name, value]) => `${name}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
      .join(' · ')
    : '';
  return {
    id: entry.id,
    at: entry.createdAt,
    actorName: actor?.fullName ?? actor?.email ?? '',
    actorRole: actor?.role ?? (entry.actorRole as Role | null | undefined) ?? null,
    action: entry.action,
    target: entry.targetType ? `${entry.targetType} ${entry.targetId ?? ''}`.trim() : '',
    details,
  };
}

/** Days are Cameroon days, from the start of `from` to the end of `to`. */
export async function listAuditLog({
  page = 1, action = '', from = '', to = '',
}: Partial<AuditFilters> = {}) {
  const { items, meta } = await auditApi.list({
    page,
    limit: ADMIN_PAGE_SIZE,
    ...(action.trim() && { action: action.trim() }),
    ...(from && { from: toUtc(from, '00:00') }),
    ...(to && { to: addHours(toUtc(to, '00:00'), 24) }),
  });
  return pageOf(items.map(toAuditEntry), meta);
}

export async function getAdminOverview() {
  const [dashboard, log, settlements] = await Promise.all([
    analyticsApi.adminDashboard(),
    auditApi.list({ limit: 50 }),
    // The rest of the page does not need these.
    optional(commissionsApi.listSettlements({ limit: 1, status: 'submitted' })),
  ]);
  const { totals } = dashboard;
  const { operatorsByStatus: operators } = totals;
  return {
    stats: {
      users: totals.users,
      travelers: totals.usersByRole.passenger ?? 0,
      agencies: (operators.approved ?? 0) + (operators.suspended ?? 0),
      buses: totals.buses,
      trips: totals.trips,
      bookings: totals.bookings,
      revenue: totals.revenue.net,
      pendingPayments: dashboard.pendingPayments.count,
    },
    money: {
      net: dashboard.period.revenue.net,
      seats: dashboard.period.bookings.seatsSold,
      refundsDue: dashboard.pendingRefunds.amount,
      commission: dashboard.commission.outstanding,
    },
    waiting: {
      applications: operators.pending ?? 0,
      accounts: dashboard.paymentAccounts.awaitingVerification,
      settlements: settlements?.meta.total ?? 0,
      refunds: dashboard.pendingRefunds.count,
    },
    payments: dashboard.recentTransactions.slice(0, 5).map((payment) => ({
      id: payment.id,
      reference: payment.reference,
      company: payment.operator.name ?? '',
      method: methodOf(payment.method),
      amount: payment.amount,
      state: paymentState(payment.status),
      at: payment.createdAt,
    })),
    // Signing in would push the changes out of the list. The audit log has everything.
    log: log.items.filter(({ action }) => !action.startsWith('auth.login')).slice(0, 10).map(toAuditEntry),
  };
}

// ---- Platform settings, for super admins ----

export const getPlatformRules = (): Promise<PlatformRules> => settingsApi.get();

/** `version` is the one the change was made from. The backend refuses it if there is a newer one. */
export const savePlatformRules = (
  section: 'bookings' | 'security', rules: BookingRules | SecurityRules, version: number,
): Promise<PlatformRules> => (section === 'bookings'
  ? settingsApi.saveBookings(rules as BookingRules, version)
  : settingsApi.saveSecurity(rules as SecurityRules, version));

// ---- Notifications ----

/** One page, newest first, with how many are unread on all of them. */
export async function listNotifications(
  { page = 1, onlyUnread = false } = {},
): Promise<NotificationPage> {
  const [{ items, meta }, { unread }] = await Promise.all([
    notificationsApi.list({ page, limit: NOTIFICATION_PAGE_SIZE, ...(onlyUnread && { unread: true }) }),
    notificationsApi.countUnread(),
  ]);
  return { ...pageOf(items.map(toNotification), meta), unread };
}

/** Mark some notifications as read, or all of them. Returns the first page. */
export async function markNotificationsRead(ids: string[] | null = null) {
  await (ids ? Promise.all(ids.map(notificationsApi.markRead)) : notificationsApi.markAllRead());
  return listNotifications();
}

export async function getNotificationPreferences() {
  return toPreferences(await notificationsApi.getPreferences());
}

export async function saveNotificationPreferences(preferences: NotificationPreferences) {
  const changes = preferenceChanges(await getNotificationPreferences(), preferences);
  if (!changes) return preferences;
  return toPreferences(await notificationsApi.updatePreferences(changes));
}

/** For companies and administrators. */
export async function getEmailChoices(): Promise<EmailChoice[]> {
  return toEmailChoices(await notificationsApi.getPreferences());
}

export async function saveEmailChoices(choices: EmailChoice[]): Promise<EmailChoice[]> {
  const changes = emailChanges(await notificationsApi.getPreferences(), choices);
  if (!changes) return choices;
  return toEmailChoices(await notificationsApi.updatePreferences(changes));
}
