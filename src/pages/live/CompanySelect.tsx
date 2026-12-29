import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { LoadError } from '../../components/ui.jsx';
import { useLoad } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import { Select } from '../agency/shared.jsx';
import type { Change } from './shared.tsx';

type Companies = { data?: { id: string; name: string }[] };

/** Names for company IDs. Empty until they load, and for unknown ones. */
export function useCompanyName(isAdmin: boolean) {
  const { data } = useLoad(isAdmin ? 'companies' : null, () => api.listCompanies()) as Companies;
  return (id = '') => data?.find((company) => company.id === id)?.name ?? '';
}

/** For administrators. */
export function CompanySelect({ value, onChange, empty }: {
  value: string;
  onChange: (id: string) => void;
  /** The choice for no company. */
  empty?: string;
}) {
  const { t } = useI18n();
  const companies: Companies & { error?: RequestError; reload: () => void } =
    useLoad('companies', () => api.listCompanies());
  // Pages that ask for a company can't go on without the names. The others only lose the filter.
  if (companies.error && empty) return <LoadError error={companies.error} onRetry={companies.reload} />;
  return (
    <Select
      label={t('trip.agency')}
      empty={empty ?? t('admin.allAgencies')}
      options={(companies.data ?? []).map(({ id, name }) => [id, name])}
      value={companies.data ? value : ''}
      onChange={(event: Change) => onChange(event.target.value)}
    />
  );
}
