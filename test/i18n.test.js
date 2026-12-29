import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'vitest';
import { parseAst } from 'vite';
import { tripsFor } from '../src/api/catalog.js';
import { layouts } from '../src/domain/layouts.ts';
import en from '../src/i18n/en.js';
import fr from '../src/i18n/fr.js';
import legalEn from '../src/i18n/legal.en.js';
import legalFr from '../src/i18n/legal.fr.js';
import { createI18n, pickLanguage } from '../src/i18n/translate.js';

const english = createI18n('en');
const french = createI18n('fr');
// French numbers use a narrow non-breaking space, and some marks follow a non-breaking space.
const plain = (text) => text.replace(/[  ]/g, ' ');

const isPlural = (value) => typeof value === 'object' && 'other' in value;

function flatten(messages, prefix = '') {
  return Object.entries(messages).flatMap(([key, value]) =>
    (typeof value === 'string' || isPlural(value)
      ? [[prefix + key, value]]
      : flatten(value, `${prefix}${key}.`)));
}

const placeholders = (text) => [...text.matchAll(/\{\w+\}|<\/?\w+>/g)].map(([match]) => match).sort();

test('both languages have the same messages, values and tags', () => {
  const englishMessages = new Map(flatten(en));
  const frenchMessages = new Map(flatten(fr));
  assert.deepEqual([...frenchMessages.keys()].sort(), [...englishMessages.keys()].sort());

  for (const [key, message] of englishMessages) {
    const translation = frenchMessages.get(key);
    const forms = isPlural(message) ? ['one', 'other'] : [null];
    assert.equal(isPlural(translation), isPlural(message), key);
    for (const form of forms) {
      const [from, to] = form ? [message[form], translation[form]] : [message, translation];
      assert.ok(from?.trim() && to?.trim(), `${key} is empty`);
      assert.deepEqual(placeholders(to), placeholders(from), `${key} ${form ?? ''}`);
    }
  }
});

test('the privacy notice and terms have the same sections in both languages', () => {
  for (const page of ['privacy', 'terms']) {
    assert.deepEqual(
      legalFr[page].map(({ text }) => text.length), legalEn[page].map(({ text }) => text.length), page,
    );
    for (const { title, text } of [...legalEn[page], ...legalFr[page]]) {
      assert.ok(title && text.every((paragraph) => paragraph.trim()), title);
    }
  }
});

test('the saved language comes first, then the browser, then the default', () => {
  assert.equal(pickLanguage('en', ['fr-CM']), 'en');
  assert.equal(pickLanguage(null, ['fr-CM', 'en']), 'fr');
  assert.equal(pickLanguage('de', ['de', 'EN-us', 'fr']), 'en');
  assert.equal(pickLanguage('constructor', ['de']), 'fr');
  assert.equal(pickLanguage(null), 'fr');
});

test('each language uses its own plural rules', () => {
  assert.equal(english.t('count.trips', { count: 0 }), '0 trips');
  assert.equal(french.t('count.trips', { count: 0 }), '0 trajet');
  assert.equal(french.t('count.trips', { count: 1 }), '1 trajet');
  assert.equal(french.t('count.trips', { count: 2 }), '2 trajets');
});

test('each language formats dates, money and lists, using Cameroon time', () => {
  const late = '2026-12-01T23:30:00.000Z';
  // Some versions put a comma after the weekday.
  assert.equal(english.formatDateTime(late).replace(',', ''), 'Wed 2 Dec at 00:30');
  assert.equal(plain(french.formatDateTime(late)), 'mer. 2 déc. à 00:30');
  assert.equal(french.formatShortDay('2026-12-01T12:00:00.000Z'), 'mar. 1er déc.');
  assert.equal(french.formatShortDay('2026-12-11T12:00:00.000Z'), 'ven. 11 déc.');
  assert.equal(english.formatMoney(10500), '10,500 XAF');
  assert.equal(plain(french.formatMoney(10500)), '10 500 XAF');
  assert.equal(english.seatMessage('seat.list', ['4']), 'Seat 4');
  assert.equal(english.seatMessage('seat.list', ['1', '3']), 'Seats 1 and 3');
  assert.equal(french.seatMessage('seat.list', ['1', '3', '10']), 'Places 1, 3 et 10');
  assert.equal(plain(english.describeSeats(layouts.classic, ['3', '4'])), '3 (aisle) and 4 (middle)');
  assert.equal(plain(french.describeSeats(layouts.classic, ['1', '3'])), '1 (fenêtre) et 3 (couloir)');
});

