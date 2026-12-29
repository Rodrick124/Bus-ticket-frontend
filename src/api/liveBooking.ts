// The way from search to ticket, served by the backend: trips, seats, bookings, payments and
// tickets. Like live.ts, these return the same shapes as the demo.
import { isAdminRole, isStaffRole } from '../constants/permissions.ts';
import { layoutFromGrid } from '../domain/layouts.ts';
import { isTicket } from '../domain/booking.ts';
import { placeId } from '../domain/search.ts';
import { addHours, localDate } from '../domain/time.ts';
import { bookingsApi } from '../services/bookings.api.ts';
import { operatorsApi } from '../services/operators.api.ts';
import { paymentsApi } from '../services/payments.api.ts';
import { routesApi } from '../services/routes.api.ts';
import { seatLocksApi } from '../services/seatLocks.api.ts';
import { stationsApi } from '../services/stations.api.ts';
import { ticketsApi } from '../services/tickets.api.ts';
import { tripsApi } from '../services/trips.api.ts';
import type {
  BookingPoint, BookingView, OnlinePaymentMethod, Page, PaymentView, PublicUser, RefundView,
  SeatLockView, SeatMapView, SegmentView, ServerPaymentMethod, TicketView, TripPointView, TripView,
} from '../types/api.ts';
import type { CheckResult, TicketCheck } from '../types/agent.ts';
import type {
  Booking, Contact, Passenger, Payment, PaymentMethod, PaymentRecord, Place, PopularRoute, Search, Seat, SeatHold,
  SeatStatus, Ticket, Trip,
} from '../types/domain.ts';
import { ApiError, type RequestError } from './error.ts';
import { amenityName, everyPage, optional, PAGE } from './liveHelpers.ts';
import { listDepartures } from './liveOperations.ts';
import { currentViewer, setViewer } from './liveViewer.ts';

// ---- The signed-in user ----

export const rememberViewer = (user: PublicUser | null) => setViewer(user);

/** Staff and admins get other people's bookings in the same lists. These pages show their own. */
function ownOnly<T>(items: T[], owners: (item: T) => (string | null)[]) {
  const viewer = currentViewer();
  const seesOthers = isStaffRole(viewer?.role) || isAdminRole(viewer?.role);
  return seesOthers ? items.filter((item) => owners(item).includes(viewer!.id)) : items;
}

// ---- Cities and routes ----

interface RouteSummary {
  from: string;
  to: string;
  durationMinutes: number;
  price: null;
  operators: number;
}

/** How many popular routes the home page shows. */
const POPULAR = 6;
const PLACES_MS = 5 * 60_000;
let places: { at: number; work: Promise<{ locations: Place[]; routes: RouteSummary[] }> } | null = null;

async function loadPlaces() {
  const [stations, routes] = await Promise.all([
    everyPage((query) => stationsApi.listPublic(query)),
    everyPage((query) => routesApi.listPublic(query)),
  ]);
  const locations = new Map<string, Place>();
  const add = (name: string) => {
    const id = placeId(name);
    if (id && !locations.has(id)) locations.set(id, { id, name });
  };
  const summaries = new Map<string, RouteSummary & { ids: Set<string> }>();
  for (const { origin, destination, stops, operatorId, estimatedDurationMinutes } of routes) {
    for (const point of [origin, ...stops, destination]) add(point.city);
    const from = placeId(origin.city);
    const to = placeId(destination.city);
    const known = summaries.get(`${from} ${to}`);
    const ids = (known?.ids ?? new Set<string>()).add(operatorId);
    summaries.set(`${from} ${to}`, {
      from,
      to,
      durationMinutes: Math.min(known?.durationMinutes ?? Infinity, estimatedDurationMinutes),
      // Prices belong to trips, not to routes.
      price: null,
      operators: ids.size,
      ids,
    });
  }
  for (const station of stations) add(station.city);
  return {
    locations: [...locations.values()].sort((a, b) => a.name.localeCompare(b.name)),
    routes: [...summaries.values()].map(({ ids, ...route }) => route),
  };
}

