import {
  useEffect, useId, useRef, type ReactNode,
} from 'react';

/**
 * Asks before an action that can't be undone. Uses the browser's modal dialog, which traps focus,
 * closes with Escape and returns focus to the button that opened it.
 */
export function ConfirmDialog({
  open, onClose, title, children, error, confirmLabel, busyLabel, cancelLabel, busy = false, onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  /** Shown above the buttons, for example when the action failed. */
  error?: ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  cancelLabel: string;
  busy?: boolean;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId} className="text-xl">{title}</h2>
      {children && <div className="my-4">{children}</div>}
      {error && <div className="mb-4">{error}</div>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="button" disabled={busy} onClick={onConfirm}>
          {busy && busyLabel ? busyLabel : confirmLabel}
        </button>
        <button type="button" className="button button-quiet" onClick={onClose}>
          {cancelLabel}
        </button>
      </div>
    </dialog>
  );
}
