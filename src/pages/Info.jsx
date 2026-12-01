import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { config } from '../config.js';
import { plural } from '../domain/booking.js';
import { useTitle } from '../hooks.js';

const questions = [
  [
    'When is my seat held?',
    'Your seat is held once you reserve it and get a booking reference. Choosing a seat on the plan does not hold it.',
  ],
  [
    'How do I pay?',
    'Pay at the agency counter and give them your booking reference. You can’t pay online.',
  ],
  [
    'How long do I have to pay?',
    `You have up to ${plural(config.paymentWindowHours, 'hour')}, and must pay at least ${plural(config.paymentCutoffHours, 'hour')} before departure. Your reservation shows the exact deadline. If you don’t pay in time, your seat is released.`,
  ],
  [
    'When does booking close?',
    `Booking closes ${plural(config.bookingCutoffHours, 'hour')} before departure.`,
  ],
  [
    'Can I cancel?',
    'You can cancel an unpaid booking from its page before departure. To cancel a paid booking, contact support. The agency handles any refund.',
  ],
  [
    'Can I change my trip or seat?',
    'You can’t change an existing booking. If it is unpaid, you can cancel it and make a new one if a seat is available.',
  ],
  [
    'What do I need to board?',
    'Give the agency your booking reference. They check it and your payment against their passenger list. The QR code contains only your reference, so it does not prove payment or let you board.',
  ],
];

function SupportDetails() {
  const { phone, email } = config.support;
  if (!phone && !email) {
    return <p className="mt-2">Support is not open yet. Contact details will be added before launch.</p>;
  }
  return (
    <ul className="mt-2">
      {phone && <li>Phone: <a className="link" href={`tel:${phone}`}>{phone}</a></li>}
      {email && <li>Email: <a className="link" href={`mailto:${email}`}>{email}</a></li>}
    </ul>
  );
}

export function Help() {
  useTitle('Help');
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#contact') document.getElementById('contact')?.scrollIntoView();
  }, [hash]);

  return (
    <div className="wrap py-10">
      <h1 className="text-2xl">Help with booking and paying</h1>
      {config.preview && (
        <p className="mt-4 max-w-[65ch] rounded-xl bg-accent-pale p-4">
          This is a preview. The times and rules below are examples and may change before launch.
        </p>
      )}
      <dl className="mt-8 grid max-w-[65ch] gap-7">
        {questions.map(([question, answer]) => (
          <div key={question}>
            <dt className="text-lg font-semibold">{question}</dt>
            <dd className="mt-1 text-ink-soft">{answer}</dd>
          </div>
        ))}
      </dl>
      <section id="contact" className="mt-12">
        <h2 className="text-xl">Contact support</h2>
        <SupportDetails />
      </section>
    </div>
  );
}

export function Legal({ title }) {
  useTitle(title);
  return (
    <div className="wrap py-10">
      <h1 className="text-2xl">{title}</h1>
      <p className="mt-4 max-w-[60ch]">
        This page has not been published yet. Approved wording will be added before launch.
      </p>
      {config.preview && (
        <p className="mt-4 max-w-[60ch]">
          In this preview, the account and booking details you enter stay in this browser. Passwords
          are not saved. To remove your details, clear this site’s browser data.
        </p>
      )}
    </div>
  );
}

export function NotFound() {
  useTitle('Page not found');
  return (
    <div className="wrap py-14">
      <h1 className="text-2xl">This page does not exist</h1>
      <p className="mt-3 mb-6">Check the address, or search for a trip.</p>
      <Link className="button" to="/">Search for a trip</Link>
    </div>
  );
}
