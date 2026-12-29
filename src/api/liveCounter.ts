// What staff do with bookings, served by the backend: finding them, selling at the counter, taking
// cash, the passenger list of a trip, and the day's sales.
import { isAdminRole } from '../constants/permissions.ts';
import { periodStart, shift } from '../domain/analytics.ts';
import { addDays, localDate } from '../domain/time.ts';
import { phoneError } from '../domain/validation.ts';
import { analyticsApi } from '../services/analytics.api.ts';
import { bookingsApi } from '../services/bookings.api.ts';
import { paymentsApi } from '../services/payments.api.ts';
import { ticketsApi } from '../services/tickets.api.ts';
import { tripsApi } from '../services/trips.api.ts';
import type {
  BookingQuery, BookingView, Fares, ManagedTripView, PaymentView, RefundView, ServerPaymentMethod,
  TripView,
} from '../types/api.ts';
import type { SalesDay } from '../types/agent.ts';
import type { LocalDate, PaymentMethod } from '../types/domain.ts';
import type {
  CounterSale, CounterTrip, Manifest, OperatorCharts, OperatorOverview, OperatorReport,
  PlatformCharts, ReportUnit, ReservationFilter, ReservationPage, ReservationSearch, StaffBooking, StaffRefund, StaffTrip,
} from '../types/operations.ts';
import type { RequestError } from './error.ts';
import {
  cityOf, dropToken, findBooking, hasEnded, holdSeats, loadTrip, METHOD, readToken, releaseHold,
  renameFields, toBooking, toTicket,
} from './liveBooking.ts';
import {
  everyPage, optional, PAGE, renamingFields,
} from './liveHelpers.ts';
import { listDepartures, partsOf, toStaffTrip } from './liveOperations.ts';
import { currentViewer } from './liveViewer.ts';

export const methodOf = (method: ServerPaymentMethod): PaymentMethod | 'cash' => {
  const name = METHOD[method];
  return name === 'agency' ? 'cash' : name;
};

// ---- Bookings ----

export function toRefund({
  id, amount, status, method, failureReason,
}: RefundView): StaffRefund {
  const states: Record<string, StaffRefund['state']> = {
    awaiting_payout: 'payout', successful: 'done', failed: 'failed',
  };
  return {
    id,
    amount,
    state: states[status] ?? 'underway',
    inCash: !method || method === 'cash',
    failure: failureReason ?? '',
  };
}

function toStaffBooking(
  view: BookingView,
  refunds: RefundView[] = [],
  extra: Parameters<typeof toBooking>[1] = {},
): StaffBooking {
  const { payment } = view;
  // Refunds of another payment, such as one that came twice, don't count.
  const returned = refunds
    .filter((refund) => !refund.paymentId || refund.paymentId === payment?.paymentId)
    .reduce((sum, refund) => sum + refund.amount, 0);
  return {
    ...toBooking(view, { ...extra, refunds }),
    id: view.id,
    source: view.channel ?? 'online',
    method: view.payment && methodOf(view.payment.method),
    travelled: view.status === 'completed',
    refundable: payment && Math.max(0, payment.amount - returned),
    paymentId: payment?.paymentId ?? null,
    refunds: refunds.map(toRefund),
    history: (view.statusHistory ?? []).map(({
      status, at, by, reason,
    }) => ({
      status,
      at,
      byYou: by !== null && by === currentViewer()?.id,
      // The backend's own reasons are codes, such as trip_cancelled.
      reason: reason && !/^[a-z]+(_[a-z]+)+$/.test(reason) ? reason : null,
    })),
  };
}

const STATUS: Record<ReservationFilter, BookingView['status']> = {
  reserved: 'pending',
  paid: 'confirmed',
  travelled: 'completed',
  cancelled: 'cancelled',
  refunded: 'refunded',
  expired: 'expired',
};

const RESERVATIONS_PER_PAGE = 10;