test('French punctuation stays on the same line', () => {
  assert.equal(french.t('home.destinations'), 'Où voulez-vous aller ?');
});

test('values can never become tags', () => {
  const parts = english.parts('account.reference', { reference: '<b>x</b>' });
  assert.deepEqual(parts, [{ text: 'Reference ' }, { tag: 'ref', text: '<b>x</b>' }]);
});

test('unknown codes and missing agency text still show something useful', () => {
  assert.equal(french.errorMessage({ code: 'SOMETHING_NEW' }), fr.apiError.UNKNOWN);
  assert.equal(french.errorMessage({ code: 'BAD_CREDENTIALS' }), fr.apiError.BAD_CREDENTIALS);
  assert.equal(french.fieldError('somethingNew'), fr.validation.unknown);
  assert.equal(english.t('amenities.sauna'), 'sauna');
  assert.equal(english.localized({ en: 'Hello', fr: 'Bonjour' }), 'Hello');
  assert.equal(french.localized({ en: 'Hello', fr: '' }), 'Hello');
  assert.equal(french.localized('Hello'), 'Hello');
  assert.equal(french.localized(undefined), '');
});

test('every code in the sample trips is translated', () => {
  for (const trip of tripsFor('douala', 'yaounde', '2026-12-05')) {
    for (const messages of [en, fr]) {
      assert.ok(messages.tripClass[trip.travelClass], trip.travelClass);
      for (const amenity of trip.amenities) assert.ok(messages.amenities[amenity], amenity);
    }
    assert.ok(trip.agency.paymentInstructions.en && trip.agency.paymentInstructions.fr);
  }
});

