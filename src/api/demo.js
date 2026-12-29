// INTEGRATION PLACEHOLDER: the browser-only demo. A build with VITE_API_BASE_URL leaves all of it out,
// which test/published-build.test.ts checks.
import * as account from './account.js';
import * as admin from './admin.js';
import * as agency from './agency.js';
import * as checkout from './checkout.js';
import * as company from './company.js';
import * as fleet from './fleet.js';
import * as mock from './mock.js';
import { withFailures } from './preview.js';

export const createDemo = () => withFailures({
  ...mock, ...account, ...checkout, ...agency, ...fleet, ...admin, ...company,
});
