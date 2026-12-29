// The company's buses: what they are, their seat plans, pictures, and whether they can run.
import { zodResolver } from '@hookform/resolvers/zod';
import { ImagePlus, Plus, X } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import type { RequestError } from '../../api/error.ts';
import { api } from '../../api/index.js';
import { Tag } from '../../components/common/Tag.tsx';
import { showFieldErrors } from '../../components/forms.ts';
import { SeatLayoutEditor } from '../../components/SeatLayoutEditor.tsx';
import { ErrorAlert, Field } from '../../components/ui.jsx';
import { SEAT_MODELS } from '../../domain/seatPlans.ts';
import { useAction } from '../../hooks.js';
import { photoTypes, toLogo } from '../../services/avatar.ts';
import { useI18n } from '../../state/language.tsx';
import {
  AMENITY_NAMES, BUS_STATUSES, BUS_TYPES, MAX_BUS_PHOTOS, type BusForm, type BusStatus,
  type FleetBus, type SeatPlan,
} from '../../types/operations.ts';
import { busSchema, type BusValues } from '../../validators/operations.ts';
import {
  Loaded, PageHeading, Panel, Problem, Select, useChange,
} from '../agency/shared.jsx';
import { ForCompany, useCompany } from './ForCompany.tsx';
import {
  FormButtons, formStyle, RemoveButton, rowStyle, smallButton, type Change,
} from './shared.tsx';

const emptyBus: BusValues = {
  name: '', plate: '', type: 'standard', manufacturer: '', model: '', amenities: [], seatModel: '',
};
const fieldNames = Object.keys(emptyBus) as (keyof BusValues)[];

