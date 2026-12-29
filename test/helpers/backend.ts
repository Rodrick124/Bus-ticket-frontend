// A stand-in for the backend's bookings side: one trip, one passenger, and whatever they book.
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { http } from '../../src/services/api.ts';

export const TRIP = 'a'.repeat(24);
export const BOOKING = 'b'.repeat(24);
export const LOCK = 'c'.repeat(24);
const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

export const passenger = {
  id: 'u1', fullName: 'Ama Test', email: 'ama@example.com', phone: '+237677123456',
  role: 'passenger', operatorId: null, emailVerified: true, phoneVerified: false,
  profileImage: null, status: 'active',
};

const point = (key: string, city: string, hours: number) => ({
  key, order: Number(key), city, stationId: null, stationName: `${city} Central`,
  scheduledAt: inHours(hours), expectedAt: inHours(hours), allowBoarding: true, allowDropping: true,
});
const segment = {
  boarding: point('0', 'Douala', 48), dropping: point('1', 'Yaoundé', 52), durationMinutes: 240,
  fares: { standard: 5000, vip: 8000 }, lowestFare: 5000,
};
export const tripView = {
  id: TRIP,
  operator: { id: 'op1', name: 'Fresh Lines', slug: 'fresh-lines', logo: null },
  routeName: 'Douala - Yaoundé',
  serviceDate: '2026-12-25',
  departureAt: segment.boarding.scheduledAt,
  arrivalAt: segment.dropping.scheduledAt,
  status: 'delayed',
  delayMinutes: 30,
  statusReason: null,
  bus: { name: 'Swift', registrationNumber: 'LT 1', type: 'executive', amenities: ['wifi', 'usb_charging'] },
  availableSeats: 3,
  bookable: true,
  segment,
};

export interface Call {
  method: string;
  url: string;
  body: Record<string, unknown> | undefined;
  headers: InternalAxiosRequestConfig['headers'];
  params: Record<string, unknown>;
}
interface Answer { status?: number; data?: unknown; message?: string; errors?: unknown }