test('every error code in the mock API has a message', () => {
  const source = ['mock.js', 'account.js', 'checkout.js', 'live.ts', 'liveBooking.ts', 'liveOperations.ts', 'liveCounter.ts', 'liveFinance.ts', 'liveAdmin.ts', 'agency.js', 'fleet.js', 'admin.js', 'store.js']
    .map((file) => readFileSync(new URL(`../src/api/${file}`, import.meta.url), 'utf8'))
    .join('\n');
  const codes = [...source.matchAll(/new ApiError\(\s*'(\w+)'/g)].map(([, code]) => code);
  assert.ok(codes.length > 5);
  for (const code of codes) assert.ok(en.apiError[code], code);
});

test('every code the backend client gives has a message', () => {
  const source = ['errors.ts', 'api.ts']
    .map((file) => readFileSync(new URL(`../src/services/${file}`, import.meta.url), 'utf8'))
    .join('\n');
  const codes = [...source.matchAll(/(?:return|ApiError\()\s*'([A-Z_]+)'/g)].map(([, code]) => code);
  const fields = [...source.matchAll(/return '([a-z]\w*)'/g)].map(([, code]) => code);
  assert.ok(codes.length > 5 && fields.length > 3);
  for (const code of codes) assert.ok(en.apiError[code], code);
  for (const code of fields) assert.ok(en.validation[code], code);
});

test('shared details leave out personal information in both languages', () => {
  const [trip] = tripsFor('douala', 'yaounde', '2026-12-05');
  const booking = {
    reference: 'TH-ABC234',
    status: 'reserved',
    trip,
    seats: ['3'],
    total: 5250,
    paymentDeadline: '2026-12-04T10:00:00.000Z',
    contact: { name: 'Secret Name', phone: '677123456', email: 'secret@example.com' },
  };
  const expected = {
    en: ['Preview only', 'Douala to Yaoundé', 'Classic', 'Seat 3', 'TH-ABC234', 'Payment due: 5,250 XAF'],
    fr: ['Aperçu uniquement', 'De Douala à Yaoundé', 'Classique', 'Place 3', 'TH-ABC234', 'À payer : 5 250 XAF'],
  };
  for (const i18n of [english, french]) {
    const unpaid = plain(i18n.shareText(booking));
    for (const text of expected[i18n.language]) assert.ok(unpaid.includes(text), text);
    for (const text of Object.values(booking.contact)) assert.ok(!unpaid.includes(text), text);
  }
  const paid = french.shareText({ ...booking, status: 'paid' });
  assert.ok(paid.includes('Paiement enregistré') && !paid.includes('À payer'));
});

// ---- Checks on the code itself ----

const src = new URL('../src/', import.meta.url);
const files = readdirSync(src, { recursive: true })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => /\.[jt]sx?$/.test(file) && !/^(i18n|api|services)\/|^config\.[jt]s$/.test(file));

/** Parse a source file in the language its name says. */
const parseFile = (file) => parseAst(readFileSync(new URL(file, src), 'utf8'), {
  lang: /\.tsx$/.test(file) ? 'tsx' : /\.ts$/.test(file) ? 'ts' : 'jsx',
});

function walk(node, visit) {
  if (Array.isArray(node)) node.forEach((item) => walk(item, visit));
  else if (node && typeof node === 'object') {
    visit(node);
    for (const [key, value] of Object.entries(node)) if (key !== 'parent') walk(value, visit);
  }
}

const textAttributes = new Set([
  'alt', 'aria-label', 'heading', 'hint', 'label', 'placeholder', 'title', 'submitLabel', 'busyLabel',
]);
// Names from the browser, not text that travelers see.
const browserNames = /^(Arrow(Up|Down|Left|Right)|Enter|Escape|AbortError|NotAllowedError|SecurityError|NotFoundError|OverconstrainedError)$/;

test('all the text that travelers see can be translated', () => {
  const found = [];
  const pageNames = new Set(); // The name of a page in its file, as in lazyPage(load, 'Booking').
  for (const file of files) {
    walk(parseFile(file), (node) => {
      if (node.type === 'CallExpression' && node.callee.name === 'lazyPage') {
        pageNames.add(node.arguments[1]);
      }
      if (pageNames.has(node)) return;
      const report = (text) => found.push(`${file}: ${text.trim()}`);
      if (node.type === 'JSXText' && /\p{L}/u.test(node.value)) report(node.value);
      if (node.type === 'JSXAttribute' && textAttributes.has(node.name.name)
        && typeof node.value?.value === 'string' && /\p{L}/u.test(node.value.value)) {
        report(node.value.value);
      }
      // Text in code, such as 'Saving…' or `Choose ${count}`, usually starts with a capital letter.
      const text = node.type === 'TemplateElement' ? node.value.cooked : node.value;
      if ((node.type === 'Literal' || node.type === 'TemplateElement') && typeof text === 'string'
        && /^\s*\p{Lu}\p{Ll}/u.test(text) && !browserNames.test(text)) report(text);
    });
  }
  assert.deepEqual(found, []);
});

test('every message used in the code exists, and every message is used', () => {
  const messages = new Map(flatten(en));
  const used = new Set();
  const prefixes = new Set();
  for (const file of [...files, 'i18n/translate.js']) {
    walk(parseFile(file), (node) => {
      // Keys can also be kept in lists, such as the help questions.
      if (node.type === 'Literal' && /^[a-z]\w*\.\w+$/i.test(node.value ?? '')
        && Object.hasOwn(en, node.value.split('.')[0])) used.add(node.value);
      // Keys made from a code, such as `status.${status}`.
      if (node.type === 'TemplateLiteral') {
        const [, prefix] = /^([a-z]\w*\.\w*)$/i.exec(node.quasis[0].value.cooked) ?? [];
        if (prefix) prefixes.add(prefix);
      }
    });
  }
  assert.deepEqual([...used].filter((key) => !messages.has(key)), [], 'missing messages');
  const unused = [...messages.keys()]
    .filter((key) => !used.has(key) && ![...prefixes].some((prefix) => key.startsWith(prefix)));
  assert.deepEqual(unused, [], 'unused messages');
});

test('French writes decimals with a comma, and one dot after a date such as "29 déc."', () => {
  assert.equal(plain(french.t('reports.full', { rate: 33.3 })), '33,3 % des places occupées');
  assert.match(english.t('reports.full', { rate: 33.3 }), /33\.3/);
  const range = french.t('reports.range', { from: 'mer. 16 déc.', to: 'mar. 29 déc.' });
  assert.match(range, /au mar\. 29 déc\. L’argent/);
  assert.match(english.t('reports.range', { from: 'Wed 16 Dec', to: 'Tue 29 Dec' }), /29 Dec\. /);
});
