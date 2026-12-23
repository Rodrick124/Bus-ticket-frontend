import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createI18n } from '../src/i18n/translate.js';
import {
  changeDb, findPageProblems, openPage, password, readDb, start,
} from './helpers.js';

let site;
before(async () => { site = await start(); });
after(async () => { await site?.stop(); });

async function signInAs(page, t, email, heading) {
  await page.goto('/sign-in');
  await page.getByLabel(t('auth.email')).fill(email);
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('main').getByRole('button', { name: t('common.signIn') }).click();
  await page.getByRole('heading', { level: 1, name: t(heading) }).waitFor();
}
const signInAdmin = (page, t) => signInAs(page, t, 'admin@example.com', 'admin.title');
const signInSuper = (page, t) => signInAs(page, t, 'superadmin@example.com', 'superAdmin.title');

/** The sample passenger's application, with one document, as if they had just applied. */
async function addApplication(page) {
  await changeDb(page, (db) => {
    const traveler = db.users.find((user) => user.email === 'traveler@example.com');
    db.applications = [{
      userId: traveler.id,
      name: 'Coastal Lines',
      description: 'Kribi to Douala, twice a day.',
      email: 'ops@example.com',
      phone: '677123456',
      city: 'Kribi',
      status: 'pending',
      submittedAt: new Date().toISOString(),
      documents: [{
        id: 'd1',
        type: 'business_registration',
        name: 'registration.pdf',
        size: 1,
        uploadedAt: new Date().toISOString(),
        data: 'data:application/pdf;base64,eA==',
      }],
    }];
  });
  const { applications: [application] } = await readDb(page);
  return `application-${application.userId}`;
}

