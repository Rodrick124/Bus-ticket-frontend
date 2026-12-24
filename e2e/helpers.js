import '../src/i18n/all.js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { createI18n } from '../src/i18n/translate.js';

// Set E2E_PORT to run several test files at the same time.
const PORT = Number(process.env.E2E_PORT ?? 4180);
const DB_KEY = 'transpohub.preview.v2';
const FAIL_KEY = 'transpohub.preview.fail';
const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

export const baseURL = `http://localhost:${PORT}`;
export const password = 'a long test password 2026';

// Most tests use English. Pass another language's `t` to use its labels instead.
const { t: english } = createI18n('en');

/**
 * Serve the built site and open an installed browser. Set BROWSER_CHANNEL=chrome to use Chrome.
 * `headers` are sent with every file.
 */
export async function start({ headers } = {}) {
  const server = await preview({
    logLevel: 'error', preview: { port: PORT, strictPort: true, headers },
  });
  try {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
    return {
      browser,
      async stop() {
        await browser.close();
        await server.close();
      },
    };
  } catch (error) {
    await server.close();
    throw error;
  }
}

/** Open a page with its own empty storage. `errors` collects any crashes on the page. */
export async function openPage(browser, options = {}) {
  const context = await browser.newContext({ baseURL, locale: 'en-GB', ...options });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return { context, page, errors };
}

export const readDb = (page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), DB_KEY);

/** Change the saved data, as if it happened on the server. */
export async function changeDb(page, change) {
  const db = await readDb(page);
  change(db);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    DB_KEY, JSON.stringify(db),
  ]);
}

/** Make API functions fail. Call it with no names to stop. */
export const failRequests = (page, ...names) =>
  page.evaluate(([key, value]) => localStorage.setItem(key, value), [FAIL_KEY, names.join(',')]);

/** Act as if the traveler has just come back to this tab. */
export const returnToTab = (page) =>
  page.evaluate(() => { window.dispatchEvent(new Event('focus')); });

export async function register(page, email, t = english) {
  await page.getByLabel(t('auth.email')).fill(email);
  await page.getByLabel(t('auth.password')).fill(password);
  await page.getByRole('button', { name: t('common.createAccount') }).click();
  await page.getByRole('link', { name: t('auth.openLink') }).click();
  await page.getByRole('button', { name: t('auth.verify') }).click();
}

export async function signIn(page, email) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('main').getByRole('button', { name: 'Sign in' }).click();
}

/** The links from the search results to each trip's seat plan. */
export const seatLinks = (page) => page.locator('main a[href*="/seats?"]');

/** Search from the home page and continue to checkout with one seat. */
export async function chooseSeat(page, t = english) {
  await page.goto('/');
  await page.getByRole('button', { name: t('search.submit') }).click();
  await seatLinks(page).first().click();
  const seat = page.locator('button.seat[data-status=free]').first();
  const id = await seat.getAttribute('data-seat');
  await seat.click();
  await page.getByRole('button', { name: t('seats.continue') }).click();
  await page.getByRole('heading', { name: t('checkout.heading') }).waitFor();
  return id;
}

export async function fillContact(page, t = english) {
  await page.getByLabel(t('checkout.name')).fill('Test Traveler');
  await page.getByLabel(t('checkout.phone')).fill('677 123 456');
}

export const reserve = (page, t = english) =>
  page.getByRole('button', { name: t('checkout.reserve', { count: 1 }), exact: true }).click();

/** Create an account and one unpaid booking, and return its reference. */
export async function makeBooking(page, email) {
  await chooseSeat(page);
  await page.getByRole('main').getByRole('link', { name: 'Create account' }).click();
  await register(page, email);
  await fillContact(page);
  await reserve(page);
  await page.getByText('Your seat is reserved.').waitFor();
  return new URL(page.url()).pathname.split('/').pop();
}

/** Return accessibility problems, and any content that is too wide for the screen. */
export async function findPageProblems(page) {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const { violations } = await window.axe.run();
    const problems = violations.map(({ id, nodes }) => `${id}: ${nodes[0].target}`);
    const { scrollWidth, clientWidth } = document.documentElement;
    if (scrollWidth > clientWidth) problems.push(`${scrollWidth - clientWidth} px too wide`);
    return problems;
  });
}

/** Everything on the page that travelers can read, including labels for screen readers. */
export const readText = (page) => page.evaluate(() => {
  const found = new Set([document.title]);
  const add = (text) => { if (text?.trim()) found.add(text.trim().replace(/\s+/g, ' ')); };
  for (const element of document.querySelectorAll('body *')) {
    for (const name of ['aria-label', 'alt', 'title']) add(element.getAttribute(name));
    const isText = element.children.length === 0 && !element.matches('script, style');
    // The language button is written in the other language on purpose.
    if (isText && !element.closest('button[lang]')) add(element.textContent);
    for (const node of element.childNodes) if (node.nodeType === Node.TEXT_NODE) add(node.data);
  }
  return [...found];
});
