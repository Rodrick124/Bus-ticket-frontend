// How the route form holds the two ends of a route: a station's ID, or `city:Douala` for an end
// without a station, which routes made elsewhere can have.
import type { EndpointInput } from '../types/api.ts';
import type { RouteEnd } from '../types/operations.ts';

const CITY = 'city:';

export const routeEndValue = ({ stationId, city }: Pick<RouteEnd, 'stationId' | 'city'>) =>
  stationId ?? `${CITY}${city}`;

export const routeEnd = (value: string): EndpointInput => (value.startsWith(CITY)
  ? { city: value.slice(CITY.length) } : { stationId: value });