/** Finds bookings by reference, name or phone. The backend searches a phone as a whole number. */
export async function findReservations({
  query, status, when, company, page,
}: ReservationSearch): Promise<ReservationPage> {
  const text = query.trim();
  const isPhone = text !== '' && !phoneError(text);
  const search: BookingQuery = {
    page,
    limit: RESERVATIONS_PER_PAGE,
    ...(text && (isPhone ? { phone: text } : { search: text })),
    ...(status && { status: STATUS[status] }),
    ...(when && { when }),
    ...(company && { operator: company }),
  };
  const { items, meta } = await bookingsApi.list(search);
  return {
    bookings: items.map((view) => toStaffBooking(view)),
    total: meta.total,
    pageCount: meta.totalPages,
  };
}

async function reservationOf(view: BookingView): Promise<StaffBooking> {
  const [refunds, ticket] = await Promise.all([
    hasEnded(view) || view.payment
      ? paymentsApi.listRefunds({ booking: view.id, limit: PAGE }).then(({ items }) => items) : [],
    view.status === 'confirmed' ? bookingsApi.ticket(view.id) : null,
  ]);
  return toStaffBooking(view, refunds, { ticket: ticket && toTicket(ticket) });
}

/** Takes a reference, or the backend's ID. */
export async function getReservation(referenceOrId: string): Promise<StaffBooking> {
  return reservationOf(await findBooking(referenceOrId));
}

/** The customer paid cash for a booking that was waiting for payment. */
export async function payReservation(id: string) {
  return reservationOf(await bookingsApi.confirm(id));
}

/** Staff can cancel until the bus leaves. The backend decides what is returned. */
export async function cancelReservation(id: string, reason: string) {
  return reservationOf(await bookingsApi.cancel(id, reason.trim() || undefined));
}

export async function updateReservation(id: string, { names, ids, contact }: {
  names: Record<string, string>;
  /** Empty takes the number away. */
  ids: Record<string, string>;
  contact: { name: string; phone: string; email: string };
}) {
  const seats = Object.keys(names);
  try {
    return await reservationOf(await bookingsApi.update(id, {
      passengers: seats.map((seat) => ({
        seat, fullName: names[seat]!.trim(), idNumber: (ids[seat] ?? '').trim(),
      })),
      contact: {
        fullName: contact.name.trim(),
        phone: contact.phone.trim(),
        ...(contact.email.trim() && { email: contact.email.trim() }),
      },
    }));
  } catch (error) {
    throw renameFields(error, seats);
  }
}

/** The money was given back. Only managers may record it. */
export async function finishRefund(id: string) {
  return toRefund(await paymentsApi.completeRefund(id));
}

/** Asks the payment provider again. It can refuse again, so look at the answer's state. */
export async function retryRefund(id: string) {
  return toRefund(await paymentsApi.retryRefund(id));
}

/** Gives money back without cancelling anything, for example after a complaint. */
export async function refundPayment(booking: StaffBooking, { amount, reason }: {
  amount: number; reason: string;
}) {
  await renamingFields(paymentsApi.refund(booking.paymentId!, { amount, note: reason.trim() }), {
    amount: ['amount', 'refundAmount'], note: ['reason', 'reason'],
  });
  return getReservation(booking.id);
}

// ---- Selling at the counter ----

/** Without `from` and `to`, the whole journey. */
export async function getCounterTrip(
  id: string,
  part: { from?: string; to?: string } = {},
): Promise<CounterTrip> {
  const { trip, view } = await loadTrip(id, part);
  return {
    trip,
    stops: (view.points ?? []).map((point) => ({
      city: cityOf(point), boarding: point.allowBoarding, dropping: point.allowDropping,
    })),
  };
}

/**
 * Holds the seats and books them. Sending the same key again can't book twice, so a booking whose
 * answer got lost is asked for once more.
 */
