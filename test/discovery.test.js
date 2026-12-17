import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import { tripsFor } from '../src/api/catalog.js';
import * as api from '../src/api/mock.js';
import { matchPlaces } from '../src/components/PlaceCombobox.tsx';
import {
  dayPartOf, filterTrips, placeId, seatsLeft,
} from '../src/domain/search.ts';

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  },
});
beforeEach(() => store.clear());

const trips = tripsFor('douala', 'yaounde', '2026-12-05');

test('trips can be filtered by arrival time, station and free seats', () => {
  const evening = filterTrips(trips, { arrivalPart: ['evening'] });
  assert.ok(evening.length > 0 && evening.length < trips.length);
  assert.ok(evening.every((trip) => dayPartOf(trip.arrival) === 'evening'));

  const station = trips[0].boarding.id;
  const fromStation = filterTrips(trips, { station: [station] });
  assert.ok(fromStation.length > 0 && fromStation.every((trip) => trip.boarding.id === station));

  const roomy = filterTrips(trips, { minSeats: '20' });
  assert.ok(roomy.every((trip) => seatsLeft(trip) >= 20));
  assert.equal(filterTrips(trips, { minSeats: '' }).length, trips.length);
});

test('recommended puts a trip that is both cheapest and fastest first', () => {
  const base = trips[0];
  const make = (id, seatPrice, durationMinutes, departure) => ({
    ...base, id, seatPrice, durationMinutes, departure,
  });
  const sample = [
    make('slow-cheap', 3000, 600, '2026-12-05T06:00:00.000Z'),
    make('best', 3000, 300, '2026-12-05T09:00:00.000Z'),
    make('fast-dear', 9000, 300, '2026-12-05T07:00:00.000Z'),
  ];
  const order = filterTrips(sample, { sort: 'recommended' }).map((trip) => trip.id);
  assert.equal(order[0], 'best');
  // The other two tie, so the earlier departure comes first.
  assert.deepEqual(order.slice(1), ['slow-cheap', 'fast-dear']);
});

test('city IDs ignore accents and case, like the sample data', () => {
  assert.equal(placeId('Ngaoundéré'), 'ngaoundere');
  assert.equal(placeId(' Yaoundé '), 'yaounde');
  assert.equal(placeId('Kribi Plage'), 'kribi-plage');
});

test('the place box finds cities and stations, and a station chooses its city', () => {
  const places = [{ id: 'douala', name: 'Douala' }, { id: 'yaounde', name: 'Yaoundé' }];
  const stations = [
    { id: 's1', name: 'Mvan', city: 'yaounde' },
    { id: 's2', name: 'Akwa', city: 'douala' },
  ];
  // The city comes before its stations.
  assert.deepEqual(matchPlaces('yaounde', places, stations).map((item) => item.name), ['Yaoundé', 'Mvan']);
  const [station] = matchPlaces('mva', places, stations);
  assert.equal(station.city, 'yaounde');
  assert.equal(station.detail, 'Yaoundé');
  // Words can come in any order, and the station's city counts.
  assert.deepEqual(matchPlaces('akwa douala', places, stations).map((item) => item.name), ['Akwa']);
  // Before typing, only cities are offered.
  assert.equal(matchPlaces('', places, stations).length, 2);
});

test('the demo lists routes with their operators, stations, and operator profiles', async () => {
  const { routes } = await api.listLocations();
  assert.ok(routes.length > 0 && routes.every((route) => route.operators > 0));

  const stations = await api.listStations();
  assert.ok(stations.some((station) => station.type === 'terminal'));
  assert.ok(stations.some((station) => station.type === 'agency'));

  const operators = await api.listOperators();
  assert.ok(operators.length > 0);
  const [first] = operators;
  const profile = await api.getOperator(first.id);
  assert.equal(profile.name, first.name);
  assert.equal(profile.routes.length, first.routeCount);
  assert.ok(profile.routes.every((route) => route.fromName && route.toName));
  await assert.rejects(api.getOperator('nobody'), (error) => error.code === 'NOT_FOUND');
});