test('review an application: approve, suspend and reactivate the operator', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAdmin(page, t);
    await addApplication(page);
    await page.goto('/admin/dashboard');
    await page.getByRole('link', { name: t('operatorAdmin.review') }).click();
    await page.getByRole('link', { name: 'Coastal Lines' }).click();
    await page.getByRole('heading', { level: 1, name: 'Coastal Lines' }).waitFor();
    await page.getByText('registration.pdf').waitFor();

    await page.getByRole('button', { name: t('operatorReview.approve') }).click();
    await page.getByRole('dialog').getByRole('button', { name: t('operatorReview.approve') }).click();
    await page.getByText(t('operatorReview.approved', { name: 'Coastal Lines' })).waitFor();
    await page.waitForURL((url) => !url.pathname.includes('application-'));

    await page.getByRole('button', { name: t('operatorReview.suspend') }).click();
    const form = page.getByRole('form', { name: t('operatorReview.suspend') });
    await form.getByRole('button', { name: t('operatorReview.suspend') }).click();
    await form.getByText(t('validation.reason')).waitFor();
    await form.getByLabel(t('operatorReview.suspendReason')).fill('Checking papers');
    await form.getByRole('button', { name: t('operatorReview.suspend') }).click();
    await page.getByText(t('operatorReview.suspendedBecause')).waitFor();

    await page.getByRole('button', { name: t('operatorReview.reactivate') }).click();
    await page.getByRole('dialog').getByRole('button', { name: t('operatorReview.reactivate') }).click();
    await page.getByRole('button', { name: t('operatorReview.suspend') }).waitFor();

    await page.goto('/admin/audit?action=operatorApproved');
    await page.getByText(t('audit.count', { count: 1 })).waitFor();
    // The old address of the operators page still works.
    await page.goto('/admin/agencies');
    await page.waitForURL('**/admin/operators');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('refuse an application with a reason', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAdmin(page, t);
    const id = await addApplication(page);
    await page.goto(`/admin/operators/${id}`);
    await page.getByRole('button', { name: t('operatorReview.reject') }).click();
    const form = page.getByRole('form', { name: t('operatorReview.reject') });
    await form.getByLabel(t('operatorReview.rejectReason')).fill('No transport licence');
    await form.getByRole('button', { name: t('operatorReview.reject') }).click();
    await page.getByText(t('operatorReview.rejectedBecause')).waitFor();
    await page.getByText('No transport licence').waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('add an operator in the demo, then suspend its first login', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAdmin(page, t);
    await page.goto('/admin/operators');
    await page.getByRole('button', { name: t('admin.addAgency') }).click();
    await page.getByLabel(t('admin.agencyName')).fill('New Lines');
    await page.getByLabel(t('admin.paymentEn')).fill('Pay at our counter.');
    await page.getByLabel(t('admin.paymentFr')).fill('Payez au guichet.');
    await page.getByLabel(t('admin.firstStaff'), { exact: true }).fill('First Staff');
    await page.getByLabel(t('admin.firstStaffEmail')).fill('first@example.com');
    await page.getByRole('button', { name: t('agency.save') }).click();
    await page.getByRole('link', { name: t('admin.setPassword') }).waitFor();

    await page.goto('/admin/users?q=first%40example.com');
    await page.getByRole('link', { name: 'First Staff' }).click();
    await page.getByText(t('userAdmin.staffRole')).waitFor();
    await page.getByLabel(t('userAdmin.status'), { exact: true }).selectOption('suspended');
    await page.getByLabel(t('userAdmin.reason')).fill('Left the company');
    await page.getByRole('button', { name: t('userAdmin.saveStatus') }).click();
    await page.getByText(t('userAdmin.statusSaved', { status: t('accountStatus.suspended') })).waitFor();
    await page.goto('/admin/dashboard');
    await page.getByText(t('adminAction.userSuspended')).first().waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('a super admin adds an admin, promotes them, then removes their rights', async () => {
  const { context, page, errors } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInSuper(page, t);
    await page.getByRole('link', { name: t('superAdmin.admins') }).first().click();
    await page.getByRole('button', { name: t('superAdmin.addAdmin') }).click();
    const form = page.getByRole('form', { name: t('admin.addLogin') });
    await form.getByLabel(t('account.name')).fill('New Admin');
    await form.getByLabel(t('account.email')).fill('new-admin@example.com');
    await form.getByLabel(t('account.phone')).fill('677000222');
    await form.getByRole('button', { name: t('admin.addLogin') }).click();
    await page.getByRole('link', { name: 'New Admin' }).waitFor();

    await page.getByRole('button', { name: t('superAdmin.makeSuperLabel', { name: 'New Admin' }) }).click();
    await page.getByRole('dialog').getByRole('button', { name: t('superAdmin.yesChange') }).click();
    await page.getByRole('button', { name: t('superAdmin.makeAdminLabel', { name: 'New Admin' }) }).waitFor();
    await page.getByRole('button', { name: t('superAdmin.removeLabel', { name: 'New Admin' }) }).click();
    await page.getByRole('dialog').getByRole('button', { name: t('superAdmin.yesChange') }).click();
    await page.getByRole('link', { name: 'New Admin' }).waitFor({ state: 'detached' });

    await page.goto('/admin/settings');
    const rules = page.getByRole('form', { name: t('platformSettings.rules') });
    await rules.getByLabel(t('settingName.holdMinutes')).fill('99');
    await rules.getByRole('button', { name: t('platformSettings.save') }).click();
    await rules.getByText(t('validation.outOfRange')).waitFor();
    await rules.getByLabel(t('settingName.holdMinutes')).fill('15');
    await rules.getByRole('button', { name: t('platformSettings.save') }).click();
    await page.getByText(t('platformSettings.saved')).waitFor();
    await page.getByRole('form', { name: t('platformSettings.security') }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('an admin cannot open the super admin pages', async () => {
  const { context, page } = await openPage(site.browser);
  const { t } = createI18n('en');
  try {
    await signInAdmin(page, t);
    const nav = page.getByRole('navigation', { name: t('admin.nav') });
    assert.equal(await nav.getByRole('link', { name: t('superAdmin.admins') }).count(), 0);
    await page.goto('/super-admin/admins');
    await page.waitForURL('**/admin/dashboard');
    await page.goto('/admin/settings');
    await page.getByRole('form', { name: t('platformSettings.rules') }).waitFor();
    assert.equal(await page.getByRole('form', { name: t('platformSettings.security') }).count(), 0);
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
        const application = await addApplication(page);
        await page.goto('/admin/dashboard');
        await page.getByRole('link', { name: t('operatorAdmin.review') }).waitFor();
        await check('overview');
        await page.goto('/admin/operators');
        await page.getByRole('button', { name: t('admin.addAgency') }).click();
        await page.getByLabel(t('admin.agencyName')).waitFor();
        await check('operators');
        await page.goto(`/admin/operators/${application}`);
        await page.getByText('registration.pdf').waitFor();
        await page.getByRole('button', { name: t('operatorReview.reject') }).click();
        await page.getByLabel(t('operatorReview.rejectReason')).waitFor();
        await check('operator-review');
        await page.goto('/admin/operators/demo-1');
        await page.getByRole('button', { name: t('operatorReview.suspend') }).waitFor();
        await check('operator-approved');
        await page.goto('/admin/users');
        await page.getByRole('button', { name: t('admin.addLogin') }).click();
        await page.getByLabel(t('userAdmin.operator')).waitFor();
        await check('users');
        await page.goto('/admin/users?q=traveler%40example.com');
        await page.locator('main ul a').first().click();
        await page.getByRole('button', { name: t('userAdmin.saveRole') }).waitFor();
        await check('user');
        await page.goto('/admin/audit');
        await page.getByLabel(t('audit.action')).waitFor();
        await check('audit');
        await page.goto('/admin/settings');
        await page.getByRole('form', { name: t('platformSettings.templates') }).waitFor();
        await check('settings');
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

    test(`${language} super admin pages are accessible and fit at ${width} px`, async () => {
      const { context, page, errors } = await openPage(site.browser, {
        viewport: { width, height: 900 },
        locale: language === 'fr' ? 'fr-FR' : 'en-GB',
      });
      const { t } = createI18n(language);
      const check = async (name) => {
        assert.deepEqual(await findPageProblems(page), [], name);
        if (process.env.SHOTS && language === 'en') {
          await page.screenshot({ path: `${process.env.SHOTS}/super-${name}-${width}.png`, fullPage: true });
        }
      };
      try {
        await signInSuper(page, t);
        await page.getByRole('link', { name: t('superAdmin.roles') }).first().waitFor();
        await check('dashboard');
        await page.goto('/super-admin/admins');
        await page.getByRole('button', { name: t('superAdmin.addAdmin') }).click();
        await page.getByLabel(t('account.phone')).waitFor();
        await check('admins');
        await page.goto('/super-admin/roles');
        await page.getByRole('heading', { level: 1, name: t('superAdmin.roles') }).waitFor();
        await check('roles');
        await page.goto('/admin/settings');
        await page.getByRole('form', { name: t('platformSettings.security') }).waitFor();
        await check('settings');
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
}
