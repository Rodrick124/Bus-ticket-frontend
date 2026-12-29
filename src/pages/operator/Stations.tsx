// The company's stations and agencies, where passengers board and agents sell tickets.
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { Tag } from '../../components/common/Tag.tsx';
import { showFieldErrors } from '../../components/forms.ts';
import { ConfirmDialog } from '../../components/modals/ConfirmDialog.tsx';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { useAction } from '../../hooks.js';
import { useI18n } from '../../state/language.tsx';
import type { Station } from '../../types/operator.ts';
import { stationSchema, type StationValues } from '../../validators/operator.ts';
import { Loaded, PageHeading, Panel } from '../agency/shared.jsx';
import { ForCompany, useCompany } from '../live/ForCompany.tsx';
import { useIsAdmin } from '../live/shared.tsx';

const STATION_TYPES = ['agency', 'terminal', 'stop'] as const;

const emptyStation: StationValues = {
  name: '', code: '', type: 'agency', city: '', region: '', address: '', phone: '',
};

const fieldNames = Object.keys(emptyStation) as (keyof StationValues)[];

function StationForm({
  station, onSaved, onClose,
}: {
  station: Station | null;
  onSaved: (station: Station) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const company = useCompany();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, formState: { errors, isSubmitting },
  } = useForm<StationValues>({
    resolver: zodResolver(stationSchema),
    defaultValues: station ? { ...emptyStation, ...station } : emptyStation,
  });

  async function submit(values: StationValues) {
    setFailure(null);
    try {
      onSaved(await api.saveStation!(values, station?.id ?? '', company));
      toast.success(t('agency.saved'));
      onClose();
    } catch (error) {
      const failed = error as RequestError;
      if (!showFieldErrors<StationValues>(failed, fieldNames, setError)) setFailure(failed);
    }
  }

  const field = (name: keyof StationValues) => ({ ...register(name), error: errors[name]?.message });

  return (
    <form
      noValidate
      onSubmit={handleSubmit(submit)}
      className="grid gap-4 border-b border-line bg-canvas p-5"
      aria-label={station ? t('agency.editLabel', { name: station.name }) : t('stations.add')}
    >
      {failure && <ErrorAlert error={failure} title={t('agency.changeFailed')} />}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Field label={t('stations.name')} autoComplete="off" {...field('name')} />
        <Field label={t('stations.code')} hint={t('stations.codeHint')} autoComplete="off" {...field('code')} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field as="select" label={t('stations.type')} {...field('type')}>
          {STATION_TYPES.map((type) => <option key={type} value={type}>{t(`stationType.${type}`)}</option>)}
        </Field>
        <Field label={t('apply.city')} autoComplete="off" {...field('city')} />
        <Field label={t('company.region')} hint={t('apply.optional')} autoComplete="off" {...field('region')} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('stations.address')} hint={t('apply.optional')} autoComplete="off" {...field('address')} />
        <Field label={t('account.phone')} hint={t('apply.optional')} type="tel" autoComplete="off" {...field('phone')} />
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="button" disabled={isSubmitting}>{t('agency.save')}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
      </div>
    </form>
  );
}

