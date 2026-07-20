import React, { useEffect } from 'react';
import { useLocation, Link } from 'react-router-dom';
import QRCode from 'react-qr-code';
import { FiDownload, FiShield, FiArrowLeft, FiClock, FiMapPin } from 'react-icons/fi';
import Button from '../components/Button';

export default function Payment() {
  const { state } = useLocation();
  const booking = state?.booking || JSON.parse(localStorage.getItem('latestBooking') || 'null');

  useEffect(() => {
    if (state?.booking) {
      localStorage.setItem('latestBooking', JSON.stringify(state.booking));
    }
  }, [state]);

  if (!booking) {
    return (
      <div className="min-h-[70vh] px-4 py-12 flex items-center justify-center">
        <div className="card max-w-xl p-8 text-center">
          <h2 className="text-3xl font-bold mb-3">No booking found</h2>
          <p className="text-gray-600 dark:text-gray-300 mb-6">Please return to the booking flow to generate a payment ticket.</p>
          <Link to="/" className="inline-flex rounded-full border border-primary bg-primary/10 px-5 py-2 text-sm font-semibold text-primary transition hover:bg-primary/20">
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const ticketId = booking.id || booking.bookingId || `BT-${Math.floor(Math.random() * 900000 + 100000)}`;
  const passengerName = booking.passenger?.name || 'Guest Passenger';
  const busCompany = booking.bus?.company || booking.bus?.name || 'TransportHub Express';
  const fromLocation = booking.bus?.from || booking.from || 'Unknown Origin';
  const toLocation = booking.bus?.to || booking.to || 'Unknown Destination';
  const departureDate = booking.bus?.date || booking.date || 'TBD';
  const departureTime = booking.bus?.departure || booking.time || 'TBD';
  const seats = Array.isArray(booking.seats) ? booking.seats.join(', ') : booking.seats || 'TBD';
  const totalAmount = booking.total ?? booking.price ?? 0;
  const routeDetails = booking.bus?.duration || booking.bus?.distance ? `${booking.bus?.duration || ''}${booking.bus?.duration && booking.bus?.distance ? ' • ' : ''}${booking.bus?.distance || ''}`.trim() : '6h 30m';

  const qrValue = `Ticket ID: ${ticketId}\nName: ${passengerName}\nRoute: ${fromLocation} → ${toLocation}\nDate: ${departureDate}\nTime: ${departureTime}\nSeats: ${seats}\nTotal: ${totalAmount} XAF`;

  const downloadTicket = () => {
    const fileContents = `TransportHub Ticket\n\nTicket ID: ${ticketId}\nPassenger: ${passengerName}\nBus: ${busCompany}\nRoute: ${fromLocation} → ${toLocation}\nDate: ${departureDate}\nTime: ${departureTime}\nSeats: ${seats}\nTotal: ${totalAmount.toLocaleString()} XAF\n\nShow this ticket or QR code at boarding.`;
    const blob = new Blob([fileContents], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `transporthub-ticket-${ticketId}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePayment = () => {
    window.alert('Payment gateway integration coming soon.');
  };

  return (
    <div className="min-h-[90vh] bg-background text-slate-900 dark:bg-gray-950 dark:text-slate-100 px-4 py-10">
      <div className="mx-auto max-w-6xl space-y-8">
        <section className="rounded-[2rem] bg-white p-8 shadow-[0_25px_50px_-25px_rgba(15,76,129,0.25)] dark:bg-gray-900 dark:border dark:border-gray-800">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-3xl font-extrabold">Secure Your Payment</h1>
              <p className="mt-2 text-slate-600 dark:text-slate-400">Review your ticket details, scan the boarding QR code, or download the ticket for later.</p>
            </div>
            <Link
              to="/summary"
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-5 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-200 dark:border-gray-700 dark:bg-gray-800 dark:text-slate-100 dark:hover:bg-gray-700"
            >
              <FiArrowLeft className="h-4 w-4" /> Back to summary
            </Link>
          </div>
        </section>

        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          <section className="rounded-[2rem] bg-white p-8 shadow-[0_25px_50px_-25px_rgba(15,76,129,0.25)] dark:bg-gray-900 dark:border dark:border-gray-800">
            <div className="flex flex-col gap-8">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Ticket ID</p>
                  <p className="mt-3 text-2xl font-semibold text-slate-900 dark:text-white">{ticketId}</p>
                </div>
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Total</p>
                  <p className="mt-3 text-2xl font-semibold text-slate-900 dark:text-white">{totalAmount.toLocaleString()} XAF</p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-6 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Passenger</p>
                  <p className="mt-3 text-xl font-semibold text-slate-900 dark:text-white">{passengerName}</p>
                </div>
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-6 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Bus</p>
                  <p className="mt-3 text-xl font-semibold text-slate-900 dark:text-white">{busCompany}</p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">From</p>
                  <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{fromLocation}</p>
                </div>
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">To</p>
                  <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{toLocation}</p>
                </div>
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Route</p>
                  <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{routeDetails || 'Flexible'}</p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Departure</p>
                  <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{departureDate}</p>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1"><FiClock className="inline mr-1" /> {departureTime}</p>
                </div>
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-5 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Seat(s)</p>
                  <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">{seats}</p>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1"><FiMapPin className="inline mr-1" /> Boarding pass ready</p>
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-[2rem] bg-slate-950 p-8 shadow-[0_25px_50px_-25px_rgba(15,76,129,0.25)] text-white dark:bg-slate-900">
            <div className="flex h-full flex-col justify-between gap-6">
              <div>
                <div className="mb-6 rounded-[1.75rem] bg-gray-900/90 p-6 text-center shadow-inner">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-400">Boarding Pass</p>
                  <h2 className="mt-4 text-3xl font-extrabold">{fromLocation} → {toLocation}</h2>
                  <p className="mt-2 text-sm text-slate-400">{departureDate} • {departureTime}</p>
                </div>

                <div className="rounded-[1.5rem] bg-white p-6 text-slate-900 dark:bg-slate-100 dark:text-slate-900">
                  <div className="mb-4 flex items-center justify-between">
                    <span className="text-xs uppercase tracking-[0.35em] text-slate-500">Passenger</span>
                    <span className="text-xs uppercase tracking-[0.35em] text-slate-500">Seat</span>
                  </div>
                  <div className="flex items-center justify-between text-lg font-semibold">
                    <span>{passengerName}</span>
                    <span>{seats}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-[2rem] border border-slate-800 bg-slate-950 p-6 text-center shadow-xl dark:border-gray-700 dark:bg-gray-900">
                <div className="inline-flex rounded-3xl bg-slate-900 p-5">
                  <QRCode value={qrValue} size={180} bgColor="#ffffff" fgColor="#0F4C81" level="M" />
                </div>
                <p className="mt-5 text-sm uppercase tracking-[0.3em] text-slate-500">QR Code for boarding</p>
                <p className="mt-2 text-sm text-slate-400">Scan this QR code at the boarding terminal.</p>
              </div>
            </div>
          </section>
        </div>

        <section className="rounded-[2rem] bg-white p-8 shadow-[0_25px_50px_-25px_rgba(15,76,129,0.25)] dark:bg-gray-900 dark:border dark:border-gray-800">
          <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
            <div>
              <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Need a copy?</p>
              <p className="mt-3 text-xl font-semibold text-slate-900 dark:text-white">Download your ticket instantly.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button onClick={handlePayment}>Pay Securely</Button>
              <button
                onClick={downloadTicket}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 dark:border-gray-700 dark:bg-blue-700 dark:hover:bg-blue-800"
              >
                <FiDownload className="h-4 w-4" /> Download Ticket
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
