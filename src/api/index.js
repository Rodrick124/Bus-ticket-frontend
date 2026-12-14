// Pages import only from here. With VITE_API_URL set, they use the real backend; without it, the
// browser-only demo, which also has the agency and admin dashboards.
import { config } from '../config.js';
import * as admin from './admin.js';
import * as agency from './agency.js';
import * as fleet from './fleet.js';
import * as http from './http.js';
import * as mock from './mock.js';
import { withFailures } from './preview.js';

export const api = config.live ? http : withFailures({ ...mock, ...agency, ...fleet, ...admin });
