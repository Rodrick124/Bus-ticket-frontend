// Live updates in the demo: what one tab does appears in another by itself.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createI18n } from '../src/i18n/translate.js';
import {
  chooseSeat, fillContact, findPageProblems, makeBooking, openPage, register, reserve, seatLinks,
  start,
} from './helpers.js';

const { t } = createI18n('en');
let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

function tabsTest(name, run) {
  test(name, async () => {
    const { context, page, errors } = await openPage(site.browser);
    const other = await context.newPage();
    other.on('pageerror', (error) => errors.push(error.message));
    try {
      await run(page, other);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

tabsTest('a seat held in one tab is taken in the other, and is explained', async (page, other) => {
  await page.goto('/');
  await page.getByRole('button', { name: t('search.submit') }).click();
  await seatLinks(page).first().click();
  const free = page.locator('button.seat[data-status=free]');
  await free.first().waitFor();
  const id = await free.first().getAttribute('data-seat');
  await other.goto(page.url());
  await free.first().click();

  // The other tab takes the same seat first.
  await other.locator(`button.seat[data-seat="${id}"]`).click();
  await other.getByRole('button', { name: t('seats.continue') }).click();
  await other.getByRole('heading', { name: t('checkout.heading') }).waitFor();

  // Nothing is clicked here, and it takes less than the minute between refreshes.
  await page.getByRole('alert').filter({ hasText: t('seats.chooseAnother') }).waitFor();
  assert.equal(await page.locator(`button.seat[data-seat="${id}"][data-status=free]`).count(), 0);
  assert.equal(await page.getByRole('button', { name: t('seats.continue') }).isDisabled(), true);
  assert.deepEqual(await findPageProblems(page), []);
});

tabsTest('checkout warns at once when the seat goes, and keeps the contact details', async (page, other) => {
  const seat = await chooseSeat(page);
  await page.getByRole('main').getByRole('link', { name: t('common.createAccount') }).click();
  await register(page, 'early@example.com');
  await fillContact(page);
  await other.goto(page.url());
  await fillContact(other);
  await reserve(other);
  await other.getByText('Your seat is reserved.').waitFor();

  await page.getByText(`Seat ${seat} no longer available`).waitFor();
  await page.getByText(t('checkout.detailsKept')).waitFor();
  await page.getByRole('link', { name: 'Choose another seat' }).click();
  await page.locator('button.seat[data-status=free]').first().click();
  await page.getByRole('button', { name: t('seats.continue') }).click();
  assert.equal(await page.getByLabel(t('checkout.name')).inputValue(), 'Test Traveler');
});

tabsTest('a payment made in one tab updates the booking and the notifications', async (page, other) => {
  const reference = await makeBooking(page, 'tabs@example.com');
  await page.getByRole('link', { name: t('booking.payNow') }).first().waitFor();
  await other.goto('/passenger/notifications');
  await other.getByText(t('notificationTitle.booked')).first().waitFor();

  const third = await page.context().newPage();
  await third.goto(`/bookings/${reference}/pay`);
  await third.getByRole('radio', { name: t('paymentMethod.card'), exact: true }).check();
  await third.getByRole('button', { name: /^Pay / }).click();
  await third.getByRole('button', { name: t('pay.previewApprove') }).click();
  await third.getByRole('link', { name: t('pay.viewTicket') }).waitFor();

  await page.getByText(t('ticket.reference')).waitFor();
  assert.equal(await page.getByRole('link', { name: t('booking.payNow') }).count(), 0);
  await other.getByText(t('notificationTitle.paid')).first().waitFor();
});
