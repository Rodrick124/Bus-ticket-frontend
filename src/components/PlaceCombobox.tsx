import { MapPin, Warehouse } from 'lucide-react';
import {
  useId, useLayoutEffect, useRef, useState, type KeyboardEvent,
} from 'react';
import { useI18n } from '../state/language.tsx';
import type { Place } from '../types/domain.ts';

export interface StationOption extends Place {
  /** The ID of the city the station is in. */
  city: string;
}

interface Option {
  key: string;
  /** The city chosen when this option is picked. */
  city: string;
  name: string;
  detail: string | null;
}

const MAX_OPTIONS = 8;

/** Letters only, so "yaounde" finds "Yaoundé". */
const simplify = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

export function matchPlaces(query: string, places: Place[], stations: StationOption[] = []) {
  const wanted = simplify(query);
  // Every word must appear, in any order, so "yaounde gare" finds "Yaoundé – Gare routière".
  const words = wanted.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const fits = (name: string) => {
    const text = simplify(name);
    return words.every((word) => text.includes(word));
  };
  const cityName = new Map(places.map((place) => [place.id, place.name]));
  const cities: Option[] = places
    .filter((place) => fits(place.name))
    .map((place) => ({ key: place.id, city: place.id, name: place.name, detail: null }));
  // Every city has a station, so only list stations once the person has typed something.
  const atStations: Option[] = wanted
    ? stations
      .filter((station) => cityName.has(station.city)
        && fits(`${station.name} ${cityName.get(station.city)}`))
      .map((station) => ({
        key: `station-${station.id}`,
        city: station.city,
        name: station.name,
        detail: cityName.get(station.city)!,
      }))
    : [];
  return [...cities, ...atStations].slice(0, MAX_OPTIONS);
}

interface Props {
  label: string;
  name: string;
  /** The chosen city's ID, or '' for none. */
  value: string;
  places: Place[];
  stations?: StationOption[];
  error?: string;
  onChange: (city: string) => void;
}

/**
 * A text box that suggests cities and stations as the person types (the ARIA 1.2 combobox
 * pattern). Choosing a station chooses its city, because trips are searched by city.
 */
export function PlaceCombobox({
  label, name, value, places, stations = [], error, onChange,
}: Props) {
  const { t, fieldError } = useI18n();
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const chosenName = places.find((place) => place.id === value)?.name ?? '';
  const text = query ?? chosenName;
  const options = matchPlaces(query ?? '', places, stations);
  const showList = open && options.length > 0;

  // The chosen city's name appears when the cities load. If the person is already in the box, select
  // the name so that typing replaces it instead of adding to it.
  const inputRef = useRef<HTMLInputElement>(null);
  const isLoaded = places.length > 0;
  useLayoutEffect(() => {
    if (isLoaded && query === null && document.activeElement === inputRef.current) {
      inputRef.current?.select();
    }
    // Only when the cities arrive, not on every change.
  }, [isLoaded]);

  function choose(option: Option) {
    onChange(option.city);
    setQuery(null);
    setOpen(false);
    setActive(-1);
  }

  /** On leaving the box, accept an exact city name or go back to the last choice. */
  function settle() {
    setOpen(false);
    setActive(-1);
    if (query === null) return;
    if (!query.trim()) onChange('');
    else {
      const exact = places.find((place) => simplify(place.name) === simplify(query));
      if (exact) onChange(exact.id);
    }
    setQuery(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    const move = (step: number) => {
      event.preventDefault();
      setOpen(true);
      if (!options.length) return;
      setActive((current) => (current + step + options.length) % options.length);
    };
    if (event.key === 'ArrowDown') move(1);
    else if (event.key === 'ArrowUp') move(-1);
    else if (event.key === 'Enter' && showList && active >= 0) {
      event.preventDefault();
      choose(options[active]!);
    } else if (event.key === 'Escape' && (open || query !== null)) {
      // Stop the menu around the form from closing too.
      event.stopPropagation();
      if (open) setOpen(false);
      else setQuery(null);
      setActive(-1);
    }
  }

  const describedBy = [`${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="relative">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        role="combobox"
        autoComplete="off"
        spellCheck={false}
        className="input"
        placeholder={t('search.cityOrStation')}
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${id}-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        value={text}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onClick={() => setOpen(true)}
        onKeyDown={onKeyDown}
        onBlur={settle}
      />
      <p id={`${id}-hint`} className="sr-only">{t('search.placeHint')}</p>
      <ul
        id={listId}
        role="listbox"
        aria-label={label}
        className={`${showList ? '' : 'hidden'} absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-auto rounded-xl border border-line bg-white py-1 shadow-lg`}
      >
        {showList && options.map((option, index) => {
          const Icon = option.detail ? Warehouse : MapPin;
          return (
            <li
              key={option.key}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              className={`flex cursor-pointer items-center gap-3 px-4 py-2.5 ${index === active ? 'bg-brand-pale' : 'hover:bg-brand-pale'}`}
              // Keep the focus in the box, so leaving it does not undo the choice.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option)}
            >
              <Icon size={18} className="flex-none text-brand-deep" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block font-medium">{option.name}</span>
                {option.detail && (
                  <span className="block text-sm text-ink-soft">{option.detail}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <p role="status" className="sr-only">
        {open && query !== null && t('search.placeResults', { count: options.length })}
      </p>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-alert">
          {fieldError(error)}
        </p>
      )}
    </div>
  );
}
