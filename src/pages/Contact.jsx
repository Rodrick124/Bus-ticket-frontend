import React, { useState } from 'react';
import Button from '../components/Button';

const Contact = () => {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    message: '',
  });

  const handleChange = (e) => {
    const { id, value } = e.target;
    setFormData((prevData) => ({
      ...prevData,
      [id]: value,
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    console.log('Form data submitted:', formData);
    alert('Thank you for your message! We will get back to you soon.');
    setFormData({ name: '', email: '', message: '' });
  };

  return (
    <div className="min-h-[85vh] bg-background py-12 px-4 text-slate-900 dark:bg-gray-950 dark:text-slate-100">
      <div className="mx-auto flex max-w-6xl flex-col gap-10">
        <header className="rounded-[2rem] bg-white p-10 shadow-[0_25px_50px_-25px_rgba(15,76,129,0.25)] dark:bg-gray-900 dark:border dark:border-gray-800">
          <p className="text-sm uppercase tracking-[0.35em] text-slate-500 dark:text-slate-400">Contact Support</p>
          <h1 className="mt-4 text-4xl font-extrabold">We’re here to help whenever you need it.</h1>
          <p className="mt-4 max-w-4xl text-base text-slate-600 dark:text-slate-300">
            Send us a message about your booking, payment questions, or travel plans. Our support team is ready to assist you quickly.
          </p>
        </header>

        <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
          <section className="rounded-[2rem] bg-white p-8 shadow-[0_25px_50px_-25px_rgba(15,76,129,0.25)] dark:bg-gray-900 dark:border dark:border-gray-800">
            <div className="space-y-6">
              <div>
                <p className="text-sm uppercase tracking-[0.35em] text-slate-500 dark:text-slate-400">Need assistance?</p>
                <h2 className="mt-3 text-2xl font-semibold text-slate-900 dark:text-white">Reach out to our support team</h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-6 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Email</p>
                  <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">support@transporthub.com</p>
                </div>
                <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-6 dark:border-gray-800 dark:bg-gray-950">
                  <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Phone</p>
                  <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">+237 670 000 000</p>
                </div>
              </div>

              <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-6 dark:border-gray-800 dark:bg-gray-950">
                <p className="text-sm uppercase tracking-[0.3em] text-slate-500 dark:text-slate-400">Office Hours</p>
                <p className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">Mon – Fri, 8:00 AM – 7:00 PM</p>
              </div>
            </div>
          </section>

          <section className="rounded-[2rem] bg-white p-8 shadow-[0_25px_50px_-25px_rgba(15,76,129,0.25)] dark:bg-gray-900 dark:border dark:border-gray-800">
            <div className="mb-8">
              <p className="text-sm uppercase tracking-[0.35em] text-slate-500 dark:text-slate-400">Send a message</p>
              <h2 className="mt-3 text-2xl font-semibold text-slate-900 dark:text-white">Share your inquiry</h2>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Complete the form and we’ll respond within one business day.</p>
            </div>
            <form className="space-y-6" onSubmit={handleSubmit}>
              <div>
                <label htmlFor="name" className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Name</label>
                <input
                  type="text"
                  id="name"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="Your name"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-gray-700 dark:bg-gray-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Email</label>
                <input
                  type="email"
                  id="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-gray-700 dark:bg-gray-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label htmlFor="message" className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">Message</label>
                <textarea
                  id="message"
                  rows={6}
                  value={formData.message}
                  onChange={handleChange}
                  placeholder="Tell us how we can help"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-gray-700 dark:bg-gray-800 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-slate-500 dark:text-slate-400">We aim to reply within 24 hours.</p>
                <Button type="submit">Send Message</Button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};

export default Contact;
