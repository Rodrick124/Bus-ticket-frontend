// Every company: applications waiting for a decision first, then the operators that sell tickets.
import { FileText, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../api/index.js';
import {
  Field, LoadError, Loading, Pagination,
} from '../../components/ui.jsx';
import { config } from '../../config.ts';
import { useLoad } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { OperatorSummary, Page } from '../../types/admin.ts';
import { PageHeading, Panel } from '../agency/shared.jsx';
import { AddCompany } from './AddCompany.tsx';
import { AgencyForm, SetPasswordLink } from './Agencies.jsx';
import { OperatorStatusTag } from './common.tsx';

const STATUSES = ['pending', 'approved', 'rejected', 'suspended'] as const;

function Row({ operator }: { operator: OperatorSummary }) {
  const { t, formatDateTime } = useI18n();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <p className="font-semibold break-words">
          <Link className="link" to={`/admin/operators/${operator.id}`}>{operator.name}</Link>
        </p>
        <p className="text-sm break-words text-ink-soft">
          {[
            operator.city,
            operator.email,
            operator.submittedAt && t('operatorAdmin.submitted', { date: formatDateTime(operator.submittedAt) }),
          ].filter(Boolean).join(' · ')}
        </p>
        {operator.documents !== null && (
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft">
            <FileText size={16} aria-hidden="true" />
            {t('operatorAdmin.documentCount', { count: operator.documents })}
          </p>
        )}
      </div>
      <OperatorStatusTag status={operator.status} t={t} />
    </li>
  );
}

export function AdminOperators() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const search = params.get('q') ?? '';
  const page = Math.max(1, Math.trunc(Number(params.get('page'))) || 1);
  const [typed, setTyped] = useState(search);
  const [adding, setAdding] = useState(false);
  const [token, setToken] = useState('');
  const list = useLoad(
    `admin-operators-${page}-${status}-${search}`,
    () => api.listAdminOperators!({ page, status, search }),
    { refresh: true },
  ) as {
    data: Page<OperatorSummary> | undefined;
    loading: boolean;
    error: { code?: string; message?: string } | null;
    reload: () => void;
  };

  function change(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    // Any change but another page starts from the first page again.
    if (name !== 'page') next.delete('page');
    setParams(next, { replace: true });
  }

  return (
    <>
      <PageHeading title={t('operatorAdmin.title')}>
        <button type="button" className="button" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          <Plus size={18} aria-hidden="true" />
          {t(config.live ? 'addCompany.title' : 'admin.addAgency')}
        </button>
      </PageHeading>
      <p className="mb-5 max-w-2xl text-ink-soft">{t('operatorAdmin.intro')}</p>
      {token && <SetPasswordLink token={token} />}
      {adding && config.live && <AddCompany onClose={() => setAdding(false)} />}
      {adding && !config.live && (
        <div className="card mb-6 overflow-hidden">
          <AgencyForm
            onSaved={({ previewToken }: { previewToken: string }) => {
              setAdding(false);
              setToken(previewToken);
              list.reload();
            }}
            onClose={() => setAdding(false)}
          />
        </div>
      )}
      <form
        className="mb-5 grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem_auto] sm:items-end"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          change('q', typed.trim());
        }}
      >
        <Field
          type="search"
          label={t('operatorAdmin.search')}
          value={typed}
          onChange={(event: { target: { value: string } }) => setTyped(event.target.value)}
        />
        <Field
          as="select"
          label={t('operatorAdmin.show')}
          value={status}
          onChange={(event: { target: { value: string } }) => change('status', event.target.value)}
        >
          <option value="">{t('operatorAdmin.all')}</option>
          {STATUSES.map((item) => <option key={item} value={item}>{t(`operatorState.${item}`)}</option>)}
        </Field>
        <button type="submit" className="button button-quiet">{t('operatorAdmin.find')}</button>
      </form>
      {list.loading && <Loading />}
      {list.error && <LoadError error={list.error} onRetry={list.reload} />}
      {list.data && (
        <>
          <Panel title={t('operatorAdmin.count', { count: list.data.total })}>
            {list.data.items.length === 0
              ? <p className="p-5 text-ink-soft">{t('operatorAdmin.none')}</p>
              : (
                <ul className="divide-y divide-line">
                  {list.data.items.map((operator) => <Row key={operator.id} operator={operator} />)}
                </ul>
              )}
          </Panel>
          {list.data.pageCount > 1 && (
            <Pagination
              page={Math.min(page, list.data.pageCount)}
              pageCount={list.data.pageCount}
              onChange={(next: number) => change('page', next > 1 ? String(next) : '')}
            />
          )}
        </>
      )}
    </>
  );
}
