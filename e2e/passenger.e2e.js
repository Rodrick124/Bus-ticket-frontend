import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import en from '../src/i18n/en.js';
import fr from '../src/i18n/fr.js';
import { createI18n } from '../src/i18n/translate.js';
import {
  changeDb, findPageProblems, makeBooking, openPage, password, readDb, readText, start,
} from './helpers.js';

const { t: english } = createI18n('en');
let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

function pageTest(name, run, options = { viewport: { width: 1280, height: 900 } }) {
  test(name, async () => {
    const { context, page, errors } = await openPage(site.browser, options);
    try {
      await run(page);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

const heading = (page, name) =>
  page.getByRole('heading', { level: 1, name, exact: true }).waitFor();

/**
 * Turn one real booking into several: paid (tomorrow), unpaid, finished, cancelled with a refund
 * due, and enough expired ones for a second page.
 */
async function addHistory(page, reference) {
  await changeDb(page, (db) => {
    const base = db.bookings.find((item) => item.reference === reference);
    const now = Date.now();
    const at = (hours) => new Date(now + hours * 3_600_000).toISOString();
    const trip = (hours) => ({ ...base.trip, departure: at(hours), arrival: at(hours + 4) });
    const receipt = (number) => ({
      amount: base.total, receipt: number, receivedAt: at(-300), by: 'Staff',
    });
    Object.assign(base, {
      status: 'paid', paidAt: at(-1), trip: trip(20), payment: { ...receipt('COUNTER-1'), receivedAt: at(-1) },
    });
    const copy = (id, changes) => db.bookings.push({
      ...base, reference: id, paidAt: null, payment: null, ...changes,
    });
    copy('TH-UNPAID', { status: 'reserved', trip: trip(60), paymentDeadline: at(10) });
    copy('TH-DONE22', { paidAt: at(-300), trip: trip(-200), payment: receipt('COUNTER-2') });
    copy('TH-REFUND', {
      status: 'cancelled',
      paidAt: at(-300),
      trip: trip(80),
      payment: receipt('COUNTER-3'),
      refundDue: true,
      cancelledAt: at(-2),
    });
    for (let index = 0; index < 6; index += 1) {
      copy(`TH-OLD22${index}`, {
        status: 'expired', trip: trip(-400 - index), paymentDeadline: at(-410),
      });
    }
  });
}

pageTest('the dashboard follows a passenger from the overview to a receipt', async (page) => {
  const t = english;
  const reference = await makeBooking(page, 'dashboard@example.com');
  await addHistory(page, reference);

  await page.goto('/dashboard');
  await page.waitForURL('**/passenger/dashboard');
  await heading(page, t('passenger.welcome'));
  const nav = page.getByRole('navigation', { name: t('passenger.nav') });
  const stat = (label) => page.locator('dl > div').filter({ hasText: label }).locator('dd');
  await stat(t('passenger.totalBookings')).getByText('10', { exact: true }).waitFor();
  assert.equal(await stat(t('passenger.upcomingTrips')).textContent(), '2');
  assert.equal(await stat(t('passenger.completedTrips')).textContent(), '1');
  assert.equal(await stat(t('passenger.cancelledTrips')).textContent(), '1');

  // My trips: the ticket downloads, and the unpaid booking can be cancelled.
  await nav.getByRole('link', { name: t('passenger.trips') }).click();
  await heading(page, t('passenger.trips'));
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: `${t('ticket.download')} ${reference}` }).click(),
  ]);
  assert.equal(download.suggestedFilename(), `${reference}.pdf`);
  await page.getByRole('button', { name: `${t('booking.cancel')} TH-UNPAID` }).click();
  await page.getByRole('dialog').getByRole('button', { name: t('booking.cancel') }).click();
  await page.getByText(t('booking.cancelDone', { reference: 'TH-UNPAID' })).waitFor();
  await page.getByRole('link', { name: t('account.viewLabel', { reference: 'TH-UNPAID' }) })
    .waitFor({ state: 'detached' });

  // Booking history: pages, search and filters that survive a reload.
  await nav.getByRole('link', { name: t('common.myBookings') }).click();
  await page.getByText(t('passenger.found', { count: 10 })).waitFor();
  assert.equal(await page.getByRole('row').count(), 9, 'eight bookings and the headings');
  await page.getByRole('button', { name: t('trips.page', { number: 2 }) }).click();
  assert.equal(await page.getByRole('row').count(), 3);
  await page.getByLabel(t('passenger.bookingStatus')).selectOption('cancelled');
  await page.getByText(t('passenger.found', { count: 2 })).waitFor();
  await page.reload();
  await page.getByText(t('passenger.found', { count: 2 })).waitFor();
  await page.getByLabel(t('passenger.find')).fill('refund');
  await page.getByText(t('passenger.found', { count: 1 })).waitFor();
  await page.getByRole('cell', { name: t('paymentState.refundDue') }).waitFor();
  await page.getByLabel(t('passenger.find')).fill('nothing');
  await page.getByText(t('passenger.noMatch')).waitFor();
  await page.getByRole('button', { name: t('passenger.clearFilters') }).click();
  await page.getByText(t('passenger.found', { count: 10 })).waitFor();

  // Tickets: one still valid, one used. Only the valid one shows its QR code.
  await nav.getByRole('link', { name: t('passenger.tickets') }).click();
  await page.getByRole('heading', { name: t('passenger.ticketsReady') }).waitFor();
  await page.getByRole('heading', { name: t('passenger.ticketsPast') }).waitFor();
  assert.equal(await page.getByRole('img', { name: /^QR code/ }).count(), 1);

  // Printing a ticket leaves out the past ones.
  await page.evaluate(() => {
    window.print = () => {
      window.printed = [...document.querySelectorAll('main li.trip-pass')]
        .filter((item) => !item.classList.contains('print:hidden')).length;
    };
  });
  await page.getByRole('button', { name: `${t('booking.print')} ${reference}` }).click();
  assert.equal(await page.evaluate(() => window.printed), 1);

  await nav.getByRole('link', { name: t('account.payments') }).click();
  await page.getByText('COUNTER-3').waitFor();
  await page.getByText(t('paymentState.refundDue')).waitFor();
  await page.getByRole('link', { name: t('passenger.receiptLabel', { reference }) }).click();
  await heading(page, t('passenger.receipt'));
  await page.getByText('COUNTER-1').waitFor();
  const [receipt] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: t('passenger.downloadReceipt') }).click(),
  ]);
  assert.equal(receipt.suggestedFilename(), 'COUNTER-1.pdf');
});

