// Invented sample data. The PRD requires all of it to be removed before launch.
import { config } from '../config.js';
import { buildSeats, layouts } from '../domain/layouts.js';
import { dayPartOf } from '../domain/search.js';
import { addHours, isValidDate, toUtc } from '../domain/time.js';

export const locations = [
  ['bafoussam', 'Bafoussam'], ['bamenda', 'Bamenda'], ['bertoua', 'Bertoua'],
  ['buea', 'Buea'], ['douala', 'Douala'], ['ebolowa', 'Ebolowa'],
  ['garoua', 'Garoua'], ['kribi', 'Kribi'], ['maroua', 'Maroua'],
  ['ngaoundere', 'Ngaoundéré'], ['yaounde', 'Yaoundé'],
].map(([id, name]) => ({ id, name }));

// [city, city, minutes, Classic seat price in XAF]. Every route runs both ways.
const roads = [
  ['douala', 'yaounde', 285, 5000], ['douala', 'bafoussam', 330, 5000],
  ['douala', 'bamenda', 450, 7000], ['douala', 'buea', 120, 2000],
  ['douala', 'kribi', 210, 3500], ['yaounde', 'bafoussam', 330, 5000],
  ['yaounde', 'bamenda', 480, 7000], ['yaounde', 'kribi', 270, 4500],
  ['yaounde', 'bertoua', 330, 6000], ['yaounde', 'ebolowa', 150, 3000],
  ['yaounde', 'ngaoundere', 720, 12000], ['bafoussam', 'bamenda', 90, 2000],
  ['ngaoundere', 'garoua', 300, 5500], ['garoua', 'maroua', 210, 4000],
];

export const routes = roads.flatMap(([a, b, durationMinutes, price]) => [
  { from: a, to: b, durationMinutes, price },
  { from: b, to: a, durationMinutes, price },
]);

export const agencies = ['Demo Express', 'Demo Voyages', 'Demo Confort'].map((name, index) => ({
  id: `demo-${index + 1}`,
  name,
  paymentInstructions: {
    en: `Pay at the ${name} counter in your departure city. Give them your booking reference.`,
    fr: `Payez au guichet ${name} de votre ville de départ. Donnez votre référence de réservation.`,
  },
}));

const dayTimes = ['06:00', '08:30', '11:00', '14:00', '17:30', '22:00'];
const longTimes = ['07:00', '18:00', '19:30', '20:30'];
const timesFor = (route) => (route.durationMinutes >= 600 ? longTimes : dayTimes);

const locationFor = (id) => locations.find((location) => location.id === id);

/** A repeatable random number generator, so a trip always has the same seats. */
function seeded(text) {
  let state = 2166136261;
  for (const char of text) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function buildTrip(route, date, time, index) {
  const id = [route.from, route.to, date.replaceAll('-', ''), time.replace(':', '')].join('-');
  const isVip = index % 3 === 1;
  const layout = isVip ? layouts.vip : layouts.classic;
  const departure = toUtc(date, time);
  const random = seeded(id);
  const takenShare = 0.1 + random() * 0.65;
  return {
    id,
    agency: agencies[index % agencies.length],
    from: locationFor(route.from),
    to: locationFor(route.to),
    departure,
    arrival: addHours(departure, route.durationMinutes / 60),
    durationMinutes: route.durationMinutes,
    travelClass: isVip ? 'vip' : 'classic',
    amenities: isVip
      ? ['airConditioning', 'reclining', 'charging']
      : ['luggage'],
    // Stock photos that set the scene. They do not show the real vehicle.
    photo: `/photos/${isVip ? 'coach-interior' : dayPartOf(departure)}.webp`,
    layoutId: layout.id,
    seatPrice: isVip ? Math.round((route.price * 1.6) / 500) * 500 : route.price,
    feeRate: config.serviceFeeRate,
    seats: buildSeats(layout).map((seat) => {
      const agencyOnly = random() < 0.2;
      const taken = random() < takenShare;
      return { ...seat, status: agencyOnly ? 'agency' : taken ? 'taken' : 'free' };
    }),
  };
}

export function tripsFor(from, to, date) {
  const route = routes.find((item) => item.from === from && item.to === to);
  if (!route || !isValidDate(date)) return [];
  return timesFor(route).map((time, index) => buildTrip(route, date, time, index));
}

export function findTrip(id) {
  const [from, to, day = ''] = id.split('-');
  const date = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
  return tripsFor(from, to, date).find((trip) => trip.id === id);
}
