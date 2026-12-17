import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createI18n } from '../src/i18n/translate.js';
import {
  chooseSeat, fillContact, findPageProblems, openPage, readDb, register, seatLinks, start,
} from './helpers.js';

const { t } = createI18n('en');
let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

function pageTest(name, run, options) {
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

pageTest('pay online at checkout, retry after a decline, and get a ticket', async (page) => {
  await chooseSeat(page);
  // The seats are held while the passenger checks out.
  await page.getByRole('timer').waitFor();
  assert.equal((await readDb(page)).holds.length, 1);
  await page.getByRole('main').getByRole('link', { name: t('common.createAccount') }).click();
  await register(page, 'payer@example.com');
  await fillContact(page);
  await page.getByRole('radio', { name: new RegExp(`^${t('checkout.payNow')}`) }).check();
  await page.getByRole('radio', { name: t('paymentMethod.orange'), exact: true }).check();
  // The mobile money number starts as the contact's number.
  assert.equal(await page.getByLabel(t('checkout.payPhone')).inputValue(), '677 123 456');
  await page.getByRole('button', { name: /^Reserve and pay/ }).click();

  await page.getByRole('heading', { name: t('paymentStatus.pending') }).waitFor();
  await page.getByText(/Approve the payment on your phone with Orange Money/).waitFor();
  assert.deepEqual((await readDb(page)).holds, [], 'the hold is used up');
  await page.getByRole('button', { name: t('pay.previewDecline') }).click();
  await page.getByRole('heading', { name: t('paymentStatus.failed') }).waitFor();
  await page.getByText(t('pay.agencyStill')).waitFor();

  await page.getByRole('button', { name: t('pay.tryAgain') }).click();
  await page.getByRole('radio', { name: t('paymentMethod.card'), exact: true }).check();
  await page.getByRole('button', { name: /^Pay / }).click();
  await page.getByText(t('pay.pendingCard')).waitFor();
  await page.getByRole('button', { name: t('pay.previewApprove') }).click();
  await page.getByRole('link', { name: t('pay.viewTicket') }).click();

  await page.getByRole('heading', { level: 1, name: t('booking.paidTitle') }).waitFor();
  await page.getByRole('navigation', { name: t('steps.label') }).waitFor();
  await page.getByText(t('ticket.reference')).waitFor();
  await page.getByText(/You paid .* with Card/).waitFor();
  assert.equal(await page.getByRole('link', { name: t('booking.payNow') }).count(), 0);

  const reference = new URL(page.url()).pathname.split('/').pop();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: t('ticket.download') }).click(),
  ]);
  assert.equal(download.suggestedFilename(), `${reference}.pdf`);
  assert.deepEqual(await findPageProblems(page), []);
});

pageTest('each extra passenger needs a name', async (page) => {
  await page.goto('/');
  await page.getByRole('button', { name: t('search.addPassenger') }).click();
  await page.getByRole('button', { name: t('search.submit') }).click();
  await seatLinks(page).first().click();
  for (let count = 0; count < 2; count += 1) {
    await page.locator('button.seat[data-status=free]').first().click();
  }
  await page.getByRole('button', { name: t('seats.continue') }).click();
  await page.getByRole('main').getByRole('link', { name: t('common.createAccount') }).click();
  await register(page, 'group@example.com');
  await fillContact(page);
  const second = page.getByLabel(/^Name of the passenger in seat/);
  await page.getByRole('button', { name: t('checkout.reserve', { count: 2 }) }).click();
  await page.getByText(t('validation.passengerName')).waitFor();
  assert.ok(await second.evaluate((input) => input === document.activeElement));
  await second.fill('Ben Traveler');
  await page.getByRole('button', { name: t('checkout.reserve', { count: 2 }) }).click();
  await page.getByText(t('booking.reserved', { count: 2 })).waitFor();
  await page.getByText(/Ben Traveler/).waitFor();
});

pageTest('when the hold runs out, the passenger goes back to the seat plan', async (page) => {
  await page.clock.install();
  const seat = await chooseSeat(page);
  await page.getByRole('timer').waitFor();
  await page.clock.fastForward('10:30');
  await page.getByText(t('hold.expiredToast', { count: 1 })).waitFor();
  await page.waitForURL(/\/seats\?/);
  // The seat is still chosen, so continuing holds it again.
  assert.equal(
    await page.locator(`button[data-seat="${seat}"]`).getAttribute('data-status'),
    'yours',
  );
  await page.getByRole('button', { name: t('seats.continue') }).click();
  await page.getByRole('timer').waitFor();
});

pageTest('seats held by another traveler cannot be chosen', async (page) => {
  await page.goto('/');
  await page.getByRole('button', { name: t('search.submit') }).click();
  await seatLinks(page).first().click();
  const seat = page.locator('button.seat[data-status=free]').first();
  const id = await seat.getAttribute('data-seat');
  const tripId = new URL(page.url()).pathname.split('/')[2];
  // Nothing has been saved yet on a new visit, so start the saved data here.
  await page.evaluate(([trip, seatId]) => {
    const key = 'transpohub.preview.v2';
    const db = JSON.parse(localStorage.getItem(key)) ?? {};
    db.holds = [{
      id: 'someone-else', tripId: trip, seats: [seatId], expiresAt: new Date(Date.now() + 600_000).toISOString(),
    }];
    localStorage.setItem(key, JSON.stringify(db));
  }, [tripId, id]);
  await page.reload();
  const held = page.locator(`button[data-seat="${id}"]`);
  assert.equal(await held.getAttribute('data-status'), 'held');
  assert.equal(await held.getAttribute('aria-disabled'), 'true');
  assert.match(await held.getAttribute('aria-label'), /held by another traveler/);
  await page.getByText(t('seats.legendHeld')).waitFor();
  assert.deepEqual(await findPageProblems(page), []);
});