export async function sellAtCounter({
  trip, seats, names, ids, contact, paid, language,
}: CounterSale, idempotencyKey: string): Promise<{ reference: string }> {
  const hold = await holdSeats({
    tripId: trip.id, seats, from: trip.from.id, to: trip.to.id,
  });
  const book = () => bookingsApi.create({
    lockId: hold.holdId,
    passengers: seats.map((seat) => ({
      seat,
      fullName: names[seat]?.trim() || contact.name.trim(),
      ...(ids[seat]?.trim() && { idNumber: ids[seat].trim() }),
    })),
    contact: {
      fullName: contact.name.trim(),
      phone: contact.phone.trim(),
      ...(contact.email.trim() && { email: contact.email.trim() }),
    },
    language,
    ...(paid && { paymentMethod: 'cash' as const }),
  }, readToken(hold.holdId), idempotencyKey);
  try {
    const view = await book().catch((error: RequestError) => {
      if (error.code) throw error;
      return book();
    });
    dropToken(hold.holdId);
    return { reference: view.reference };
  } catch (error) {
    // Without a code it is unknown whether the booking was made, so the hold ends by itself.
    if ((error as RequestError).code) await releaseHold(hold.holdId).catch(() => {});
    throw renameFields(error, seats);
  }
}

// ---- The passenger list of a trip ----

/** People who may change trips get the whole record. Agents get what the public sees. */
function toManifestTrip(view: TripView, seatsBooked: number): Pick<Manifest, 'trip' | 'manage'> {
  if ('bookingEnabled' in view) {
    const managed = view as unknown as ManagedTripView;
    return {
      trip: toStaffTrip(managed),
      manage: {
        companyId: managed.operatorId,
        busId: managed.bus.id,
        fares: managed.fares as Fares,
        parts: partsOf(managed.segmentFares),
        points: (managed.points ?? []).map((point) => ({
          city: point.city, boarding: point.allowBoarding, dropping: point.allowDropping,
        })),
        onSale: managed.bookingEnabled,
      },
    };
  }
  const trip: StaffTrip = {
    id: view.id,
    name: view.routeName,
    departure: view.departureAt,
    expected: new Date(new Date(view.departureAt).getTime() + view.delayMinutes * 60_000)
      .toISOString(),
    status: view.status,
    delayMinutes: view.delayMinutes,
    reason: view.statusReason,
    busName: view.bus.name,
    plate: view.bus.registrationNumber,
    booked: seatsBooked,
    sellable: null,
  };
  return { trip, manage: null };
}

export async function getManifest(tripId: string): Promise<Manifest> {
  const [view, bookings, tickets] = await Promise.all([
    tripsApi.get(tripId),
    everyPage((query) => bookingsApi.list({ ...query, trip: tripId })),
    everyPage((query) => ticketsApi.list({ ...query, trip: tripId })),
  ]);
  const ticketOf = new Map(tickets.map((ticket) => [ticket.bookingId, ticket]));
  const rows = bookings.filter((booking) => !hasEnded(booking)).map((booking) => {
    const ticket = ticketOf.get(booking.id);
    const boarded = new Set(
      ticket?.seats.filter((seat) => seat.boarding).map((seat) => seat.seat),
    );
    const { contact, reference, status } = toBooking(booking);
    return {
      reference,
      name: contact.name,
      phone: contact.phone,
      passengers: booking.passengers.map(({ seat, fullName, idNumber }) => ({
        seat, name: fullName, idNumber: idNumber ?? '', boarded: boarded.has(seat),
      })),
      from: booking.from.city,
      to: booking.to.city,
      status,
      total: booking.totalAmount,
      ticketNumber: ticket?.ticketNumber ?? null,
    };
  });
  const firstSeat = (row: (typeof rows)[number]) => row.passengers[0]?.seat ?? '';
  rows.sort((a, b) => firstSeat(a).localeCompare(firstSeat(b), 'en', { numeric: true }));
  const seats = rows.reduce((sum, row) => sum + row.passengers.length, 0);
  return { ...toManifestTrip(view, seats), rows, createdAt: new Date().toISOString() };
}

// ---- Dashboard ----

/** How many bookings to look up for refunds to hand out. Each is a request. */
const MOST_PAYOUTS = 10;

