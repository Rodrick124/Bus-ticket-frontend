// Starts everything the site needs, the way the pilot runs it: the published build and the backend
// under one address, the backend in production mode, cash only, with the headers of
// deploy/nginx.conf. The database is new and empty, is only reachable from this computer, and is
// deleted at the end. The backend's own .env file and database are never used.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';
import { startMail } from './mail.js';

const SITE = resolve(import.meta.dirname, '..');
const BACKEND = resolve(process.env.BACKEND_DIR ?? join(SITE, '../Bus-ticket-backend'));

export const admin = { email: 'boss@pilot.test', password: 'Pilot-boss-2026' };
/** Everyone else's password. */
export const password = 'Pilot-test-2026';

/** An installed MongoDB. Without one, the backend's test library downloads its own. */
function findMongo() {
  if (process.env.MONGOD_BINARY) return process.env.MONGOD_BINARY;
  const name = process.platform === 'win32' ? 'mongod.exe' : 'mongod';
  const versions = join(process.env.ProgramFiles ?? '', 'MongoDB', 'Server');
  const folders = [
    ...(process.env.PATH ?? '').split(delimiter),
    ...(process.env.ProgramFiles && existsSync(versions)
      ? readdirSync(versions).sort((a, b) => parseFloat(b) - parseFloat(a)).map((version) => join(versions, version, 'bin')) : []),
  ];
  return folders.filter(Boolean).map((folder) => join(folder, name)).find((file) => existsSync(file));
}

const freePort = () => new Promise((resolvePort) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolvePort(port));
  });
});

/** The headers from the example nginx settings. The site and the backend share an address here. */
function headers() {
  const file = readFileSync(join(SITE, 'deploy/nginx.conf'), 'utf8');
  const found = Object.fromEntries([...file.matchAll(/^ {2}add_header (\S+) "(.*)" always;$/gm)]
    .map(([, name, value]) => [name, value.replace(/ (https|wss):\/\/api\.example\.com/g, '')]));
  delete found['Strict-Transport-Security']; // The tests run without https.
  return found;
}

export async function start() {
  if (!existsSync(join(BACKEND, 'src/server.ts'))) {
    throw new Error(`The backend is not in ${BACKEND}. Set BACKEND_DIR to its folder.`);
  }
  const cleanups = [];
  const stop = async () => {
    for (const cleanup of cleanups.reverse()) await cleanup().catch((error) => console.error(error));
  };
  try {
    const folder = await mkdtemp(join(tmpdir(), 'transpohub-e2e-'));
    cleanups.push(() => rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
    const mail = await startMail();
    cleanups.push(() => mail.stop());

    const library = createRequire(join(BACKEND, 'package.json'));
    const { MongoMemoryReplSet } = library('mongodb-memory-server');
    const systemBinary = findMongo();
    const [port, apiPort] = await Promise.all([freePort(), freePort()]);
    const site = `http://localhost:${port}`;

    process.env.VITE_API_BASE_URL = `${site}/api/v1`;
    // Nothing from a developer's own settings.
    for (const name of ['VITE_SOCKET_URL', 'VITE_PAYMENT_METHODS', 'VITE_SITE_URL', 'VITE_SUPPORT_PHONE', 'VITE_SUPPORT_EMAIL', 'VITE_LEGAL_APPROVED']) {
      process.env[name] = '';
    }
    const outDir = join(folder, 'site');
    const [database] = await Promise.all([
      MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: 'wiredTiger', ip: '127.0.0.1' },
        binary: systemBinary ? { systemBinary, checkMD5: false } : {},
      }).then((replSet) => {
        cleanups.push(() => replSet.stop());
        return replSet;
      }),
      build({ root: SITE, logLevel: 'error', build: { outDir, emptyOutDir: true } }),
    ]);

    // Only what is listed here, so nothing of the computer's own settings reaches the backend.
    const { PATH, Path, SystemRoot, TEMP, TMP, HOME, USERPROFILE } = process.env;
    const secret = () => randomBytes(48).toString('base64url');
    const env = Object.fromEntries(Object.entries({
      PATH, Path, SystemRoot, TEMP, TMP, HOME, USERPROFILE,
      NODE_ENV: 'production',
      PORT: String(apiPort),
      MONGODB_URI: database.getUri('transpohub-e2e'),
      FRONTEND_URL: site,
      CORS_ORIGINS: site,
      PUBLIC_API_URL: site,
      TRUST_PROXY: '1',
      LOG_LEVEL: 'error',
      JWT_ACCESS_SECRET: secret(),
      JWT_REFRESH_SECRET: secret(),
      TICKET_QR_SECRET: secret(),
      MERCHANT_CREDENTIALS_KEY: secret(),
      BCRYPT_SALT_ROUNDS: '4',
      RATE_LIMIT_MAX: '100000',
      AUTH_RATE_LIMIT_MAX: '100000',
      SOCKET_CONNECT_RATE_LIMIT: '100000',
      PAYMENT_PROVIDER_MODE: 'live',
      PAYMENT_METHODS_ENABLED: 'mtn_momo,orange_money',
      SMS_PROVIDER: 'disabled',
      EMAIL_ENABLED: 'true',
      EMAIL_HOST: '127.0.0.1',
      EMAIL_PORT: String(mail.port),
      UPLOADS_DIR: join(folder, 'uploads'),
      JOB_DELIVER_NOTIFICATIONS_EVERY: '1s',
      SUPER_ADMIN_NAME: 'Pilot Boss',
      SUPER_ADMIN_EMAIL: admin.email,
      SUPER_ADMIN_PHONE: '+237677000001',
      SUPER_ADMIN_PASSWORD: admin.password,
    }).filter(([, value]) => value !== undefined));
    // The backend reads .env from the folder it starts in, and this one has none.
    const tsx = pathToFileURL(library.resolve('tsx')).href;
    const run = (file) => spawn(process.execPath, ['--import', tsx, join(BACKEND, file)], {
      cwd: folder, env, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const log = [];
    const keep = (child) => {
      for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => log.push(String(text)));
      return child;
    };
    for (const file of ['src/scripts/buildIndexes.ts', 'scripts/seed-super-admin.ts']) {
      const code = await new Promise((done) => { keep(run(file)).on('exit', done); });
      if (code !== 0) throw new Error(`${file} failed:\n${log.join('')}`);
    }
    const server = keep(run('src/server.ts'));
    const ended = new Promise((done) => { server.on('exit', done); });
    cleanups.push(async () => {
      server.kill();
      await ended;
    });
    for (let tries = 0; ; tries += 1) {
      const ready = await fetch(`http://127.0.0.1:${apiPort}/api/v1/health/ready`).catch(() => null);
      if (ready?.ok) break;
      if (tries > 100 || server.exitCode !== null) throw new Error(`The backend did not start:\n${log.join('')}`);
      await new Promise((done) => { setTimeout(done, 200); });
    }

    const target = `http://127.0.0.1:${apiPort}`;
    const web = await preview({
      root: SITE,
      logLevel: 'silent', // It reports every live connection that a closed page leaves.
      build: { outDir },
      preview: {
        port,
        strictPort: true,
        headers: headers(),
        proxy: {
          '/api': { target, xfwd: true },
          '/socket.io': { target, ws: true, xfwd: true },
        },
      },
    });
    cleanups.push(() => web.close());
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge' });
    cleanups.push(() => browser.close());
    return { site, browser, mail, log, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}
