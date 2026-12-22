// Invented sample data. The PRD requires all of it to be removed before launch.
import { config } from '../config.ts';
import { runsOn, weeklyClash } from '../domain/fleet.ts';
import { buildSeats, layouts } from '../domain/layouts.ts';
import { dayPartOf } from '../domain/search.ts';
import { addHours, isValidDate, toUtc } from '../domain/time.ts';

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

/** Public profiles of the sample operators. Invented, like the rest of this file. */
const profiles = {
  'demo-1': {
    city: 'douala',
    description: {
      en: 'Sample operator for the preview. Frequent daytime coaches between the main cities.',
      fr: 'Compagnie fictive pour l’aperçu. Des cars fréquents en journée entre les grandes villes.',
    },
  },
  'demo-2': {
    city: 'yaounde',
    description: {
      en: 'Sample operator for the preview. Classic and VIP coaches, including night trips.',
      fr: 'Compagnie fictive pour l’aperçu. Cars classiques et VIP, y compris de nuit.',
    },
  },
  'demo-3': {
    city: 'bafoussam',
    description: {
      en: 'Sample operator for the preview. Comfortable coaches to the west and the north.',
      fr: 'Compagnie fictive pour l’aperçu. Des cars confortables vers l’ouest et le nord.',
    },
  },
};

export const profileOf = (id) => profiles[id] ?? { city: null, description: null };

/**
 * Each sample operator has a station in every city, and each city has a shared terminal. Trips
 * board at their operator's station; VIP trips leave from and arrive at the terminal.
 */
export const terminalOf = (city) => ({
  id: `terminal-${city}`, name: `${locationFor(city)?.name} – Gare routière`, city, type: 'terminal',
});
export const stationOf = (agency, city) => ({
  id: `${agency.id}-${city}`, name: `${agency.name} ${locationFor(city)?.name}`, city, type: 'agency',
});

export const stationsIn = (db = {}) => locations.flatMap(({ id }) => [
  terminalOf(id),
  ...agenciesIn(db).filter((agency) => !agency.suspended).map((agency) => stationOf(agency, id)),
]);

const dayTimes = ['06:00', '08:30', '11:00', '14:00', '17:30', '22:00'];
const longTimes = ['07:00', '18:00', '19:30', '20:30'];
const timesFor = (route) => (route.durationMinutes >= 600 ? longTimes : dayTimes);

/** The agencies an admin manages, or the sample ones before any change. */
export const agenciesIn = (db) => db.agencies ?? agencies;
const agencyIn = (db, id) => agenciesIn(db).find((item) => item.id === id);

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

const classAmenities = { vip: ['airConditioning', 'reclining', 'charging'], classic: ['luggage'] };
const vipPrice = (price) => Math.round((price * 1.6) / 500) * 500;

/** `layout` is a bus's own seat plan, if the operator made one. */
function makeTrip({
  id, agency, route, departure, travelClass, amenities, seatPrice, simulateSales, busName, layout: own,
}) {
  const layout = own ?? layouts[travelClass];
  const blocked = new Set(layout.blocked ?? []);
  const random = seeded(id);
  const takenShare = 0.1 + random() * 0.65;
  const stopAt = (city) => {
    const { id: stationId, name } = travelClass === 'vip' ? terminalOf(city) : stationOf(agency, city);
    return { id: stationId, name };
  };
  return {
    id,
    agency,
    from: locationFor(route.from),
    to: locationFor(route.to),
    boarding: stopAt(route.from),
    dropping: stopAt(route.to),
    busName: busName ?? null,
    departure,
    arrival: addHours(departure, route.durationMinutes / 60),
    durationMinutes: route.durationMinutes,
    travelClass,
    amenities,
    // Stock photos that set the scene. They do not show the real vehicle.
    photo: `/photos/${travelClass === 'vip' ? 'coach-interior' : dayPartOf(departure)}.webp`,
    ...(own ? { layout } : { layoutId: layout.id }),
    seatPrice,
    feeRate: config.serviceFeeRate,
    seats: buildSeats(layout).map((seat) => {
      const agencyOnly = simulateSales && random() < 0.2;
      const taken = simulateSales && random() < takenShare;
      if (blocked.has(seat.id)) return { ...seat, status: 'unavailable' };
      return { ...seat, status: agencyOnly ? 'agency' : taken ? 'taken' : 'free' };
    }),
  };
}

const tripId = (from, to, date, time) =>
  [from, to, date.replaceAll('-', ''), time.replace(':', '')].join('-');

function sampleTrip(db, route, date, time, index) {
  const travelClass = index % 3 === 1 ? 'vip' : 'classic';
  return makeTrip({
    id: tripId(route.from, route.to, date, time),
    agency: agencyIn(db, agencies[index % agencies.length].id),
    route,
    departure: toUtc(date, time),
    travelClass,
    amenities: classAmenities[travelClass],
    seatPrice: travelClass === 'vip' ? vipPrice(route.price) : route.price,
    simulateSales: true,
  });
}

