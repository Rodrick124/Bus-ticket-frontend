// A company's first day, from the administrator to the bus door, in the published site with a real
// backend, database and emails. Each step needs the ones before it, so the first failure ends the run.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import '../src/i18n/all.js';
import { findPageProblems } from '../e2e/helpers.js';
import { createI18n } from '../src/i18n/translate.js';
import { admin, password, start } from './server.js';

const { t } = createI18n('en');
const french = createI18n('fr').t;

const boss = {};
const owner = { email: 'owner@pilot.test', name: 'Olive Owner', phone: '677000010' };
const agent = { email: 'agent@pilot.test', name: 'Alex Agent', phone: '677000011' };
const awa = { email: 'awa@pilot.test', name: 'Awa Client', phone: '677000012' };
const ben = { email: 'ben@pilot.test', name: 'Ben Client', phone: '677000013' };
const COMPANY = 'Pilot Voyages';

/** Cameroon time, as the forms want it. */
function cameroon(hoursAhead) {
  const iso = new Date(Date.now() + (hoursAhead + 1) * 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
// Tickets can be checked from 3 hours before the departure, and paid ones cancelled until 2 hours before.
const soon = cameroon(2.5);
const later = { date: cameroon(72).date, time: '08:00' };

let run;
let failed = false;
const problems = [];

/** One person's own browser. Crashes, blocked files and server errors on any of their pages count. */
async function openFor(person, options = {}) {
  const context = await run.browser.newContext({ baseURL: run.site, locale: 'en-GB', ...options });
  context.setDefaultTimeout(12_000);
  const page = await context.newPage();
  const note = (text) => problems.push(`${person.email ?? admin.email}, ${page.url()}: ${text}`);
  page.on('pageerror', (error) => note(error.message));
  page.on('console', (message) => {
    if (/Content Security Policy|Refused to/.test(message.text())) note(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 500) note(`${response.status()} ${response.url()}`);
  });
  person.page = page;
  return page;
}

function step(name, work) {
  test(name, async (context) => {
    if (failed) return context.skip('an earlier step failed');
    try {
      await work();
      assert.deepEqual(problems, []);
    } catch (error) {
      failed = true;
      const places = [boss, owner, agent, awa, ben].filter(({ page }) => page)
        .map(({ page, email }) => `${email ?? admin.email}: ${page.url()}`);
      console.error([...places, ...run.log.slice(-10)].join('\n'));
      throw error;
    }
    return undefined;
  });
}

const main = (page) => page.getByRole('main');
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const field = (scope, name) => scope.getByLabel(name, { exact: true });
const form = (page, name) => page.getByRole('form', { name, exact: true });
const title = (page, name) => page.getByRole('heading', { level: 1, name }).waitFor();
const toast = (page, text) => page.locator('[data-sonner-toast]', { hasText: text }).first().waitFor();
const accessible = async (page) => assert.deepEqual(await findPageProblems(page), [], page.url());

async function chooseOption(select, text) {
  const option = select.locator('option', { hasText: text }).first();
  await option.waitFor({ state: 'attached' });
  await select.selectOption(await option.getAttribute('value'));
}

async function signIn(page, email, secret = password) {
  if (!page.url().includes('/sign-in')) await page.goto('/sign-in');
  await field(page, t('auth.email')).fill(email);
  await field(page, t('auth.password')).fill(secret);
  await button(main(page), t('common.signIn')).click();
  await page.waitForURL((url) => !url.pathname.includes('/sign-in'));
}

/** Staff choose their first password with the link in their email. */
async function acceptInvitation(person) {
  const page = await openFor(person);
  await page.goto(await run.mail.link(person.email, /compte .* est prêt|account is ready/));
  await main(page).locator('input[type=password]').first().fill(password);
  await main(page).locator('button[type=submit]').click();
  await main(page).getByText(t('auth.changedText')).waitFor();
  await signIn(page, person.email);
  return page;
}

const seat = (page, id) => page.locator(`button.seat[data-seat="${id}"]`);
const seatsOf = (trip, city = 'yaounde') => `/trips/${trip.id}/seats?from=douala&to=${city}&passengers=1`;

/** Holds a seat and reserves it. The booking's reference is in the address afterwards. */
async function reserve(person, trip, id, text = t) {
  const { page } = person;
  await page.goto(seatsOf(trip));
  await seat(page, id).click();
  await button(page, text('seats.continue')).click();
  await page.getByRole('heading', { name: text('checkout.heading') }).waitFor();
  await button(page, text('checkout.reserve', { count: 1 })).click();
  await page.waitForURL(/\/bookings\/BT-/);
  return new URL(page.url()).pathname.split('/').pop();
}

before(async () => { run = await start(); }, { timeout: 120_000 });
after(async () => { await run?.stop(); });

step('the administrator gives people 12 hours to pay, and adds a company', async () => {
  const page = await openFor(boss);
  await signIn(page, admin.email, admin.password);
  await page.goto('/admin/settings');
  const rules = form(page, t('platformRules.bookings'));
  await field(rules, t('ruleName.paymentWindowMinutes')).fill('720');
  await button(rules, t('platformSettings.save')).click();
  await toast(page, t('platformSettings.saved'));

  await page.goto('/admin/operators');
  await button(page, t('addCompany.title')).click();
  const add = form(page, t('addCompany.title'));
  await field(add, t('addCompany.name')).fill(COMPANY);
  await field(add, t('addCompany.city')).fill('Douala');
  await field(add, t('account.email')).first().fill('contact@pilot.test');
  await field(add, t('account.phone')).first().fill('233420001');
  await field(add, t('account.name')).fill(owner.name);
  await field(add, t('account.email')).last().fill(owner.email);
  await field(add, t('account.phone')).last().fill(owner.phone);
  await button(add, t('addCompany.title')).click();
  await page.waitForURL(/admin\/operators\/\w{24}/);
  await title(page, COMPANY);
});

step('the owner follows the email, then adds stations, a bus, a route and two trips', async () => {
  const page = await acceptInvitation(owner);
  await page.goto('/operator/stations');
  for (const [city, code] of [['Douala', 'DLA'], ['Yaoundé', 'YDE']]) {
    await button(page, t('stations.add')).click();
    const add = form(page, t('stations.add'));
    await field(add, t('stations.name')).fill(`Agence ${city}`);
    await field(add, t('stations.code')).fill(code);
    await field(add, t('apply.city')).fill(city);
    await field(add, t('stations.address')).fill('Rue 12');
    await field(add, t('account.phone')).fill('233420002');
    await button(add, t('agency.save')).click();
    await main(page).getByText(`Agence ${city}`).first().waitFor();
    await add.waitFor({ state: 'detached' });
  }

  await page.goto('/operator/fleet');
  await button(page, t('agency.addBus')).first().click();
  const bus = form(page, t('agency.addBus'));
  await field(bus, t('busAdmin.name')).fill('Comet');
  await field(bus, t('agency.plate')).fill('LT 555 ZZ');
  await field(bus, t('busAdmin.seatModel')).selectOption({ index: 1 });
  await button(bus, t('agency.save')).click();
  await bus.waitFor({ state: 'detached' });

  await page.goto('/operator/routes');
  await button(page, t('routeAdmin.add')).click();
  const route = form(page, t('routeAdmin.add'));
  await chooseOption(field(route, t('routeAdmin.origin')), 'Douala');
  await chooseOption(field(route, t('routeAdmin.destination')), 'Yaound');
  await field(route, t('routeAdmin.distance')).fill('240');
  await field(route, t('agency.duration')).fill('240');
  await button(route, t('agency.save')).click();
  await main(page).getByText(t('routeAdmin.count', { count: 1 })).waitFor();

  for (const trip of [soon, later]) {
    await page.goto(`/operator/trips?date=${trip.date}`);
    await button(page, t('tripAdmin.add')).click();
    const add = page.locator('form', { has: field(page, t('scheduleAdmin.route')) });
    await chooseOption(field(add, t('scheduleAdmin.route')), 'Douala');
    await chooseOption(field(add, t('agency.bus')), 'Comet');
    await field(add, t('trips.date')).fill(trip.date);
    await field(add, t('trip.departure')).fill(trip.time);
    await field(add, t('scheduleAdmin.fare', { class: t('seatClass.standard') })).fill('6000');
    await button(add, t('tripAdmin.add')).click();
    await page.waitForURL(/operator\/trips\/\w{24}/);
    trip.id = new URL(page.url()).pathname.split('/').pop();
  }
});

step('the owner adds an agent, who follows the email too', async () => {
  const { page } = owner;
  await page.goto('/operator/agents');
  await button(page, t('agents.add')).click();
  const add = form(page, t('agents.add'));
  await field(add, t('account.name')).fill(agent.name);
  await field(add, t('account.email')).fill(agent.email);
  await field(add, t('account.phone')).fill(agent.phone);
  await chooseOption(field(add, t('agents.station')), 'Douala');
  await button(add, t('agents.add')).click();
  await toast(page, t('staff.added', { email: agent.email }));
  const desk = await acceptInvitation(agent);
  await desk.waitForURL(/\/agent\/dashboard/);
  await desk.goto('/operator/company');
  assert.equal(await desk.getByRole('heading', { level: 1, name: t('company.title') }).count(), 0);
});

step('two passengers register, and must open their email before booking', async () => {
  for (const [person, text, locale] of [[awa, french, 'fr-FR'], [ben, t, 'en-GB']]) {
    const page = await openFor(person, { locale });
    await page.goto('/register');
    await field(page, text('account.name')).fill(person.name);
    await field(page, text('auth.email')).fill(person.email);
    await field(page, text('account.phone')).fill(person.phone);
    await main(page).locator('input[type=password]').first().fill(password);
    await button(main(page), text('common.createAccount')).click();
    await title(page, text('auth.checkEmail'));
  }
  // The language of the site is the language of the messages.
  const letter = await run.mail.find(awa.email, /Confirmez votre adresse/);
  assert.match(letter.from, /TranspoHub/);
  await run.mail.find(ben.email, /Verify your email/);

  await ben.page.goto(seatsOf(soon));
  await seat(ben.page, 1).waitFor();
  for (const [person, text] of [[awa, french], [ben, t]]) {
    await person.page.goto(await run.mail.link(person.email, /Confirmez|Verify/));
    await button(main(person.page), text('auth.verify')).click();
    await person.page.waitForURL((url) => !url.pathname.includes('verify-email'));
  }
});

step('both want one seat: the first gets it, and the other is told at once', async () => {
  await Promise.all([awa, ben].map(({ page }) => page.goto(seatsOf(soon))));
  await seat(awa.page, 5).click();
  await seat(ben.page, 5).click();
  await button(awa.page, french('seats.continue')).click();
  await awa.page.getByRole('heading', { name: french('checkout.heading') }).waitFor();
  await ben.page.getByRole('alert').filter({ hasText: t('seats.chooseAnother') }).waitFor();
  assert.equal(await button(ben.page, t('seats.continue')).isDisabled(), true);

  await button(awa.page, french('checkout.reserve', { count: 1 })).click();
  await awa.page.waitForURL(/\/bookings\/BT-/);
  awa.reference = new URL(awa.page.url()).pathname.split('/').pop();
  await main(awa.page).getByText('Agence Douala').first().waitFor();
  // Cash only: nothing on the page offers another way.
  assert.equal(await awa.page.getByRole('link', { name: french('booking.payNow') }).count(), 0);
  await accessible(awa.page);
  await run.mail.find(awa.email, /.+/);
});

step('the agent takes the cash, and the passenger’s page becomes a ticket by itself', async () => {
  const { page } = agent;
  await page.goto('/agent/reservations');
  await page.goto(`/agent/reservations/${awa.reference}`);
  await button(page, t('reservations.takeCash')).click();
  await button(page.getByRole('dialog'), t('reservations.cashYes')).click();
  await toast(page, t('reservations.cashTaken'));

  await main(awa.page).getByText(/^TK-/).first().waitFor();
  awa.ticket = (await main(awa.page).getByText(/^TK-/).first().innerText()).trim();
  const letter = await run.mail.find(awa.email, /Votre billet de bus/);
  assert.ok(letter.files.some((name) => /\.pdf$/i.test(name)), 'the PDF ticket is attached');
});

step('the agent sells a seat to someone at the counter', async () => {
  const { page } = agent;
  await page.goto(`/agent/new-booking?date=${soon.date}&trip=${soon.id}`);
  assert.notEqual(await seat(page, 5).getAttribute('data-status').catch(() => null), 'free');
  await page.getByRole('button', { name: /^Seat 7\b/ }).click();
  await field(page, t('account.name')).fill('Chantal Comptoir');
  await field(page, t('account.phone')).fill('677000099');
  await button(page, t('counterSale.sell')).click();
  await page.waitForURL(/reservations\/BT-/);
});

step('at the bus door the ticket works once', async () => {
  const { page } = agent;
  await page.goto('/agent/check');
  const check = async () => {
    await field(page, t('ticket.number')).fill(awa.ticket);
    await button(page, t('ticketCheck.check')).click();
  };
  await check();
  await page.getByRole('heading', { name: t('ticketCheck.validTitle') }).waitFor();
  await button(page, t('ticketCheck.board', { count: 1 })).click();
  await page.getByRole('heading', { name: t('ticketCheck.boardedTitle') }).waitFor();
  await button(page, t('ticketCheck.next')).click();
  await check();
  await page.getByRole('heading', { name: t('ticketCheck.refusedTitle') }).waitFor();
});

step('a passenger can hold three unpaid bookings, not four', async () => {
  const { page } = ben;
  ben.references = [];
  for (const id of [10, 11, 12]) ben.references.push(await reserve(ben, later, id));
  await page.goto(seatsOf(later));
  await seat(page, 13).click();
  await button(page, t('seats.continue')).click();
  await page.getByRole('alert').getByText(t('apiError.UNPAID_LIMIT')).waitFor();
});

step('a paid booking is cancelled, and the owner hands the money back', async () => {
  const [reference] = ben.references;
  await agent.page.goto(`/agent/reservations/${reference}`);
  await button(agent.page, t('reservations.takeCash')).click();
  await button(agent.page.getByRole('dialog'), t('reservations.cashYes')).click();
  await toast(agent.page, t('reservations.cashTaken'));

  await ben.page.goto(`/bookings/${reference}`);
  await button(ben.page, t('booking.cancel')).click();
  await button(ben.page.getByRole('dialog'), t('booking.cancel')).click();
  await title(ben.page, t('booking.cancelledTitle')).catch(() => ben.page.getByText(t('booking.cancelledTitle')).first().waitFor());

  const { page } = owner;
  await page.goto('/operator/notifications');
  await page.getByRole('link', { name: t('notificationTitle.payoutDue') }).click();
  await page.waitForURL(new RegExp(`/operator/reservations/${reference}`));
  await page.getByRole('button', { name: t('reservations.payOut') }).click();
  await button(page.getByRole('dialog'), t('reservations.payOutYes')).click();
  await toast(page, t('reservations.refundDone'));
  // The seat is on sale again.
  await ben.page.goto(seatsOf(later));
  await ben.page.locator('button.seat[data-seat="10"][data-status=free]').waitFor();
});

step('the day’s sales match the cash: three tickets sold, one handed back', async () => {
  const { page } = owner;
  await page.goto('/operator/sales');
  await main(page).getByText('18,000 XAF').first().waitFor();
  await main(page).getByText('6,000 XAF').first().waitFor();
  await main(page).getByText('12,000 XAF').first().waitFor();
});

step('people cannot open what belongs to someone else', async () => {
  await ben.page.goto(`/bookings/${awa.reference}`);
  await ben.page.getByRole('alert').first().waitFor();
  assert.equal(await ben.page.getByText(awa.name).count(), 0);
  for (const path of ['/operator/dashboard', '/admin/dashboard']) {
    await ben.page.goto(path);
    await ben.page.getByRole('heading', { level: 1 }).first().waitFor();
    assert.equal(await ben.page.getByRole('link', { name: t('agency.reservations') }).count(), 0, path);
  }
});

step('signing out ends the session, also after a reload', async () => {
  const { page } = ben;
  await page.goto('/passenger/dashboard');
  await button(page, t('common.signOut')).first().click();
  await page.waitForURL((url) => !url.pathname.startsWith('/passenger'));
  await page.goto('/passenger/bookings');
  await page.waitForURL(/\/sign-in/);
});

step('the main pages are accessible and fit, in French on a phone and in English on a computer', async () => {
  const pages = [
    [awa, ['/', '/trips?from=douala&to=yaounde&passengers=1', seatsOf(later), '/passenger/dashboard', '/passenger/notifications']],
    [agent, ['/agent/dashboard', `/agent/trips/${soon.id}`, '/agent/sales']],
    [owner, ['/operator/dashboard', '/operator/analytics', '/operator/fleet', '/operator/schedules']],
    [boss, ['/admin/dashboard', '/admin/operators', '/admin/bookings', '/admin/settings']],
  ];
  const found = [];
  await Promise.all(pages.map(async ([{ page }, paths]) => {
    for (const [language, width] of [['fr', 320], ['en', 1280]]) {
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate((value) => localStorage.setItem('transpohub.language', value), language);
      for (const path of paths) {
        await page.goto(path, { waitUntil: 'networkidle' });
        await page.getByRole('heading', { level: 1 }).first().waitFor();
        for (const problem of await findPageProblems(page)) found.push(`${path}, ${language}: ${problem}`);
      }
    }
  }));
  assert.deepEqual(found, []);
});
