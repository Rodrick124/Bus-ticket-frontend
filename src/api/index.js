// Pages import only from here.
// - Without VITE_API_BASE_URL, everything is the browser-only demo (demo.js).
// - With it, everything uses the backend (live.ts and the live*.ts files), and the demo is not in the
//   build. A function that live.ts lacks is then missing, and never answered by the demo.
// The typed clients for the backend are in src/services/.
import { LIVE } from '../config.ts';
import { createDemo } from './demo.js';
import * as live from './live.ts';

/**
 * Typed where the backend version is; the demo's other functions return `any` for now.
 * @type {{ [name: string]: (...args: any[]) => Promise<any> } & typeof live}
 */
export const api = LIVE ? { ...live } : createDemo();
