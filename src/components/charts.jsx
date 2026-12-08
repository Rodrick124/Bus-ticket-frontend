// Small charts in HTML and CSS. The colors are checked as a pair against color blindness.
import { useI18n } from '../state/language.jsx';

const fills = ['bg-brand', 'bg-accent'];

/**
 * Stacked columns over time. `series` are [key, label]. The drawing is hidden from screen readers:
 * the table under it has the same numbers, for them and for touch screens.
 */
export function Columns({
  title, rows, series, labelOf, format, periodHeading,
}) {
  const { t } = useI18n();
  const total = (row) => series.reduce((sum, [key]) => sum + row[key], 0);
  const max = Math.max(...rows.map(total), 1);
  const describe = (row) => [labelOf(row), ...series.map(([key, label]) => `${label}: ${format(row[key])}`)].join('\n');
  return (
    <div className="p-5">
      <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {series.map(([key, label], index) => (
          <li key={key} className="flex items-center gap-2">
            <span className={`size-3 rounded-sm ${fills[index]}`} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
      <div aria-hidden="true">
        <p className="border-b border-line pb-1 text-xs text-ink-soft tabular-nums">{format(max)}</p>
        <div className="flex h-44 items-end gap-0.5 border-b border-control">
          {rows.map((row) => (
            <div
              key={row.start}
              className="flex h-full flex-1 flex-col-reverse items-center gap-0.5 hover:bg-canvas"
              title={describe(row)}
            >
              {series.map(([key], index) => row[key] > 0 && (
                <div
                  key={key}
                  className={`w-full max-w-6 last:rounded-t ${fills[index]}`}
                  style={{ height: `${(row[key] / max) * 100}%` }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between gap-2 text-xs text-ink-soft">
          <span>{labelOf(rows[0])}</span>
          <span>{labelOf(rows.at(-1))}</span>
        </div>
      </div>
      <details className="mt-3">
        <summary className="link min-h-11 cursor-pointer content-center">{t('analytics.table')}</summary>
        {/* Focusable, so keyboard users can scroll a wide table on a small screen. */}
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={title}>
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-line text-left">
                <th scope="col" className="py-2 pr-3">{periodHeading}</th>
                {series.map(([key, label]) => (
                  <th key={key} scope="col" className="py-2 pl-3 text-right">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.start} className="border-b border-line">
                  <th scope="row" className="py-2 pr-3 text-left font-normal">{labelOf(row)}</th>
                  {series.map(([key]) => (
                    <td key={key} className="py-2 pl-3 text-right whitespace-nowrap">{format(row[key])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/** A ranking. `items` are [label, value, text shown for the value]. */
export function Bars({ items, empty }) {
  if (!items.length) return <p className="p-5 text-ink-soft">{empty}</p>;
  const max = Math.max(...items.map(([, value]) => value));
  return (
    <ol className="grid gap-3 p-5">
      {items.map(([label, value, text]) => (
        <li key={label}>
          <p className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{label}</span>
            <span className="font-semibold tabular-nums">{text}</span>
          </p>
          <div className="mt-1 h-2" aria-hidden="true">
            <div className={`h-full rounded-r ${fills[0]}`} style={{ width: `${(value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}
