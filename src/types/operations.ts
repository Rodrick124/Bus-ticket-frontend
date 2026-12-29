// What the staff pages work with when the backend is connected: buses, routes, schedules, trips,
// bookings and sales. src/api/liveOperations.ts and src/api/liveCounter.ts return these shapes.
import type {
  BusStatus, BusType, Fares, GeneratedTrips, SeatClass, TripStatus,
} from './api.ts';
import type {
  Booking, IsoTime, LocalDate, PaymentMethod, Place, Trip,
} from './domain.ts';

export type { BusStatus, BusType, Fares, SeatClass, TripStatus };

export const BUS_TYPES: readonly BusType[] = ['standard', 'vip', 'executive', 'luxury'];
export const BUS_STATUSES: readonly BusStatus[] = ['active', 'maintenance', 'inactive'];
/** From the cheapest to the dearest, usually. */
export const SEAT_CLASSES: readonly SeatClass[] = ['standard', 'premium', 'vip'];
/** The names in src/i18n, under `amenities`. */
export const AMENITY_NAMES = [
  'airConditioning', 'reclining', 'charging', 'luggage', 'wifi', 'entertainment', 'toilet',
] as const;
/** The backend keeps at most this many pictures of a bus. */
export const MAX_BUS_PHOTOS = 10;

// ---- Buses ----

export interface FleetBus {
  id: string;
  name: string;
  plate: string;
  type: BusType;
  manufacturer: string;
  model: string;
  amenities: string[];
  photos: { id: string; url: string }[];
  status: BusStatus;
  statusReason: string;
  /** All seats, and those that can be sold. */
  seats: number;
  sellable: number;
  /** The classes of the seats that can be sold. Each needs a price. */
  classes: SeatClass[];
}

export type BusForm = Pick<FleetBus,
  'name' | 'plate' | 'type' | 'manufacturer' | 'model' | 'amenities'> & {
  /** For a new bus: a standard seat plan. Empty for the usual plan of its class. */
  seatModel?: string;
};

/** A seat plan as the editor draws it: one aisle, and classes from the front of the bus. */
export interface SeatPlan {
  rows: number;
  driverSide: number;
  doorSide: number;
  backBench: boolean;
  /** Numbers of the seats that are not sold. */
  blocked: string[];
  /** Rows of VIP seats at the front, and premium rows behind them. */
  vipRows: number;
  premiumRows: number;
}

// ---- Routes ----

/** Where a route starts or ends. Older routes can have a city without a station. */
export interface RouteEnd {
  stationId: string | null;
  name: string;
  city: string;
}

export interface RouteStop {
  /** Missing for a stop that is not saved yet. */
  id?: string;
  stationId: string;
  name: string;
  city: string;
  km: number | null;
  minutes: number | null;
  boarding: boolean;
  dropping: boolean;
}

export interface OperatorRoute {
  id: string;
  name: string;
  origin: RouteEnd;
  destination: RouteEnd;
  stops: RouteStop[];
  distanceKm: number;
  durationMinutes: number;
  status: 'active' | 'inactive';
}

export interface RouteStopForm {
  id?: string;
  stationId: string;
  /** Empty when unknown; the backend then estimates the time. */
  km: string;
  minutes: string;
  boarding: boolean;
  dropping: boolean;
}

export interface RouteForm {
  /** Empty for a name made from the cities. */
  name: string;
  /** A station's ID, or `city:Douala` for an end without a station. */
  origin: string;
  destination: string;
  distanceKm: string;
  durationMinutes: string;
  stops: RouteStopForm[];
}

/** A station a route can use: the company's own, or one shared by all companies. */
export interface StationChoice {
  id: string;
  name: string;
  city: string;
}

// ---- Schedules ----