/** Several parts of a page ask for these, and they rarely change. */
export function listLocations() {
  if (!places || Date.now() - places.at > PLACES_MS) {
    const work = loadPlaces();
    places = { at: Date.now(), work };
    work.catch(() => { places = null; });
  }
  return places.work;
}

/** What visitors book most, with the lowest price and the next bus. */
export async function listPopularRoutes(): Promise<PopularRoute[]> {
  const routes = await routesApi.popular(POPULAR);
  return routes.map((route) => ({
    from: placeId(route.from),
    to: placeId(route.to),
    fromName: route.from,
    toName: route.to,
    price: route.lowestFare,
    operators: route.operatorCount,
    nextDeparture: route.nextDeparture,
  }));
}

// ---- Trips ----

export const cityOf = (point: { city: string }): Place => ({ id: placeId(point.city), name: point.city });

const stopOf = (point: TripPointView | BookingPoint): Place | undefined => (point.stationName
  ? { id: ('stationId' in point && point.stationId) || point.key, name: point.stationName }
  : undefined);

/** What both a search result and a booking can learn from the trip itself. */
const busFacts = (view: TripView) => ({
  busName: view.bus.name,
  travelClass: view.bus.type,
  amenities: (view.bus.amenities ?? view.amenities ?? []).map(amenityName),
  delayMinutes: view.delayMinutes,
  cancelled: view.status === 'cancelled',
});

function toTrip(
  view: TripView,
  segment: SegmentView,
  operator: { id: string; name: string },
): Trip {
  const { boarding, dropping } = segment;
  return {
    id: view.id,
    agency: { id: operator.id, name: operator.name },
    from: cityOf(boarding),
    to: cityOf(dropping),
    boarding: stopOf(boarding),
    dropping: stopOf(dropping),
    ...busFacts(view),
    departure: boarding.scheduledAt,
    arrival: dropping.scheduledAt,
    durationMinutes: segment.durationMinutes,
    seatPrice: segment.lowestFare,
    pricesVary: new Set(Object.values(segment.fares)).size > 1,
    feeRate: 0,
    freeSeats: view.availableSeats,
    onSale: view.bookable,
  };
}

const SEAT_STATUS: Record<SeatMapView['seats'][number]['status'], SeatStatus> = {
  available: 'free', locked: 'held', reserved: 'agency', booked: 'taken', unavailable: 'unavailable',
};

const layoutOf = (map: SeatMapView) => layoutFromGrid(map.layout, map.seats);

function toSeats(map: SeatMapView): Seat[] {
  const seats = new Map(map.seats.map((seat) => [seat.number, seat]));
  return layoutOf(map).places!.map((place) => {
    const seat = seats.get(place.id)!;
    return {
      ...place,
      // The user's own lock doesn't stop them: locking again replaces it.
      status: seat.heldByYou ? 'free' : SEAT_STATUS[seat.status],
      price: seat.price ?? undefined,
      seatClass: seat.class,
    };
  });
}

export async function searchTrips({ from, to, date, passengers }: Search): Promise<Trip[]> {
  const found = await everyPage((query) => tripsApi.search({
    ...query, from, to, date, passengers,
  }));
  return found.flatMap((view) => (view.segment && view.operator
    ? [toTrip(view, view.segment, view.operator)] : []));
}

const isId = (value: string) => /^[0-9a-f]{24}$/i.test(value);

