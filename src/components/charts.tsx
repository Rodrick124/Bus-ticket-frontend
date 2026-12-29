// Dashboard charts. The two colors are checked as a pair against color blindness. Each chart has
// the same numbers in text, for screen readers and touch screens.
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useI18n } from '../state/language.tsx';

const fills = ['var(--color-brand)', 'var(--color-accent)'];
const swatches = ['bg-brand', 'bg-accent'];

type Row = { start: string } & Record<string, number | string>;

/**
 * Stacked columns over time. `series` are [key, label]. The drawing is hidden from screen readers:
 * the table under it has the same numbers.
 */
export function Columns<T extends Row>({
  title, rows, series, labelOf, format, periodHeading,
}: {
  title: string;
  rows: T[];
  series: [keyof T & string, string][];
  labelOf: (row: T) => string;
  format: (value: number) => string;
  periodHeading: string;
}) {
  const { t } = useI18n();
  const data = rows.map((row) => ({ ...row, label: labelOf(row) }));
  return (
    <div className="p-5">
      <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {series.map(([key, label], index) => (
          <li key={key} className="flex items-center gap-2">
            <span className={`size-3 rounded-sm ${swatches[index]}`} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          {/* The chart is only a picture: keyboard and screen reader users get the table below. */}
          <BarChart
            data={data}
            margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
            accessibilityLayer={false}
          >
            <CartesianGrid vertical={false} stroke="var(--color-line)" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={{ stroke: 'var(--color-control)' }}
              tick={{ fontSize: 12, fill: 'var(--color-ink-soft)' }}
              interval="preserveStartEnd"
              minTickGap={24}
            />
            <YAxis
              width={72}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12, fill: 'var(--color-ink-soft)' }}
              tickFormatter={(value: number) => format(value)}
              allowDecimals={false}
            />
            <Tooltip
              cursor={{ fill: 'var(--color-canvas)' }}
              formatter={(value, name) => [format(Number(value)), name]}
              contentStyle={{ borderRadius: 12, borderColor: 'var(--color-line)' }}
            />
            {series.map(([key, label], index) => (
              <Bar
                key={key}
                dataKey={key as string}
                name={label}
                stackId="total"
                fill={fills[index]}
                maxBarSize={24}
                radius={index === series.length - 1 ? [4, 4, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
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
                    <td key={key} className="py-2 pl-3 text-right whitespace-nowrap">
                      {format(Number(row[key]))}
                    </td>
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

/**
 * A ranking. `items` are [label, value, text shown for the value]. Kept as a list rather than an
 * SVG chart, because each bar's label and value are text that screen readers read in order.
 * `max` is the value of a full bar, or else the largest one is.
 */
export function Bars({ items, empty, max: full }: {
  items: [string, number, string][]; empty: string; max?: number;
}) {
  if (!items.length) return <p className="p-5 text-ink-soft">{empty}</p>;
  const max = full ?? (Math.max(...items.map(([, value]) => value)) || 1);
  return (
    <ol className="grid gap-3 p-5">
      {items.map(([label, value, text]) => (
        <li key={label}>
          <p className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{label}</span>
            <span className="font-semibold tabular-nums">{text}</span>
          </p>
          <div className="mt-1 h-2" aria-hidden="true">
            <div className={`h-full rounded-r ${swatches[0]}`} style={{ width: `${(value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}