export async function getOperatorOverview(): Promise<OperatorOverview> {
  const [dashboard, today, latest, waiting, refunds] = await Promise.all([
    analyticsApi.operatorDashboard(),
    listDepartures(localDate()),
    bookingsApi.list({ limit: 5 }),
    bookingsApi.list({ limit: 5, status: 'pending', when: 'upcoming' }),
    paymentsApi.listRefunds({ status: 'awaiting_payout', limit: MOST_PAYOUTS }),
  ]);
  const payouts = await Promise.all(refunds.items.map(async ({ bookingId, amount }) => {
    const booking = await optional(bookingsApi.get(bookingId));
    return booking ? [{ reference: booking.reference, amount }] : [];
  }));
  const { operator, bookings, revenue, pendingRefunds } = dashboard;
  return {
    company: operator?.name ?? '',
    suspended: operator?.status === 'suspended',
    seatsSold: bookings.seatsSold,
    net: revenue.net,
    buses: { total: dashboard.fleet.total, inService: dashboard.fleet.byStatus.active ?? 0 },
    freeToday: today
      .filter(({ status, expected }) => (status === 'scheduled' || status === 'delayed') && expected > new Date().toISOString())
      .reduce((sum, trip) => sum + Math.max(0, (trip.sellable ?? 0) - (trip.booked ?? 0)), 0),
    refundsDue: { count: pendingRefunds.count, amount: pendingRefunds.amount },
    today,
    next: dashboard.upcomingTrips.map((trip) => ({
      id: trip.id,
      name: trip.routeName,
      departure: trip.departureAt,
      expected: trip.expectedDepartureAt,
      status: trip.status,
      delayMinutes: Math.round((new Date(trip.expectedDepartureAt).getTime()
        - new Date(trip.departureAt).getTime()) / 60_000),
      reason: null,
      busName: trip.bus.name,
      plate: trip.bus.registrationNumber,
      booked: trip.bookedSeats,
      sellable: trip.bookableSeats,
    })),
    latest: latest.items.map((view) => toStaffBooking(view)),
    waiting: waiting.items.map((view) => toStaffBooking(view)),
    payouts: payouts.flat(),
    commissionDue: dashboard.commission.outstanding,
    takesOnlinePayments: dashboard.paymentAccounts.some(({ status }) => status === 'active'),
  };
}

/** Seats sold on each bus, from the trips that left or leave in these days. */
async function busOccupancy(range: { dateFrom: LocalDate; dateTo: LocalDate }) {
  const buses = new Map<string, OperatorCharts['buses'][number]>();
  for (const trip of await everyPage((query) => tripsApi.listManaged({ ...query, ...range }))) {
    if (trip.status === 'cancelled') continue;
    const { id, name, registrationNumber: plate } = trip.bus;
    const bus = buses.get(id) ?? {
      id, name, plate, booked: 0, sellable: 0, rate: 0,
    };
    bus.booked += trip.bookedSeats;
    bus.sellable += trip.bookableSeats;
    bus.rate = bus.sellable ? Math.round((bus.booked / bus.sellable) * 1000) / 10 : 0;
    buses.set(id, bus);
  }
  return [...buses.values()].sort((a, b) => b.rate - a.rate || a.name.localeCompare(b.name));
}

/** The charts of the operator's overview. */
export async function getOperatorCharts(): Promise<OperatorCharts> {
  const to = localDate();
  const month = { dateFrom: addDays(to, -29), dateTo: to };
  const days = { dateFrom: addDays(to, 1 - PERIODS.day), dateTo: to, period: 'day' as const };
  const [revenue, bookings, routes, buses] = await Promise.all([
    analyticsApi.report('revenue', days),
    analyticsApi.report('bookings', days),
    analyticsApi.report('routes', { ...month, limit: 5 }),
    busOccupancy(month),
  ]);
  const made = new Map(bookings.rows.map((row) => [row.period, row.bookings]));
  return {
    days: revenue.rows.map(({ period, gross }) => (
      { start: period, gross, bookings: made.get(period) ?? 0 })),
    routes: routes.rows.map(({ from, to: end, seats }) => ({ from, to: end, seats })),
    buses,
  };
}

// ---- Daily sales ----

/** The most bookings to look up for payments made on another day than the booking. */
const MOST_LOOKUPS = 40;