/** The trip as pages use it, and what the backend said about it. */
export async function loadTrip(
  id: string,
  { from, to }: { from?: string | null; to?: string | null } = {},
): Promise<{ trip: Trip; view: TripView }> {
  if (!isId(id)) throw new ApiError('TRIP_NOT_FOUND', 'This is not the ID of a trip.');
  const cities = from && to ? { from, to } : {};
  const [view, map] = await Promise.all([tripsApi.get(id, cities), tripsApi.seats(id, cities)]);
  const operator = view.operator ?? await operatorsApi.get(view.operatorId!);
  const isOnlyFull = /^no seats left/i.test(map.notBookableReason ?? '');
  const trip = {
    ...toTrip(view, map.segment, operator),
    layout: layoutOf(map),
    seats: toSeats(map),
    onSale: map.bookable || isOnlyFull,
    holdMinutes: Math.round(map.lockPolicy.ttlSeconds / 60),
  };
  return { trip, view };
}

/** `from` and `to` are where the passenger gets on and off. Without them, the whole journey. */
export const getTrip = async (
  id: string,
  part: { holdId?: string | null; from?: string | null; to?: string | null } = {},
): Promise<Trip> => (await loadTrip(id, part)).trip;

// ---- Holding seats ----

// The server gives the token of a lock once. It belongs to this tab, and survives a reload.
const tokenKey = (lockId: string) => `transpohub.lock.${lockId}`;
const memory = new Map<string, string>();

function keepToken(lockId: string, token: string) {
  memory.set(lockId, token);
  try {
    sessionStorage.setItem(tokenKey(lockId), token);
  } catch {
    // Without storage, the token lasts until the page reloads.
  }
}

export function readToken(lockId: string) {
  let token = memory.get(lockId);
  try {
    token ??= sessionStorage.getItem(tokenKey(lockId)) ?? undefined;
  } catch {
    // See keepToken.
  }
  if (!token) throw new ApiError('HOLD_EXPIRED', 'This browser tab does not hold these seats.');
  return token;
}

export function dropToken(lockId: string) {
  memory.delete(lockId);
  try {
    sessionStorage.removeItem(tokenKey(lockId));
  } catch {
    // See keepToken.
  }
}

const toHold = (lock: SeatLockView): SeatHold => ({
  holdId: lock.id,
  tripId: lock.tripId,
  seats: lock.seats.map((seat) => seat.number),
  // Counted from this device's clock, which may be wrong.
  expiresAt: addHours(Date.now(), lock.secondsLeft / 3600),
  total: lock.totalPrice,
  extensionsLeft: lock.extensionsLeft,
});

/** The user must be signed in. An earlier hold of theirs on the same trip is given up. */
export async function holdSeats({ tripId, seats, from, to }: {
  tripId: string; seats: string[]; from: string; to: string; replace?: string | null;
}): Promise<SeatHold> {
  const { lockToken, ...lock } = await tripsApi.lockSeats(tripId, { seats, from, to });
  keepToken(lock.id, lockToken);
  return toHold(lock);
}

export async function getHold(holdId: string): Promise<SeatHold> {
  readToken(holdId);
  const lock = await seatLocksApi.get(holdId);
  if (lock.status !== 'active') {
    dropToken(holdId);
    throw new ApiError('HOLD_EXPIRED', 'Your seats are no longer held.');
  }
  return toHold(lock);
}

/** More time to finish. The server allows this a few times. */
export async function extendHold(holdId: string): Promise<SeatHold> {
  return toHold(await seatLocksApi.extend(holdId, readToken(holdId)));
}

export async function releaseHold(holdId: string) {
  await seatLocksApi.release(holdId, readToken(holdId));
  dropToken(holdId);
  return null;
}

// ---- Bookings ----

const STATUS: Record<BookingView['status'], Booking['status']> = {
  pending: 'reserved',
  confirmed: 'paid',
  completed: 'paid',
  cancelled: 'cancelled',
  refunded: 'cancelled',
  expired: 'expired',
};

export const METHOD: Record<ServerPaymentMethod, PaymentMethod | 'agency'> = {
  mtn_momo: 'mtn', orange_money: 'orange', card: 'card', cash: 'agency',
};
const SERVER_METHOD: Record<PaymentMethod, OnlinePaymentMethod> = {
  mtn: 'mtn_momo', orange: 'orange_money', card: 'card',
};

