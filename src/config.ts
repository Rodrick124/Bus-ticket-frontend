// Values marked TBD are placeholders for open decisions in docs/PRD.md, section 5.4.
// Set VITE_API_BASE_URL to use the backend (see API_DOCS.md). Without it the app is a browser-only
// demo with every dashboard.
const env: Record<string, string | boolean | undefined> = import.meta.env ?? {};
const setting = (name: string) => String(env[name] ?? '').trim();
const apiUrl = setting('VITE_API_BASE_URL');

/**
 * Whether the site uses a backend. The build knows the answer, so it leaves out the code behind the
 * other one: a published site has no demo pages, data or accounts. `config.live` is the same for
 * places that need no code left out.
 */
export const LIVE = !!import.meta.env?.VITE_API_BASE_URL;

const METHODS = ['mtn', 'orange', 'card'] as const;
/**
 * How passengers can pay online, such as "mtn,orange". With a backend, nothing is offered until this
 * is set, so a site never offers a payment that its backend refuses. The demo offers everything.
 */
const paymentMethods = METHODS.filter((method) => (!apiUrl && env.VITE_PAYMENT_METHODS === undefined)
  || setting('VITE_PAYMENT_METHODS').split(/[\s,]+/).includes(method));

export const config = {
  apiUrl,
  live: LIVE,
  /** The Socket.IO server, when it is not on the same host as the API. */
  socketUrl: (import.meta.env?.VITE_SOCKET_URL as string | undefined) ?? '',
  productName: 'TranspoHub', // TBD, decision 13
  // Shows the sample-data notice and the review tools.
  preview: !LIVE,
  timeZone: 'Africa/Douala',
  defaultLanguage: 'fr', // Used when the browser's language is neither English nor French
  minPassengers: 1, // Also the fewest seats in a booking, and where the search form starts
  maxPassengers: 9,
  // The backend's rule: 8 to 72 bytes, with a letter and a number.
  minPasswordLength: 8,
  maxPasswordLength: 72,
  // The fee, deadlines and hold time are for the demo. The backend has its own.
  serviceFeeRate: 0.05, // TBD, decision 5
  paymentWindowHours: 12, // TBD, decision 4
  paymentCutoffHours: 2, // TBD, decision 4: payment is due at least this long before departure
  bookingCutoffHours: 3, // TBD, decision 4: booking closes this long before departure
  // TBD, decision 17: how long chosen seats stay held while the passenger checks out.
  seatHoldMinutes: 10,
  // Mobile money asks for the payer's phone number.
  paymentMethods,
  /** False when passengers can only pay at the agency. */
  payOnline: paymentMethods.length > 0,
  /** Contacts that someone answers. */
  support: {
    phone: setting('VITE_SUPPORT_PHONE') || null,
    email: setting('VITE_SUPPORT_EMAIL') || null,
  },
  /**
   * The privacy notice and terms (src/i18n/legal.*.js) are drafts. Set VITE_LEGAL_APPROVED=true once
   * they are approved. Until then a published site says that they are not ready.
   */
  legalApproved: setting('VITE_LEGAL_APPROVED') === 'true',
  showLegalDraft: !apiUrl || Boolean(env.DEV),
};
