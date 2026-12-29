// Administrators use the operators' pages for buses, routes, stations, schedules, trips and agents.
// They choose the company first, and it stays in the address, so a page can be shared or opened
// again. Staff see no choice: the backend knows their company.
import {
  createContext, Fragment, useContext, type ReactNode,
} from 'react';
import { useSearchParams } from 'react-router';
import { useI18n } from '../../state/language.tsx';
import { useStaffBase } from '../agency/shared.jsx';
import { CompanySelect } from './CompanySelect.tsx';
import { useIsAdmin } from './shared.tsx';

const Company = createContext('');

/** The chosen company, for forms inside `ForCompany`. Empty for staff. */
export const useCompany = () => useContext(Company);

/** The address of another of these pages, in the same dashboard and for the same company. */
export function useCompanyPath(page: string) {
  const base = useStaffBase();
  const company = useCompany();
  return `${base}/${page}${company && `?company=${company}`}`;
}

export function ForCompany({ withoutOne, children }: {
  /** What the page shows without a company. Pages without this wait for a choice. */
  withoutOne?: string;
  children: (company: string) => ReactNode;
}) {
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  const [params, setParams] = useSearchParams();
  if (!isAdmin) return children('');
  const company = params.get('company') ?? '';
  return (
    <Company value={company}>
      <div className="mb-6 max-w-sm">
        <CompanySelect
          empty={withoutOne ?? t('agency.choose')}
          value={company}
          onChange={(id) => setParams((current) => {
            const next = new URLSearchParams(current);
            if (id) next.set('company', id);
            else next.delete('company');
            return next;
          }, { replace: true })}
        />
      </div>
      {company || withoutOne
        // Another company starts the page again, so no open form is saved to the wrong one.
        ? <Fragment key={company}>{children(company)}</Fragment>
        : <p className="card p-5 text-ink-soft">{t('adminTransport.chooseFirst')}</p>}
    </Company>
  );
}
