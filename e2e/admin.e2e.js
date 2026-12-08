import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createI18n } from '../src/i18n/translate.js';
import {
  findPageProblems, openPage, password, readDb, start,
} from './helpers.js';

let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

async function signInAdmin(page, t) {
  await page.goto('/sign-in');
  await page.getByLabel(t('auth.email')).fill('admin@example.com');
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('main').getByRole('button', { name: t('common.signIn') }).click();
  await page.getByRole('heading', { level: 1, name: t('admin.title') }).waitFor();
}

test('add an agency, suspend it and block an account', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAdmin(page, t);
    await page.goto('/admin/agencies');
    await page.getByRole('button', { name: t('admin.addAgency') }).click();
    await page.getByLabel(t('admin.agencyName')).fill('New Lines');
    await page.getByLabel(t('admin.paymentEn')).fill('Pay at our counter.');
    await page.getByLabel(t('admin.paymentFr')).fill('Payez au guichet.');
    await page.getByLabel(t('admin.firstStaff'), { exact: true }).fill('First Staff');
    await page.getByLabel(t('admin.firstStaffEmail')).fill('first@example.com');
    await page.getByRole('button', { name: t('agency.save') }).click();
    await page.getByRole('link', { name: t('admin.setPassword') }).waitFor();

    await page.getByRole('button', { name: t('admin.suspendLabel', { name: 'New Lines' }) }).click();
    await page.getByLabel(t('agency.reason')).fill('Checking papers');
    await page.getByRole('button', { name: t('admin.yesSuspend') }).click();
    await page.getByRole('button', { name: t('admin.restoreLabel', { name: 'New Lines' }) }).waitFor();

    await page.goto('/admin/users');
    await page.getByRole('button', { name: t('admin.blockLabel', { name: 'first@example.com' }) }).click();
    await page.getByRole('button', { name: t('admin.unblockLabel', { name: 'first@example.com' }) }).waitFor();
    await page.goto('/admin');
    await page.getByText(t('adminAction.userBlocked')).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('reverse a payment and mark its refund as paid', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAdmin(page, t);
    await page.goto('/admin/bookings');
    await page.getByRole('heading', { level: 2 }).waitFor();
    const { bookings } = await readDb(page);
    const paid = bookings.find((item) => item.status === 'paid');
    await page.goto(`/admin/bookings/${paid.reference}`);
    await page.getByLabel(t('admin.moneyReceived')).check();
    await page.getByLabel(t('agency.reason')).first().fill('Wrong booking');
    await page.getByRole('button', { name: t('admin.reverse') }).click();
    await page.getByRole('button', { name: t('admin.yesReverse') }).click();
    await page.getByLabel(t('admin.refundReceipt')).fill('R-1');
    await page.getByRole('button', { name: t('admin.markRefunded') }).click();
    await page.getByText(t('agencyAction.refunded')).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('mark a service fee as received', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAdmin(page, t);
    await page.goto('/admin/fees');
    await page.getByRole('button', { name: t('fee.markReceived') }).waitFor();
    await page.locator('main input').fill('FEE-E2E');
    await page.getByRole('button', { name: t('fee.markReceived') }).click();
    await page.getByRole('button', { name: t('fee.markReceived') }).waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

for (const language of ['en', 'fr']) {
  for (const width of [320, 1280]) {
    test(`${language} admin pages are accessible and fit at ${width} px`, async () => {
      const { context, page, errors } = await openPage(site.browser, {
        viewport: { width, height: 900 },
        locale: language === 'fr' ? 'fr-FR' : 'en-GB',
      });
      const { t } = createI18n(language);
      const check = async (name) => {
        assert.deepEqual(await findPageProblems(page), [], name);
        if (process.env.SHOTS && language === 'en') {
          await page.screenshot({ path: `${process.env.SHOTS}/admin-${name}-${width}.png`, fullPage: true });
        }
      };
      try {
        await signInAdmin(page, t);
        await check('overview');
        await page.goto('/admin/agencies');
        await page.getByRole('button', { name: t('admin.addAgency') }).click();
        await page.getByLabel(t('admin.agencyName')).waitFor();
        await check('agencies');
        await page.goto('/admin/users');
        await page.getByRole('button', { name: t('admin.addLogin') }).click();
        await page.getByLabel(t('account.name')).waitFor();
        await check('users');
        await page.goto('/admin/bookings');
        await page.getByRole('heading', { level: 2 }).waitFor();
        await check('bookings');
        const { bookings } = await readDb(page);
        for (const status of ['paid', 'reserved', 'expired']) {
          const { reference } = bookings.find((item) => item.status === status);
          await page.goto(`/admin/bookings/${reference}`);
          await page.getByRole('heading', { name: t('trip.summary') }).waitFor();
          await check(`booking-${status}`);
        }
        await page.goto('/admin/fees');
        await page.getByRole('button', { name: t('fee.markReceived') }).waitFor();
        await check('fees');
        await page.goto('/admin/analytics');
        await page.getByRole('button', { name: t('analyticsUnit.day') }).waitFor();
        await check('analytics');
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
}
