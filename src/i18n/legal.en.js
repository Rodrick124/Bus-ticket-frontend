// DRAFT for approval, with the same sections as legal.fr.js. It describes what the site and the
// backend do today. A person who knows Cameroon's rules must check it. Still to add: the legal name
// and address of the company behind the site, and how long bookings are kept.
// Only shown on a published site once VITE_LEGAL_APPROVED is true.
export default {
  privacy: [
    {
      title: 'What we keep',
      text: [
        'Your account: your name, email address and phone number, your profile photo if you add one, and your password in a form that nobody can read.',
        'Your bookings: the trip, the seats, the name of each passenger, the contact details you give, the price, and how and when it was paid. You can add the number of a passenger’s identity document, which is optional. The company can also note it, and a passenger’s phone number, and sees them on its passenger list.',
        'For security: the internet address and type of browser used for some actions, such as changes to an account.',
      ],
    },
    {
      title: 'Why we need it',
      text: [
        'We use it to book your seat, let the bus company check your ticket, tell you about your trip, handle refunds, answer your questions and prevent fraud.',
        'We do not sell your information, and there is no advertising on this site.',
      ],
    },
    {
      title: 'Who sees it',
      text: [
        'The bus company you travel with, and its ticket agents, see your booking, the passengers’ names and your contact details.',
        'Our administrators can see accounts and bookings to help you and to resolve problems.',
        'The services that run the site for us, such as hosting, email and text messages, handle this information for us. If you pay online, the payment provider receives what it needs for the payment.',
      ],
    },
    {
      title: 'What stays in your browser',
      text: [
        'The site keeps one cookie that keeps you signed in, and remembers your language and similar choices in your browser. It has no advertising or audience-tracking cookies.',
      ],
    },
    {
      title: 'Your choices',
      text: [
        'You can correct your details in your profile and choose which messages you receive.',
        'You can delete your account in its settings once you have no coming trip, payment in progress or refund to receive. We then remove your name, contact details and identity document numbers from your bookings. The booking itself, with its amounts and seats, stays in the company’s accounts, and records of important actions stay for security.',
        'To ask for a copy of your information, or for anything else about it, contact us.',
      ],
    },
    {
      title: 'Contact',
      text: ['Write to or call our support for any question about your information.'],
    },
  ],
  terms: [
    {
      title: 'What this site does',
      text: [
        'This site lets you compare trips and reserve seats with bus companies. The company named on your booking runs the trip, and your transport contract is with that company.',
      ],
    },
    {
      title: 'Your account',
      text: [
        'You need an account with a verified email address to book. Give correct details, keep your password to yourself, and tell us if someone else uses your account.',
      ],
    },
    {
      title: 'Booking and paying',
      text: [
        'A reservation holds your seats until the deadline shown on the booking. If it is not paid by then, the seats are released and the booking ends.',
        'Pay at the company’s counter, or online where the site offers it. A booking is confirmed only once the site shows it as paid. Check the trip, date, seats and names before you pay.',
        'Do not reserve seats that you don’t intend to use. We can limit or close an account that does so repeatedly.',
      ],
    },
    {
      title: 'Cancelling and refunds',
      text: [
        'You can cancel an unpaid booking at any time before departure. You can cancel a paid booking on its page until the time limit shown there. The page shows how much you get back before you confirm, and the rules that applied when you booked stay the same.',
        'If the company cancels the trip, you can ask for a refund of the full price. The company that received your payment pays the refund, in cash at its counter for a cash payment.',
      ],
    },
    {
      title: 'Travelling',
      text: [
        'Show your ticket before you board, with an identity document if the company asks for one. Arrive early enough for the ticket check and your luggage. The company’s own rules apply to luggage and to conduct on board.',
        'Times can change. We tell you about delays and cancellations that the company reports, so keep your contact details correct.',
      ],
    },
    {
      title: 'Responsibility',
      text: [
        'The company is responsible for the trip, its safety, its times and your luggage. We are responsible for running the site with care, but cannot promise that it always works without interruption.',
        'Nothing here takes away rights that the law gives you.',
      ],
    },
    {
      title: 'Questions and complaints',
      text: ['Contact our support with your booking reference. We work with the company to find an answer.'],
    },
  ],
};
