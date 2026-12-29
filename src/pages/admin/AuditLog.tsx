// Who changed what, newest first. Admins filter by action and by day.
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { AUDIT_ACTIONS } from '../../constants/auditActions.ts';
import { config } from '../../config.ts';
import {
  Field, LoadError, Loading, Pagination,
} from '../../components/ui.jsx';
import { useLoad } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { AuditEntry, Page } from '../../types/admin.ts';
import { PageHeading, Panel } from '../agency/shared.jsx';
import { actionLabel, targetLabel } from './common.tsx';

const CODES = Object.entries(AUDIT_ACTIONS)
  .flatMap(([area, names]) => names.map((name) => `${area}.${name}`));

export function AuditLog() {
  const { t, formatDateTime } = useI18n();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const filters = {
    action: params.get('action') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
  };
  const [form, setForm] = useState(filters);
  const list = useLoad(
    `audit-${page}-${filters.action}-${filters.from}-${filters.to}`,
    () => api.listAuditLog!({ page, ...filters }),
    { refresh: true },
  ) as { data: Page<AuditEntry> | undefined; loading: boolean; error: RequestError | null; reload: () => void };

  function show(values: Record<string, string>, keepPage = false) {
    const next = new URLSearchParams(params);
    for (const [name, value] of Object.entries(values)) {
      if (value) next.set(name, value);
      else next.delete(name);
    }
    if (!keepPage) next.delete('page');
    setParams(next);
  }
  const bind = (name: keyof typeof form) => ({
    value: form[name],
    onChange: (event: { target: { value: string } }) => setForm({ ...form, [name]: event.target.value }),
  });

  return (
    <>
      <PageHeading title={t('audit.title')} />
      <p className="mb-5 max-w-2xl text-ink-soft">{t('audit.intro')}</p>
      <form
        className="card mb-5 grid items-end gap-4 p-5 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_11rem_11rem_auto]"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          show({ ...form, action: form.action.trim() });
        }}
      >
        {config.live ? (
          <Field as="select" label={t('audit.action')} className="sm:col-span-2 xl:col-span-1" {...bind('action')}>
            <option value="">{t('audit.allActions')}</option>
            {/* One from the address that this page doesn't know. */}
            {form.action && !CODES.includes(form.action) && <option value={form.action}>{form.action}</option>}
            {CODES.map((code) => <option key={code} value={code}>{actionLabel(t, code)}</option>)}
          </Field>
        ) : (
          <Field label={t('audit.action')} hint={t('audit.actionHint')} className="sm:col-span-2 xl:col-span-1" {...bind('action')} />
        )}
        <Field type="date" label={t('audit.from')} {...bind('from')} />
        <Field type="date" label={t('audit.to')} min={form.from || undefined} {...bind('to')} />
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="button button-quiet">{t('operatorAdmin.find')}</button>
          {(filters.action || filters.from || filters.to) && (
            <button
              type="button"
              className="button button-quiet"
              onClick={() => {
                setForm({ action: '', from: '', to: '' });
                show({ action: '', from: '', to: '' });
              }}
            >
              {t('audit.clear')}
            </button>
          )}
        </div>
      </form>
      {list.loading && <Loading />}
      {list.error && <LoadError error={list.error} onRetry={list.reload} title={t('audit.loadFailed')} />}
      {list.data && (
        <>
          <Panel title={t('audit.count', { count: list.data.total })}>
            {list.data.items.length === 0
              ? <p className="p-5 text-ink-soft">{t('audit.none')}</p>
              : (
                <ul className="divide-y divide-line">
                  {list.data.items.map((entry) => (
                    <li key={entry.id} className="grid gap-x-6 gap-y-1 px-5 py-3 md:grid-cols-[9.5rem_minmax(0,1fr)_11rem]">
                      <p className="text-sm text-ink-soft tabular-nums">{formatDateTime(entry.at)}</p>
                      <div className="min-w-0">
                        <p className="font-medium break-words">
                          {actionLabel(t, entry.action)}
                          {entry.target && <span className="font-normal text-ink-soft">{` · ${targetLabel(t, entry.target)}`}</span>}
                        </p>
                        {entry.details && (
                          <p className="text-sm break-words text-ink-soft">{entry.details}</p>
                        )}
                      </div>
                      <div className="flex min-w-0 flex-wrap gap-x-2 text-sm md:block">
                        <p className="font-medium break-words">{entry.actorName || t('audit.system')}</p>
                        {entry.actorRole && (
                          <p className="text-ink-soft">{t(`role.${entry.actorRole}`)}</p>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
          </Panel>
          {list.data.pageCount > 1 && (
            <Pagination
              page={list.data.page}
              pageCount={list.data.pageCount}
              onChange={(next: number) => show({ page: String(next) }, true)}
            />
          )}
        </>
      )}
    </>
  );
}
