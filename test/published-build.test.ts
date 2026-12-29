// Builds the site as it is published, with a backend, and looks at what is in the files. The demo has
// invented agencies and accounts that anyone can open, so none of it may be there.
import { build } from 'vite';
import { beforeAll, expect, test, vi } from 'vitest';
import { agencies } from '../src/api/catalog.js';
import { devAccounts, devPassword } from '../src/api/devAccounts.js';
import * as live from '../src/api/live.ts';

type Chunk = { type: string; fileName: string; code: string; modules: Record<string, { renderedLength: number }> };
let chunks: Chunk[] = [];
let code = '';

beforeAll(async () => {
  vi.stubEnv('VITE_API_BASE_URL', 'https://site.test/api/v1');
  const result = await build({
    mode: 'production', logLevel: 'error', build: { write: false, minify: false },
  }) as unknown as { output: Chunk[] };
  vi.unstubAllEnvs();
  chunks = result.output.filter((file) => file.type === 'chunk');
  code = chunks.map((chunk) => chunk.code).join('\n');
}, 90_000);

test('the demo is not in the published files', () => {
  expect(code).toContain('https://site.test/api/v1');
  const demoFiles = new RegExp([
    'src/api/(account|admin|agency|catalog|checkout|company|demo|devAccounts|fleet|mock|preview|store)\\.js$',
    'src/pages/agency/(?!Overview|shared)',
    'src/pages/admin/(Analytics|BookingActions|Bookings|Fees)\\.jsx$',
    'src/pages/admin/Settings\\.tsx$',
  ].join('|'));
  const found = chunks.flatMap((chunk) => Object.entries(chunk.modules))
    .filter(([file, { renderedLength }]) => renderedLength > 0 && demoFiles.test(file.replaceAll('\\', '/')))
    .map(([file]) => file);
  expect(found).toEqual([]);

  const names = [
    devPassword, 'transpohub.preview', ...devAccounts.flatMap(({ id, email, name }) => [id, email, name]),
    ...agencies.map(({ name }: { name: string }) => name),
  ];
  expect(names.filter((name) => code.includes(name))).toEqual([]);
});

// The demo used to answer for these without anyone noticing.
test('every function the published pages call exists for the backend', () => {
  const called = new Set([...code.matchAll(/\bapi(?:\$\d+)?\.([a-zA-Z]+)\(/g)].map(([, name]) => name!));
  // `getState` is Redux Toolkit's, whose argument has the same name.
  expect(called.size).toBeGreaterThan(50);
  expect([...called].filter((name) => !(name in live) && name !== 'getState').sort()).toEqual([]);
});
