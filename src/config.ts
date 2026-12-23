// Values marked TBD are placeholders for open decisions in docs/PRD.md, section 5.4.
// Set VITE_API_BASE_URL to use the backend (see API_DOCS.md). Without it the app is a browser-only
// demo with every dashboard.
const apiUrl: string = import.meta.env?.VITE_API_BASE_URL ?? '';

export const config = {
  apiUrl,
  live: Boolean(apiUrl),
  /** The Socket.IO server, when it is not on the same host as the API. */
  socketUrl: (import.meta.env?.VITE_SOCKET_URL as string | undefined) ?? '',
  productName: 'TranspoHub', // TBD, decision 13
  // Shows the sample-data notice and the review tools. With the backend, only the staff and admin
  // dashboards still have sample data, and they say so.
  preview: !apiUrl,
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
  // TBD, decision 17: the payment provider. Mobile money asks for the payer's phone number.
  paymentMethods: ['mtn', 'orange', 'card'] as const,
  support: { phone: null as string | null, email: null as string | null }, // TBD: add real, monitored contacts before launch
};
