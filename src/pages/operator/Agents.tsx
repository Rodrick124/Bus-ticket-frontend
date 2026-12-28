// The ticket agents who sell tickets and check passengers in at the company's stations.
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { Tag } from '../../components/common/Tag.tsx';
import { showFieldErrors } from '../../components/forms.ts';
import { Can } from '../../components/guards.tsx';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { PERMISSIONS } from '../../constants/permissions.ts';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { Agent, Station } from '../../types/operator.ts';
import { agentSchema, type AgentValues } from '../../validators/operator.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { ForCompany, useCompany } from '../live/ForCompany.tsx';
import { useIsAdmin } from '../live/shared.tsx';
import { PersonFields } from './Staff.tsx';

const emptyAgent: AgentValues = {
  name: '', email: '', phone: '', employeeId: '', stationId: '',
};

function StationSelect({
  stations, current, ...props
}: {
  stations: Station[];
  /** A station the agent already has stays on the list, even if it closed. */
  current?: string;
  [prop: string]: unknown;
}) {
  const { t } = useI18n();
  const choices = stations.filter((station) => station.status === 'active' || station.id === current);
  return (
    <Field as="select" label={t('agents.station')} {...props}>
      <option value="">{t('agents.noStation')}</option>
      {choices.map((station) => (
        <option key={station.id} value={station.id}>{`${station.name} (${station.city})`}</option>
      ))}
    </Field>
  );
}

function AddAgent({
  stations, onAdded, onClose,
}: { stations: Station[]; onAdded: (agent: Agent) => void; onClose: () => void }) {
  const { t } = useI18n();
  const company = useCompany();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, formState: { errors, isSubmitting },
  } = useForm<AgentValues>({ resolver: zodResolver(agentSchema), defaultValues: emptyAgent });
  const field = (name: keyof AgentValues) => ({ ...register(name), error: errors[name]?.message });

  async function submit(values: AgentValues) {
    setFailure(null);
    try {
      onAdded(await api.createAgent!(values, company));
      toast.success(t('staff.added', { email: values.email.trim() }));
      onClose();
    } catch (error) {
      const failed = error as RequestError;
      const names = Object.keys(emptyAgent) as (keyof AgentValues)[];
      if (!showFieldErrors<AgentValues>(failed, names, setError)) setFailure(failed);
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit(submit)}
      className="grid gap-4 border-b border-line bg-canvas p-5"
      aria-label={t('agents.add')}
    >
      <p className="text-sm text-ink-soft">{t('agents.addHint')}</p>
      {failure && <ErrorAlert error={failure} title={t('agency.changeFailed')} />}
      <PersonFields field={field} />
      <div className="grid gap-4 sm:grid-cols-2">
        <StationSelect stations={stations} {...field('stationId')} />
        <Field label={t('agents.employeeId')} hint={t('apply.optional')} autoComplete="off" {...field('employeeId')} />
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="button" disabled={isSubmitting}>{t('agents.add')}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
      </div>
    </form>
  );
}

/** Moves an agent to another station, or changes their employee number. */
function EditAgent({
  agent, stations, onSaved, onClose,
}: { agent: Agent; stations: Station[]; onSaved: (agent: Agent) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ stationId: agent.station?.id ?? '', employeeId: agent.employeeId });
  const [fields, setFields] = useState<Record<string, string>>({});
  const saving = useAction(async () => {
    setFields({});
    try {
      onSaved(await api.updateAgent!(agent.id, form));
      toast.success(t('agency.saved'));
      onClose();
    } catch (error) {
      const failed = error as RequestError & { fields?: Record<string, string> };
      if (failed.code !== 'VALIDATION') throw error;
      setFields(failed.fields ?? {});
    }
  });
  return (
    <form
      noValidate
      className="mt-3 grid gap-4 rounded-xl bg-canvas p-4 sm:grid-cols-2"
      aria-label={t('agency.editLabel', { name: agent.name })}
      onSubmit={(event) => {
        event.preventDefault();
        saving.run();
      }}
    >
      <StationSelect
        stations={stations}
        current={agent.station?.id}
        value={form.stationId}
        error={fields.stationId}
        onChange={(event: { target: { value: string } }) => setForm({ ...form, stationId: event.target.value })}
      />
      <Field
        label={t('agents.employeeId')}
        hint={t('apply.optional')}
        value={form.employeeId}
        error={fields.employeeId}
        autoComplete="off"
        onChange={(event: { target: { value: string } }) => setForm({ ...form, employeeId: event.target.value })}
      />
      {saving.error && (
        <div className="sm:col-span-2"><ErrorAlert error={saving.error} title={t('agency.changeFailed')} /></div>
      )}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="submit" className="button" disabled={saving.busy}>{t('agency.save')}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
      </div>
    </form>
  );
}

