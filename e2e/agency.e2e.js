import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createI18n } from '../src/i18n/translate.js';
import {
  findPageProblems, openPage, password, readDb, start,
} from './helpers.js';

let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

async function signInAgency(page, t) {
  await page.goto('/sign-in');
  await page.getByLabel(t('auth.email')).fill('agency@example.com');
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('main').getByRole('button', { name: t('common.signIn') }).click();
  await page.getByRole('heading', { level: 1, name: t('agency.dashboard') }).waitFor();
}

test('counter booking, payment, move and check-in', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAgency(page, t);
    await page.getByRole('link', { name: t('agency.newBooking') }).click();
    const trip = page.getByLabel(t('agency.trip'));
    await trip.locator('option').nth(1).waitFor({ state: 'attached' });
    await trip.selectOption({ index: 1 });
    await page.locator('button.seat[data-status=free]').first().click();
    await page.getByLabel(t('account.name')).fill('Walk In');
    await page.getByLabel(t('account.phone')).fill('677 123 456');
    await page.getByRole('button', { name: t('agency.createBooking') }).click();
    await page.getByRole('heading', { name: t('agency.recordPayment') }).waitFor();
    const reference = page.url().split('/').pop();

    await page.getByLabel(t('agency.receipt')).fill('e2e-1');
    await page.getByRole('button', { name: t('agency.recordPayment') }).click();
    await page.getByText(t('agencyAction.paid')).waitFor();

    await page.getByRole('button', { name: t('agency.chooseNewSeats') }).click();
    await page.locator('button.seat[data-status=free]').nth(1).click();
    await page.getByRole('button', { name: t('agency.confirmMove') }).click();
    await page.getByText(t('agencyAction.moved')).waitFor();

    const booking = (await readDb(page)).bookings.find((item) => item.reference === reference);
    await page.goto(`/operator/trips/${booking.trip.id}`);
    await page.getByLabel(t('agency.boardedLabel', { name: 'Walk In' })).click();
    await page.waitForFunction((wanted) => JSON.parse(localStorage.getItem('transpohub.preview.v2'))
      .bookings.find((item) => item.reference === wanted).boarded, reference);

    await page.goto(`/operator/reservations/${reference}`);
    await page.getByRole('button', { name: t('booking.cancel') }).click();
    await page.getByRole('button', { name: t('agency.yesCancel') }).click();
    await page.getByText(t('validation.reason'), { exact: true }).waitFor();
    await page.getByLabel(t('agency.reason')).first().fill('Passenger asked');
    await page.getByRole('button', { name: t('booking.cancel') }).click();
    await page.getByRole('button', { name: t('agency.yesCancel') }).click();
    await page.getByText(t('agencyAction.cancelled')).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('an agency cancels a trip and the traveler takes another one', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  const signOut = () => page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('transpohub.preview.v2'));
    db.sessionUserId = null;
    localStorage.setItem('transpohub.preview.v2', JSON.stringify(db));
  });
  try {
    await signInAgency(page, t);
    await page.goto('/operator/fleet');
    await page.getByRole('button', { name: t('agency.addBus') }).click();
    await page.getByLabel(t('agency.plate')).fill('e2e-bus');
    await page.getByRole('button', { name: t('agency.save') }).click();
    await page.getByRole('heading', { name: t('agency.buses'), exact: true }).waitFor();

    // Give the sample reservation to the traveler account, then cancel its trip.
    const reference = await page.evaluate(() => {
      const db = JSON.parse(localStorage.getItem('transpohub.preview.v2'));
      const booking = db.bookings.find((item) => item.status === 'reserved');
      booking.userId = db.users.find((user) => user.email === 'traveler@example.com').id;
      localStorage.setItem('transpohub.preview.v2', JSON.stringify(db));
      return booking.reference;
    });
    const before = (await readDb(page)).bookings.find((item) => item.reference === reference);
    await page.goto(`/operator/trips/${before.trip.id}`);
    await page.getByLabel(t('agency.reason')).fill('Broken bus');
    await page.getByRole('button', { name: t('agency.cancelTrip') }).click();
    await page.getByRole('button', { name: t('agency.yesCancel') }).click();
    await page.getByText(t('agency.tripCancelled'), { exact: true }).waitFor();

    await signOut();
    await page.goto('/sign-in');
    await page.getByLabel(t('auth.email')).fill('traveler@example.com');
    await page.getByLabel(t('auth.password')).fill(password);
    await page.getByRole('main').getByRole('button', { name: t('common.signIn') }).click();
    await page.getByText(t('account.tripCancelled')).first().waitFor();
    await page.goto(`/bookings/${reference}`);
    const trips = page.getByLabel(t('booking.newTrip'));
    await trips.selectOption({ index: 1 });
    for (let index = 0; index < before.seats.length; index += 1) {
      await page.locator('button.seat[data-status=free]').first().click();
    }
    assert.deepEqual(await findPageProblems(page), []);
    await page.getByRole('button', { name: t('booking.takeTrip', { count: before.seats.length }) }).click();
    await page.getByRole('heading', { name: t('booking.dueTitle') }).waitFor();
    const after = (await readDb(page)).bookings.find((item) => item.reference === reference);
    assert.notEqual(after.trip.id, before.trip.id);
    assert.equal(after.total, before.total);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

for (const language of ['en', 'fr']) {
  for (const width of [320, 1280]) {
    test(`${language} agency pages are accessible and fit at ${width} px`, async () => {
      const { context, page, errors } = await openPage(site.browser, {
        viewport: { width, height: 900 },
        locale: language === 'fr' ? 'fr-FR' : 'en-GB',
      });
      const { t } = createI18n(language);
      const check = async (name) => {
        assert.deepEqual(await findPageProblems(page), [], name);
        if (process.env.SHOTS && language === 'en') {
          await page.screenshot({ path: `${process.env.SHOTS}/agency-${name}-${width}.png`, fullPage: true });
        }
      };
      try {
        await signInAgency(page, t);
        await check('overview');
        const { bookings } = await readDb(page);
        const unpaid = bookings.find((item) => item.status === 'reserved');
        await page.goto('/operator/reservations');
        await page.getByText(unpaid.reference).waitFor();
        await check('reservations');
        await page.goto(`/operator/reservations/${unpaid.reference}`);
        await page.getByRole('button', { name: t('agency.chooseNewSeats') }).click();
        await page.locator('button.seat').first().waitFor();
        await check('reservation');
        await page.goto(`/operator/trips/${unpaid.trip.id}`);
        await page.getByRole('button', { name: t('agency.print') }).waitFor();
        await check('passengers');
        await page.goto('/operator/trips');
        await page.getByRole('link', { name: new RegExp(`^${t('agency.passengerList')},`) }).first().waitFor();
        await check('departures');
        await page.goto(`/operator/new-booking?trip=${unpaid.trip.id}`);
        await page.locator('button.seat').first().waitFor();
        await check('new-booking');
        await page.goto('/operator/schedules');
        await page.getByRole('button', { name: t('agency.addSchedule') }).click();
        await page.getByLabel(t('agency.duration')).waitFor();
        await check('schedules');
        await page.goto('/operator/fleet');
        await page.getByRole('button', { name: t('agency.addBus') }).click();
        await page.getByLabel(t('agency.plate')).waitFor();
        await check('fleet');
        await page.goto('/operator/analytics');
        await page.getByRole('button', { name: t('analyticsUnit.day') }).waitFor();
        await check('analytics');
        await page.getByRole('button', { name: t('analyticsUnit.month') }).click();
        for (const summary of await page.getByText(t('analytics.table'), { exact: true }).all()) {
          await summary.click();
        }
        await check('analytics-month');
        await page.goto('/operator/fleet');
        await page.getByRole('button', { name: new RegExp(`^${t('layoutEditor.open')}`) }).first().click();
        await page.getByRole('group', { name: t('layoutEditor.plan') }).waitFor();
        await check('seat-plan');
        await page.goto('/operator/company');
        await page.getByLabel(t('documents.type')).waitFor();
        await check('company');
        await page.goto('/operator/stations');
        await page.getByRole('button', { name: t('stations.add') }).click();
        await page.getByLabel(t('stations.code')).waitFor();
        await check('stations');
        await page.goto('/operator/agents');
        await page.getByRole('button', { name: t('agents.add') }).click();
        await page.getByLabel(t('agents.employeeId')).waitFor();
        await check('agents');
        await page.goto('/operator/staff');
        await page.getByRole('button', { name: t('staff.add') }).click();
        await page.getByText(t('staff.addHint')).waitFor();
        await check('staff');
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
}
