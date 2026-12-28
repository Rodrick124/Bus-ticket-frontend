import { api } from '../../api/index.js';
import { useLoad } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import { Select } from '../agency/shared.jsx';
import type { Change } from './shared.tsx';

/** For administrators. The page works without it, so a failed load only leaves out the names. */
export function CompanySelect({ value, onChange }: {
  value: string; onChange: (id: string) => void;
}) {
  const { t } = useI18n();
  const companies = useLoad('companies', api.listCompanies) as {
    data?: { id: string; name: string }[];
  };
  return (
    <Select
      label={t('trip.agency')}
      empty={t('admin.allAgencies')}
      options={(companies.data ?? []).map(({ id, name }) => [id, name])}
      value={companies.data ? value : ''}
      onChange={(event: Change) => onChange(event.target.value)}
    />
  );
}
