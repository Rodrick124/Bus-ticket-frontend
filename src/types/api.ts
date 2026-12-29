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

/** Every failed response. Only a few of the `errors` have a code. */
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

/** Of the emails, text messages, notifications and tickets the backend writes. */
export type Language = 'fr' | 'en';

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: Role;
  status: AccountStatus;
  language: Language;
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
  /** French when it is left out. */
  language?: Language;
}

/** Either an email or a phone number, not both. */
export type LoginInput = { password: string } & ({ email: string } | { phone: string });

export interface UpdateProfileInput {
  fullName?: string;
  email?: string;
  phone?: string;
  language?: Language;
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

/** POST /admin/operators: approved at once. The owner gets an email to choose a password. */
export interface AddOperatorInput {
  company: Omit<ApplyOperatorInput, 'description' | 'taxId'>;
  owner: { fullName: string; email: string; phone: string };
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

export type BusType = 'standard' | 'vip' | 'executive' | 'luxury';

export interface BusView {
  id: string;
  name: string;
  type: BusType;
  registrationNumber: string;
  manufacturer: string | null;
  model: string | null;
  capacity: number;
  totalSeats: number;
  bookableSeats: number;
  bookableByClass: Partial<Record<SeatClass, number>>;
  amenities: string[];
  images: { id: string; url: string }[];
  status: BusStatus;
  statusReason: string | null;
  /** Only when asking for one bus. */
  seatLayout?: BusSeatLayout;
}

export interface BusSeatLayout {
  rows: number;
  columns: number;
  aisleColumns: number[];
  numbering: 'sequential' | 'row-letter';
  seats: { number: string; row: number; column: number; class: SeatClass; available: boolean }[];
}

/** The backend works out the seats from this. `capacity` must be the number of seats. */
export interface SeatLayoutOptions {
  aisleColumns: number[];
  /** Rows with a seat in the aisle, such as a back bench. */
  aisleSeatRows: number[];
  numbering: 'sequential' | 'row-letter';
  unavailableSeats: string[];
  seatClasses: { class: SeatClass; rows: number[] }[];
}

export interface SeatGrid {
  capacity: number;
  rows: number;
  columns: number;
}

export interface BusInput {
  name: string;
  registrationNumber: string;
  type: BusType;
  /** Null clears these two. */
  manufacturer?: string | null;
  model?: string | null;
  amenities: string[];
  /** For administrators, who must say whose it is. Staff always add to their own company. */
  operatorId?: string;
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

/** GET /routes/popular. */
export interface PopularRouteView {
  from: string;
  to: string;
  operatorCount: number;
  lowestFare: number;
  currency: string;
  nextDeparture: string;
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

export type EndpointInput = { stationId: string } | { city: string };

export interface StopInput {
  /** Of a stop the route already has. */
  id?: string;
  stationId: string;
  distanceFromOriginKm?: number;
  minutesFromOrigin?: number;
  allowBoarding: boolean;
  allowDropping: boolean;
}

export interface RouteInput {
  /** Null goes back to a name made from the cities. */
  name?: string | null;
  origin: EndpointInput;
  destination: EndpointInput;
  distanceKm: number;
  estimatedDurationMinutes: number;
  /** For administrators, who must say whose it is. Staff always add to their own company. */
  operatorId?: string;
}

export interface RouteQuery extends ListQuery {
  from?: string;
  to?: string;
  operator?: string;
  status?: 'active' | 'inactive';
}

export type ServerNotificationType =
  | 'welcome' | 'booking_confirmed' | 'payment_successful' | 'payment_failed' | 'ticket_issued'
  | 'trip_reminder' | 'trip_changed' | 'trip_cancelled' | 'refund_completed'
  | 'operator_new_booking' | 'operator_booking_cancelled' | 'operator_refund_due'
  | 'operator_status_changed' | 'admin_application' | 'admin_payment_account' | 'admin_settlement';

/** `title` and `body` are in the language the person's account had when it was sent. */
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

// ---- Schedules ----

export type Recurrence =
  | { type: 'weekly'; daysOfWeek: number[] }
  | { type: 'dates'; dates: string[] };

export interface ScheduleView {
  id: string;
  name: string | null;
  route: { id: string; name: string } | null;
  bus: { id: string; name: string; registrationNumber: string } | null;
  departureTime: string;
  durationMinutes: number | null;
  recurrence: Recurrence;
  validFrom: string | null;
  validUntil: string | null;
  fares: Fares;
  segmentFares?: SegmentFareView[];
  bookingOpensDaysBefore: number;
  bookingClosesMinutesBefore: number;
  status: 'active' | 'inactive';
  /** The last day that has its trips. */
  generatedUntil: string | null;
}

export interface ScheduleInput {
  name?: string;
  busId: string;
  departureTime: string;
  /** Null uses the route's own time. */
  durationMinutes: number | null;
  recurrence?: Recurrence;
  validFrom?: string;
  validUntil?: string | null;
  fares: Fares;
  /** Replaces the whole list. */
  segmentFares?: SegmentFareView[];
  bookingOpensDaysBefore: number;
  bookingClosesMinutesBefore: number;
  /** For administrators, who must say whose it is. Staff always add to their own company. */
  operatorId?: string;
}

export interface GeneratedTrips {
  from: string;
  to: string;
  created: unknown[];
  skippedExisting: unknown[];
  skippedPast: unknown[];
  conflicts: { serviceDate: string; reason: string }[];
}

// ---- Trips and seats ----

export type SeatClass = 'standard' | 'premium' | 'vip';
export type Fares = Partial<Record<SeatClass, number>>;

/**
 * The price between two cities on the way. Without one, a part of the route costs its share of the
 * whole price, by distance. Classes without a price can come as null.
 */
export interface SegmentFareView {
  fromCity: string;
  toCity: string;
  fares: Partial<Record<SeatClass, number | null>>;
}

export interface TripPointView {
  key: string;
  order: number;
  city: string;
  stationId: string | null;
  stationName: string | null;
  scheduledAt: string;
  /** With any delay added. */
  expectedAt: string;
  allowBoarding: boolean;
  allowDropping: boolean;
}

/** The part of a trip one passenger takes. */
export interface SegmentView {
  boarding: TripPointView;
  dropping: TripPointView;
  durationMinutes: number;
  fares: Fares;
  lowestFare: number;
}

export type TripStatus =
  | 'scheduled' | 'delayed' | 'boarding' | 'departed' | 'in_transit' | 'completed' | 'cancelled';

/** One trip in the operator's own list. */
export interface ManagedTripView {
  id: string;
  operatorId: string;
  routeName: string;
  serviceDate: string;
  departureAt: string;
  expectedDepartureAt: string;
  status: TripStatus;
  delayMinutes: number;
  statusReason: string | null;
  bus: { id: string; name: string; registrationNumber: string; type: BusType };
  fares: Fares;
  /** Only when one trip is asked for. */
  segmentFares?: SegmentFareView[];
  points?: { city: string; allowBoarding: boolean; allowDropping: boolean }[];
  bookableSeats: number;
  bookedSeats: number;
  bookingEnabled: boolean;
}

export interface TripInput {
  routeId: string;
  busId: string;
  date: string;
  departureTime: string;
  fares: Fares;
  segmentFares?: SegmentFareView[];
  /** For administrators, who must say whose it is. Staff always add to their own company. */
  operatorId?: string;
}

/** `reason` is needed for a delay or a cancellation, and `delayMinutes` for a delay. */
export interface TripStatusInput {
  status: Exclude<TripStatus, 'scheduled'>;
  reason?: string;
  delayMinutes?: number;
}

/**
 * What the public sees. The trip's own staff and administrators get the management record instead,
 * with `operatorId` for the operator and the amenities beside the bus.
 */
export interface TripView {
  id: string;
  operator?: { id: string; name: string; slug: string; logo: string | null } | null;
  operatorId?: string;
  routeName: string;
  serviceDate: string;
  departureAt: string;
  arrivalAt: string;
  status: TripStatus;
  delayMinutes: number;
  statusReason: string | null;
  bus: { name: string; registrationNumber: string; type: string; amenities?: string[] };
  amenities?: string[];
  availableSeats: number;
  bookable: boolean;
  /** Only when asking for one trip. */
  points?: TripPointView[];
  segment?: SegmentView;
}

export interface TripSearchQuery {
  from: string;
  to: string;
  date: string;
  passengers: number;
  page?: number;
  limit?: number;
}

/** Both or neither. Without them the server uses the whole journey. */
export interface SegmentQuery {
  from?: string;
  to?: string;
}

export interface SeatMapView {
  tripId: string;
  segment: SegmentView;
  /** Column 1 is on the driver's side, and row 1 is at the front. */
  layout: { rows: number; columns: number; aisleColumns: number[] };
  seats: {
    number: string;
    row: number;
    column: number;
    class: SeatClass;
    status: 'available' | 'locked' | 'reserved' | 'booked' | 'unavailable';
    heldByYou: boolean;
    price: number | null;
  }[];
  summary: { available: number };
  bookable: boolean;
  notBookableReason: string | null;
  lockPolicy: { ttlSeconds: number; maxSeats: number; maxExtensions: number };
}

export interface SeatLockView {
  id: string;
  tripId: string;
  status: string;
  seats: { number: string; class: SeatClass; price: number }[];
  totalPrice: number;
  expiresAt: string;
  secondsLeft: number;
  extensionsLeft: number;
}

/** The token is sent only once, when the seats are locked. */
export interface NewSeatLock extends SeatLockView {
  lockToken: string;
}

// ---- Bookings, payments, refunds and tickets ----

export type ServerPaymentMethod = 'mtn_momo' | 'orange_money' | 'card' | 'cash';
export type OnlinePaymentMethod = Exclude<ServerPaymentMethod, 'cash'>;

export interface BookingPoint {
  key: string;
  city: string;
  stationName: string | null;
  scheduledAt: string;
}

export interface BookingView {
  id: string;
  reference: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'completed' | 'expired' | 'refunded';
  paymentStatus: 'unpaid' | 'paid' | 'partially_refunded' | 'refunded';
  tripId: string;
  operatorId: string;
  /** The passenger's account. Null for a booking made at the counter. */
  userId: string | null;
  createdById: string;
  channel?: 'online' | 'counter';
  trip: { operatorName?: string; busName?: string };
  from: BookingPoint;
  to: BookingPoint;
  passengers: {
    seat: string;
    seatClass: SeatClass;
    price: number;
    fullName: string;
    phone?: string | null;
    idNumber?: string | null;
  }[];
  contact: { fullName: string; phone: string | null; email: string | null };
  totalAmount: number;
  /** Set only while the booking waits for payment. */
  paymentDeadline: string | null;
  payment: {
    paymentId?: string; method: ServerPaymentMethod; amount: number; recordedAt: string;
  } | null;
  refundedAmount: number;
  /** Until then, passengers can cancel a paid booking themselves. */
  selfServiceUntil: string;
  refundIfCancelledNow: { percent: number; amount: number } | null;
  ticketId: string | null;
  cancellationReason: string | null;
  /** `by` is a user ID, or null for the server itself. */
  statusHistory?: { status: string; at: string; by: string | null; reason: string | null }[];
  createdAt: string;
}

export interface NewBookingInput {
  lockId: string;
  passengers: { seat: string; fullName: string; idNumber?: string }[];
  contact: { fullName: string; phone: string; email?: string };
  /** At the counter: the customer paid now. Without it, the booking waits for payment. */
  paymentMethod?: 'cash';
  /** At the counter only. Passengers get the language of their account. */
  language?: Language;
}

export interface BookingQuery extends ListQuery {
  /** For administrators: one company. */
  operator?: string;
  status?: BookingView['status'];
  trip?: string;
  /** Of the contact or a passenger. Must be a whole number. */
  phone?: string;
  /** Days of travel. */
  dateFrom?: string;
  dateTo?: string;
  /** `upcoming` starts with the soonest. */
  when?: 'upcoming' | 'past';
}

export interface PaymentView {
  id: string;
  reference: string;
  bookingId: string;
  userId: string | null;
  initiatedBy: string;
  method: ServerPaymentMethod;
  amount: number;
  status: 'initiated' | 'pending' | 'successful' | 'failed' | 'cancelled' | 'refunded'
    | 'partially_refunded';
  nextAction: {
    type: 'approve_on_phone' | 'redirect';
    url?: string | null;
    /** Only while the backend uses pretend payment providers. */
    simulateUrl?: string;
  } | null;
  completedAt: string | null;
  /** `refund_due` when the money arrived too late for the booking. */
  settlement: 'booking_confirmed' | 'refund_due' | null;
  operatorId?: string;
  payerPhone?: string | null;
  failureReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentQuery extends ListQuery {
  status?: PaymentView['status'];
  method?: ServerPaymentMethod;
  booking?: string;
  operator?: string;
  /** The whole reference. */
  reference?: string;
  /** The days the payments were started. */
  dateFrom?: string;
  dateTo?: string;
}

export interface RefundQuery extends ListQuery {
  status?: RefundView['status'];
  booking?: string;
  operator?: string;
}

export interface RefundView {
  id: string;
  reference?: string;
  paymentId?: string;
  bookingId: string;
  amount: number;
  /** Why the money goes back, such as `trip_cancelled`. */
  reason?: string;
  failureReason?: string | null;
  createdAt?: string;
  /** `awaiting_payout`: staff must hand the money over. */
  status: string;
  method?: ServerPaymentMethod;
}

export interface TicketView {
  id: string;
  ticketNumber: string;
  status: 'valid' | 'used' | 'cancelled' | 'refunded' | 'expired';
  bookingId: string;
  bookingReference: string;
  tripId: string;
  operatorName: string | null;
  from: BookingPoint & { expectedAt: string };
  to: BookingPoint & { expectedAt: string };
  seats: { seat: string; fullName: string; boarding: { at: string } | null }[];
  amountPaid: number;
  paymentStatus: BookingView['paymentStatus'];
  /** What the QR code holds, while the ticket can be used. Only when asking for one ticket. */
  qrCode?: string | null;
}

export interface TicketCheckView {
  valid: boolean;
  canBoard: boolean;
  result: string;
  ticket: TicketView | null;
}

// ---- Dashboards and reports ----

interface DashboardTrip {
  id: string;
  routeName: string;
  departureAt: string;
  expectedDepartureAt: string;
  status: TripStatus;
  bus: { name: string; registrationNumber: string };
  bookedSeats: number;
  bookableSeats: number;
}

/** The signed-in person's own counter work on one day. */
export interface AgentDashboardView {
  date: string;
  sales: { bookings: number; seatsSold: number };
  cash: { received: number; refundsPaidOut: number; inHand: number };
  mobileMoney: { received: number };
  /** Departures from the agent's station, or all of the company's without a station. */
  trips: (DashboardTrip & { scheduledAt: string; expectedAt: string; boardedSeats: number })[];
}

export interface OperatorDashboardView {
  operator: { id: string; name: string; status: OperatorStatus } | null;
  bookings: { total: number; paid: number; seatsSold: number };
  revenue: {
    gross: number;
    refunds: number;
    net: number;
    byMethod: { method: ServerPaymentMethod; gross: number; refunds: number; net: number }[];
  };
  /** Those that leave in the same days. `rate` is in percent. */
  trips: {
    trips: number; cancelledTrips: number; bookedSeats: number; bookableSeats: number; rate: number;
  };
  /** Without archived ones. */
  fleet: { total: number; byStatus: Partial<Record<string, number>> };
  upcomingTrips: DashboardTrip[];
  pendingRefunds: { count: number; amount: number };
  /** What the company owes the platform now. */
  commission: { outstanding: number };
  paymentAccounts: { id: string; status: string }[];
}

/** The whole platform. `period` covers the last 30 days. */
export interface AdminDashboardView {
  totals: {
    users: number;
    usersByRole: Partial<Record<Role, number>>;
    operatorsByStatus: Partial<Record<OperatorStatus, number>>;
    /** Without archived ones. */
    buses: number;
    /** Trips and bookings of every status, from the start. */
    trips: number;
    bookings: number;
    revenue: { gross: number; refunds: number; net: number };
  };
  period: {
    revenue: { gross: number; refunds: number; net: number };
    bookings: { total: number; seatsSold: number };
  };
  commission: { outstanding: number };
  paymentAccounts: { awaitingVerification: number };
  pendingPayments: { count: number; amount: number };
  pendingRefunds: { count: number; amount: number };
  recentTransactions: {
    id: string;
    reference: string;
    bookingId: string;
    operator: { id: string; name: string | null };
    method: ServerPaymentMethod;
    amount: number;
    status: PaymentView['status'];
    createdAt: string;
  }[];
}

export interface ReportQuery {
  /** For administrators: one company. */
  operator?: string;
  dateFrom: string;
  dateTo: string;
  period?: 'day' | 'week' | 'month';
  limit?: number;
}

/** The rows of each report, by its name in the address. */
export interface ReportRows {
  revenue: { period: string; payments: number; gross: number; refunds: number; net: number };
  'payment-methods': {
    method: ServerPaymentMethod; payments: number; gross: number; refunds: number; net: number;
  };
  /** A cancelled booking whose money went back counts under `refunded` instead. */
  bookings: {
    period: string; bookings: number; seats: number; cancelled: number; refunded: number;
    expired: number;
  };
  routes: { from: string; to: string; bookings: number; seats: number; fares: number };
  /** Trips that leave in the range and sold seats, the most sold first. */
  trips: {
    tripId: string; routeName: string; operator: string; status: TripStatus | null;
    /** Local date and time as text. */
    departure: string;
    bookings: number; seats: number; fares: number;
    bookableSeats: number | null;
    /** In percent. */
    occupancy: number | null;
  };
  cancellations: { cause: string; bookings: number; seats: number; refunded: number };
  /** Counter work: every active agent, and anyone else who sold, took cash or checked tickets. */
  agents: {
    agentId: string | null; fullName: string | null; stationName: string | null;
    bookings: number; seats: number; cashCollected: number; cashRefunded: number;
    ticketsChecked: number; lastActiveAt: string | null;
  };
  /** For administrators: one row for each company, those with the most income first. */
  operators: {
    operatorId: string; operator: string | null; bookings: number; seats: number;
    cancelledBookings: number; gross: number; refunds: number; net: number; trips: number;
    /** In percent. */
    occupancy: number;
  };
}

export interface ReportView<Name extends keyof ReportRows> {
  rows: ReportRows[Name][];
  totals?: Record<string, number>;
}
