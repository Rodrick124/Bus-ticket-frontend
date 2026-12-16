// Values marked TBD are placeholders for open decisions in docs/PRD.md, section 5.4.
// Set VITE_API_URL to use the backend in API_DOCS.md. Without it the app is a browser-only demo.
const apiUrl = import.meta.env?.VITE_API_URL ?? '';

export const config = {
  apiUrl,
  live: Boolean(apiUrl),
  productName: 'TranspoHub', // TBD, decision 13
  preview: !apiUrl, // Shows the sample-data notice and the review tools.
  timeZone: 'Africa/Douala',
  defaultLanguage: 'fr', // Used when the browser's language is neither English nor French
  minPassengers: 1, // Also the fewest seats in a booking, and where the search form starts
  maxPassengers: 9,
  minPasswordLength: 12,
  maxPasswordLength: 128,
  serviceFeeRate: 0.05, // TBD, decision 5
  paymentWindowHours: 12, // TBD, decision 4
  paymentCutoffHours: 2, // TBD, decision 4: payment is due at least this long before departure
  bookingCutoffHours: 3, // TBD, decision 4: booking closes this long before departure
  support: { phone: null, email: null }, // TBD: add real, monitored contacts before launch
};