pageTest('notifications can be read one at a time or all at once', async (page) => {
  const t = english;
  const reference = await makeBooking(page, 'news@example.com');
  await addHistory(page, reference);
  await page.goto('/passenger/notifications');
  const badge = page.getByRole('link', { name: /unread notification/ });
  await badge.waitFor();
  const unread = async () => Number.parseInt(await badge.locator('.sr-only').textContent(), 10);
  const before = await unread();
  await page.getByRole('button', { name: /^Mark as read:/ }).first().click();
  await page.getByRole('button', { name: t('passenger.unreadOnly', { count: before - 1 }) }).click();
  assert.equal(await unread(), before - 1);
  await page.getByRole('button', { name: t('passenger.markAllRead') }).click();
  await page.getByText(t('passenger.allRead')).waitFor();
  assert.equal(await badge.count(), 0);
  await page.reload();
  await page.getByRole('button', { name: t('passenger.unreadOnly', { count: 0 }) }).waitFor();
});

pageTest('details, picture, phone and password can be changed', async (page) => {
  const t = english;
  await page.goto('/sign-in');
  await page.getByLabel(t('auth.email')).fill('traveler@example.com');
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('main').getByRole('button', { name: t('common.signIn') }).click();
  await page.waitForURL('**/passenger/dashboard');
  await page.goto('/profile');
  await page.waitForURL('**/passenger/profile');
  await heading(page, t('account.profile'));

  // A photo is cropped to a small square before it is saved.
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 500;
    canvas.getContext('2d').fillRect(0, 0, 900, 500);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByTestId('photo-input').setInputFiles({
    name: 'me.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
  });
  await page.getByText(t('profile.photoSaved')).waitFor();
  const photo = page.getByRole('banner').locator('img[src^="data:image/jpeg"]');
  await photo.waitFor({ state: 'attached' });
  assert.deepEqual(await photo.evaluate((img) => [img.naturalWidth, img.naturalHeight]), [320, 320]);
  await page.getByTestId('photo-input').setInputFiles({
    name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello'),
  });
  await page.getByText(en.apiError.FILE_TYPE).waitFor();

  await page.getByRole('button', { name: t('profile.sendCode') }).click();
  const [code] = /\d{6}/.exec(await page.getByText(/Your code is/).textContent());
  await page.getByLabel(t('profile.code'), { exact: true }).fill(code);
  await page.getByRole('button', { name: t('profile.checkCode') }).click();
  await page.getByText(t('profile.phoneDone')).waitFor();

  // The password is asked for only when the email or phone changes.
  await page.getByLabel(t('account.name')).fill('Renamed Traveler');
  assert.equal(await page.getByLabel(t('profile.currentPassword')).count(), 0);
  await page.getByLabel(t('account.email'), { exact: true }).fill('moved@example.com');
  await page.getByRole('button', { name: t('account.save') }).click();
  await page.getByText(t('validation.password')).waitFor();
  await page.getByLabel(t('profile.currentPassword')).fill(password);
  await page.getByRole('button', { name: t('account.save') }).click();
  await page.getByText(t('profile.savedEmail')).waitFor();
  await page.getByRole('link', { name: t('account.verifyEmail') }).waitFor();
  await page.getByRole('banner').getByText('Renamed Traveler').waitFor();

  await page.goto('/passenger/settings');
  await page.getByLabel(t('profile.currentPassword')).fill(password);
  await page.getByLabel(t('profile.newPassword'), { exact: true }).fill('a new password 2027');
  await page.getByLabel(t('profile.repeatPassword')).fill('not the same 2027');
  await page.getByRole('button', { name: t('auth.changePassword') }).click();
  await page.getByText(t('validation.repeatPassword')).waitFor();
  await page.getByLabel(t('profile.repeatPassword')).fill('a new password 2027');
  await page.getByRole('button', { name: t('auth.changePassword') }).click();
  await page.getByText(t('profile.passwordSaved')).waitFor();

  const reminders = page.getByRole('group', { name: t('notificationTopic.reminders') });
  await reminders.getByRole('checkbox', { name: t('notificationChannel.sms') }).check();
  await page.getByRole('button', { name: t('account.save') }).click();
  await page.getByText(t('account.saved')).waitFor();
  await page.reload();
  assert.ok(await reminders.getByRole('checkbox', { name: t('notificationChannel.sms') }).isChecked());

  await page.getByRole('button', { name: t('settings.signOutAll') }).click();
  await page.getByRole('dialog').getByRole('button', { name: t('settings.signOutAll') }).click();
  await page.waitForURL((url) => url.pathname === '/');
  assert.equal((await readDb(page)).sessionUserId, null);
});

