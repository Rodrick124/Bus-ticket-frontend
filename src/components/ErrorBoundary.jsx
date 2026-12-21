import { Component } from 'react';
import { useI18n } from '../state/language.tsx';

function CrashMessage() {
  const { t } = useI18n();
  return (
    <div className="wrap py-10">
      <div role="alert" className="card max-w-2xl p-6 sm:p-10">
        <h1 className="text-2xl">{t('crash.title')}</h1>
        <p className="mt-3 mb-6 text-ink-soft">{t('crash.text')}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className="button" onClick={() => window.location.reload()}>
            {t('crash.reload')}
          </button>
          {/* Full page loads, in case the crash affected the rest of the app. */}
          <a className="button button-quiet" href="/passenger/bookings">{t('common.goToBookings')}</a>
        </div>
      </div>
    </div>
  );
}

/** Shows a way forward if a page crashes. Moving to another page (`resetKey`) clears the error. */
export class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(previous) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render() {
    return this.state.failed ? <CrashMessage /> : this.props.children;
  }
}
