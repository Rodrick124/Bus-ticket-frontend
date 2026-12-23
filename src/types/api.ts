// Shapes the backend (/api/v1) sends and accepts. Its Swagger page at /api/v1/docs is the
// reference. Pages never use these directly: src/api/live.ts turns them into src/types/domain.ts.
import type { Role } from './domain.ts';

/** Every successful response. */
export interface Envelope<T> {
  success: true;
  message: string;
  data: T;
  meta: PaginationMeta | Record<string, unknown> | null;
}

/** One problem with one field, such as `{ field: 'email', message: 'Invalid email address' }`. */
export interface ErrorDetail {
  field?: string;
  message: string;
  code?: string;
}

/** Every failed response. The backend has no error codes, only the status and these fields. */
export interface ErrorBody {
  success: false;
  message: string;
  errors?: ErrorDetail[];
  requestId?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface Page<T> {
  items: T[];
  meta: PaginationMeta;
}

/** Query parameters every list endpoint takes. `sort` is like "-createdAt,name". */
export interface ListQuery {
  page?: number;
  limit?: number;
  sort?: string;
  search?: string;
}

export type AccountStatus = 'active' | 'suspended' | 'deactivated';

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: Role;
  status: AccountStatus;
  profileImage: string | null;
  operatorId: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /users/me adds the permissions of the user's role. */
export interface CurrentUser extends PublicUser {
  permissions: string[];
}

/** What register, login, refresh-token and change-password return. */
export interface SessionPayload {
  user: PublicUser;
  accessToken: string;
  accessTokenExpiresIn: number | string;
}

export interface RegisterInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}

/** Either an email or a phone number, not both. */
export type LoginInput = { password: string } & ({ email: string } | { phone: string });

export interface UpdateProfileInput {
  fullName?: string;
  email?: string;
  phone?: string;
  /** Needed to change the email or the phone. */
  currentPassword?: string;
}

/** Only these roles can be given through /users. Operators and agents come from their own flows. */
export type AssignableRole = 'passenger' | 'admin' | 'super_admin';

export interface UserQuery extends ListQuery {
  role?: Role;
  status?: AccountStatus;
  operator?: string;
  emailVerified?: boolean;
}

export interface CreateUserInput {
  fullName: string;
  email: string;
  phone: string;
  role: AssignableRole;
}

export interface Address {
  street?: string;
  city: string;
  region?: string;
  country?: string;
}

export type OperatorStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

/** The fields filled in later workstreams are typed loosely until the pages that use them exist. */
export interface OperatorView {
  id: string;
  name: string;
  slug?: string;
  description?: string | null;
  email?: string;
  phone?: string;
  address?: Address;
  logo?: string | null;
  status?: OperatorStatus;
  [field: string]: unknown;
}

/** What the company's staff, the applicant and administrators see. */
export interface OperatorDetail extends OperatorView {
  email: string;
  phone: string;
  address: Address & { street?: string | null; region?: string | null };
  logo: string | null;
  registrationNumber: string | null;
  taxId: string | null;
  status: OperatorStatus;
  /** The applicant's user ID. */
  owner: string;
  documents: {
    id: string;
    type: OperatorDocumentType;
    originalName: string;
    mimeType: string;
    size: number;
    uploadedAt: string;
  }[];
  submittedAt: string | null;
  rejectionReason: string | null;
  suspensionReason: string | null;
}

export interface ApplyOperatorInput {
  name: string;
  description?: string;
  email: string;
  phone: string;
  address: Address;
  registrationNumber?: string;
  taxId?: string;
}

export interface OperatorQuery extends ListQuery {
  status?: OperatorStatus;
  city?: string;
}

export interface StaffInput {
  fullName: string;
  email: string;
  phone: string;
}

export type StationType = 'terminal' | 'agency' | 'stop';

export type OperatorDocumentType =
  | 'business_registration' | 'tax_certificate' | 'transport_license' | 'insurance' | 'identity'
  | 'other';

export interface StationView {
  id: string;
  name: string;
  code?: string;
  type: StationType;
  city: string;
  region?: string | null;
  address?: string | null;
  phone?: string | null;
  operatorId?: string | null;
  status?: 'active' | 'inactive';
  [field: string]: unknown;
}

export interface StationInput {
  name: string;
  code: string;
  type?: StationType;
  city: string;
  region?: string;
  address?: string;
  location?: { lat: number; lng: number };
  phone?: string;
  operatorId?: string | null;
}

export interface StationQuery extends ListQuery {
  city?: string;
  type?: StationType;
  operator?: string;
  status?: 'active' | 'inactive';
}

export interface AgentView {
  id: string;
  status: 'active' | 'inactive';
  employeeId: string | null;
  user: Pick<PublicUser, 'id' | 'fullName' | 'email' | 'phone' | 'status' | 'profileImage'
    | 'lastLoginAt'> | null;
  operator: { id: string; name: string; slug: string; status: OperatorStatus } | null;
  station: { id: string; name: string; code: string; city: string } | null;
  deactivatedAt: string | null;
}

export interface AgentInput {
  fullName: string;
  email: string;
  phone: string;
  stationId?: string;
  employeeId?: string;
  operatorId?: string;
}

export interface AgentQuery extends ListQuery {
  station?: string;
  status?: 'active' | 'inactive';
  operator?: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actor?: unknown;
  targetType?: string;
  targetId?: string | null;
  createdAt: string;
  [field: string]: unknown;
}

export interface AuditQuery extends ListQuery {
  actor?: string;
  action?: string;
  targetType?: string;
  targetId?: string;
  operator?: string;
  /** ISO dates. */
  from?: string;
  to?: string;
}

export type BusStatus = 'active' | 'inactive' | 'maintenance';

export interface BusView {
  id: string;
  name: string;
  type: string;
  registrationNumber?: string;
  status?: BusStatus;
  amenities?: string[];
  [field: string]: unknown;
}

export interface BusQuery extends ListQuery {
  status?: BusStatus;
  type?: string;
  amenity?: string;
  operator?: string;
}

export interface StationRef {
  id: string;
  name: string;
  code?: string | null;
  city: string;
  type: StationType;
}

export interface RouteEndpoint {
  city: string;
  station: StationRef | null;
}

export interface RouteView {
  id: string;
  operatorId: string;
  operator: { id: string; name: string; slug: string; logo: string | null } | null;
  name: string;
  origin: RouteEndpoint;
  destination: RouteEndpoint;
  stops: (RouteEndpoint & {
    id: string;
    order: number;
    distanceFromOriginKm: number | null;
    minutesFromOrigin: number | null;
    allowBoarding: boolean;
    allowDropping: boolean;
  })[];
  distanceKm: number;
  estimatedDurationMinutes: number;
  status: 'active' | 'inactive';
}

export interface RouteQuery extends ListQuery {
  from?: string;
  to?: string;
  operator?: string;
  status?: 'active' | 'inactive';
}

export type ServerNotificationType =
  | 'welcome' | 'booking_confirmed' | 'payment_successful' | 'payment_failed' | 'ticket_issued'
  | 'trip_reminder' | 'trip_changed' | 'trip_cancelled' | 'refund_completed';

/** The backend writes `title` and `body` in English only. */
export interface ServerNotification {
  id: string;
  type: ServerNotificationType;
  title: string;
  body: string;
  data: Record<string, unknown>;
  read: boolean;
  createdAt: string;
}

export interface NotificationPreference {
  type: ServerNotificationType;
  label: string;
  channels: { in_app: boolean; email: boolean; sms: boolean };
}

export type NotificationChanges =
  Partial<Record<ServerNotificationType, Partial<NotificationPreference['channels']>>>;
