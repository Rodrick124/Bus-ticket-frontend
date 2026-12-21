// The operator's company, documents, stations, agents, staff, seat plans and report file, and an
// applicant's documents.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createI18n } from '../src/i18n/translate.js';
import {
  changeDb, openPage, password, readDb, register, start,
} from './helpers.js';

const { t } = createI18n('en');
let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

function pageTest(name, run) {
  test(name, async () => {
    const { context, page, errors } = await openPage(site.browser, { viewport: { width: 1280, height: 900 } });
    try {
      await run(page);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

async function signInOperator(page) {
  await page.goto('/sign-in');
  await page.getByLabel(t('auth.email')).fill('agency@example.com');
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('main').getByRole('button', { name: t('common.signIn') }).click();
  await page.getByRole('heading', { level: 1, name: t('agency.dashboard') }).waitFor();
}

const pdf = { name: 'registration.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') };
// The smallest PNG: one transparent pixel.
const png = {
  name: 'logo.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'),
};
const toast = (page, text) => page.locator('[data-sonner-toast]').getByText(text).waitFor();

pageTest('old dashboard addresses lead to the new ones', async (page) => {
  await signInOperator(page);
  await page.goto('/agency/reservations?status=paid');
  await page.waitForURL('**/operator/reservations?status=paid');
  await page.goto('/agency');
  await page.waitForURL('**/operator/dashboard');
});

pageTest('the company profile, logo and documents', async (page) => {
  await signInOperator(page);
  await page.getByRole('navigation', { name: t('agency.nav') })
    .getByRole('link', { name: t('company.title') }).click();
  const name = page.getByLabel(t('apply.companyName'));
  assert.equal(await name.getAttribute('readonly'), '');

  await page.getByLabel(t('company.region')).fill('Littoral');
  await page.getByRole('button', { name: t('account.save') }).click();
  await toast(page, t('account.saved'));

  await page.getByTestId('logo-input').setInputFiles(png);
  await toast(page, t('company.logoSaved'));
  await page.locator('main img[src^="data:image/png"]').waitFor();

  await page.getByRole('button', { name: t('documents.upload') }).click();
  await page.getByText(t('validation.documentType')).waitFor();
  await page.getByLabel(t('documents.type')).selectOption('business_registration');
  await page.getByLabel(t('documents.chooseFile')).setInputFiles(pdf);
  await page.getByRole('button', { name: t('documents.upload') }).click();
  await toast(page, t('documents.added'));
  await page.locator('main li').getByText(t('documentType.business_registration')).waitFor();
  // An approved company keeps its papers.
  assert.equal(await page.getByRole('button', { name: t('documents.removeLabel', { name: 'registration.pdf' }) }).count(), 0);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: t('documents.downloadLabel', { name: 'registration.pdf' }) }).click();
  assert.equal((await download).suggestedFilename(), 'registration.pdf');
});

pageTest('stations and the agents who work there', async (page) => {
  await signInOperator(page);
  await page.goto('/operator/stations');
  await page.getByRole('button', { name: t('stations.add') }).click();
  await page.getByLabel(t('stations.name')).fill('Akwa agency');
  await page.getByLabel(t('stations.code')).fill('douala');
  await page.getByLabel(t('apply.city')).fill('Douala');
  await page.getByRole('button', { name: t('agency.save') }).click();
  // The sample company already has a station with this code.
  await page.getByText(t('validation.codeUsed')).waitFor();
  await page.getByLabel(t('stations.code')).fill('dla-akwa');
  await page.getByRole('button', { name: t('agency.save') }).click();
  await page.getByText('DLA-AKWA').waitFor();

  await page.goto('/operator/agents');
  await page.getByRole('button', { name: t('agents.add') }).click();
  await page.getByLabel(t('account.name')).fill('Desk Agent');
  await page.getByLabel(t('account.email')).fill('desk@example.com');
  await page.getByLabel(t('account.phone')).fill('677 000 050');
  await page.getByLabel(t('agents.station'), { exact: true }).selectOption({ label: 'Akwa agency (Douala)' });
  await page.getByLabel(t('agents.employeeId')).fill('E-7');
  await page.getByRole('button', { name: t('agents.add') }).last().click();
  await toast(page, t('staff.added', { email: 'desk@example.com' }));
  await page.getByText('Desk Agent').waitFor();

  await page.getByRole('button', { name: t('agents.deactivateLabel', { name: 'Desk Agent' }) }).click();
  await toast(page, t('agents.deactivated', { name: 'Desk Agent' }));
  await page.getByLabel(t('agents.filterStatus'), { exact: true }).selectOption('inactive');
  await page.getByText(t('agents.count', { count: 1 })).waitFor();

  // A station whose agent is deactivated can go.
  await page.goto('/operator/stations');
  await page.getByRole('button', { name: t('stations.removeLabel', { name: 'Akwa agency' }) }).click();
  await page.getByRole('dialog').getByRole('button', { name: t('documents.yesRemove') }).click();
  await toast(page, t('stations.removed'));
  assert.equal(await page.getByText('DLA-AKWA').count(), 0);
});

