import { config } from '../config.ts';
import { buildSeats } from '../domain/layouts.ts';
import { formatTime } from '../domain/time.ts';
import { addMessages, hasMessages, messagesOf } from './messages.js';

export const languages = {
  en: { name: 'English', short: 'EN', locale: 'en-GB', load: () => import('./en.js') },
  fr: { name: 'Français', short: 'FR', locale: 'fr-FR', load: () => import('./fr.js') },
};

/** Needed before `createI18n` can use the language. */
export async function loadLanguage(language) {
  if (!hasMessages(language)) addMessages(language, (await languages[language].load()).default);
}

export const isLanguage = (value) => Object.hasOwn(languages, value ?? '');

/** Use the saved choice, then the first browser language we support, then the default. */
export function pickLanguage(saved, browserLanguages = []) {
  if (isLanguage(saved)) return saved;
  return browserLanguages
    .map((tag) => tag.toLowerCase().split('-')[0])
    .find(isLanguage) ?? config.defaultLanguage;
}

// Settings that any message can use as a {value}.
const {
  minPassengers, maxPassengers, minPasswordLength, maxPasswordLength,
} = config;
const settings = { minPassengers, maxPassengers, minPasswordLength, maxPasswordLength };

/** Text and formatting for one language. This doesn't use React, so it can be tested separately. */
export function createI18n(language) {
  const { locale } = languages[language];
  const messages = messagesOf(language);
  const plurals = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);
  const lists = new Intl.ListFormat(locale);
  const days = new Intl.DateTimeFormat(locale, {
    timeZone: config.timeZone, weekday: 'short', day: 'numeric', month: 'short',
  });

  const months = new Intl.DateTimeFormat(locale, {
    timeZone: config.timeZone, month: 'short', year: 'numeric',
  });

  const find = (key) => key.split('.').reduce((value, part) => value?.[part], messages);

  function template(key, { count } = {}) {
    let message = find(key);
    if (typeof message === 'object') message = message[plurals.select(count)] ?? message.other;
    // Show something readable if the server sends a value that has no translation.
    if (message === undefined) return key.split('.').pop();
    // French puts a space before these marks. Stop them from moving to a new line on their own.
    return language === 'fr'
      ? message.replace(/ ([?!:;»])/g, ' $1').replace(/« /g, '« ')
      : message;
  }

  const fill = (text, values) => text.replace(/\{(\w+)\}(\.?)/g, (match, name, stop) => {
    const value = values[name] ?? settings[name];
    if (value === undefined || value === null) return match;
    // French writes 33,3 where English writes 33.3.
    const shown = typeof value === 'number' && !Number.isInteger(value) ? numbers.format(value) : String(value);
    // A French date can end in "déc.", which is enough to end the sentence too.
    return shown.endsWith('.') ? shown : shown + stop;
  });

  const t = (key, values = {}) => fill(template(key, values), values);

  /**
   * Split a message into plain text and <tag>marked text</tag>. Values are added after splitting,
   * so a value such as a traveler's name can never be treated as a tag.
   */
  function parts(key, values = {}) {
    const pieces = template(key, values).split(/<(\w+)>(.*?)<\/\1>/);
    const result = [];
    for (let index = 0; index < pieces.length; index += 3) {
      if (pieces[index]) result.push({ text: fill(pieces[index], values) });
      if (pieces[index + 1]) {
        result.push({ tag: pieces[index + 1], text: fill(pieces[index + 2], values) });
      }
    }
    return result;
  }

  const formatNumber = (number) => numbers.format(number);
  const formatMoney = (amount) => `${numbers.format(amount)} XAF`;
  // French writes the first of the month as "1er", which browsers don't do.
  const formatShortDay = (iso) => days.formatToParts(new Date(iso))
    .map(({ type, value }) => (
      language === 'fr' && type === 'day' && value === '1' ? '1er' : value
    ))
    .join('');
  const formatDateTime = (iso) =>
    t('format.dateTime', { day: formatShortDay(iso), time: formatTime(iso) });
  const formatList = (items) => lists.format(items);

  /** For a message about seats, such as "Seats 3 and 10". */
  const seatMessage = (key, seats) => t(key, { count: seats.length, list: formatList(seats) });

  /** For example, "3 (aisle) and 10 (window)". Each number stays with its position. */
  function describeSeats(layout, ids) {
    if (!layout) return formatList(ids);
    const positions = new Map(buildSeats(layout).map((seat) => [seat.id, seat.position]));
    return formatList(ids.map((id) => `${id} (${t(`seatPosition.${positions.get(id)}`)})`));
  }

  /** Text that agencies provide in each language. Use another language if this one is missing. */
  function localized(value) {
    if (!value || typeof value === 'string') return value ?? '';
    return value[language] || value[config.defaultLanguage]
      || Object.values(value).find(Boolean) || '';
  }

  /**
   * The agency, and the class of the bus when it is known.
   * @param {Pick<import('../types/domain.ts').Trip, 'agency' | 'travelClass'>} trip
   */
  const agencyLine = ({ agency, travelClass }) => (travelClass
    ? `${agency.name}, ${t(`tripClass.${travelClass}`)}` : agency.name);

  /**
   * For example, "Douala to Buea with Test Voyages, Classic".
   * @param {import('../types/domain.ts').Trip} trip
   */
  const tripLine = (trip) =>
    t('trip.routeWith', { from: trip.from.name, to: trip.to.name, agency: agencyLine(trip) });

  /** How to pay at the counter, in the agency's words if it has given any. */
  const payAtCounter = (agency) =>
    localized(agency.paymentInstructions) || t('booking.payCounter', { agency: agency.name });

  /** The message for an API error code. Connection errors have no code. */
  const errorMessage = ({ code }) =>
    t(find(`apiError.${code}`) ? `apiError.${code}` : 'apiError.UNKNOWN');

  const fieldError = (code) =>
    t(find(`validation.${code}`) ? `validation.${code}` : 'validation.unknown');

  /** Details that are safe to share. Never add the passenger's name, phone number or email. */
  function shareText({ reference, status, trip, seats, total, paymentDeadline }) {
    return [
      ...(config.preview ? [t('share.preview')] : []),
      t('trip.route', { from: trip.from.name, to: trip.to.name }),
      t('share.trip', {
        date: formatDateTime(trip.departure),
        agency: agencyLine(trip),
      }),
      seatMessage('seat.list', seats),
      t('share.reference', { reference }),
      status === 'paid'
        ? t('share.paid')
        : paymentDeadline
          ? t('share.due', { total: formatMoney(total), date: formatDateTime(paymentDeadline) })
          : t('share.dueAnytime', { total: formatMoney(total) }),
    ].join('\n');
  }

  return {
    language,
    t,
    parts,
    formatMoney,
    formatNumber,
    formatShortDay,
    formatDateTime,
    seatMessage,
    formatList,
    describeSeats,
    formatMonth: (value) => months.format(new Date(value)),
    localized,
    agencyLine,
    tripLine,
    payAtCounter,
    errorMessage,
    fieldError,
    shareText,
  };
}
