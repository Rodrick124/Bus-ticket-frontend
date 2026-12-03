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
    await page.goto(`/agency/trips/${booking.trip.id}`);
    await page.getByLabel(t('agency.boardedLabel', { name: 'Walk In' })).click();
    await page.waitForFunction((wanted) => JSON.parse(localStorage.getItem('transpohub.preview.v2'))
      .bookings.find((item) => item.reference === wanted).boarded, reference);

    await page.goto(`/agency/reservations/${reference}`);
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
        await page.goto('/agency/reservations');
        await page.getByText(unpaid.reference).waitFor();
        await check('reservations');
        await page.goto(`/agency/reservations/${unpaid.reference}`);
        await page.getByRole('button', { name: t('agency.chooseNewSeats') }).click();
        await page.locator('button.seat').first().waitFor();
        await check('reservation');
        await page.goto(`/agency/trips/${unpaid.trip.id}`);
        await page.getByRole('button', { name: t('agency.print') }).waitFor();
        await check('passengers');
        await page.goto('/agency/trips');
        await page.getByRole('link', { name: new RegExp(`^${t('agency.passengerList')},`) }).first().waitFor();
        await check('departures');
        await page.goto(`/agency/new-booking?trip=${unpaid.trip.id}`);
        await page.locator('button.seat').first().waitFor();
        await check('new-booking');
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
}
