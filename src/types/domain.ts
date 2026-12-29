// The shapes pages work with. The API layer turns backend responses into these, so pages do not
// depend on whether the data came from the backend or the demo.

/** An ISO 8601 time in UTC, such as 2026-12-10T12:00:00.000Z. */
export type IsoTime = string;
/** A calendar date in Cameroon, as YYYY-MM-DD. */
export type LocalDate = string;

/** The backend's roles. */
export type Role = 'passenger' | 'operator' | 'agent' | 'admin' | 'super_admin';

/** Text the operator writes in each language the site supports. */
export interface Translated {
  en: string;
  fr: string;
}

export interface Place {
  id: string;
  name: string;
}

export interface Operator {
  id: string;
  name: string;
  /** How to pay at the counter. The backend's operators have none, so pages use a general text. */
  paymentInstructions?: Translated;
  suspended?: boolean;
}

/** The demo has classic and vip. The backend has standard, vip, executive and luxury buses. */
export type TravelClass = 'classic' | 'vip' | (string & {});

export interface Layout {
  id: string;
  /** Seats on the driver's side of the aisle. */
  driverSide: number;
  /** Seats on the door side of the aisle. */
  doorSide: number;
  rows: number;
  /** Set for buses from the API: that many seats, with none in the aisle. */
  count?: number;
  /** Whether the back row has a seat in the aisle too. By default it does, unless `count` is set. */
  backBench?: boolean;
  /** Seats that are out of use, such as a broken seat. Nobody can book them. */
  blocked?: string[];
  /** Every seat and the number of tracks, for a plan the backend sends seat by seat. */
  places?: SeatPlace[];
  tracks?: number;
}

export type SeatPosition = 'window' | 'aisle' | 'middle';
/**
 * `free` can be chosen. `held` is held by another passenger for now. `taken` is booked.
 * `agency` is kept for the operator's counter. `unavailable` is out of use.
 */
export type SeatStatus = 'free' | 'held' | 'taken' | 'agency' | 'unavailable';

export interface SeatPlace {
  id: string;
  row: number;
  track: number;
  position: SeatPosition;
}

export interface Seat extends SeatPlace {
  status: SeatStatus;
  /** Set when seats on one bus can have different prices. */
  price?: number;
  seatClass?: string;
}

/** A company's counter, where passengers can pay in cash. */
export interface Office {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
}

export interface Trip {
  id: string;
  agency: Operator;
  from: Place;
  to: Place;
  /** Where passengers get on and off. Missing for trips from before stations existed. */
  boarding?: Place;
  dropping?: Place;
  /** The bus's name or plate, when the operator has set one. */
  busName?: string | null;
  departure: IsoTime;
  arrival: IsoTime;
  durationMinutes: number;
  /** `departure` and `arrival` are the planned times. */
  delayMinutes?: number;
  /** Missing on a booking whose trip has not been loaded. */
  travelClass?: TravelClass;
  amenities: string[];
  photo?: string;
  layoutId?: string;
  layout?: Layout;
  /** The lowest price, when seats have different prices. */
  seatPrice: number;
  pricesVary?: boolean;
  feeRate: number;
  seats?: Seat[];
  /** For search results, which come without a seat plan. */
  freeSeats?: number;
  /** Whether the server sells seats now. Without it, the cut-off in config.ts decides. */
  onSale?: boolean;
  /** How long the server holds chosen seats. */
  holdMinutes?: number;
  cancelled?: boolean;
}

export interface Price {
  subtotal: number;
  fee: number;
  total: number;
}

export type BookingStatus = 'reserved' | 'paid' | 'cancelled' | 'expired';

export interface Contact {
  name: string;
  phone: string;
  email: string;
}

/** Who sits in each seat. */
export interface Passenger {
  seat: string;
  name: string;
  /** Of an ID card or passport. Optional. */
  idNumber?: string;
}

/** How the passenger chose to pay at checkout. */
export type PaymentChoice = 'online' | 'agency';
export type PaymentMethod = 'mtn' | 'orange' | 'card';

export interface Booking extends Price {
  /** The backend's ID. The demo's bookings have only a reference. */
  id?: string;
  reference: string;
  trip: Trip;
  seats: string[];
  contact: Contact;
  /** Missing on bookings made before passengers were named for each seat. */
  passengers?: Passenger[];
  status: BookingStatus;
  createdAt: IsoTime;
  paymentDeadline: IsoTime | null;
  paidAt: IsoTime | null;
  paymentChoice?: PaymentChoice;
  /** Set when the booking was paid online. */
  paymentMethod?: PaymentMethod | null;
  tripCancelled?: boolean;
  /** Set when money is on its way back to the passenger, or has been returned. */
  refund?: RefundStatus;
  refundAmount?: number;
  /** The passenger can cancel a paid booking until then. Never, when it is missing. */
  cancelUntil?: IsoTime;
  /** What cancelling a paid booking now would return. */
  refundIfCancelled?: number;
  /** Paid bookings from the backend. The demo's tickets use the booking reference. */
  ticket?: Ticket;
}

