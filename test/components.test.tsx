// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { EmptyState } from '../src/components/common/EmptyState.tsx';
import { CardsSkeleton } from '../src/components/common/Skeleton.tsx';
import { StatCards } from '../src/components/common/StatCards.tsx';
import { ConfirmDialog } from '../src/components/modals/ConfirmDialog.tsx';
import { pageNumbers } from '../src/components/ui.jsx';

// jsdom has <dialog> but not its modal methods.
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.open = false;
  this.dispatchEvent(new Event('close'));
};

test('stat cards pair each label with its value', () => {
  render(<StatCards stats={[
    { key: 'a', label: 'Departures today', value: 4, icon: CalendarDays },
    { key: 'b', label: 'Cancelled', value: 0 },
  ]}
  />);
  const term = screen.getByText('Departures today');
  expect(term.tagName).toBe('DT');
  expect(term.nextElementSibling).toHaveTextContent('4');
  expect(screen.getByText('Cancelled').nextElementSibling).toHaveTextContent('0');
});

test('an empty state has a heading, text and an action, and hides its drawing', () => {
  const { container } = render(
    <EmptyState title="No trips" action={<button type="button">Next day</button>}>
      <p>Try another date.</p>
    </EmptyState>,
  );
  expect(screen.getByRole('heading', { level: 2, name: 'No trips' })).toBeInTheDocument();
  expect(screen.getByText('Try another date.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next day' })).toBeInTheDocument();
  expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
});

test('a loading skeleton is announced by its label only', () => {
  render(<CardsSkeleton label="Finding trips…" count={2} />);
  const status = screen.getByRole('status');
  expect(status).toHaveTextContent('Finding trips…');
  expect(within(status).getByRole('list', { hidden: true })).toHaveAttribute('aria-hidden', 'true');
});

function Harness({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Cancel booking</button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Cancel this booking?"
        confirmLabel="Yes, cancel"
        cancelLabel="Keep booking"
        onConfirm={onConfirm}
      >
        <p>Seat 4 will be released.</p>
      </ConfirmDialog>
    </>
  );
}

test('the confirm dialog opens, confirms and closes', async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn();
  render(<Harness onConfirm={onConfirm} />);

  const dialog = document.querySelector('dialog')!;
  expect(dialog.open).toBe(false);

  await user.click(screen.getByRole('button', { name: 'Cancel booking' }));
  expect(dialog.open).toBe(true);
  expect(screen.getByRole('dialog', { name: 'Cancel this booking?' })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Yes, cancel' }));
  expect(onConfirm).toHaveBeenCalledOnce();

  await user.click(screen.getByRole('button', { name: 'Keep booking' }));
  expect(dialog.open).toBe(false);
});

test('a long list shows only the page numbers near the current one', () => {
  expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
  expect(pageNumbers(1, 244)).toEqual([1, 2, 3, 4, 5, null, 244]);
  expect(pageNumbers(100, 244)).toEqual([1, null, 99, 100, 101, null, 244]);
  expect(pageNumbers(243, 244)).toEqual([1, null, 240, 241, 242, 243, 244]);
});