/** A trip from an agency's schedule, with any change made to that one date. */
function scheduledTrip(agency, fleet, schedule, date) {
  // Sample schedules keep the sample trip IDs, so earlier bookings still match.
  const base = tripId(schedule.from, schedule.to, date, schedule.time);
  const id = schedule.sample ? base : `${base}-${schedule.id}`;
  const change = fleet.changes[id] ?? {};
  const busId = change.busId ?? schedule.busId;
  const bus = fleet.buses.find((item) => item.id === busId);
  return {
    ...makeTrip({
      id,
      agency,
      route: schedule,
      departure: toUtc(date, change.time ?? schedule.time),
      travelClass: bus.travelClass,
      amenities: bus.amenities,
      seatPrice: schedule.price,
      simulateSales: schedule.sample,
      busName: bus.plate,
      layout: bus.layout,
    }),
    scheduleId: schedule.id,
    busId,
    driverIds: change.driverIds ?? schedule.driverIds,
    cancelled: Boolean(change.cancelled),
  };
}

/** `db.fleets` holds the schedules of agencies that manage their own, by agency ID. */
export function tripsFor(from, to, date, db = {}) {
  const fleets = db.fleets ?? {};
  if (!isValidDate(date)) return [];
  const route = routes.find((item) => item.from === from && item.to === to);
  const sample = route
    ? timesFor(route)
      .map((time, index) => sampleTrip(db, route, date, time, index))
      .filter((trip) => !fleets[trip.agency.id])
    : [];
  const own = Object.entries(fleets).flatMap(([agencyId, fleet]) => {
    const agency = agencyIn(db, agencyId);
    return fleet.schedules
      .filter((item) => item.from === from && item.to === to && runsOn(item, date))
      .map((item) => scheduledTrip(agency, fleet, item, date));
  });
  return [...sample, ...own].sort((a, b) => a.departure.localeCompare(b.departure));
}

export function findTrip(id, db) {
  const [from, to, day = ''] = id.split('-');
  const date = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6, 8)}`;
  return tripsFor(from, to, date, db).find((trip) => trip.id === id);
}

/** The sample routes, plus any that agencies have added. */
export function routesFor({ fleets = {} } = {}) {
  const all = new Map(routes.map((route) => [`${route.from} ${route.to}`, route]));
  for (const { schedules } of Object.values(fleets)) {
    for (const {
      from, to, durationMinutes, price,
    } of schedules) {
      const key = `${from} ${to}`;
      if (!all.has(key) || price < all.get(key).price) {
        all.set(key, {
          from, to, durationMinutes, price,
        });
      }
    }
  }
  return [...all.values()];
}

/** The operators that run a route, judged by tomorrow's trips. */
export function operatorsOn(route, db, date) {
  const ids = tripsFor(route.from, route.to, date, db)
    .filter((trip) => !trip.cancelled && !trip.agency.suspended)
    .map((trip) => trip.agency.id);
  return [...new Set(ids)];
}

/** Sample buses, drivers and schedules for an agency, matching its sample trips. */
export function sampleFleet(agencyId) {
  const slot = agencies.findIndex((item) => item.id === agencyId);
  const buses = [];
  const drivers = [];
  const schedules = [];
  const addBus = (travelClass) => {
    const number = String(buses.length + 1).padStart(3, '0');
    buses.push({
      id: `bus-${number}`, plate: `DEMO-${number}`, travelClass, amenities: classAmenities[travelClass], active: true,
    });
    return buses.at(-1);
  };
  const addDriver = () => {
    const number = drivers.length + 1;
    drivers.push({
      id: `driver-${number}`,
      name: `Demo Driver ${number}`,
      phone: `6780000${String(number).padStart(2, '0')}`,
      licence: `DEMO-LIC-${number}`,
      active: true,
    });
    return drivers.at(-1);
  };
  for (const route of routes) {
    timesFor(route).forEach((time, index) => {
      if (index % agencies.length !== slot) return;
      const travelClass = index % 3 === 1 ? 'vip' : 'classic';
      const schedule = {
        id: `s-${route.from}-${route.to}-${time.replace(':', '')}`,
        from: route.from,
        to: route.to,
        durationMinutes: route.durationMinutes,
        time,
        days: [0, 1, 2, 3, 4, 5, 6],
        price: travelClass === 'vip' ? vipPrice(route.price) : route.price,
        since: '',
        until: '',
        sample: true,
      };
      const busy = schedules.filter((other) => weeklyClash(schedule, other));
      const bus = buses.find((item) =>
        item.travelClass === travelClass && !busy.some((other) => other.busId === item.id))
        ?? addBus(travelClass);
      const driver = drivers.find((item) =>
        !busy.some((other) => other.driverIds.includes(item.id))) ?? addDriver();
      schedules.push({ ...schedule, busId: bus.id, driverIds: [driver.id] });
    });
  }
  // Spares, for replacing a bus or driver.
  addBus('classic');
  addBus('vip');
  addDriver();
  return {
    buses, drivers, schedules, changes: {},
  };
}