/** Payments that paid for a booking on this day, first to last. */
async function salesOf(date: LocalDate, userId: string | null) {
  const payments = (await everyPage((query) => paymentsApi.list({
    // A payment can be started before midnight and finished after it.
    ...query, dateFrom: addDays(date, -1), dateTo: date,
  }))).filter((payment: PaymentView) => payment.settlement === 'booking_confirmed'
    && payment.completedAt && localDate(payment.completedAt) === date
    && (!userId || payment.initiatedBy === userId))
    .sort((a, b) => a.completedAt!.localeCompare(b.completedAt!));
  const known = new Map<string, BookingView>();
  if (payments.length > 0) {
    // One request usually has them all.
    const { items } = await bookingsApi.list({ limit: PAGE, sort: '-createdAt' });
    for (const view of items) known.set(view.id, view);
  }
  const missing = [...new Set(payments.map((payment) => payment.bookingId))]
    .filter((id) => !known.has(id)).slice(0, MOST_LOOKUPS);
  for (const view of await Promise.all(missing.map((id) => optional(bookingsApi.get(id))))) {
    if (view) known.set(view.id, view);
  }
  return payments.map((payment) => {
    const booking = known.get(payment.bookingId);
    return {
      reference: booking?.reference ?? '',
      at: payment.completedAt!,
      passenger: booking?.contact.fullName ?? '',
      from: booking?.from.city ?? '',
      to: booking?.to.city ?? '',
      departure: booking?.from.scheduledAt ?? '',
      seats: booking?.passengers.length ?? 0,
      amount: payment.amount,
      method: methodOf(payment.method),
      receipt: payment.reference,
    };
  });
}

/** Agents see what they sold themselves, and managers what the whole company sold. */
export async function getAgentSales(date: LocalDate): Promise<SalesDay> {
  const viewer = currentViewer();
  if (viewer?.role === 'agent') {
    const [{ sales, cash, mobileMoney }, transactions] = await Promise.all([
      analyticsApi.agentDashboard(date), salesOf(date, viewer.id),
    ]);
    return {
      date,
      bookings: sales.bookings,
      seats: sales.seatsSold,
      cash: cash.received,
      digital: mobileMoney.received,
      total: cash.received + mobileMoney.received,
      refunds: cash.refundsPaidOut,
      transactions,
    };
  }
  const [{ bookings, revenue }, transactions] = await Promise.all([
    analyticsApi.operatorDashboard({ dateFrom: date, dateTo: date }), salesOf(date, null),
  ]);
  const cash = revenue.byMethod.find(({ method }) => method === 'cash');
  return {
    date,
    bookings: bookings.total,
    seats: bookings.seatsSold,
    cash: cash?.gross ?? 0,
    digital: revenue.gross - (cash?.gross ?? 0),
    total: revenue.gross,
    refunds: cash?.refunds ?? 0,
    transactions,
  };
}

// ---- Reports ----

/** How many periods each report covers. The backend allows at most 366 days. */
const PERIODS: Record<ReportUnit, number> = { day: 14, week: 12, month: 12 };

