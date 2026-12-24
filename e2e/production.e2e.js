// The built site as a server should send it: with the headers of deploy/nginx.conf, on tablets, and
// after a new release.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createI18n } from '../src/i18n/translate.js';
import {
  chooseSeat, makeBooking, openPage, readDb, signIn, start,
} from './helpers.js';

const { t } = createI18n('en');
const headers = Object.fromEntries(
  [...readFileSync(new URL('../deploy/nginx.conf', import.meta.url), 'utf8')
    .matchAll(/^ {2}add_header (\S+) "(.*)" always;$/gm)].map(([, name, value]) => [name, value]),
);
// The tests run without https.
delete headers['Strict-Transport-Security'];

let site;
before(async () => { site = await start({ headers }); });
after(async () => { await site?.stop(); });

function pageTest(name, run, options) {
  test(name, async () => {
    const { context, page, errors } = await openPage(site.browser, options);
    try {
      // A blocked file or style is reported here, and shows as a console error.
      page.on('console', (message) => {
        if (/Content Security Policy|Refused to/.test(message.text())) errors.push(message.text());
      });
      await run(page);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  });
}

pageTest('the security headers allow booking, the ticket file and every kind of page', async (page) => {
  const response = await page.goto('/');
  assert.match(response.headers()['content-security-policy'], /default-src 'self'/);
  const reference = await makeBooking(page, 'headers@example.com');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: t('booking.downloadPdf') }).click(),
  ]);
  assert.equal(download.suggestedFilename(), `${reference}.pdf`);
  await page.goto('/passenger/profile');
  await page.getByRole('heading', { name: t('account.profile'), exact: true }).first().waitFor();
});

pageTest('the security headers allow the charts and the ticket check', async (page) => {
  await page.goto('/sign-in?next=/operator/analytics');
  await signIn(page, 'agency@example.com');
  await page.locator('.recharts-surface').first().waitFor();
  await page.goto('/operator/check');
  await page.getByRole('heading', { level: 1, name: t('ticketCheck.title') }).waitFor();
});

pageTest('a visitor downloads only what searching needs', async (page) => {
  const sizes = new Map();
  page.on('response', async (response) => {
    if (/\/assets\/.*\.js$/.test(response.url())) {
      sizes.set(new URL(response.url()).pathname, (await response.body().catch(() => '')).length);
    }
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  const total = Math.round([...sizes.values()].reduce((sum, size) => sum + size, 0) / 1000);
  console.log(`JavaScript on the home page: ${total} kB before compression`);
  // Raise this only on purpose. It was 883 kB before the dashboards were split off.
  assert.ok(total < 800, `${total} kB`);
  assert.equal([...sizes.keys()].filter((name) => /\/(en|fr)-/.test(name)).length, 1);
  for (const later of ['jspdf', 'jsQR', 'Analytics', 'Fleet', 'BookingActions', 'zod']) {
    assert.ok(![...sizes.keys()].some((name) => name.includes(`/${later}`)), later);
  }
});

pageTest('a tab from before a release reloads once and opens the page', async (page) => {
  await page.goto('/sign-in?next=/passenger/help');
  await signIn(page, 'traveler@example.com');
  const menu = page.getByRole('navigation', { name: t('passenger.nav') });
  await menu.waitFor();
  let missing = 0;
  await page.route(/\/assets\/Notifications-.*\.js$/, (route) => {
    missing += 1;
    return missing === 1 ? route.fulfill({ status: 404, body: '' }) : route.continue();
  });
  await menu.getByRole('link', { name: t('passenger.notifications') }).click();
  await page.getByRole('heading', { level: 1, name: t('passenger.notifications') }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/passenger/notifications');
  assert.equal(await page.getByText(t('crash.title')).count(), 0);
  assert.ok(missing >= 2);
});

const areas = {
  'traveler@example.com': ['/', '/operators', '/passenger/dashboard', '/passenger/bookings', '/passenger/settings'],
  'agency@example.com': [
    '/operator/dashboard', '/operator/reservations', '/operator/trips', '/operator/schedules',
    '/operator/fleet', '/operator/stations', '/operator/agents', '/operator/company', '/operator/analytics',
  ],
  'agent@example.com': ['/agent/dashboard', '/agent/check', '/agent/sales', '/agent/new-booking'],
  'superadmin@example.com': [
    '/super-admin/dashboard', '/super-admin/roles', '/admin/operators', '/admin/users',
    '/admin/bookings', '/admin/audit', '/admin/settings', '/admin/analytics',
  ],
};
for (const [email, paths] of Object.entries(areas)) {
  // French has the longer words.
  pageTest(`fr: the pages of ${email} fit on tablets`, async (page) => {
    const fr = createI18n('fr');
    await page.goto(`/sign-in?next=${encodeURIComponent(paths[0])}`);
    await page.getByLabel(fr.t('auth.email')).fill(email);
    await page.getByLabel(fr.t('auth.password')).fill('a long test password 2026');
    await page.getByRole('main').getByRole('button', { name: fr.t('common.signIn') }).click();
    await page.waitForURL(`**${paths[0]}`);
    const problems = [];
    for (const path of paths) {
      await page.goto(path);
      await page.getByRole('main').getByRole('heading', { level: 1 }).waitFor();
      // Several parts of a page can be loading.
      await page.waitForFunction((text) => !document.body.textContent.includes(text), fr.t('common.loading'));
      // Portrait, landscape, and just below the width where the sidebar appears.
      for (const width of [768, 1023, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        const extra = await page.evaluate(() =>
          document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (extra > 0) problems.push(`${path} at ${width}: ${extra} px too wide`);
      }
    }
    assert.deepEqual(problems, []);
  }, { locale: 'fr-FR' });
}

pageTest('fr: seats, checkout and the booking fit on tablets', async (page) => {
  const fr = createI18n('fr');
  const problems = [];
  async function check(name) {
    for (const width of [768, 1023, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      const extra = await page.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (extra > 0) problems.push(`${name} at ${width}: ${extra} px too wide`);
    }
  }
  await chooseSeat(page, fr.t);
  await check('checkout');
  const { holds: [hold] } = await readDb(page);
  await page.goto(`/trips/${hold.tripId}/seats?passengers=2`);
  await page.locator('button.seat').first().waitFor();
  await check('seats');
  assert.deepEqual(problems, []);
}, { locale: 'fr-FR' });
