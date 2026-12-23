// The ticket agent's dashboard: their station, a counter sale with a printable ticket, ticket
// checks at the bus door, and the day's sales.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createI18n } from '../src/i18n/translate.js';
import {
  changeDb, findPageProblems, openPage, password, readDb, start,
} from './helpers.js';

let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

async function signInAgent(page, t) {
  await page.goto('/sign-in');
  await page.getByLabel(t('auth.email')).fill('agent@example.com');
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('main').getByRole('button', { name: t('common.signIn') }).click();
  await page.waitForURL('**/agent/dashboard');
  await page.getByRole('heading', { name: t('agent.yourStation') }).waitFor();
}

function pageTest(name, run, options = {}) {
  test(name, async () => {
    const { context, page, errors } = await openPage(site.browser, {
      viewport: { width: 1280, height: 900 }, ...options,
    });
    try {
      await run(page);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

const { t } = createI18n('en');

pageTest('an agent sells a ticket paid by mobile money, prints it, and finds it in the day’s sales', async (page) => {
  await signInAgent(page, t);
  await page.getByText('DOUALA · Douala · Demo Express').waitFor();
  await page.getByText('DX-014').waitFor();
  assert.deepEqual(await findPageProblems(page), []);

  await page.getByRole('main').getByRole('link', { name: t('agency.newBooking') }).click();
  const trip = page.getByLabel(t('agency.trip'));
  await trip.locator('option').nth(1).waitFor({ state: 'attached' });
  await trip.selectOption({ index: 1 });
  await page.locator('button.seat[data-status=free]').first().click();
  await page.getByLabel(t('account.name')).fill('Mobile Payer');
  await page.getByLabel(t('account.phone')).fill('677 222 333');
  await page.getByLabel(t('agent.payment')).selectOption('mtn');
  await page.getByRole('button', { name: t('agency.createBooking') }).click();
  await page.getByText(t('validation.receipt')).waitFor();
  await page.getByLabel(t('agent.transaction')).fill('mp-4410');
  await page.getByRole('button', { name: t('agency.createBooking') }).click();

  await page.waitForURL(/\/agent\/reservations\/TH-/);
  const reference = page.url().split('/').pop();
  await page.getByRole('heading', { name: t('ticket.title') }).waitFor();
  await page.getByText(t('paymentMethod.mtn')).waitFor();
  await page.getByRole('button', { name: t('agent.printTicket') }).waitFor();
  const pdf = page.waitForEvent('download');
  await page.getByRole('button', { name: t('ticket.download') }).click();
  assert.equal((await pdf).suggestedFilename(), `${reference}.pdf`);

  await page.getByRole('navigation', { name: t('agent.nav') }).getByRole('link', { name: t('sales.title') }).click();
  await page.getByRole('link', { name: reference }).waitFor();
  await page.getByText('MP-4410').waitFor();
  const csv = page.waitForEvent('download');
  await page.getByRole('button', { name: t('analytics.download') }).click();
  assert.match((await csv).suggestedFilename(), /^transpohub-sales-\d{4}-\d{2}-\d{2}\.csv$/);
  assert.deepEqual(await findPageProblems(page), []);
});

pageTest('an agent checks tickets at the bus door and boards the passenger once', async (page) => {
  await signInAgent(page, t);
  // A paid sample passenger whose bus leaves within the hour, and one who has not paid.
  const db = await readDb(page);
  const paid = db.bookings.find((item) => item.trip.agency.id === 'demo-1' && item.status === 'paid');
  const unpaid = db.bookings.find((item) => item.trip.agency.id === 'demo-1' && item.status === 'reserved');
  await changeDb(page, (data) => {
    const booking = data.bookings.find((item) => item.reference === paid.reference);
    booking.trip.departure = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    booking.boarded = false;
  });

  await page.getByRole('main').getByRole('link', { name: t('ticketCheck.title') }).click();
  const code = page.getByLabel(t('ticketCheck.code'));
  await page.getByRole('button', { name: t('ticketCheck.check') }).click();
  await page.getByText(t('validation.ticketCode')).waitFor();

  await code.fill(paid.reference.toLowerCase());
  await page.getByRole('button', { name: t('ticketCheck.check') }).click();
  const result = page.getByRole('heading', { level: 2, name: t('ticketCheck.validTitle') });
  await result.waitFor();
  // Screen readers hear the answer at once.
  assert.equal(await result.evaluate((element) => element === document.activeElement), true);
  await page.getByText(paid.contact.name).waitFor();
  assert.deepEqual(await findPageProblems(page), []);

  await page.getByRole('button', { name: t('ticketCheck.board', { count: paid.seats.length }) }).click();
  await page.getByRole('heading', { name: t('ticketCheck.boardedTitle') }).waitFor();
  await page.getByRole('button', { name: t('ticketCheck.next') }).click();
  assert.equal(await code.inputValue(), '');
  assert.equal(await code.evaluate((element) => element === document.activeElement), true);

  // The same ticket again.
  await code.fill(paid.reference);
  await page.getByRole('button', { name: t('ticketCheck.check') }).click();
  await page.getByRole('heading', { name: t('ticketCheck.refusedTitle') }).waitFor();
  await page.getByText(t('checkResult.used')).waitFor();
  assert.equal(await page.getByRole('button', { name: /^Board/ }).count(), 0);

  await page.getByRole('button', { name: t('ticketCheck.next') }).click();
  await code.fill(unpaid.reference);
  await page.getByRole('button', { name: t('ticketCheck.check') }).click();
  await page.getByText(t('checkResult.booking_not_valid')).waitFor();
  assert.deepEqual(await findPageProblems(page), []);

  // This browser has no camera, so the page says to type the reference instead.
  await page.getByRole('button', { name: t('ticketCheck.useCamera') }).click();
  const problems = ['denied', 'noCamera', 'unsupported', 'failed'].map((name) => t(`cameraProblem.${name}`));
  await page.getByText(new RegExp(problems.map((text) => text.replace(/[.]/g, '\\.')).join('|'))).waitFor();
  await page.getByRole('button', { name: t('ticketCheck.useCamera') }).waitFor();
});

test('fr: the agent pages work on a small phone', async () => {
  const fr = createI18n('fr').t;
  const { context, page, errors } = await openPage(site.browser, {
    locale: 'fr-FR', viewport: { width: 320, height: 800 },
  });
  try {
    await signInAgent(page, fr);
    assert.deepEqual(await findPageProblems(page), []);
    for (const [path, heading] of [
      ['/agent/check', 'ticketCheck.title'],
      ['/agent/sales', 'sales.title'],
    ]) {
      await page.goto(path);
      await page.getByRole('heading', { level: 1, name: fr(heading) }).waitFor();
      assert.deepEqual(await findPageProblems(page), [], path);
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