pageTest('the owner adds staff', async (page) => {
  await signInOperator(page);
  await page.goto('/operator/staff');
  await page.getByText(t('staff.owner')).waitFor();
  await page.getByRole('button', { name: t('staff.add') }).click();
  await page.getByLabel(t('account.name')).fill('Second Manager');
  await page.getByLabel(t('account.email')).fill('agency@example.com');
  await page.getByLabel(t('account.phone')).fill('677 000 060');
  await page.getByRole('button', { name: t('staff.add') }).last().click();
  await page.getByText(t('validation.emailUsed')).waitFor();
  await page.getByLabel(t('account.email')).fill('second@example.com');
  await page.getByRole('button', { name: t('staff.add') }).last().click();
  await page.getByText('Second Manager').waitFor();
  assert.ok((await readDb(page)).users.some((user) => user.email === 'second@example.com' && user.role === 'operator'));
});

pageTest('a bus seat plan reaches the seats sold for its trips, and the report downloads', async (page) => {
  await signInOperator(page);
  // A sample passenger on the last seat of a bus.
  const db = await readDb(page);
  const now = new Date().toISOString();
  const booking = db.bookings.find((item) => item.trip.busId && item.trip.departure > now
    && ['reserved', 'paid'].includes(item.status));
  const bus = Object.values(db.fleets)[0].buses.find((item) => item.id === booking.trip.busId);
  const lastSeat = bus.travelClass === 'vip' ? '34' : '66';
  await changeDb(page, (data) => {
    data.bookings.find((item) => item.reference === booking.reference).seats = [lastSeat];
  });

  await page.goto('/operator/fleet');
  await page.getByRole('button', { name: t('layoutEditor.openLabel', { name: bus.plate }) }).click();
  const plan = page.getByRole('group', { name: t('layoutEditor.plan') });
  // One row fewer takes away that passenger's seat.
  const rows = Number(await page.getByLabel(t('layoutEditor.rows')).inputValue());
  await page.getByLabel(t('layoutEditor.rows')).fill(String(rows - 1));
  await page.getByRole('button', { name: t('agency.save') }).click();
  await page.getByText(t('apiError.SEATS_IN_USE')).waitFor();
  await page.getByText(new RegExp(`^Bookings to move: .*${booking.reference}`)).waitFor();

  // An extra row is safe. Its last seat goes out of use.
  await page.getByLabel(t('layoutEditor.rows')).fill(String(rows + 1));
  const last = plan.getByRole('button').last();
  await page.waitForFunction((count) => document.querySelectorAll('[role=group] .seat').length > count, 40);
  const id = await last.textContent();
  await last.click();
  await page.getByText(t('layoutEditor.outOfUse', { count: 1 }).trim()).waitFor();
  await page.getByRole('button', { name: t('agency.save') }).click();
  await page.getByText(t('layoutEditor.own')).first().waitFor();

  const { fleets } = await readDb(page);
  const saved = Object.values(fleets)[0].buses.find((item) => item.id === bus.id);
  assert.equal(saved.layout.rows, rows + 1);
  assert.deepEqual(saved.layout.blocked, [id]);

  await page.goto('/operator/analytics');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: t('analytics.download') }).click();
  assert.match((await download).suggestedFilename(), /^transpohub-day-\d{4}-\d{2}-\d{2}\.csv$/);
});

pageTest('an applicant adds documents to the application', async (page) => {
  await page.goto('/register');
  await register(page, 'applicant@example.com');
  await page.goto('/apply-operator');
  await page.getByLabel(t('apply.companyName')).fill('Fresh Lines');
  await page.getByLabel(t('apply.phone')).fill('677 000 070');
  await page.getByLabel(t('apply.city')).fill('Bafoussam');
  await page.getByRole('button', { name: t('apply.send') }).click();
  await page.getByText(t('apply.documentsNeeded')).waitFor();
  await page.getByLabel(t('documents.type')).selectOption('transport_license');
  await page.getByLabel(t('documents.chooseFile')).setInputFiles(pdf);
  await page.getByRole('button', { name: t('documents.upload') }).click();
  await page.locator('main li').getByText(t('documentType.transport_license')).waitFor();
  await page.getByRole('button', { name: t('documents.removeLabel', { name: 'registration.pdf' }) }).click();
  await page.getByRole('dialog').getByRole('button', { name: t('documents.yesRemove') }).click();
  await page.getByText(t('documents.none')).waitFor();
});