export interface OperatorSchedule {
  id: string;
  name: string;
  route: { id: string; name: string };
  bus: { id: string; name: string; plate: string };
  time: string;
  durationMinutes: number | null;
  /** Days of the week, 0 for Sunday. Empty when it runs on chosen dates only. */
  days: number[];
  dates: LocalDate[];
  from: LocalDate | null;
  until: LocalDate | null;
  fares: Fares;
  parts: PartFare[];
  opensDays: number;
  closesMinutes: number;
  status: 'active' | 'inactive';
  tripsUntil: LocalDate | null;
}

export type FareForm = Record<SeatClass, string>;

/** A price of its own for part of a route, between two of its cities. */
export interface PartFare { from: string; to: string; fares: Fares }
export interface PartFareForm { from: string; to: string; fares: FareForm }

export interface ScheduleForm {
  routeId: string;
  busId: string;
  time: string;
  /** Empty uses the route's own time. */
  durationMinutes: string;
  /** Every week, or only on chosen dates. */
  runs: 'weekly' | 'dates';
  days: number[];
  dates: string[];
  from: string;
  until: string;
  fares: FareForm;
  parts: PartFareForm[];
  opensDays: string;
  closesMinutes: string;
}

export interface TripsMade {
  created: number;
  conflicts: GeneratedTrips['conflicts'];
}

// ---- Trips ----

export interface StaffTrip {
  id: string;
  /** Not for agents, who only see their own company's trips. */
  companyId?: string;
  /** The name of the route. */
  name: string;
  departure: IsoTime;
  expected: IsoTime;
  status: TripStatus;
  delayMinutes: number;
  reason: string | null;
  busName: string;
  plate: string;
  booked: number | null;
  sellable: number | null;
}

export interface TripForm {
  routeId: string;
  busId: string;
  date: string;
  time: string;
  fares: FareForm;
}

/** One booking on the passenger list. */
export interface ManifestRow {
  reference: string;
  name: string;
  phone: string;
  passengers: { seat: string; name: string; idNumber: string; boarded: boolean }[];
  from: string;
  to: string;
  status: Booking['status'];
  total: number;
  /** Missing until the booking is paid. */
  ticketNumber: string | null;
}

export interface Manifest {
  trip: StaffTrip;
  rows: ManifestRow[];
  createdAt: IsoTime;
  /** Only for people who may change trips. */
  manage: {
    companyId: string;
    busId: string;
    fares: Fares;
    parts: PartFare[];
    /** The cities on the way, for prices of a part of the route. */
    points: RoutePoint[];
    onSale: boolean;
  } | null;
}

/** A city on the way, and whether passengers can get on and off there. */
export interface RoutePoint { city: string; boarding: boolean; dropping: boolean }

export interface TripStop {
  city: Place;
  boarding: boolean;
  dropping: boolean;
}

/** One trip to sell seats on, between two of its stops. */
export interface CounterTrip {
  trip: Trip;
  stops: TripStop[];
}

// ---- Bookings ----

export interface StaffRefund {
  id: string;
  amount: number;
  /** `payout`: staff must give the money back. */
  state: 'payout' | 'underway' | 'done' | 'failed';
  /** Handed back in cash. Otherwise staff return it on the payment provider's site. */
  inCash: boolean;
  /** What the payment provider said. */
  failure: string;
}

export interface StaffBooking extends Booking {
  id: string;
  source: 'online' | 'counter';
  method: PaymentMethod | 'cash' | null;
  travelled: boolean;
  /** What is left of the payment after every refund, or null without a payment. */
  refundable: number | null;
  paymentId: string | null;
  refunds: StaffRefund[];
  history: { status: string; at: IsoTime; byYou: boolean; reason: string | null }[];
}

export const RESERVATION_FILTERS = [
  'reserved', 'paid', 'travelled', 'cancelled', 'refunded', 'expired',
] as const;
export type ReservationFilter = (typeof RESERVATION_FILTERS)[number];

export interface ReservationSearch {
  query: string;
  status: ReservationFilter | '';
  when: 'upcoming' | 'past' | '';
  /** For administrators: a company's ID. */
  company: string;
  page: number;
}

