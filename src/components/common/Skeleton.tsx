/** A grey shape where content will appear. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <span className={`block animate-pulse rounded-lg bg-steel motion-reduce:animate-none ${className}`} />;
}

/**
 * Placeholder cards while a list loads. Screen readers hear `label` instead of the shapes.
 */
export function CardsSkeleton({ label, count = 3 }: { label: string; count?: number }) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <ul className="grid gap-3" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => (
          <li key={index} className="card grid gap-4 p-5 sm:grid-cols-[8rem_1fr_auto]">
            <Skeleton className="h-24 sm:h-full" />
            <span className="grid content-start gap-3">
              <Skeleton className="h-5 w-2/5" />
              <Skeleton className="h-7 w-3/5" />
              <Skeleton className="h-4 w-1/2" />
            </span>
            <span className="grid content-start gap-3 sm:w-32">
              <Skeleton className="h-7" />
              <Skeleton className="h-11" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