function BusDetails({ bus, onSaved, onClose }: {
  bus: FleetBus | null; onSaved: (bus: FleetBus) => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const company = useCompany();
  const [failure, setFailure] = useState<RequestError | null>(null);
  const {
    register, handleSubmit, setError, formState: { errors, isSubmitting },
  } = useForm<BusValues>({
    resolver: zodResolver(busSchema),
    defaultValues: bus ? {
      name: bus.name,
      plate: bus.plate,
      type: bus.type,
      manufacturer: bus.manufacturer,
      model: bus.model,
      amenities: bus.amenities,
    } : emptyBus,
  });
  async function submit(values: BusValues) {
    setFailure(null);
    try {
      const saved = await api.saveBus(values as BusForm, bus?.id, company);
      toast.success(t('agency.saved'));
      onSaved(saved);
    } catch (error) {
      const failed = error as RequestError;
      if (!showFieldErrors<BusValues>(failed, fieldNames, setError)) setFailure(failed);
    }
  }
  const field = (name: keyof BusValues) => ({ ...register(name), error: errors[name]?.message });
  return (
    <form
      noValidate
      onSubmit={handleSubmit(submit)}
      className={formStyle}
      aria-label={bus ? t('agency.editLabel', { name: bus.name }) : t('agency.addBus')}
    >
      {failure && <ErrorAlert error={failure} title={t('agency.changeFailed')} />}
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('busAdmin.name')} hint={t('busAdmin.nameHint')} autoComplete="off" {...field('name')} />
        <Field label={t('agency.plate')} autoComplete="off" {...field('plate')} />
        <Field as="select" label={t('busAdmin.type')} {...field('type')}>
          {BUS_TYPES.map((type) => <option key={type} value={type}>{t(`tripClass.${type}`)}</option>)}
        </Field>
      </div>
      {!bus && (
        <Field as="select" className="w-full sm:max-w-md" label={t('busAdmin.seatModel')} {...field('seatModel')}>
          <option value="">{t('busAdmin.usualPlan')}</option>
          {SEAT_MODELS.map(({ id, seats, rows }) => (
            <option key={id} value={id}>{t('layoutEditor.modelOption', { seats, rows })}</option>
          ))}
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('busAdmin.manufacturer')} hint={t('apply.optional')} autoComplete="off" {...field('manufacturer')} />
        <Field label={t('busAdmin.model')} hint={t('apply.optional')} autoComplete="off" {...field('model')} />
      </div>
      <fieldset>
        <legend className="mb-1.5 font-medium">{t('agency.comforts')}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {AMENITY_NAMES.map((name) => (
            <label key={name} className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5" value={name} {...register('amenities')} />
              {t(`amenities.${name}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {!bus && <p className="text-sm text-ink-soft">{t('busAdmin.planNext')}</p>}
      <FormButtons busy={isSubmitting} onClose={onClose} />
    </form>
  );
}

function Status({ bus, onSaved, onClose }: {
  bus: FleetBus; onSaved: (bus: FleetBus) => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<BusStatus>(bus.status);
  const [reason, setReason] = useState(bus.statusReason);
  const saving = useChange(() => api.setBusStatus(bus.id, status, status === 'active' ? '' : reason), (saved: FleetBus) => {
    toast.success(t('agency.saved'));
    onSaved(saved);
  });
  return (
    <form
      className={formStyle}
      aria-label={t('busAdmin.statusLabel', { name: bus.name })}
      onSubmit={(event) => {
        event.preventDefault();
        saving.run();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          as="select"
          label={t('busAdmin.status')}
          hint={t('busAdmin.statusHint')}
          value={status}
          onChange={(event: Change) => setStatus(event.target.value as BusStatus)}
        >
          {BUS_STATUSES.map((id) => <option key={id} value={id}>{t(`busStatus.${id}`)}</option>)}
        </Field>
        {status !== 'active' && (
          <Field
            label={t('agency.reason')}
            hint={t('apply.optional')}
            maxLength={300}
            value={reason}
            onChange={(event: Change) => setReason(event.target.value)}
          />
        )}
      </div>
      <Problem error={saving.error} />
      <FormButtons busy={saving.busy} onClose={onClose} />
    </form>
  );
}

function Photos({ bus, onSaved, onClose }: {
  bus: FleetBus; onSaved: (bus: FleetBus) => void; onClose: () => void;
}) {
  const { t } = useI18n();
  const adding = useAction(async (file: File) => {
    onSaved(await api.uploadBusPhoto(bus.id, await toLogo(file)));
    toast.success(t('busAdmin.photoAdded'));
  });
  const removing = useAction(async (id: string) => {
    onSaved(await api.removeBusPhoto(bus.id, id));
    toast.success(t('busAdmin.photoRemoved'));
  });
  const error = adding.error ?? removing.error;
  return (
    <section className={formStyle} aria-label={t('busAdmin.photosLabel', { name: bus.name })}>
      {bus.photos.length > 0 ? (
        <ul className="flex flex-wrap gap-3">
          {bus.photos.map((photo, index) => (
            <li key={photo.id} className="relative">
              <img
                src={photo.url}
                alt={t('busAdmin.photoAlt', { number: index + 1, name: bus.name })}
                className="h-28 w-40 rounded-xl border border-line object-cover"
              />
              <button
                type="button"
                className="absolute top-1 right-1 grid size-9 place-items-center rounded-full bg-white shadow"
                aria-label={t('busAdmin.removePhoto', { number: index + 1 })}
                disabled={removing.busy}
                onClick={() => removing.run(photo.id)}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-ink-soft">{t('busAdmin.noPhotos')}</p>}
      {error && <ErrorAlert error={error} title={t('agency.changeFailed')} />}
      <div className="flex flex-wrap items-center gap-3">
        {bus.photos.length < MAX_BUS_PHOTOS && (
          <label className={`button focus-within:outline-2 focus-within:outline-offset-2 ${adding.busy ? 'opacity-60' : ''}`}>
            <ImagePlus size={18} aria-hidden="true" />
            {t('busAdmin.addPhoto')}
            <input
              type="file"
              className="sr-only"
              accept={photoTypes.join(',')}
              disabled={adding.busy}
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) adding.run(file);
              }}
            />
          </label>
        )}
        <button type="button" className="button button-quiet" onClick={onClose}>{t('agency.close')}</button>
      </div>
    </section>
  );
}

type Task = 'edit' | 'status' | 'photos' | 'seats';
type Open = { id: string; task: Task };

const statusTones = { active: 'good', maintenance: 'waiting', inactive: 'quiet' } as const;

function BusRow({ bus, onOpen, onRemoved }: {
  bus: FleetBus; onOpen: (task: Task) => void; onRemoved: () => void;
}) {
  const { t } = useI18n();
  const { name } = bus;
  const buttons: [Task, string, string][] = [
    ['edit', t('agency.edit'), t('agency.editLabel', { name })],
    ['seats', t('layoutEditor.open'), t('layoutEditor.openLabel', { name })],
    ['status', t('busAdmin.status'), t('busAdmin.statusLabel', { name })],
    ['photos', t('busAdmin.photos', { count: bus.photos.length }), t('busAdmin.photosLabel', { name })],
  ];
  return (
    <div className={rowStyle}>
      <div className="flex min-w-0 items-center gap-4">
        {bus.photos[0] && (
          <img src={bus.photos[0].url} alt="" className="h-14 w-20 flex-none rounded-lg object-cover" />
        )}
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            <span className="break-words">{name}</span>
            <span className="reference text-sm font-medium text-ink-soft">{bus.plate}</span>
            <Tag tone={statusTones[bus.status]}>{t(`busStatus.${bus.status}`)}</Tag>
          </p>
          <p className="text-sm text-ink-soft">
            {[
              t(`tripClass.${bus.type}`),
              t('sales.seatsSold', { count: bus.sellable }),
              [bus.manufacturer, bus.model].filter(Boolean).join(' '),
              ...bus.amenities.map((amenity) => t(`amenities.${amenity}`)),
            ].filter(Boolean).join(' · ')}
          </p>
          {bus.status !== 'active' && bus.statusReason && <p className="text-sm">{bus.statusReason}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 md:max-w-sm md:justify-end">
        {buttons.map(([task, label, longer]) => (
          <button
            key={task}
            type="button"
            className={`${smallButton} button-quiet`}
            aria-label={longer}
            onClick={() => onOpen(task)}
          >
            {label}
          </button>
        ))}
        <RemoveButton
          name={name}
          text={t('busAdmin.removeText')}
          done={t('busAdmin.removed')}
          onRemove={async () => {
            await api.archiveBus(bus.id);
            onRemoved();
          }}
        />
      </div>
    </div>
  );
}

function PlanEditor({ bus, onSaved, onClose }: {
  bus: FleetBus; onSaved: (bus: FleetBus) => void; onClose: () => void;
}) {
  return (
    <Loaded id={`bus-plan-${bus.id}`} load={() => api.getBusPlan(bus.id)}>
      {({ plan }: { plan: SeatPlan | null }) => (
        <SeatLayoutEditor
          bus={{ id: bus.id, plate: bus.plate, travelClass: bus.type }}
          plan={plan}
          onSavePlan={async (next) => onSaved(await api.saveBusPlan(bus.id, next))}
          onSaved={() => {}}
          onClose={onClose}
        />
      )}
    </Loaded>
  );
}

function BusList({ buses, setBuses }: { buses: FleetBus[]; setBuses: (buses: FleetBus[]) => void }) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const close = () => setOpen(null);
  const replace = (saved: FleetBus) =>
    setBuses(buses.map((bus) => (bus.id === saved.id ? saved : bus)));
  const wanted = search.trim().toLowerCase();
  const shown = buses.filter((bus) => (!status || bus.status === status)
    && [bus.name, bus.plate].some((text) => text.toLowerCase().includes(wanted)));
  const task = (bus: FleetBus) => {
    const props = { bus, onSaved: replace, onClose: close };
    switch (open?.id === bus.id && open.task) {
      case 'edit': return (
        <BusDetails
          {...props}
          onSaved={(saved) => {
            replace(saved);
            close();
          }}
        />
      );
      case 'status': return (
        <Status
          {...props}
          onSaved={(saved) => {
            replace(saved);
            close();
          }}
        />
      );
      case 'photos': return <Photos {...props} />;
      case 'seats': return <div className={formStyle}><PlanEditor {...props} /></div>;
      default: return null;
    }
  };
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <Field
          className="w-full max-w-md"
          type="search"
          label={t('busAdmin.search')}
          value={search}
          onChange={(event: Change) => setSearch(event.target.value)}
        />
        <Select
          className="w-full sm:w-56"
          label={t('agency.filterStatus')}
          empty={t('agency.allStatuses')}
          options={BUS_STATUSES.map((id) => [id, t(`busStatus.${id}`)])}
          value={status}
          onChange={(event: Change) => setStatus(event.target.value)}
        />
      </div>
      <Panel
        title={t('busAdmin.count', { count: shown.length })}
        action={(
          <button type="button" className="button" onClick={() => setAdding(true)}>
            <Plus size={18} aria-hidden="true" />
            {t('agency.addBus')}
          </button>
        )}
      >
        {adding && (
          <BusDetails
            bus={null}
            onSaved={(saved) => {
              setBuses([...buses, saved]);
              setAdding(false);
              setSearch('');
              setStatus('');
              // The new bus has the usual plan of its class, so the next step is to check it.
              setOpen({ id: saved.id, task: 'seats' });
            }}
            onClose={() => setAdding(false)}
          />
        )}
        {shown.length > 0 ? (
          <ul className="divide-y divide-line">
            {shown.map((bus) => (
              <li key={bus.id}>
                <BusRow
                  bus={bus}
                  onOpen={(next) => setOpen({ id: bus.id, task: next })}
                  onRemoved={() => setBuses(buses.filter((item) => item.id !== bus.id))}
                />
                {task(bus)}
              </li>
            ))}
          </ul>
        ) : <p className="p-5 text-ink-soft">{t(buses.length ? 'busAdmin.noMatch' : 'busAdmin.none')}</p>}
      </Panel>
    </>
  );
}

export function Buses() {
  const { t } = useI18n();
  return (
    <>
      <PageHeading title={t('agency.buses')} />
      <ForCompany>
        {(company) => (
          <Loaded id={`fleet-${company}`} load={() => api.listFleet(company)}>
            {(buses: FleetBus[], { setData }) => <BusList buses={buses} setBuses={setData} />}
          </Loaded>
        )}
      </ForCompany>
    </>
  );
}
