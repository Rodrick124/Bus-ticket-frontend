// Which live updates each kind of page listens to. Pass one as `live` to useLoad or Loaded.
import type { LiveUpdates } from '../types/realtime.ts';
import { currentTrips } from './booking.ts';
import type { Booking } from '../types/domain.ts';

/** Fewer than the 30 subscriptions the server allows in 10 seconds. */
const MOST_TRIPS = 20;

const tripRoom = (id: string) => `trip:${id}`;
export const bookingRoom = (id: string) => `booking:${id}`;

/** Lists of bookings and trips. Staff and admins get these in the room they are always in. */
export const bookingUpdates: LiveUpdates = { events: ['booking:updated', 'trip:updated'] };

/** Passengers hear about their own bookings, but must follow each trip. */
export const myBookingUpdates: LiveUpdates = {
  events: bookingUpdates.events,
  rooms: (bookings: Booking[]) =>
    currentTrips(bookings).slice(0, MOST_TRIPS).map((booking) => tripRoom(booking.trip.id)),
};

export const oneBookingUpdates: LiveUpdates = {
  events: bookingUpdates.events,
  rooms: (booking: Booking) => [
    tripRoom(booking.trip.id), ...(booking.id ? [bookingRoom(booking.id)] : []),
  ],
};

/** Seats and times of one trip. */
export const tripUpdates = (id = ''): LiveUpdates => ({
  events: ['seats:changed', 'trip:updated'], rooms: [tripRoom(id)],
});

/** At checkout the seats are held, and booking them changes the plan, so only the trip matters. */
export const checkoutUpdates = (id = ''): LiveUpdates => ({
  events: ['trip:updated'], rooms: [tripRoom(id)],
});
