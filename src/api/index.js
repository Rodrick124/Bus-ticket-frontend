// Pages import only from here, so the mock can be replaced without changing them.
import * as admin from './admin.js';
import * as agency from './agency.js';
import * as fleet from './fleet.js';
import * as mock from './mock.js';
import { withFailures } from './preview.js';

export const api = withFailures({ ...mock, ...agency, ...fleet, ...admin });
