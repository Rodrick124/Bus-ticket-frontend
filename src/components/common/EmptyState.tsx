import type { ReactNode } from 'react';

/** A quiet drawing of a road and a bus stop, for pages with nothing to show. */
function RoadIllustration() {
  return (
    <svg
      viewBox="0 0 160 96"
      className="mb-5 h-20 w-auto text-brand"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M8 84h144" stroke="var(--color-line)" strokeWidth="4" strokeLinecap="round" />
      <path d="M24 84h16M64 84h16M104 84h16" stroke="var(--color-control)" strokeWidth="2" strokeLinecap="round" />
      <rect x="40" y="34" width="72" height="38" rx="8" fill="var(--color-brand-pale)" stroke="currentColor" strokeWidth="2.5" />
      <path d="M48 44h20v12H48zM76 44h28v12H76z" fill="white" stroke="currentColor" strokeWidth="2" />
      <circle cx="56" cy="74" r="6" fill="white" stroke="var(--color-ink)" strokeWidth="2.5" />
      <circle cx="96" cy="74" r="6" fill="white" stroke="var(--color-ink)" strokeWidth="2.5" />
      <path d="M132 84V30" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="124" y="16" width="16" height="16" rx="4" fill="var(--color-sunrise)" />
    </svg>
  );
}

/** Shown instead of a list with nothing in it. `action` is usually a button or link. */
export function EmptyState({
  title, children, action, headingLevel: Heading = 'h2',
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  headingLevel?: 'h2' | 'h3';
}) {
  return (
    <div className="card p-6 sm:p-10">
      <RoadIllustration />
      <Heading className="text-xl">{title}</Heading>
      {children && <div className="mt-2 max-w-[60ch] text-ink-soft">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