const bookingIds = new Map<string, string>();
const references = new Map<string, string>();

function remember({ id, reference }: BookingView) {
  bookingIds.set(reference, id);
  references.set(id, reference);
}

const minutesBetween = (start: string, end: string) =>
  Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000);

export const hasEnded = ({ status }: BookingView) =>
  status === 'cancelled' || status === 'refunded' || status === 'expired';

/** Late cancellations can return nothing, so money is only on its way when there is a refund. */
function refundOf(view: BookingView, refunds: RefundView[]): Pick<Booking, 'refund' | 'refundAmount'> {
  if (!hasEnded(view)) return { refund: null };
  const own = refunds.filter((refund) => refund.bookingId === view.id);
  if (!own.length) {
    return view.refundedAmount
      ? { refund: 'refunded', refundAmount: view.refundedAmount } : { refund: null };
  }
  return {
    refund: own.every((refund) => refund.status === 'successful') ? 'refunded' : 'due',
    refundAmount: own.reduce((sum, refund) => sum + refund.amount, 0),
  };
}

export function toBooking(view: BookingView, { refunds = [], trip, map, ticket }: {
  refunds?: RefundView[]; trip?: TripView | null; map?: SeatMapView | null; ticket?: Ticket | null;
} = {}): Booking {
  remember(view);
  const { from, to, payment, totalAmount } = view;
  const method = payment && METHOD[payment.method];
  return {
    id: view.id,
    reference: view.reference,
    trip: {
      id: view.tripId,
      agency: { id: view.operatorId, name: view.trip.operatorName ?? '' },
      from: cityOf(from),
      to: cityOf(to),
      boarding: stopOf(from),
      dropping: stopOf(to),
      busName: view.trip.busName ?? null,
      departure: from.scheduledAt,
      arrival: to.scheduledAt,
      durationMinutes: minutesBetween(from.scheduledAt, to.scheduledAt),
      amenities: [],
      seatPrice: Math.round(totalAmount / Math.max(1, view.passengers.length)),
      feeRate: 0,
      ...(trip && busFacts(trip)),
      ...(map && { layout: layoutOf(map) }),
    },
    seats: view.passengers.map(({ seat }) => seat),
    passengers: view.passengers.map(({ seat, fullName, idNumber }) => (
      { seat, name: fullName, ...(idNumber && { idNumber }) })),
    contact: {
      name: view.contact.fullName, phone: view.contact.phone ?? '', email: view.contact.email ?? '',
    },
    subtotal: totalAmount,
    fee: 0,
    total: totalAmount,
    status: STATUS[view.status],
    createdAt: view.createdAt,
    paymentDeadline: view.paymentDeadline,
    paidAt: payment?.recordedAt ?? null,
    paymentMethod: method === 'agency' ? null : method,
    tripCancelled: view.cancellationReason === 'trip_cancelled',
    ...refundOf(view, refunds),
    ...(view.status === 'confirmed' && {
      cancelUntil: view.selfServiceUntil,
      refundIfCancelled: view.refundIfCancelledNow?.amount ?? 0,
    }),
    ...(ticket && { ticket }),
  };
}

export const toTicket = (view: TicketView): Ticket => ({
  number: view.ticketNumber, code: view.qrCode ?? null,
});

async function loadBookings() {
  const views = await everyPage((query) => bookingsApi.list({ ...query, sort: '-createdAt' }));
  const own = ownOnly(views, (view) => [view.userId, view.createdById]);
  const refunds = own.some(hasEnded)
    ? await everyPage((query) => paymentsApi.listRefunds(query)) : [];
  return { own, refunds };
}

/** How many coming trips to look up for delays. Each is a request, and the server limits those. */
const FOLLOWED = 5;