function AgentRow({
  agent, stations, onChange,
}: { agent: Agent; stations: Station[]; onChange: (agent: Agent) => void }) {
  const { t, formatDateTime } = useI18n();
  const [editing, setEditing] = useState(false);
  const active = agent.status === 'active';
  const switching = useAction(async () => {
    onChange(await api.setAgentStatus!(agent.id, active ? 'inactive' : 'active'));
    toast.success(t(active ? 'agents.deactivated' : 'agents.activated', { name: agent.name }));
  });
  const small = 'button min-h-10 py-1.5 text-sm button-quiet';
  return (
    <li className="px-5 py-4">
      <div className="grid gap-3 md:flex md:items-start md:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            <span className="break-words">{agent.name}</span>
            {!active && <Tag tone="quiet">{t('agents.inactive')}</Tag>}
          </p>
          <p className="text-sm break-words text-ink-soft">
            {[agent.email, agent.phone].filter(Boolean).join(' · ')}
          </p>
          <p className="text-sm text-ink-soft">
            {[
              agent.station?.name ?? t('agents.noStation'),
              agent.employeeId && t('agents.employeeNumber', { id: agent.employeeId }),
              agent.lastLoginAt
                ? t('agents.lastSignIn', { date: formatDateTime(agent.lastLoginAt) })
                : t('agents.neverSignedIn'),
            ].filter(Boolean).join(' · ')}
          </p>
          {switching.error && <ErrorAlert error={switching.error} title={t('agency.changeFailed')} />}
        </div>
        <Can permission={PERMISSIONS.AGENTS_MANAGE}>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={small}
              aria-expanded={editing}
              aria-label={t('agency.editLabel', { name: agent.name })}
              onClick={() => setEditing(!editing)}
            >
              {t('agency.edit')}
            </button>
            <button
              type="button"
              className={small}
              disabled={switching.busy}
              aria-label={t(active ? 'agents.deactivateLabel' : 'agents.activateLabel', { name: agent.name })}
              onClick={() => switching.run()}
            >
              {t(active ? 'agents.deactivate' : 'agents.activate')}
            </button>
          </div>
        </Can>
      </div>
      {editing && (
        <EditAgent agent={agent} stations={stations} onSaved={onChange} onClose={() => setEditing(false)} />
      )}
    </li>
  );
}

function AgentList({
  agents, stations, setAgents,
}: { agents: Agent[]; stations: Station[]; setAgents: (agents: Agent[]) => void }) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [station, setStation] = useState('');
  const [status, setStatus] = useState('');
  const replace = (saved: Agent) => setAgents(agents.some((item) => item.id === saved.id)
    ? agents.map((item) => (item.id === saved.id ? saved : item))
    : [...agents, saved]);
  const shown = agents.filter((agent) => (!station || (agent.station?.id ?? 'none') === station)
    && (!status || agent.status === status));

  return (
    <Panel
      title={t('agents.count', { count: shown.length })}
      action={(
        <Can permission={PERMISSIONS.AGENTS_MANAGE}>
          <button type="button" className="button" onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" />
            {t('agents.add')}
          </button>
        </Can>
      )}
    >
      {adding && <AddAgent stations={stations} onAdded={replace} onClose={() => setAdding(false)} />}
      {agents.length > 0 && (
        <div className="grid gap-4 border-b border-line p-5 sm:grid-cols-2">
          <Field
            as="select"
            label={t('agents.filterStation')}
            value={station}
            onChange={(event: { target: { value: string } }) => setStation(event.target.value)}
          >
            <option value="">{t('agents.allStations')}</option>
            <option value="none">{t('agents.noStation')}</option>
            {stations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Field>
          <Field
            as="select"
            label={t('agents.filterStatus')}
            value={status}
            onChange={(event: { target: { value: string } }) => setStatus(event.target.value)}
          >
            <option value="">{t('agency.allStatuses')}</option>
            <option value="active">{t('agents.active')}</option>
            <option value="inactive">{t('agents.inactive')}</option>
          </Field>
        </div>
      )}
      {shown.length ? (
        <ul className="divide-y divide-line">
          {shown.map((agent) => (
            <AgentRow key={agent.id} agent={agent} stations={stations} onChange={replace} />
          ))}
        </ul>
      ) : (
        <p className="p-5 text-ink-soft">{t(agents.length ? 'agents.noMatch' : 'agents.none')}</p>
      )}
    </Panel>
  );
}

const loadAgents = async (company: string) => {
  const [agents, stations] = await Promise.all([
    api.listAgents!(company), api.listOwnStations!(company),
  ]);
  return { agents, stations };
};

export function Agents() {
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  return (
    <>
      <PageHeading title={t('agents.title')} />
      {!isAdmin && <p className="mb-6 max-w-[65ch] text-ink-soft">{t('agents.intro')}</p>}
      <ForCompany>
        {(company) => (
          <Loaded
            id={`agents-${company}`}
            load={() => loadAgents(company)}
            title={isAdmin ? undefined : t('agents.loadFailed')}
          >
            {({ agents, stations }: { agents: Agent[]; stations: Station[] }, { setData }) => (
              <AgentList
                agents={agents}
                stations={stations}
                setAgents={(next) => setData({ agents: next, stations })}
              />
            )}
          </Loaded>
        )}
      </ForCompany>
    </>
  );
}