export interface ReservationPage {
  bookings: StaffBooking[];
  total: number;
  pageCount: number;
}

export interface CounterSale {
  trip: Trip;
  seats: string[];
  /** Names by seat. A seat without one gets the customer's. */
  names: Record<string, string>;
  /** ID card or passport numbers by seat, for those who gave one. */
  ids: Record<string, string>;
  contact: { name: string; phone: string; email: string };
  /** The customer pays cash now. */
  paid: boolean;
  /** Of the messages and ticket the customer gets. */
  language: 'fr' | 'en';
}

// ---- Dashboard and reports ----

export interface OperatorOverview {
  company: string;
  suspended: boolean;
  /** The last 30 days. */
  seatsSold: number;
  net: number;
  buses: { total: number; inService: number };
  /** Seats still for sale on today's trips that have not left. */
  freeToday: number;
  refundsDue: { count: number; amount: number };
  today: StaffTrip[];
  next: StaffTrip[];
  latest: StaffBooking[];
  waiting: StaffBooking[];
  payouts: { reference: string; amount: number }[];
  /** Commission the company owes the platform. */
  commissionDue: number;
  /** Whether a payment account is in use. Without one, passengers can't pay online. */
  takesOnlinePayments: boolean;
}

export type ReportUnit = 'day' | 'week' | 'month';

export interface OperatorReport {
  from: LocalDate;
  to: LocalDate;
  /** `start` is the first day of each period. */
  rows: {
    start: LocalDate;
    net: number;
    gross: number;
    refunds: number;
    payments: number;
    bookings: number;
    seats: number;
    cancelled: number;
    expired: number;
  }[];
  totals: { gross: number; refunds: number; net: number; seats: number };
  routes: { from: string; to: string; seats: number }[];
  methods: { method: PaymentMethod | 'cash'; gross: number }[];
  cancellations: { cancelled: number; rate: number };
  /** Departures in these dates. Missing for administrators looking at every company. */
  occupancy: {
    trips: number; cancelled: number; booked: number; sellable: number; rate: number;
  } | null;
  /** The departures that sold the most seats. */
  trips: TripSales[];
  /** The counter work of each person. Missing for administrators looking at every company. */
  agents: AgentActivity[] | null;
  /** Only for administrators looking at every company. */
  companies: {
    id: string; name: string; net: number; gross: number; refunds: number; bookings: number;
    seats: number; cancelled: number; occupancy: number;
  }[] | null;
}

export interface AgentActivity {
  id: string;
  /** Empty when the account is gone. */
  name: string;
  station: string;
  bookings: number;
  seats: number;
  /** In cash. */
  collected: number;
  refunded: number;
  checked: number;
  lastActiveAt: IsoTime | null;
}

/** What one departure sold. */
export interface TripSales {
  id: string;
  name: string;
  company: string;
  /** Local date and time as text. */
  departure: string;
  status: TripStatus | null;
  seats: number;
  sellable: number | null;
  /** In percent. */
  occupancy: number | null;
  fares: number;
}

/** The charts of the operator's overview. Routes and buses cover 30 days. */
export interface OperatorCharts {
  days: { start: LocalDate; gross: number; bookings: number }[];
  routes: OperatorReport['routes'];
  /** `rate` is the share of seats sold, in percent. */
  buses: { id: string; name: string; plate: string; booked: number; sellable: number; rate: number }[];
}

/** The charts of the administrators' overview. Routes, companies and methods cover 30 days. */
export interface PlatformCharts {
  /** `start` is the first day of the month. */
  months: { start: LocalDate; gross: number }[];
  days: { start: LocalDate; bookings: number }[];
  routes: OperatorReport['routes'];
  /** Those with the most income first. */
  companies: { id: string; name: string; net: number }[];
  methods: OperatorReport['methods'];
}