export async function listBookings(): Promise<Booking[]> {
  const { own, refunds } = await loadBookings();
  const now = Date.now();
  const coming = own
    .filter((view) => !hasEnded(view) && new Date(view.to.scheduledAt).getTime() > now)
    .sort((a, b) => a.from.scheduledAt.localeCompare(b.from.scheduledAt));
  const ids = [...new Set(coming.map((view) => view.tripId))].slice(0, FOLLOWED);
  const trips = new Map(await Promise.all(
    ids.map(async (id) => [id, await optional(tripsApi.get(id))] as const),
  ));
  return own.map((view) => toBooking(view, { refunds, trip: trips.get(view.tripId) }));
}

export const findBooking = (referenceOrId: string) => (isId(referenceOrId)
  ? bookingsApi.get(referenceOrId) : bookingsApi.getByReference(referenceOrId));

async function withDetails(view: BookingView): Promise<Booking> {
  if (hasEnded(view)) {
    const refunds = await paymentsApi.listRefunds({ booking: view.id, limit: PAGE });
    return toBooking(view, { refunds: refunds.items });
  }
  const cities = { from: view.from.city, to: view.to.city };
  const [trip, map, ticket] = await Promise.all([
    optional(tripsApi.get(view.tripId, cities)),
    optional(tripsApi.seats(view.tripId, cities)),
    // Without its ticket, a paid booking can't be used to board, so this one is not optional.
    view.status === 'pending' ? null : bookingsApi.ticket(view.id),
  ]);
  return toBooking(view, { trip, map, ticket: ticket && toTicket(ticket) });
}

/** Takes a reference, or the backend's ID, which notifications use. */
export async function getBooking(referenceOrId: string): Promise<Booking> {
  return withDetails(await findBooking(referenceOrId));
}

/** Paid bookings. Those that can still be used come with their QR code. */
export async function listTickets(): Promise<Booking[]> {
  const tickets = (await listBookings()).filter(isTicket);
  const now = Date.now();
  return Promise.all(tickets.map(async (booking) => {
    if (new Date(booking.trip.arrival).getTime() < now) return booking;
    return { ...booking, ticket: toTicket(await bookingsApi.ticket(booking.id!)) };
  }));
}

async function idOf(reference: string) {
  const known = bookingIds.get(reference);
  if (known) return known;
  const view = await findBooking(reference);
  remember(view);
  return view.id;
}

