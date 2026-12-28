// Pages import only from here.
// - Without VITE_API_BASE_URL, everything is the browser-only demo.
// - With it, accounts and booking a trip use the backend (live.ts and liveBooking.ts). The platform
//   settings are left out, because the backend has none. API_DOCS.md lists what is connected.
// The typed clients for the backend are in src/services/.
import { config } from '../config.ts';
import * as account from './account.js';
import * as admin from './admin.js';
import * as agency from './agency.js';
import * as checkout from './checkout.js';
import * as company from './company.js';
import * as fleet from './fleet.js';
import * as live from './live.ts';
import * as mock from './mock.js';
import { withFailures } from './preview.js';

const demo = withFailures({
  ...mock, ...account, ...checkout, ...agency, ...fleet, ...admin, ...company,
});

/**
 * Typed where the backend version is; the demo's other functions return `any` for now.
 * @type {{ [name: string]: (...args: any[]) => Promise<any> } & typeof live}
 */
export const api = config.live ? { ...demo, ...live } : demo;