export interface Ticket {
  /** Staff can type this when a QR code does not scan. */
  number: string;
  /** What the QR code holds. Null once the ticket can't be used. */
  code: string | null;
}

export type RefundStatus = 'due' | 'refunded' | null;

/** Seats kept for one passenger while they check out. */
export interface SeatHold {
  holdId: string;
  tripId: string;
  seats: string[];
  expiresAt: IsoTime;
  /** The price that was agreed when the seats were held. */
  total?: number;
  /** How many times the passenger can ask for more time. */
  extensionsLeft?: number;
}

/** `initiating` exists only in the page, before the server answers. */
export type PaymentStatus = 'initiating' | 'pending' | 'successful' | 'failed' | 'cancelled';

export interface Payment {
  id: string;
  reference: string;
  method: PaymentMethod;
  amount: number;
  status: Exclude<PaymentStatus, 'initiating'>;
  createdAt: IsoTime;
  updatedAt: IsoTime;
  /** The provider's page, when the payment is finished there. */
  url?: string | null;
  /** The backend uses pretend providers, so a tester can answer for them. */
  canSimulate?: boolean;
  /** The money arrived too late for the booking, and goes back. */
  refundDue?: boolean;
  /** This payment was already waiting when the passenger tried to start another. */
  alreadyStarted?: boolean;
}

/** One line of the passenger's payment history. `agency` was paid at the operator's counter. */
export interface PaymentRecord extends Omit<Payment, 'method'> {
  method: PaymentMethod | 'agency';
  /** The number on the receipt. Older records may have none. */
  transaction: string | null;
  paidAt: IsoTime | null;
  refund: RefundStatus;
  booking: Booking;
}

export type NotificationType =
  | 'booked' | 'paid' | 'paymentFailed' | 'reminder' | 'changed' | 'tripCancelled' | 'cancelled'
  | 'expired' | 'refundDue' | 'refunded' | 'welcome' | 'confirmed' | 'ticketReady'
  // For companies and administrators.
  | 'newBooking' | 'paidCancelled' | 'payoutDue' | 'companyStatus' | 'application'
  | 'accountReview' | 'settlement';

/** The demo gives the facts of the booking. The backend gives a finished text instead. */
export type Notification = {
  id: string;
  type: NotificationType;
  at: IsoTime;
  read: boolean;
} & ({
  /** The booking it is about. */
  reference: string;
  from: string;
  to: string;
  operator: string;
  departure: IsoTime;
  amount: number;
} | {
  reference: null;
  /** The backend's ID of the booking it is about, if any. Opens the booking like a reference. */
  bookingId: string | null;
  refundId: string | null;
  operatorId: string | null;
  /** In the language of the account's messages. */
  body: string;
});

/** `total` counts what was asked for, and `unread` everything unread. */
export interface NotificationPage {
  items: Notification[];
  total: number;
  page: number;
  pageCount: number;
  unread: number;
}

export type NotificationTopic = 'bookings' | 'reminders' | 'changes';
export type NotificationPreferences =
  Record<NotificationTopic, { email: boolean; sms: boolean }>;

/** A pair of cities many people travel between, with at least one bus on sale. */
export interface PopularRoute {
  from: string;
  to: string;
  fromName: string;
  toName: string;
  /** The lowest seat price. */
  price: number;
  /** How many companies have a bus on sale. */
  operators: number;
  nextDeparture: IsoTime;
}

/** Whether a company or administrator also gets an email about something. */
export interface EmailChoice {
  type: NotificationType;
  email: boolean;
}

export interface User {
  name: string;
  email: string;
  phone: string;
  verified: boolean;
  role: Role;
  /**
   * The operator that operator staff and agents work for, in the demo's data. INTEGRATION
   * PLACEHOLDER: with the backend this is still the demo's sample operator, because trips and
   * bookings are demo data. `operatorId` is the backend's.
   */
  agencyId: string | null;
  operatorId?: string | null;
  /** The address of their picture. */
  avatar?: string | null;
  phoneVerified?: boolean;
  /** Of the messages the backend sends them. The demo sends none. */
  language?: 'fr' | 'en';
}

export interface Search {
  from: string;
  to: string;
  date: LocalDate;
  passengers: number;
}