/** Administrators see every company, or the one they give. */
export async function getOperatorReport(unit: ReportUnit, company = ''): Promise<OperatorReport> {
  const to = localDate();
  const from = shift(periodStart(to, unit), unit, 1 - PERIODS[unit]);
  const range = { dateFrom: from, dateTo: to, ...(company && { operator: company }) };
  const isPlatform = isAdminRole(currentViewer()?.role) && !company;
  const [
    revenue, bookings, routes, methods, cancellations, companies, trips, dashboard, agents,
  ] = await Promise.all([
    analyticsApi.report('revenue', { ...range, period: unit }),
    analyticsApi.report('bookings', { ...range, period: unit }),
    analyticsApi.report('routes', { ...range, limit: 5 }),
    analyticsApi.report('payment-methods', range),
    analyticsApi.report('cancellations', range),
    isPlatform ? analyticsApi.report('operators', range) : null,
    analyticsApi.report('trips', { ...range, limit: 20 }),
    isPlatform ? null : analyticsApi.operatorDashboard(range),
    // Of one company only: the report does not say whose agents they are.
    isPlatform ? null : analyticsApi.report('agents', range),
  ]);
  const made = new Map(bookings.rows.map((row) => [row.period, row]));
  return {
    from,
    to,
    rows: revenue.rows.map((row) => {
      const booked = made.get(row.period);
      return {
        start: unit === 'month' ? `${row.period}-01` : row.period,
        gross: row.gross,
        refunds: row.refunds,
        net: row.net,
        payments: row.payments,
        bookings: booked?.bookings ?? 0,
        seats: booked?.seats ?? 0,
        cancelled: (booked?.cancelled ?? 0) + (booked?.refunded ?? 0),
        expired: booked?.expired ?? 0,
      };
    }),
    totals: {
      gross: revenue.totals?.gross ?? 0,
      refunds: revenue.totals?.refunds ?? 0,
      net: revenue.totals?.net ?? 0,
      seats: bookings.rows.reduce((sum, row) => sum + row.seats, 0),
    },
    routes: routes.rows.map((row) => ({ from: row.from, to: row.to, seats: row.seats })),
    methods: methods.rows.map((row) => ({ method: methodOf(row.method), gross: row.gross })),
    cancellations: {
      cancelled: cancellations.totals?.cancelled ?? 0,
      rate: cancellations.totals?.cancellationRate ?? 0,
    },
    occupancy: dashboard && {
      trips: dashboard.trips.trips,
      cancelled: dashboard.trips.cancelledTrips,
      booked: dashboard.trips.bookedSeats,
      sellable: dashboard.trips.bookableSeats,
      rate: dashboard.trips.rate,
    },
    trips: trips.rows.map((row) => ({
      id: row.tripId,
      name: row.routeName,
      company: row.operator,
      departure: row.departure,
      status: row.status,
      seats: row.seats,
      sellable: row.bookableSeats,
      occupancy: row.occupancy,
      fares: row.fares,
    })),
    agents: agents && agents.rows.map((row) => ({
      id: row.agentId ?? '',
      name: row.fullName ?? '',
      station: row.stationName ?? '',
      bookings: row.bookings,
      seats: row.seats,
      collected: row.cashCollected,
      refunded: row.cashRefunded,
      checked: row.ticketsChecked,
      lastActiveAt: row.lastActiveAt,
    })),
    companies: companies && companies.rows.map((row) => ({
      id: row.operatorId,
      name: row.operator ?? '',
      net: row.net,
      gross: row.gross,
      refunds: row.refunds,
      bookings: row.bookings,
      seats: row.seats,
      cancelled: row.cancelledBookings,
      occupancy: row.occupancy,
    })),
  };
}

/** The charts of the administrators' overview, about every company. */
export async function getPlatformCharts(): Promise<PlatformCharts> {
  const to = localDate();
  const month = { dateFrom: addDays(to, -29), dateTo: to };
  const since = (unit: ReportUnit) =>
    ({ dateFrom: shift(periodStart(to, unit), unit, 1 - PERIODS[unit]), dateTo: to, period: unit });
  const [months, days, routes, companies, methods] = await Promise.all([
    analyticsApi.report('revenue', since('month')),
    analyticsApi.report('bookings', since('day')),
    analyticsApi.report('routes', { ...month, limit: 5 }),
    analyticsApi.report('operators', { ...month, limit: 5 }),
    analyticsApi.report('payment-methods', month),
  ]);
  return {
    months: months.rows.map(({ period, gross }) => ({ start: `${period}-01`, gross })),
    days: days.rows.map(({ period, bookings }) => ({ start: period, bookings })),
    routes: routes.rows.map(({ from, to: end, seats }) => ({ from, to: end, seats })),
    companies: companies.rows.slice(0, 5)
      .map(({ operatorId, operator, net }) => ({ id: operatorId, name: operator ?? '', net })),
    methods: methods.rows.map(({ method, gross }) => ({ method: methodOf(method), gross })),
  };
}
