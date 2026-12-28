// Used by the files that serve the page API from the backend: live.ts and the others next to it.
import type { Page } from '../types/api.ts';
import { ApiError, type RequestError } from './error.ts';

/** The most the backend sends at once. */
export const PAGE = 100;
const MOST_PAGES = 10;

export async function everyPage<T>(
  load: (query: { page: number; limit: number }) => Promise<Page<T>>,
) {
  const all: T[] = [];
  for (let page = 1; page <= MOST_PAGES; page += 1) {
    const { items, meta } = await load({ page, limit: PAGE });
    all.push(...items);
    if (!meta?.hasNextPage) break;
  }
  return all;
}

/**
 * Administrators name the company a page is about: `ofCompany` for lists, and `forCompany` for new
 * things. Staff leave it empty, because the backend only ever lets them work on their own.
 */
export const ofCompany = (company: string) => (company ? { operator: company } : {});
export const forCompany = (company: string) => (company ? { operatorId: company } : {});

/** For extra details the page can do without. A lost session still counts as an error. */
export const optional = <T>(work: Promise<T>): Promise<T | null> =>
  work.catch((error: RequestError) => {
    if (error.code === 'UNAUTHENTICATED') throw error;
    return null;
  });

/**
 * Field errors from the backend under the forms' names. `rules` gives, for each backend field, the
 * form field and the validation code; a function gets the HTTP status.
 */
export type FieldRule = [string, string] | ((status: number) => [string, string]);

export async function renamingFields<T>(
  work: Promise<T>,
  rules: Record<string, FieldRule>,
): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof ApiError && Object.keys(error.fields).length) {
      const status = Number(error.details.status);
      const fields: Record<string, string> = {};
      for (const [name, code] of Object.entries(error.fields)) {
        const rule = rules[name];
        const [field, message] = typeof rule === 'function' ? rule(status) : rule ?? [name, code];
        fields[field] ??= message;
      }
      error.fields = fields;
    }
    throw error;
  }
}

/** The backend's names for what a bus offers, and the ones in src/i18n. The others are the same. */
const AMENITIES: Record<string, string> = {
  air_conditioning: 'airConditioning',
  reclining_seats: 'reclining',
  usb_charging: 'charging',
  extra_luggage: 'luggage',
};
const SERVER_AMENITIES = Object.fromEntries(
  Object.entries(AMENITIES).map(([server, name]) => [name, server]),
);

export const amenityName = (server: string) => AMENITIES[server] ?? server;
export const serverAmenity = (name: string) => SERVER_AMENITIES[name] ?? name;
