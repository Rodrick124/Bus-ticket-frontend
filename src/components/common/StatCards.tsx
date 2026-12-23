import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export interface Stat {
  key: string;
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
}

/**
 * Dashboard figures: a label and a number on each card. When a card is narrow, such as with an
 * amount of money, the number moves under its label.
 */
export function StatCards({ stats }: { stats: Stat[] }) {
  return (
    <dl className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map(({
        key, label, value, icon: Icon,
      }) => (
        <div key={key} className="card flex flex-wrap items-center gap-x-3 gap-y-1 p-4">
          <dt className="flex min-w-36 flex-1 items-center gap-3 text-sm text-ink-soft">
            {Icon && (
              <span className="grid size-11 flex-none place-items-center rounded-xl bg-canvas text-ink">
                <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
              </span>
            )}
            {label}
          </dt>
          <dd className="ml-auto text-xl font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