function StationRow({
  station, onEdit, onChange, onArchive,
}: {
  station: Station;
  onEdit: () => void;
  onChange: (station: Station) => void;
  onArchive: () => void;
}) {
  const { t } = useI18n();
  const active = station.status === 'active';
  const switching = useAction(async () => {
    onChange(await api.setStationStatus!(station.id, active ? 'inactive' : 'active'));
    toast.success(t(active ? 'stations.closed' : 'stations.opened'));
  });
  const small = 'button min-h-10 py-1.5 text-sm';
  return (
    <li className="grid gap-3 px-5 py-4 md:flex md:items-center md:justify-between">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-semibold">
          <span className="break-words">{station.name}</span>
          <span className="reference text-sm font-medium text-ink-soft">{station.code}</span>
          {!active && <Tag tone="quiet">{t('stations.inactive')}</Tag>}
        </p>
        <p className="text-sm text-ink-soft">
          {[t(`stationType.${station.type}`), station.city, station.address, station.phone]
            .filter(Boolean).join(' · ')}
        </p>
        {switching.error && <ErrorAlert error={switching.error} title={t('agency.changeFailed')} />}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${small} button-quiet`}
          aria-label={t('agency.editLabel', { name: station.name })}
          onClick={onEdit}
        >
          {t('agency.edit')}
        </button>
        <button
          type="button"
          className={`${small} button-quiet`}
          disabled={switching.busy}
          aria-label={t(active ? 'stations.closeLabel' : 'stations.openLabel', { name: station.name })}
          onClick={() => switching.run()}
        >
          {t(active ? 'stations.close' : 'stations.open')}
        </button>
        <button
          type="button"
          className={`${small} button-soft`}
          aria-label={t('stations.removeLabel', { name: station.name })}
          onClick={onArchive}
        >
          {t('documents.remove')}
        </button>
      </div>
    </li>
  );
}

function StationList({
  stations, setStations,
}: { stations: Station[]; setStations: (stations: Station[]) => void }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState<Station | 'new' | null>(null);
  const [archiving, setArchiving] = useState<Station | null>(null);
  const [search, setSearch] = useState('');
  const archive = useAction(async () => {
    await api.archiveStation!(archiving!.id);
    setStations(stations.filter((item) => item.id !== archiving!.id));
    setArchiving(null);
    toast.success(t('stations.removed'));
  });
  const replace = (saved: Station) => setStations(stations.some((item) => item.id === saved.id)
    ? stations.map((item) => (item.id === saved.id ? saved : item))
    : [...stations, saved]);
  const wanted = search.trim().toLowerCase();
  const shown = stations.filter((station) => !wanted
    || [station.name, station.code, station.city].some((text) => text.toLowerCase().includes(wanted)));

  return (
    <>
      <Panel
        title={t('stations.count', { count: stations.length })}
        action={(
          <button type="button" className="button" onClick={() => setEditing('new')}>
            <Plus size={18} aria-hidden="true" />
            {t('stations.add')}
          </button>
        )}
      >
        {editing && (
          <StationForm
            key={editing === 'new' ? 'new' : editing.id}
            station={editing === 'new' ? null : editing}
            onSaved={replace}
            onClose={() => setEditing(null)}
          />
        )}
        {stations.length > 6 && (
          <div className="border-b border-line p-5">
            <Field
              label={t('stations.search')}
              type="search"
              value={search}
              onChange={(event: { target: { value: string } }) => setSearch(event.target.value)}
            />
          </div>
        )}
        {shown.length ? (
          <ul className="divide-y divide-line">
            {shown.map((station) => (
              <StationRow
                key={station.id}
                station={station}
                onEdit={() => setEditing(station)}
                onChange={replace}
                onArchive={() => {
                  archive.clearError();
                  setArchiving(station);
                }}
              />
            ))}
          </ul>
        ) : (
          <p className="p-5 text-ink-soft">{t(stations.length ? 'stations.noMatch' : 'stations.none')}</p>
        )}
      </Panel>
      <ConfirmDialog
        open={Boolean(archiving)}
        onClose={() => setArchiving(null)}
        title={t('stations.confirmRemove', { name: archiving?.name ?? '' })}
        confirmLabel={t('documents.yesRemove')}
        cancelLabel={t('common.keep')}
        busy={archive.busy}
        error={archive.error && <ErrorAlert error={archive.error} title={t('agency.changeFailed')} />}
        onConfirm={() => archive.run()}
      >
        <p>{t('stations.removeText')}</p>
      </ConfirmDialog>
    </>
  );
}

export function Stations() {
  const { t } = useI18n();
  const isAdmin = useIsAdmin();
  return (
    <>
      <PageHeading title={t('stations.title')} />
      <p className="mb-6 max-w-[65ch] text-ink-soft">
        {t(isAdmin ? 'adminTransport.stationsIntro' : 'stations.intro')}
      </p>
      <ForCompany withoutOne={t('adminTransport.shared')}>
        {(company) => (
          <Loaded
            id={`own-stations-${company}`}
            load={() => api.listOwnStations!(company)}
            title={isAdmin ? undefined : t('stations.loadFailed')}
          >
            {(stations: Station[], { setData }) => (
              <StationList stations={stations} setStations={setData} />
            )}
          </Loaded>
        )}
      </ForCompany>
    </>
  );
}
