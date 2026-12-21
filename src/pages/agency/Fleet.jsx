import { useState } from 'react';
import { api } from '../../api/index.js';
import { SeatLayoutEditor } from '../../components/SeatLayoutEditor.tsx';
import { Field, Pagination } from '../../components/ui.jsx';
import { layouts, sellableCount } from '../../domain/layouts.ts';
import { useI18n } from '../../state/language.tsx';
import {
  Loaded, PageHeading, Panel, Problem, Select, useChange,
} from './shared.jsx';

const PAGE_SIZE = 8;
const amenities = ['airConditioning', 'reclining', 'charging', 'luggage'];

const emptyBus = {
  plate: '', travelClass: 'classic', amenities: [], active: true,
};
const emptyDriver = {
  name: '', phone: '', licence: '', active: true,
};

function BusFields({ form, errors, set }) {
  const { t } = useI18n();
  return (
    <>
      <Field
        label={t('agency.plate')}
        value={form.plate}
        error={errors.plate}
        autoComplete="off"
        onChange={(event) => set({ plate: event.target.value })}
      />
      {/* The class decides the seats, so it is fixed once the bus exists. */}
      <Select
        label={t('trip.class')}
        options={['classic', 'vip'].map((id) => [id, t(`tripClass.${id}`)])}
        value={form.travelClass}
        disabled={Boolean(form.id)}
        onChange={(event) => set({ travelClass: event.target.value })}
      />
      <fieldset>
        <legend className="mb-1 text-sm font-medium">{t('agency.comforts')}</legend>
        {amenities.map((id) => (
          <label key={id} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={form.amenities.includes(id)}
              onChange={(event) => set({
                amenities: event.target.checked
                  ? [...form.amenities, id]
                  : form.amenities.filter((item) => item !== id),
              })}
            />
            {t(`amenities.${id}`)}
          </label>
        ))}
      </fieldset>
    </>
  );
}

function DriverFields({ form, errors, set }) {
  const { t } = useI18n();
  const bind = (name) => ({
    value: form[name],
    error: errors[name],
    autoComplete: 'off',
    onChange: (event) => set({ [name]: event.target.value }),
  });
  return (
    <>
      <Field label={t('account.name')} {...bind('name')} />
      <Field label={t('account.phone')} type="tel" {...bind('phone')} />
      <Field label={t('agency.licence')} {...bind('licence')} />
    </>
  );
}

function Editor({ record, Fields, save, onSaved, onClose }) {
  const { t } = useI18n();
  const [form, setForm] = useState(record);
  const saving = useChange(() => save(form), () => {
    onSaved();
    onClose();
  });
  return (
    <form
      noValidate
      className="grid gap-4 border-b border-line bg-canvas p-5"
      onSubmit={(event) => {
        event.preventDefault();
        saving.run();
      }}
    >
      <Fields form={form} errors={saving.errors} set={(change) => setForm({ ...form, ...change })} />
      <label className="flex min-h-11 items-center gap-2 font-medium">
        <input
          type="checkbox"
          className="size-5"
          checked={form.active}
          onChange={(event) => setForm({ ...form, active: event.target.checked })}
        />
        {t('agency.inService')}
      </label>
      <Problem error={saving.error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="button" disabled={saving.busy}>{t('agency.save')}</button>
        <button type="button" className="button button-quiet" onClick={onClose}>
          {t('agency.close')}
        </button>
      </div>
    </form>
  );
}

/** `actions` adds buttons to each record. */
function Records({
  title, addLabel, records, describe, empty, Fields, save, onSaved, actions,
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(null);
  const [page, setPage] = useState(1);
  const pageCount = Math.ceil(records.length / PAGE_SIZE);
  return (
    <div className="min-w-0">
      <Panel
        title={title}
        action={(
          <button type="button" className="button" onClick={() => setEditing(empty)}>{addLabel}</button>
        )}
      >
        {editing && (
          <Editor
            key={editing.id ?? 'new'}
            record={editing}
            Fields={Fields}
            save={save}
            onSaved={onSaved}
            onClose={() => setEditing(null)}
          />
        )}
        <ul className="divide-y divide-line">
          {records.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((record) => {
            const [name, detail] = describe(record);
            return (
              <li key={record.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="font-semibold break-words">{name}</p>
                  <p className="text-sm text-ink-soft">
                    {detail}
                    {!record.active && ` · ${t('agency.outOfService')}`}
                  </p>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  {actions?.(record, name)}
                  <button
                    type="button"
                    className="button button-quiet"
                    aria-label={t('agency.editLabel', { name })}
                    onClick={() => setEditing(record)}
                  >
                    {t('agency.edit')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
      {pageCount > 1 && <Pagination label={title} page={page} pageCount={pageCount} onChange={setPage} />}
    </div>
  );
}

export function Fleet() {
  const { t } = useI18n();
  const [planning, setPlanning] = useState(null);
  return (
    <>
      <PageHeading title={t('agency.fleet')} />
      <Loaded id="agency-fleet" load={api.getFleet}>
        {({ buses, drivers }, result) => {
          const reload = async () => result.setData(await api.getFleet());
          const planned = buses.find((bus) => bus.id === planning);
          return (
            <div className="grid items-start gap-6 xl:grid-cols-2">
              {planned && (
                <div className="xl:col-span-2">
                  <SeatLayoutEditor
                    key={planned.id}
                    bus={planned}
                    onSaved={reload}
                    onClose={() => setPlanning(null)}
                  />
                </div>
              )}
              <Records
                title={t('agency.buses')}
                addLabel={t('agency.addBus')}
                records={buses}
                describe={(bus) => [bus.plate, [
                  t(`tripClass.${bus.travelClass}`),
                  t('count.seats', { count: sellableCount(bus.layout ?? layouts[bus.travelClass]) }),
                  ...(bus.layout ? [t('layoutEditor.own')] : []),
                ].join(' · ')]}
                empty={emptyBus}
                Fields={BusFields}
                save={api.saveBus}
                onSaved={reload}
                actions={(bus, name) => (
                  <button
                    type="button"
                    className="button button-quiet"
                    aria-label={t('layoutEditor.openLabel', { name })}
                    onClick={() => {
                      setPlanning(bus.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    {t('layoutEditor.open')}
                  </button>
                )}
              />
              <Records
                title={t('agency.drivers')}
                addLabel={t('agency.addDriver')}
                records={drivers}
                describe={(driver) => [driver.name, `${driver.phone} · ${driver.licence}`]}
                empty={emptyDriver}
                Fields={DriverFields}
                save={api.saveDriver}
                onSaved={reload}
              />
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
