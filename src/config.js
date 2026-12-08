// Values marked TBD are placeholders for open decisions in docs/PRD.md, section 5.4.
export const config = {
  productName: 'TranspoHub', // TBD, decision 13
  preview: true, // Shows the sample-data notice and the review tools. Turn off with a real API.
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
