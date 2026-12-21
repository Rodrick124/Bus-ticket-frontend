import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { User } from '../../types/domain.ts';

/** The person's picture, or an icon if they have none. Their name is always beside it. */
export function UserPhoto({
  user, fallback: Icon, className = 'size-16',
}: { user: User; fallback: LucideIcon; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const { avatar } = user;
  return (
    <span
      className={`grid flex-none place-items-center overflow-hidden rounded-full bg-brand-pale text-brand-deep ${className}`}
    >
      {avatar && failed !== avatar
        ? (
          <img
            src={avatar}
            alt=""
            className="size-full object-cover"
            onError={() => setFailed(avatar)}
          />
        )
        : <Icon size={28} strokeWidth={1.5} aria-hidden="true" />}
    </span>
  );
}
