// Helpers for the forms that use React Hook Form.
import type {
  FieldValues, Path, UseFormSetError,
} from 'react-hook-form';
import type { ApiError, RequestError } from '../api/error.ts';

/**
 * Puts the server's field errors on the form's fields, and focuses the first one. Returns true
 * when every error found its field, so the page needs no other message.
 */
export function showFieldErrors<T extends FieldValues>(
  error: RequestError,
  names: Path<T>[],
  setError: UseFormSetError<T>,
) {
  if (error.code !== 'VALIDATION') return false;
  const fields = Object.entries((error as ApiError).fields);
  const known = fields.filter(([name]) => names.includes(name as Path<T>));
  known.forEach(([name, code], index) =>
    setError(name as Path<T>, { message: code }, { shouldFocus: index === 0 }));
  return known.length > 0 && known.length === fields.length;
}
