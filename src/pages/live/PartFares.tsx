// Prices of their own for parts of a route, on a schedule or on one trip.
import { Plus } from 'lucide-react';
import { Field } from '../../components/ui.jsx';
import { bookableParts, pairKey } from '../../domain/partFares.ts';
import { useI18n } from '../../state/language.tsx';
import type { PartFareForm, RoutePoint, SeatClass } from '../../types/operations.ts';
import { emptyFares } from '../../validators/operations.ts';
import { FareInputs, smallButton, type Change } from './shared.tsx';

export function PartFares({
  points, classes, value, errorOf, onChange,
}: {
  points: RoutePoint[];
  classes: readonly SeatClass[];
  value: PartFareForm[];
  /** By the name of the field, such as `parts.0.fares.standard`. */
  errorOf: (name: string) => string | undefined;
  onChange: (next: PartFareForm[]) => void;
}) {
  const { t } = useI18n();
  const parts = bookableParts(points);
  // A direct route has no parts. Old prices still show, so they can be removed.
  if (!classes.length || (!parts.length && !value.length)) return null;
  const taken = new Set(value.map(pairKey));
  const free = parts.filter((part) => !taken.has(pairKey(part)));
  const change = (index: number, next: Partial<PartFareForm>) =>
    onChange(value.map((item, at) => (at === index ? { ...item, ...next } : item)));
  return (
    <fieldset className="grid gap-4">
      <legend className="mb-1.5 font-medium">{t('partFares.title')}</legend>
      <p className="text-sm text-ink-soft">{t('partFares.hint')}</p>
      {value.map((item, index) => {
        const isKnown = parts.some((part) => pairKey(part) === pairKey(item));
        const name = item.from ? t('trip.route', { from: item.from, to: item.to }) : '';
        const choices = [
          // The route changed since. The backend refuses this part, so it has to be seen.
          ...(item.from && !isKnown ? [item] : []),
          ...parts.filter((part) => pairKey(part) === pairKey(item) || !taken.has(pairKey(part))),
        ];
        return (
          // The rows have no ID. Their fields are controlled, so the position is enough.
          <div key={index} className="grid items-start gap-3 rounded-xl border border-line bg-white p-4 sm:grid-cols-2">
            <Field
              as="select"
              label={t('partFares.part')}
              value={item.from ? pairKey(item) : ''}
              error={errorOf(`parts.${index}.route`)}
              onChange={(event: Change) => {
                const part = parts.find((option) => pairKey(option) === event.target.value);
                change(index, part ?? { from: '', to: '' });
              }}
            >
              <option value="">{t('agency.choose')}</option>
              {choices.map((part) => (
                <option key={pairKey(part)} value={pairKey(part)}>
                  {t('trip.route', { from: part.from, to: part.to })}
                </option>
              ))}
            </Field>
            <FareInputs
              classes={classes}
              field={(id) => ({
                value: item.fares[id],
                error: errorOf(`parts.${index}.fares.${id}`),
                onChange: (event: Change) =>
                  change(index, { fares: { ...item.fares, [id]: event.target.value } }),
              })}
            />
            <button
              type="button"
              className={`${smallButton} button-soft justify-self-start sm:col-span-2`}
              aria-label={name ? t('partFares.removeLabel', { name }) : undefined}
              onClick={() => onChange(value.filter((_, at) => at !== index))}
            >
              {t('partFares.remove')}
            </button>
          </div>
        );
      })}
      {free.length > 0 && value.every((item) => item.from) && (
        <button
          type="button"
          className={`${smallButton} button-quiet justify-self-start`}
          onClick={() => onChange([...value, { from: '', to: '', fares: emptyFares }])}
        >
          <Plus size={18} aria-hidden="true" />
          {t('partFares.add')}
        </button>
      )}
    </fieldset>
  );
}
