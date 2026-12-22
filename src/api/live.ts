// The parts of the page API that the backend already serves: accounts and sessions. They return
// the same shapes as the demo (src/api/mock.js), so pages work with either. Everything else still
// comes from the demo; see src/api/index.js and API_DOCS.md.
import { isStaffRole } from '../constants/permissions.ts';
import { authApi } from '../services/auth.api.ts';
import { placeId } from '../domain/search.ts';
import { agentsApi } from '../services/agents.api.ts';
import { operatorsApi } from '../services/operators.api.ts';
import { routesApi } from '../services/routes.api.ts';
import { stationsApi } from '../services/stations.api.ts';
import { usersApi } from '../services/users.api.ts';
import type {
  AgentView, ApplyOperatorInput, OperatorDetail, PublicUser, StationView,
} from '../types/api.ts';
import type { MyAgent } from '../types/agent.ts';
import type { User } from '../types/domain.ts';
import type {
  Agent, AgentForm, Company, CompanyForm, DocumentType, StaffForm, StaffMember, Station,
  StationForm,
} from '../types/operator.ts';
import { ApiError, type RequestError } from './error.ts';
import { previewAdoptUser } from './mock.js';

/**
 * INTEGRATION PLACEHOLDER: trips, bookings, buses and schedules in the operator dashboard are still
 * the demo's sample agency, whatever operator the staff member works for. The company, stations,
 * staff and agents pages use `operatorId`.
 */
const DEMO_AGENCY = 'demo-1';

function toUser(user: PublicUser, previousEmail?: string): User {
  const result: User = {
    name: user.fullName,
    email: user.email,
    phone: user.phone,
    verified: user.emailVerified,
    role: user.role,
    agencyId: isStaffRole(user.role) ? DEMO_AGENCY : null,
    operatorId: user.operatorId,
    avatar: user.profileImage,
    phoneVerified: user.phoneVerified,
  };
  previewAdoptUser(result, previousEmail);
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
  name, email, phone, password,
}: { name: string; email: string; phone: string; password: string }) {
  const user = await renamingPassword(authApi.register({
    fullName: name.trim(), email: email.trim(), phone: phone.trim(), password,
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
  }), current.email);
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

// Public information about operators and stations comes from the backend. Trips and fares do not
// yet (backend module 6), so the operator page lists routes without prices.

export async function listOperators() {
  const { items } = await operatorsApi.list({ limit: 100, sort: 'name' });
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
    routesApi.listPublic({ operator: id, limit: 100 }),
  ]);
  return {
    id: operator.id,
    name: operator.name,
    description: operator.description ?? null,
    city: operator.address?.city ?? null,
    logo: operator.logo ?? null,
    routeCount: routes.meta.total,
    routes: routes.items.map((route) => ({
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
  const { items } = await stationsApi.listPublic({ limit: 100 });
  return items.map((station) => ({
    id: station.id, name: station.name, city: placeId(station.city), type: station.type,
  }));
}

// The operator's company, stations, staff and agents. The backend checks who may change what; the
// pages show only what the role can use.

/**
 * Field errors from the backend under the forms' names. `rules` gives, for each backend field, the
 * form field and the validation code; a function gets the HTTP status.
 */
type FieldRule = [string, string] | ((status: number) => [string, string]);

async function renamingFields<T>(work: Promise<T>, rules: Record<string, FieldRule>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ApiError && Object.keys(error.fields).length) {
      const status = Number(error.details.status);
      const fields: Record<string, string> = {};
      for (const [name, code] of Object.entries(error.fields)) {
        const rule = rules[name];
        const [field, message] = typeof rule === 'function' ? rule(status) : rule ?? [name, code];
        fields[field] ??= message;
      }
      error.fields = fields;
    }
    throw error;
  }
}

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
 * INTEGRATION PLACEHOLDER: the first 100, the most the backend sends at once. Companies with more
 * stations or agents need the pages to ask for more.
 */
const ALL = { limit: 100 };

export async function listOwnStations() {
  const { items } = await stationsApi.listManaged({ ...ALL, sort: 'city,name' });
  return items.map(toStation);
}

/** Empty fields are left out of a new station, and cleared on an existing one. */
export async function saveStation(form: StationForm, id = '') {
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
    : stationsApi.create(input as Parameters<typeof stationsApi.create>[0]);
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

export async function listAgents() {
  const { items } = await agentsApi.list({ ...ALL, sort: 'createdAt' });
  return items.map(toAgent);
}

export async function createAgent(form: AgentForm) {
  const agent = agentsApi.create({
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
