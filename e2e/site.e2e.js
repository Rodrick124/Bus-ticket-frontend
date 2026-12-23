import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import en from '../src/i18n/en.js';
import fr from '../src/i18n/fr.js';
import { createI18n } from '../src/i18n/translate.js';
import {
  baseURL, changeDb, chooseSeat, failRequests, fillContact, findPageProblems, makeBooking,
  openPage, readDb, readText, register, reserve, returnToTab, seatLinks, signIn, start,
} from './helpers.js';

let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

/** Run a test in a new browser session, and fail it if the page crashes. */
function pageTest(name, run, { options, allowErrors = false } = {}) {
  test(name, async () => {
    const { context, page, errors } = await openPage(site.browser, options);
    try {
      await run(page, context);
      if (!allowErrors) assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

const heading = (page, name) => page.getByRole('heading', { level: 1, name }).waitFor();

pageTest('search, register, reserve, cancel, sign out and reset a password', async (page) => {
  const email = 'journey@example.com';
  const seat = await chooseSeat(page);
  const checkout = page.url();
  await page.getByRole('main').getByRole('link', { name: 'Create account' }).click();
  await register(page, email);
  await page.getByLabel('Lead passenger’s full name').waitFor();
  assert.equal(page.url(), checkout, 'returns to the same checkout');

  await fillContact(page);
  await page.getByRole('button', { name: 'Reserve seat', exact: true }).dblclick();
  await page.getByText('Your seat is reserved.').waitFor();
  await heading(page, 'Reservation – payment due');
  const { bookings } = await readDb(page);
  assert.equal(bookings.length, 1, 'a double click makes one booking');
  assert.deepEqual(bookings[0].seats, [seat]);

  await page.getByRole('link', { name: 'Go to My bookings' }).click();
  await page.getByRole('link', { name: `View booking ${bookings[0].reference}` }).click();
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel booking' }).click();
  await heading(page, 'Reservation cancelled');
  assert.equal(await page.getByRole('img', { name: /^QR code/ }).count(), 0);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(`${baseURL}/`);
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Reset your password' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await page.getByRole('link', { name: 'Open the link from the email' }).click();
  await page.getByLabel('Password').fill('another long password 2026');
  await page.getByRole('button', { name: 'Change password' }).click();
  await heading(page, 'Password changed');
});

pageTest('retrying after losing the confirmation does not book twice', async (page) => {
  await chooseSeat(page);
  await page.getByRole('main').getByRole('link', { name: 'Create account' }).click();
  await register(page, 'lost@example.com');
  await fillContact(page);

  await failRequests(page, 'createBooking:after');
  await reserve(page);
  await page.getByText('We could not confirm your reservation').waitFor();
  assert.match(page.url(), /\/checkout/, 'does not show a confirmation');
  assert.equal((await readDb(page)).bookings.length, 1, 'the first request was saved');

  await failRequests(page);
  // Coming back to the tab must not mistake the traveler's own saved seat for a conflict.
  await returnToTab(page);
  await page.waitForTimeout(600);
  await reserve(page);
  await page.getByText('Your seat is reserved.').waitFor();
  assert.equal((await readDb(page)).bookings.length, 1);
});

pageTest('reloading after losing the confirmation points to My bookings', async (page) => {
  await chooseSeat(page);
  await page.getByRole('main').getByRole('link', { name: 'Create account' }).click();
  await register(page, 'reload@example.com');
  await fillContact(page);
  await failRequests(page, 'createBooking:after');
  await reserve(page);
  await page.getByText('We could not confirm your reservation').waitFor();

  await failRequests(page);
  await page.reload();
  await page.getByText('Your reservation may have gone through.').waitFor();
  await page.getByRole('link', { name: 'check My bookings' }).click();
  const { bookings: [{ reference }] } = await readDb(page);
  await page.getByRole('link', { name: `View booking ${reference}` }).waitFor();
});

pageTest('a seat taken during checkout is named, and contact details are kept', async (page, context) => {
  // As if the live update never arrived, so the passenger finds out when they reserve.
  await page.addInitScript(() => {
    window.addEventListener('storage', (event) => event.stopImmediatePropagation());
  });
  const seat = await chooseSeat(page);
  await page.getByRole('main').getByRole('link', { name: 'Create account' }).click();
  await register(page, 'conflict@example.com');
  await fillContact(page);

  const other = await context.newPage();
  await other.goto(page.url());
  await fillContact(other);
  await reserve(other);
  await other.getByText('Your seat is reserved.').waitFor();

  await reserve(page);
  await page.getByText(`Seat ${seat} no longer available`).waitFor();
  await page.getByRole('link', { name: 'Choose another seat' }).click();
  await page.locator('button.seat[data-status=free]').first().click();
  await page.getByRole('button', { name: 'Continue to checkout' }).click();
  assert.equal(await page.getByLabel('Lead passenger’s full name').inputValue(), 'Test Traveler');
});

pageTest('a seat taken while the plan is open is marked as taken', async (page) => {
  const reference = await makeBooking(page, 'seats@example.com');
  const { trip, seats: [seat] } = (await readDb(page)).bookings
    .find((booking) => booking.reference === reference);
  await changeDb(page, (db) => { db.bookings[0].status = 'cancelled'; });
  await page.goto(`/trips/${trip.id}/seats?passengers=1`);
  await page.locator(`button[data-seat="${seat}"][data-status=free]`).click();

  await changeDb(page, (db) => { db.bookings[0].status = 'reserved'; });
  await returnToTab(page);
  await page.getByText(`Seat ${seat} no longer available`).waitFor();
  assert.equal(
    await page.locator(`button[data-seat="${seat}"]`).getAttribute('data-status'),
    'taken',
  );
  assert.ok(await page.getByRole('button', { name: 'Continue to checkout' }).isDisabled());
});

pageTest('an open booking shows its latest status', async (page) => {
  const reference = await makeBooking(page, 'status@example.com');
  await changeDb(page, (db) => {
    db.bookings[0].status = 'paid';
    db.bookings[0].paidAt = new Date().toISOString();
  });
  await returnToTab(page);
  await heading(page, 'Booking confirmed');

  await changeDb(page, (db) => {
    db.bookings[0].status = 'reserved';
    db.bookings[0].paidAt = null;
    db.bookings[0].paymentDeadline = '2020-01-01T00:00:00.000Z';
  });
  await returnToTab(page);
  await heading(page, 'Reservation expired');

  await page.goto('/bookings');
  await page.waitForURL('**/passenger/bookings');
  await page.getByLabel('Booking status').selectOption('expired');
  await page.getByRole('link', { name: `View booking ${reference}` }).waitFor();
  await page.reload();
  await page.getByRole('link', { name: `View booking ${reference}` }).waitFor();
});

pageTest('an overdue booking being checked does not ask for payment', async (page) => {
  await makeBooking(page, 'overdue@example.com');
  const { paymentDeadline } = (await readDb(page)).bookings[0];
  await page.getByRole('heading', { name: 'How to pay' }).waitFor();

  // Move the clock past the deadline, and stop the mock from sending its expired status. The page
  // then has an overdue booking that is still reserved, as it will while staff check a payment.
  await failRequests(page, 'getBooking');
  await page.clock.setFixedTime(new Date(new Date(paymentDeadline).getTime() + 60_000));
  await returnToTab(page);
  await page.getByText('The payment deadline was').waitFor();
  await heading(page, 'Reservation – payment due');
  assert.equal(await page.getByRole('heading', { name: 'How to pay' }).count(), 0);
});

pageTest('signing in again after a session ends returns to the same booking', async (page) => {
  const email = 'session@example.com';
  const reference = await makeBooking(page, email);

  // The server ends the session while the booking is open.
  await changeDb(page, (db) => { db.sessionUserId = null; });
  await page.getByRole('button', { name: 'Cancel booking' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel booking' }).click();
  await heading(page, 'Sign in');
  assert.equal(new URL(page.url()).searchParams.get('next'), `/bookings/${reference}`);
  await signIn(page, email);
  await page.getByText(reference).first().waitFor();
});

pageTest('signing out in another tab hides bookings in this one', async (page) => {
  await makeBooking(page, 'tabs@example.com');
  await changeDb(page, (db) => { db.sessionUserId = null; });
  await returnToTab(page);
  await heading(page, 'Sign in');
});

pageTest('a failed sign-in check does not sign the traveler out', async (page) => {
  const reference = await makeBooking(page, 'weak@example.com');
  await failRequests(page, 'me');
  await page.reload();
  await page.getByText('We couldn’t check whether you’re signed in').waitFor();
  assert.ok(page.url().endsWith(`/bookings/${reference}`));

  await failRequests(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await heading(page, 'Reservation – payment due');
});

pageTest('pages that fail to load can be retried, and failed updates keep the page', async (page) => {
  await makeBooking(page, 'retry@example.com');
  await failRequests(page, 'getBooking', 'me');
  await returnToTab(page);
  await page.waitForTimeout(600);
  await heading(page, 'Reservation – payment due');

  await failRequests(page, 'listBookings');
  await page.getByRole('link', { name: 'Go to My bookings' }).click();
  await page.getByText('Your bookings did not load').waitFor();
  await failRequests(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('link', { name: /^View booking/ }).waitFor();

  await page.goto('/');
  await failRequests(page, 'searchTrips');
  await page.getByRole('button', { name: 'Find trips' }).click();
  await page.getByText('The trips did not load').waitFor();
  await failRequests(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByRole('link', { name: /^Choose seat,/ }).first().waitFor();
});

pageTest('travelers cannot open each other’s bookings', async (page) => {
  const reference = await makeBooking(page, 'first@example.com');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL(`${baseURL}/`);
  await page.goto('/register');
  await register(page, 'second@example.com');
  await heading(page, 'Welcome');
  await page.goto(`/bookings/${reference}`);
  await page.getByText('No booking with this reference is linked to your account.').waitFor();
});

pageTest('a page that crashes offers a way back', async (page) => {
  await makeBooking(page, 'crash@example.com');
  await changeDb(page, (db) => { db.bookings[0].trip.layoutId = 'unknown'; });
  await page.reload();
  await heading(page, 'This page stopped working');
  await page.getByRole('link', { name: 'Help' }).first().click();
  await heading(page, 'Help with booking and paying');
}, { allowErrors: true });

pageTest('the offline notice appears and clears', async (page, context) => {
  await page.goto('/');
  await context.setOffline(true);
  await page.getByText('You’re offline.').waitFor();
  await context.setOffline(false);
  await page.getByText('You’re offline.').waitFor({ state: 'detached' });
});

pageTest('the language follows the browser, then the traveler’s choice', async (page, context) => {
  const language = () => page.evaluate(() => document.documentElement.lang);
  await page.goto('/help');
  await heading(page, fr.help.title);
  assert.equal(await language(), 'fr');
  assert.match(await page.title(), /^Aide/);

  const other = await context.newPage();
  await other.goto('/help');
  await heading(other, fr.help.title);

  await page.getByRole('button', { name: 'English' }).click();
  await heading(page, en.help.title);
  assert.equal(await language(), 'en');
  assert.match(await page.title(), /^Help/);
  assert.equal(
    await page.locator('meta[name=description]').getAttribute('content'),
    en.common.description,
  );
  await page.getByText(en.common.languageChanged).waitFor();
  await page.getByRole('button', { name: 'Français' }).waitFor();
  await heading(other, en.help.title);

  await page.reload();
  await heading(page, en.help.title);
}, { options: { locale: 'fr-CM' } });

pageTest('other browser languages use the default language', async (page) => {
  await page.goto('/help');
  await heading(page, fr.help.title);
}, { options: { locale: 'de-DE' } });

pageTest('the site works when storage for the language is blocked', async (page) => {
  await page.addInitScript(() => {
    const blocked = (name) => {
      const original = Storage.prototype[name];
      Storage.prototype[name] = function call(key, ...rest) {
        if (key === 'transpohub.language') throw new DOMException('Blocked', 'SecurityError');
        return original.call(this, key, ...rest);
      };
    };
    blocked('getItem');
    blocked('setItem');
  });
  await page.goto('/help');
  await page.getByRole('button', { name: 'Français' }).click();
  await heading(page, fr.help.title);
});

pageTest('changing language keeps filters, seats, contact details and errors', async (page) => {
  const switchTo = (name) => page.getByRole('button', { name }).click();
  await page.goto('/');
  await page.getByRole('button', { name: en.search.submit }).click();
  await page.getByRole('checkbox', { name: 'Classic' }).check();
  await switchTo('Français');
  assert.ok(await page.getByRole('checkbox', { name: 'Classique' }).isChecked());
  await page.getByText('4 trajets').waitFor();

  await seatLinks(page).first().click();
  const seats = page.locator('button.seat[data-status=free]');
  const id = await seats.first().getAttribute('data-seat');
  await seats.first().click();
  await switchTo('English');
  await page.getByText(`Seat ${id}`, { exact: true }).waitFor();
  const address = page.url();
  await page.getByRole('button', { name: en.seats.continue }).click();
  assert.match(address, new RegExp(`seats=${id}$`));

  await page.getByRole('main').getByRole('link', { name: en.common.createAccount }).click();
  await register(page, 'language@example.com');
  await page.getByLabel(en.checkout.name).fill('Élodie Ŋgɔ');
  await page.getByLabel(en.checkout.phone).fill('123');
  await reserve(page);
  await page.getByText(en.validation.phone).waitFor();

  await switchTo('Français');
  await page.getByText(fr.validation.phone).waitFor();
  assert.equal(await page.getByText(en.validation.phone).count(), 0);
  assert.equal(await page.getByLabel(fr.checkout.name).inputValue(), 'Élodie Ŋgɔ');
  assert.equal(await page.getByLabel(fr.checkout.phone).inputValue(), '123');

  // A failed request also changes language, and can still be retried safely.
  const { t } = createI18n('fr');
  await page.getByLabel(fr.checkout.phone).fill('677 123 456');
  await failRequests(page, 'createBooking:after');
  await reserve(page, t);
  await page.getByText(fr.checkout.unconfirmed).waitFor();
  await failRequests(page);
  await switchTo('English');
  await page.getByText(en.checkout.unconfirmed).waitFor();
  await reserve(page);
  await page.getByText(en.booking.reserved.one).waitFor();
  assert.equal((await readDb(page)).bookings.length, 1);
});

pageTest('server errors and warnings about too many seats change language', async (page) => {
  await page.goto('/sign-in');
  await signIn(page, 'nobody@example.com');
  await page.getByText(en.apiError.BAD_CREDENTIALS).waitFor();
  await page.getByRole('button', { name: 'Français' }).click();
  await page.getByText(fr.apiError.BAD_CREDENTIALS).waitFor();

  await page.goto('/');
  await page.getByRole('button', { name: fr.search.addPassenger }).click();
  await page.getByRole('button', { name: fr.search.submit }).click();
  await seatLinks(page).first().click();
  for (let count = 0; count < 2; count += 1) {
    await page.locator('button.seat[data-status=free]').first().click();
  }
  await page.locator('button.seat[data-status=free]').first().click();
  await page.getByText(/^Vous avez déjà choisi 2 places/).waitFor();
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByText(/^You have already chosen 2 seats/).waitFor();
});

pageTest('find a city by typing a city or station, then browse routes and operators', async (page) => {
  await page.goto('/');
  const from = page.getByRole('combobox', { name: en.trip.from, exact: true });
  await from.fill('');
  await from.pressSequentially('bafous');
  await page.getByRole('listbox', { name: en.trip.from, exact: true })
    .getByRole('option', { name: 'Bafoussam', exact: true }).waitFor();
  await from.press('ArrowDown');
  await from.press('Enter');
  assert.equal(await from.inputValue(), 'Bafoussam');

  // A station chooses its city.
  const to = page.getByRole('combobox', { name: en.trip.to, exact: true });
  await to.fill('gare yaounde');
  await page.getByRole('listbox', { name: en.trip.to, exact: true })
    .getByRole('option', { name: /Yaoundé – Gare routière/ }).click();
  assert.equal(await to.inputValue(), 'Yaoundé');
  await page.getByRole('button', { name: en.search.submit }).click();
  await page.waitForURL(/from=bafoussam&to=yaounde/);

  // Filters and sorting added for the brief.
  await page.goto('/');
  await page.getByRole('button', { name: en.search.submit }).click();
  await seatLinks(page).first().waitFor();
  const count = async () => Number((await page.getByText(/^\d+ trips?$/).textContent()).split(' ')[0]);
  const all = await count();
  await page.getByLabel(en.trips.freeSeats).selectOption('20');
  assert.ok(await count() <= all);
  await page.getByLabel(en.trips.sortBy).selectOption('recommended');
  assert.match(page.url(), /sort=recommended/);
  assert.match(page.url(), /minSeats=20/);

  const nav = page.getByRole('navigation', { name: en.common.mainNav });
  await nav.getByRole('link', { name: en.common.routes }).click();
  await heading(page, en.routesPage.title);
  await page.getByRole('main').getByRole('link', { name: /^Douala to Yaoundé/ }).first().click();
  await page.waitForURL(/\/trips\?from=douala&to=yaounde/);

  await nav.getByRole('link', { name: en.common.operators }).click();
  await heading(page, en.operators.title);
  const card = page.getByRole('link', { name: /^View / }).first();
  const name = (await card.getAttribute('aria-label')).replace(/^View /, '');
  await card.click();
  await heading(page, name);
  await page.getByRole('heading', { name: en.operators.routes }).waitFor();
}, { options: { viewport: { width: 1280, height: 900 } } });

/** English messages that must never appear on a French page. */
function englishOnly() {
  const collect = (english, french) => Object.entries(english).flatMap(([key, value]) =>
    (typeof value === 'string' ? [[value, french[key]]] : collect(value, french[key])));
  const french = new Set(collect(fr, fr).map(([text]) => text));
  return collect(en, fr)
    .filter(([text]) => !french.has(text) && !/[{<]/.test(text))
    .map(([text]) => text);
}

for (const language of ['en', 'fr']) {
  for (const width of [320, 1280]) {
    pageTest(`${language} pages are accessible, translated and fit at ${width} px`, async (page) => {
      const { t } = createI18n(language);
      const english = new Set(englishOnly());
      async function check(name) {
        assert.deepEqual(await findPageProblems(page), [], name);
        const found = (await readText(page)).filter((text) => english.has(text));
        // English pages must have English text, which proves that this check can find it.
        if (language === 'en') assert.ok(found.length > 5, `could not read ${name}`);
        else assert.deepEqual(found, [], `English text on ${name}`);
      }

      await page.goto('/');
      await page.getByRole('heading', { name: t('home.destinations') }).waitFor();
      await check('home');
      await page.getByRole('button', { name: t('search.submit') }).click();
      await seatLinks(page).first().waitFor();
      await check('results');
      await page.getByRole('link', { name: t('trips.details') }).first().click();
      await heading(page, /./);
      await page.getByRole('heading', { name: t('tripDetails.policy') }).waitFor();
      await check('trip details');
      await page.goBack();
      await seatLinks(page).first().click();
      await page.locator('button.seat').first().waitFor();
      await check('seats');

      await chooseSeat(page, t);
      await page.getByText(t('checkout.signInTitle')).waitFor();
      await check('checkout, signed out');
      await page.getByRole('main').getByRole('link', { name: t('common.createAccount') }).click();
      await page.getByRole('button', { name: t('common.createAccount') }).click();
      await check('register, with errors');
      await register(page, 'pages@example.com', t);
      await page.getByText(t('checkout.contactTitle')).waitFor();
      await reserve(page, t);
      await page.getByText(t('validation.phone')).waitFor();
      await check('checkout, with errors');
      await fillContact(page, t);
      await reserve(page, t);
      await page.getByText(t('booking.reserved', { count: 1 })).waitFor();
      await check('reservation');
      await page.getByRole('button', { name: t('booking.cancel') }).click();
      await check('cancel message');
      await page.getByRole('button', { name: t('booking.keep') }).click();
      await page.getByRole('main').getByRole('link', { name: t('booking.payNow') }).click();
      await heading(page, t('pay.title'));
      await check('payment form');
      await page.getByRole('button', { name: /\d/ }).filter({ hasText: t('pay.submit', { total: '' }).trim() }).click();
      await page.getByRole('heading', { name: t('paymentStatus.pending') }).waitFor();
      await check('payment pending');
      await page.getByRole('button', { name: t('pay.previewApprove') }).click();
      await page.getByRole('heading', { name: t('paymentStatus.successful') }).waitFor();
      await check('payment received');
      await page.getByRole('link', { name: t('pay.viewTicket') }).click();
      await heading(page, t('booking.paidTitle'));
      await page.getByText(t('ticket.reference')).waitFor();
      await check('ticket');

      for (const [path, key] of [
        ['/help', 'help.title'], ['/privacy', 'common.privacy'],
        ['/forgot-password', 'auth.resetPassword'], ['/missing', 'notFound.title'],
        ['/routes', 'routesPage.title'], ['/operators', 'operators.title'],
        ['/operators/demo-2', null], ['/about', 'about.title'], ['/contact', 'contact.title'],
      ]) {
        await page.goto(path);
        await heading(page, key ? t(key, { product: 'TranspoHub' }) : /./);
        // Loading messages end with "…".
        await page.getByRole('status').filter({ hasText: '…' }).waitFor({ state: 'detached' });
        await check(path);
      }

      if (width < 640) {
        const menu = page.getByRole('button', { name: t('common.menu') });
        const logoBox = await page.getByRole('banner').getByRole('img').boundingBox();
        const menuBox = await menu.boundingBox();
        assert.ok(menuBox.y < logoBox.y + logoBox.height, 'the header fits on one line');
        await menu.click();
        await check('menu');
        await page.keyboard.press('Escape');
        assert.equal(await menu.getAttribute('aria-expanded'), 'false');
        assert.ok(await menu.evaluate((button) => button === document.activeElement));
        await menu.click();
        await page.getByRole('link', { name: t('common.routes') }).first().click();
        await heading(page, t('routesPage.title'));
        assert.equal(await menu.getAttribute('aria-expanded'), 'false');
        await menu.click();
        await page.getByRole('link', { name: t('common.myBookings') }).click();
        await heading(page, t('common.myBookings'));
      }
    }, {
      options: {
        locale: language === 'fr' ? 'fr-CM' : 'en-GB',
        viewport: { width, height: 800 },
      },
    });
  }
}