/** The form's names for the fields the backend complains about. */
export function renameFields(error: unknown, seats: string[]) {
  if (error instanceof ApiError && Object.keys(error.fields).length) {
    const fields: Record<string, string> = {};
    for (const [name, code] of Object.entries(error.fields)) {
      const seat = seats[Number(/^passengers[.[](\d+)/.exec(name)?.[1])];
      const contact = /^contact\.(\w+)/.exec(name)?.[1];
      if (seat && name.endsWith('idNumber')) fields[`id-${seat}`] = 'idNumber';
      else if (seat) fields[`passenger-${seat}`] = 'passengerName';
      else if (contact) {
        const field = contact === 'fullName' ? 'name' : contact;
        fields[field] = field;
      } else fields[name] = code;
    }
    error.fields = fields;
  }
  return error;
}

/** The price is the one the seats were held at. */
export async function createBooking(
  { contact, passengers, holdId }: {
    contact: Contact; passengers: Passenger[]; holdId: string;
  },
  idempotencyKey: string,
): Promise<Booking> {
  try {
    const view = await bookingsApi.create({
      lockId: holdId,
      passengers: passengers.map(({ seat, name, idNumber }) => ({
        seat, fullName: name.trim(), ...(idNumber?.trim() && { idNumber: idNumber.trim() }),
      })),
      contact: {
        fullName: contact.name.trim(), phone: contact.phone.trim(), email: contact.email.trim(),
      },
    }, readToken(holdId), idempotencyKey);
    dropToken(holdId);
    return toBooking(view);
  } catch (error) {
    throw renameFields(error, passengers.map(({ seat }) => seat));
  }
}

export async function cancelBooking(reference: string): Promise<Booking> {
  const view = await bookingsApi.cancel(await idOf(reference));
  return toBooking(view, { refunds: view.refund ? [view.refund] : [] });
}

// ---- Payments ----

const isWaiting = ({ status }: PaymentView) => status === 'initiated' || status === 'pending';

function paymentStatus(view: PaymentView): Payment['status'] {
  if (isWaiting(view)) return 'pending';
  return view.status === 'failed' || view.status === 'cancelled' ? view.status : 'successful';
}

async function referenceOf(bookingId: string) {
  const known = references.get(bookingId);
  if (known) return known;
  const view = await bookingsApi.get(bookingId);
  remember(view);
  return view.reference;
}

/** Only a secure web page. The pretend providers give an address that can't be opened. */
const pageOf = (url?: string | null) => (url?.startsWith('https://') ? url : null);

async function toPayment(view: PaymentView): Promise<Payment> {
  const isOpen = isWaiting(view);
  return {
    id: view.id,
    reference: await referenceOf(view.bookingId),
    method: METHOD[view.method] as PaymentMethod,
    amount: view.amount,
    status: paymentStatus(view),
    createdAt: view.createdAt,
    updatedAt: view.updatedAt,
    url: isOpen ? pageOf(view.nextAction?.url) : null,
    canSimulate: isOpen && Boolean(view.nextAction?.simulateUrl),
    refundDue: view.settlement === 'refund_due',
  };
}

/** If a payment for this booking is already waiting, returns that one instead. */
export async function startPayment(
  reference: string,
  { method, phone = '' }: { method: PaymentMethod; phone?: string },
): Promise<Payment> {
  const id = await idOf(reference);
  try {
    return await toPayment(await bookingsApi.pay(id, {
      method: SERVER_METHOD[method],
      ...(method !== 'card' && phone.trim() && { payerPhone: phone.trim() }),
    }, crypto.randomUUID()));
  } catch (error) {
    if ((error as RequestError).code !== 'PAYMENT_IN_PROGRESS') throw error;
    const { items } = await paymentsApi.list({ booking: id, limit: PAGE });
    const open = items.find(isWaiting);
    if (!open) throw error;
    return { ...await toPayment(open), alreadyStarted: true };
  }
}

/** Asks the provider, or gives what the backend last knew when the provider can't be reached. */
export async function getPayment(id: string): Promise<Payment> {
  try {
    return await toPayment(await paymentsApi.verify(id));
  } catch (error) {
    if ((error as RequestError).code) throw error;
    return toPayment(await paymentsApi.get(id));
  }
}

/** The payment a provider sent the passenger back from. */
export async function findPayment(paymentReference: string): Promise<Payment> {
  const { items } = await paymentsApi.list({ reference: paymentReference, limit: 1 });
  if (!items[0]) throw new ApiError('NOT_FOUND', 'There is no payment with this reference.');
  return toPayment(items[0]);
}

/** Test backends only: answer for the pretend payment provider. */
export async function previewSettlePayment(id: string, outcome: 'successful' | 'failed') {
  return { payment: await toPayment(await paymentsApi.simulate(id, outcome)) };
}

function toRecord(view: PaymentView, booking: Booking): PaymentRecord {
  const status = paymentStatus(view);
  const isReturned = view.status === 'refunded' || view.status === 'partially_refunded';
  let refund: PaymentRecord['refund'] = isReturned ? 'refunded' : null;
  if (status === 'successful' && !isReturned
    && (view.settlement === 'refund_due' || booking.refund === 'due')) refund = 'due';
  return {
    id: view.id,
    reference: booking.reference,
    transaction: view.reference,
    method: METHOD[view.method],
    amount: view.amount,
    status,
    createdAt: view.createdAt,
    updatedAt: view.updatedAt,
    paidAt: view.completedAt,
    refund,
    booking,
  };
}

/** Newest first. */
export async function listPayments(): Promise<PaymentRecord[]> {
  const [views, { own, refunds }] = await Promise.all([
    everyPage((query) => paymentsApi.list(query)), loadBookings(),
  ]);
  const bookings = new Map(own.map((view) => [view.id, toBooking(view, { refunds })]));
  return ownOnly(views, (view) => [view.userId, view.initiatedBy])
    .flatMap((view) => {
      const booking = bookings.get(view.bookingId);
      return booking ? [toRecord(view, booking)] : [];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getPaymentRecord(id: string): Promise<PaymentRecord> {
  const view = await paymentsApi.get(id);
  const booking = await bookingsApi.get(view.bookingId);
  const refunds = hasEnded(booking)
    ? (await paymentsApi.listRefunds({ booking: booking.id, limit: PAGE })).items : [];
  return toRecord(view, toBooking(booking, { refunds }));
}

// ---- Checking tickets at the bus ----

function toChecked(ticket: TicketView): TicketCheck['ticket'] {
  const times = ticket.seats.flatMap(({ boarding }) => (boarding ? [boarding.at] : [])).sort();
  const isBoarded = times.length === ticket.seats.length;
  return {
    reference: ticket.bookingReference,
    number: ticket.ticketNumber,
    status: ticket.status === 'valid' || ticket.status === 'used' ? 'paid' : 'cancelled',
    passenger: ticket.seats[0]?.fullName ?? '',
    passengers: ticket.seats.map(({ seat, fullName }) => ({ seat, name: fullName })),
    trip: {
      id: ticket.tripId,
      from: { name: ticket.from.city },
      to: { name: ticket.to.city },
      departure: ticket.from.scheduledAt,
      agencyName: ticket.operatorName ?? '',
    },
    seats: ticket.seats.map(({ seat }) => seat),
    paid: ticket.paymentStatus === 'paid' || ticket.paymentStatus === 'partially_refunded',
    paymentMethod: null,
    total: ticket.amountPaid,
    boarded: isBoarded,
    boardedAt: isBoarded ? times.at(-1) ?? null : null,
  };
}

/** Today's departures, to refuse tickets for another one. Agents get those from their station. */
export async function listBoardingTrips() {
  const trips = await listDepartures(localDate());
  return trips.filter((trip) => !['cancelled', 'completed'].includes(trip.status));
}

export async function verifyTicket(code: string, tripId = ''): Promise<TicketCheck> {
  const input = { code: code.trim(), ...(tripId && { tripId }) };
  // The backend refuses codes of other lengths outright.
  if (input.code.length < 4 || input.code.length > 300) {
    return {
      valid: false, canBoard: false, result: 'invalid_code', opensAt: null, ticket: null,
    };
  }
  const check = await ticketsApi.verify(input);
  return {
    valid: check.valid,
    canBoard: check.canBoard,
    result: check.result as CheckResult,
    opensAt: null,
    ticket: check.ticket && toChecked(check.ticket),
  };
}

/** Boards everyone on the ticket who has not boarded. If it can't, says why, as a new check would. */
export async function boardTicket(code: string, tripId = ''): Promise<TicketCheck> {
  let trip = tripId;
  if (!trip) {
    const check = await verifyTicket(code);
    if (!check.canBoard || !check.ticket) return { ...check, boardedNow: false };
    trip = check.ticket.trip.id;
  }
  try {
    const { ticket } = await ticketsApi.board({ code: code.trim(), tripId: trip }, crypto.randomUUID());
    return {
      valid: true,
      canBoard: false,
      result: 'used',
      opensAt: null,
      ticket: toChecked(ticket),
      boardedNow: true,
    };
  } catch (error) {
    const isRefused = error instanceof ApiError && [404, 409, 422].includes(Number(error.details.status));
    if (!isRefused) throw error;
    const check = await verifyTicket(code, trip);
    if (check.canBoard) throw error;
    return { ...check, boardedNow: false };
  }
}
