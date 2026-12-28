import { ChevronDown, Mail, Phone } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router';
import { ReportProblem } from '../components/ReportProblem.tsx';
import { config } from '../config.ts';
import { useTitle } from '../hooks.js';
import { useI18n } from '../state/language.tsx';

export const topics = [
  ['help.bookingTopic', [
    ['help.heldQuestion', 'help.heldAnswer'],
    ['help.closesQuestion', 'help.closesAnswer'],
    ['help.limitQuestion', 'help.limitAnswer'],
  ]],
  ['help.payingTopic', [
    ['help.payQuestion', 'help.payAnswer'],
    ['help.deadlineQuestion', 'help.deadlineAnswer'],
    ['help.stillDueQuestion', 'help.stillDueAnswer'],
  ]],
  ['help.travelTopic', [
    ['help.cancelQuestion', 'help.cancelAnswer'],
    ['help.changeQuestion', 'help.changeAnswer'],
    ['help.boardQuestion', 'help.boardAnswer'],
  ]],
];

/** The backend has its own times and rules, so these answers don't use the demo's. */
const liveAnswers = {
  'help.closesAnswer': 'help.closesLive',
  'help.deadlineAnswer': 'help.deadlineLive',
  'help.stillDueAnswer': 'help.stillDueLive',
  'help.cancelAnswer': 'help.cancelLive',
  'help.boardAnswer': 'help.boardLive',
};

/** Without online payment, these answers only mention the counter. */
const cashAnswers = {
  'help.payAnswer': 'help.payAnswerCash',
  ...(config.live && { 'help.stillDueAnswer': 'help.stillDueCash' }),
};

/** Gives the text of a help answer, with the booking and payment times it mentions. */
export function useAnswer() {
  const { t } = useI18n();
  const hours = (count) => t('count.hours', { count });
  return (key) => t((!config.payOnline && cashAnswers[key]) || (config.live && liveAnswers[key]) || key, {
    bookingCutoff: hours(config.bookingCutoffHours),
    paymentWindow: hours(config.paymentWindowHours),
    paymentCutoff: hours(config.paymentCutoffHours),
  });
}

/** A question that opens to show its answer. */
export function Question({ question, answer }) {
  const { t } = useI18n();
  const answerText = useAnswer();
  return (
    <details className="group">
      <summary className="flex list-none items-center justify-between gap-4 rounded-2xl px-5 py-4 font-semibold hover:text-brand-deep [&::-webkit-details-marker]:hidden">
        {t(question)}
        <ChevronDown
          size={18}
          className="flex-none text-brand-deep group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <p className="max-w-[65ch] px-5 pb-5 text-ink-soft">{answerText(answer)}</p>
    </details>
  );
}

export function SupportDetails() {
  const { t } = useI18n();
  const { phone, email } = config.support;
  if (!phone && !email) {
    return (
      <p className="mt-2 text-ink-soft">
        {t('help.contactPending')}
      </p>
    );
  }
  return (
    <ul className="mt-4 grid gap-3">
      {phone && (
        <li className="flex items-center gap-3">
          <Phone size={18} className="flex-none" aria-hidden="true" />
          <a className="link" href={`tel:${phone}`}>{phone}</a>
        </li>
      )}
      {email && (
        <li className="flex min-w-0 items-center gap-3">
          <Mail size={18} className="flex-none" aria-hidden="true" />
          <a className="link min-w-0 break-words" href={`mailto:${email}`}>{email}</a>
        </li>
      )}
    </ul>
  );
}

/** @param {{ inDashboard?: boolean }} props */
export function Help({ inDashboard = false }) {
  const { t } = useI18n();
  useTitle(t('common.help'));
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#contact') document.getElementById('contact')?.scrollIntoView();
  }, [hash]);

  return (
    <div className={inDashboard ? '' : 'wrap max-w-[64rem] py-10 lg:py-14'}>
      <h1 className="text-2xl">{t('help.title')}</h1>
      {config.preview && (
        <p className="mt-5 rounded-xl bg-accent-pale p-4">
          {t('help.preview')}
        </p>
      )}
      <div className="mt-8 grid items-start gap-6 md:grid-cols-[1fr_18rem]">
        <div className="grid gap-8">
          {topics.map(([topic, questions]) => (
            <section key={topic}>
              <h2 className="mb-3 text-xl">{t(topic)}</h2>
              <div className="card divide-y divide-line">
                {questions.map(([question, answer]) => (
                  <Question key={question} question={question} answer={answer} />
                ))}
              </div>
            </section>
          ))}
        </div>
        <section id="contact" className="card p-5 sm:p-6" aria-labelledby="contact-title">
          <h2 id="contact-title" className="text-xl">{t('help.contactTitle')}</h2>
          <SupportDetails />
          <ReportProblem className="link mt-4 inline-block" />
        </section>
      </div>
    </div>
  );
}

/**
 * A simple page with a title in a card.
 * @param {{ title: string, children?: import('react').ReactNode }} props
 */
export function MessagePage({ title, children }) {
  useTitle(title);
  return (
    <div className="wrap max-w-[48rem] py-10 lg:py-14">
      <div className="card p-6 sm:p-10">
        <h1 className="text-2xl">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export function NotFound() {
  const { t } = useI18n();
  return (
    <MessagePage title={t('notFound.title')}>
      <p className="mt-3 mb-6 text-ink-soft">{t('notFound.text')}</p>
      <Link className="button" to="/">{t('common.searchTrip')}</Link>
    </MessagePage>
  );
}