/** Replaces the network. `override` can answer a request itself. */
export function startBackend({ signedIn = true, override = () => undefined }: {
  signedIn?: boolean; override?: (call: Call) => Answer | undefined;
} = {}) {
  const calls: Call[] = [];
  let lock: { seats: string[]; extensionsLeft: number; secondsLeft: number } | null = null;
  let status = 'pending';
  let payment: { status: string; method: string } | null = null;

  const seat = (number: string, column: number, seatClass: string, taken = false) => ({
    number, row: 1, column, class: seatClass,
    status: taken ? 'booked' : lock?.seats.includes(number) ? 'locked' : 'available',
    heldByYou: Boolean(lock?.seats.includes(number)) && signedIn,
    price: seatClass === 'vip' ? 8000 : 5000,
  });
  const seatMap = () => ({
    tripId: TRIP, segment, layout: { rows: 1, columns: 5, aisleColumns: [3] },
    seats: [
      seat('1A', 1, 'vip'), seat('1B', 2, 'standard'), seat('1C', 4, 'standard'),
      seat('1D', 5, 'standard', true),
    ],
    summary: { available: 3 }, bookable: true, notBookableReason: null,
    lockPolicy: { ttlSeconds: 300, maxSeats: 10, maxExtensions: 2 },
  });
  const priceOf = (number: string) => (number === '1A' ? 8000 : 5000);
  const lockView = () => lock && ({
    id: LOCK, tripId: TRIP, status: 'active', expiresAt: inHours(0.08), ...lock,
    seats: lock.seats.map((number) => ({ number, class: 'standard', price: priceOf(number) })),
    totalPrice: lock.seats.reduce((sum, number) => sum + priceOf(number), 0),
  });
  const bookingView = () => ({
    id: BOOKING, reference: 'BK-TEST1', status, paymentStatus: status === 'confirmed' ? 'paid' : 'unpaid',
    tripId: TRIP, operatorId: 'op1', userId: 'u1', createdById: 'u1',
    trip: { operatorName: 'Fresh Lines', busName: 'Swift' },
    from: segment.boarding, to: segment.dropping,
    passengers: [{ seat: '1A', seatClass: 'vip', price: 8000, fullName: 'Ama Test' }],
    contact: { fullName: 'Ama Test', phone: '+237677123456', email: 'ama@example.com' },
    totalAmount: 8000,
    paymentDeadline: status === 'pending' ? inHours(0.25) : null,
    payment: status === 'confirmed'
      ? { method: 'mtn_momo', amount: 8000, recordedAt: inHours(0) } : null,
    refundedAmount: 0, selfServiceUntil: inHours(46),
    refundIfCancelledNow: status === 'confirmed' ? { percent: 50, amount: 4000 } : null,
    ticketId: null, cancellationReason: status === 'cancelled' ? 'passenger' : null,
    createdAt: inHours(0),
  });
  const paymentView = () => payment && ({
    id: 'p1', reference: 'PAY-1', bookingId: BOOKING, userId: 'u1', initiatedBy: 'u1', ...payment,
    amount: 8000,
    nextAction: payment.status === 'pending'
      ? { type: 'approve_on_phone', simulateUrl: '/simulate' } : null,
    completedAt: null, settlement: payment.status === 'successful' ? 'booking_confirmed' : null,
    createdAt: inHours(0), updatedAt: inHours(0),
  });
  const ticketView = {
    id: 't1', ticketNumber: 'TK-0001', status: 'valid', bookingId: BOOKING,
    bookingReference: 'BK-TEST1', tripId: TRIP, operatorName: 'Fresh Lines',
    from: segment.boarding, to: segment.dropping,
    seats: [{ seat: '1A', fullName: 'Ama Test', boarding: null }],
    amountPaid: 8000, paymentStatus: 'paid', qrCode: 'signed.code',
  };

  function answer(call: Call): Answer {
    const { method, url, body } = call;
    const at = `${method} ${url}`;
    if (at === 'post /auth/refresh-token') {
      return signedIn ? { data: { accessToken: 'token', user: passenger } } : { status: 401 };
    }
    if (at === 'get /auth/me') return signedIn ? { data: passenger } : { status: 401 };
    if (at === 'get /trips/search') return { data: [tripView] };
    if (at === `get /trips/${TRIP}`) return { data: tripView };
    if (at === `get /trips/${TRIP}/seats`) return { data: seatMap() };
    if (at === `post /trips/${TRIP}/seat-locks`) {
      lock = { seats: body!.seats as string[], extensionsLeft: 2, secondsLeft: 300 };
      return { status: 201, data: { ...lockView(), lockToken: 'secret-token' } };
    }
    if (at === `get /seat-locks/${LOCK}` && lock) return { data: lockView() };
    if (at === `post /seat-locks/${LOCK}/extend` && lock) {
      lock = { ...lock, extensionsLeft: lock.extensionsLeft - 1 };
      return { data: lockView() };
    }
    if (at === 'post /bookings') return { status: 201, data: bookingView() };
    if (at === 'get /bookings') return { data: [bookingView()] };
    if (at === `get /bookings/${BOOKING}` || at === 'get /bookings/reference/BK-TEST1') {
      return { data: bookingView() };
    }
    if (at === `get /bookings/${BOOKING}/ticket`) return { data: ticketView };
    if (at === `patch /bookings/${BOOKING}/cancel`) {
      status = 'cancelled';
      const refund = { id: 'r1', bookingId: BOOKING, amount: 4000, status: 'pending' };
      return { data: { ...bookingView(), refund } };
    }
    if (at === `post /bookings/${BOOKING}/payments`) {
      payment = { status: 'pending', method: String(body!.method) };
      return { status: 201, data: paymentView() };
    }
    if (at === 'post /payments/p1/verify') return { data: paymentView() };
    if (at === 'post /payments/p1/simulate') {
      payment = { ...payment!, status: String(body!.outcome) };
      if (payment.status === 'successful') status = 'confirmed';
      return { data: paymentView() };
    }
    if (at === 'get /payments') return { data: payment ? [paymentView()] : [] };
    if (method === 'get') return { data: [] };
    return { status: 404, message: 'Not found' };
  }

  http.defaults.adapter = async (config) => {
    const call = {
      method: config.method!, url: config.url!, headers: config.headers, params: config.params ?? {},
      body: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
    };
    calls.push(call);
    const {
      status: code = 200, data = null, message = 'No', errors,
    } = override(call) ?? answer(call);
    const response = {
      data: code < 400
        ? { success: true, message: 'OK', data, meta: { page: 1, limit: 100, total: 1, totalPages: 1, hasNextPage: false } }
        : { success: false, message, errors },
      status: code, statusText: '', headers: {}, config,
    } as unknown as AxiosResponse;
    if (code >= 400) throw new AxiosError(message, 'ERR_BAD_REQUEST', config, null, response);
    return response;
  };
  return {
    calls,
    find: (method: string, url: string) => calls.filter((call) => call.method === method && call.url === url),
    setStatus: (next: string) => { status = next; },
  };
}