pageTest('the sidebar shrinks to icons and stays that way', async (page) => {
  const t = english;
  await makeBooking(page, 'sidebar@example.com');
  await page.goto('/passenger/trips');
  await page.getByRole('button', { name: t('common.shrinkMenu') }).click();
  const width = () => page.getByRole('banner').evaluate((item) => item.getBoundingClientRect().width);
  assert.ok(await width() < 100);
  await page.reload();
  await page.getByRole('button', { name: t('common.widenMenu') }).waitFor();
  // The links keep their names.
  await page.getByRole('navigation', { name: t('passenger.nav') })
    .getByRole('link', { name: t('account.payments') }).click();
  await heading(page, t('account.payments'));
  assert.deepEqual(await findPageProblems(page), []);
});

/** English messages that must never appear on a French page. */
function englishOnly() {
  const texts = (messages) => Object.values(messages).flatMap((value) =>
    (typeof value === 'string' ? [value] : texts(value)));
  const french = new Set(texts(fr));
  return new Set(texts(en).filter((text) => !french.has(text) && !/[{<]/.test(text)));
}

const pages = [
  ['/passenger/trips', 'passenger.trips'],
  ['/passenger/bookings', 'common.myBookings'],
  ['/passenger/tickets', 'passenger.tickets'],
  ['/passenger/payments', 'account.payments'],
  ['/passenger/notifications', 'passenger.notifications'],
  ['/passenger/profile', 'account.profile'],
  ['/passenger/settings', 'passenger.settings'],
  ['/passenger/help', 'help.title'],
];

for (const language of ['en', 'fr']) {
  for (const width of [320, 1280]) {
    pageTest(`${language} dashboard pages are accessible, translated and fit at ${width} px`, async (page) => {
      const { t } = createI18n(language);
      const wrong = englishOnly();
      const problems = [];
      async function check(name) {
        await page.getByRole('status').filter({ hasText: '…' }).first().waitFor({ state: 'detached' });
        await page.waitForTimeout(400); // The lists on the overview load one after another.
        problems.push(...(await findPageProblems(page)).map((text) => `${name}: ${text}`));
        if (language !== 'fr') return;
        const found = (await readText(page)).filter((text) => wrong.has(text));
        problems.push(...found.map((text) => `${name}: English text "${text}"`));
      }
      // Sign in as someone with a full history.
      const reference = await makeBooking(page, 'pages@example.com');
      await addHistory(page, reference);
      await page.evaluate((next) => localStorage.setItem('transpohub.language', next), language);

      await page.goto('/passenger/dashboard');
      await page.getByRole('heading', { name: t('passenger.nextTrip') }).waitFor();
      await check('overview');
      for (const [path, key] of pages) {
        await page.goto(path);
        await heading(page, t(key));
        await check(path);
      }
      await page.goto(`/passenger/payments/agency-${reference}`);
      await heading(page, t('passenger.receipt'));
      await page.getByText('COUNTER-1').first().waitFor();
      await check('receipt');

      if (width < 640) {
        await page.getByRole('button', { name: t('common.menu') }).click();
        await page.getByRole('navigation', { name: t('passenger.nav') }).waitFor();
        await check('menu');
      }

      // An account with nothing in it yet.
      await changeDb(page, (db) => { db.bookings = []; });
      for (const path of ['dashboard', 'trips', 'bookings', 'tickets', 'payments', 'notifications']) {
        await page.goto(`/passenger/${path}`);
        await page.getByRole('heading', { level: 1 }).waitFor();
        await check(`empty ${path}`);
      }
      assert.deepEqual(problems, []);
    }, { viewport: { width, height: 800 } });
  }
}
