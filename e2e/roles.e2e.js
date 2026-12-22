import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createI18n } from '../src/i18n/translate.js';
import {
  findPageProblems, openPage, password, start,
} from './helpers.js';

let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

async function signInAs(page, t, email) {
  await page.goto('/sign-in');
  await page.getByLabel(t('auth.email')).fill(email);
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('main').getByRole('button', { name: t('common.signIn') }).click();
}

test('a ticket agent sees only the counter tools', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAs(page, t, 'agent@example.com');
    await page.waitForURL('**/agent/dashboard');
    await page.getByRole('heading', { level: 1, name: t('agent.dashboard') }).waitFor();
    const nav = page.getByRole('navigation', { name: t('agent.nav') });
    await nav.getByRole('link', { name: t('agency.newBooking') }).waitFor();
    await nav.getByRole('link', { name: t('ticketCheck.title') }).waitFor();
    for (const hidden of [
      'agency.fleet', 'agency.schedules', 'analytics.title', 'stations.title', 'agents.title',
      'staff.title', 'company.title',
    ]) {
      assert.equal(await nav.getByRole('link', { name: t(hidden) }).count(), 0, hidden);
    }
    // Typing the address of a page their role can't use leads back to the dashboard.
    await page.goto('/operator/fleet');
    await page.waitForURL('**/agent/dashboard');
    await page.goto('/operator/company');
    await page.waitForURL('**/agent/dashboard');
    await page.goto('/admin');
    await page.waitForURL('**/agent/dashboard');
    // Old links to pages they share with the operator open the same page in their dashboard.
    await page.goto('/agency/reservations?status=paid');
    await page.waitForURL('**/agent/reservations?status=paid');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('the brief’s dashboard addresses lead to each role’s dashboard', async () => {
  const { context, page } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAs(page, t, 'superadmin@example.com');
    await page.waitForURL('**/super-admin/dashboard');
    await page.goto('/dashboard');
    await page.waitForURL('**/super-admin/dashboard');
    await page.goto('/admin');
    await page.waitForURL('**/super-admin/dashboard');
    await page.goto('/admin/dashboard');
    await page.getByRole('heading', { level: 1, name: t('admin.title') }).waitFor();
    // Everyone can book, so the passenger area is open to every role.
    await page.goto('/passenger/dashboard');
    await page.getByRole('navigation', { name: t('passenger.nav') }).waitFor();
  } finally {
    await context.close();
  }
});

for (const language of ['en', 'fr']) {
  test(`${language}: a passenger applies to sell their company's tickets`, async () => {
    const { context, page, errors } = await openPage(site.browser, {
      locale: language === 'fr' ? 'fr-FR' : 'en-GB',
      viewport: { width: 320, height: 800 },
    });
    const { t } = createI18n(language);
    try {
      await signInAs(page, t, 'traveler@example.com');
      await page.waitForURL('**/passenger/dashboard');
      await page.getByRole('button', { name: t('common.menu') }).click();
      await page.getByRole('link', { name: t('account.operatorTab') }).click();
      await page.getByRole('heading', { level: 1, name: t('apply.title') }).waitFor();

      await page.getByRole('button', { name: t('apply.send') }).click();
      await page.getByText(t('validation.companyName')).waitFor();
      assert.deepEqual(await findPageProblems(page), []);

      await page.getByLabel(t('apply.companyName')).fill('Coastal Lines');
      await page.getByLabel(t('apply.city')).fill('Kribi');
      await page.getByRole('button', { name: t('apply.send') }).click();
      await page.getByText(t('operatorStatus.pending')).waitFor();
      // The confirmation fades in; check it once it is fully shown.
      await page.locator('[data-sonner-toast][data-mounted="true"]').waitFor();
      await page.waitForTimeout(500);
      assert.deepEqual(await findPageProblems(page), []);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}
