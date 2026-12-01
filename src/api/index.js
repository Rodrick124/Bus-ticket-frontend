// Pages import only from here, so the mock can be replaced without changing them.
import * as mock from './mock.js';
import { withFailures } from './preview.js';

export const api = withFailures(mock);
