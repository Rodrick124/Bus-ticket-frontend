import { useState } from 'react';
import { Field } from '../../components/ui.jsx';
import { useI18n } from '../../state/language.tsx';
import { Problem, useChange } from '../agency/shared.jsx';
import { FormButtons, formStyle, type Change } from '../live/shared.tsx';

/** Asks why before refusing or suspending something. The company sees the answer. */
export function ReasonForm({ label, submitLabel, onSubmit, onClose }: {
  label: string; submitLabel: string; onSubmit: (reason: string) => Promise<void>; onClose: () => void;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const saving = useChange(() => onSubmit(reason), () => {});
  const errors: Record<string, string | undefined> = saving.errors;
  return (
    <form
      noValidate
      className={formStyle}
      aria-label={label}
      onSubmit={(event) => {
        event.preventDefault();
        const isShort = reason.trim().length < 5;
        setProblem(isShort ? 'reason' : '');
        if (!isShort) saving.run();
      }}
    >
      <Field
        label={t('agency.reason')}
        hint={t('payReview.reasonHint')}
        maxLength={500}
        value={reason}
        error={problem || errors.reason}
        onChange={(event: Change) => setReason(event.target.value)}
      />
      <Problem error={saving.error} />
      <FormButtons busy={saving.busy} onClose={onClose}>{submitLabel}</FormButtons>
    </form>
  );
}
