import {
  createContext, Fragment, use, useEffect, useLayoutEffect, useMemo, useState,
} from 'react';
import { createI18n, isLanguage, pickLanguage } from '../i18n/translate.js';

const KEY = 'transpohub.language';
const LanguageContext = createContext(null);

// Some browsers block storage. The site still works, but won't remember the choice.
function readChoice() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function saveChoice(language) {
  try {
    localStorage.setItem(KEY, language);
  } catch {
    // The language still changes for this visit.
  }
}

const defaultTags = { b: (text) => <strong className="text-ink">{text}</strong> };

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(
    () => pickLanguage(readChoice(), navigator.languages),
  );

  const value = useMemo(() => {
    const i18n = createI18n(language);
    return {
      ...i18n,
      changeLanguage(next) {
        saveChoice(next);
        setLanguage(next);
      },
      /** Translate a message that has <tags>. `tags` says how to show each one. */
      rich: (key, values, tags) => i18n.parts(key, values).map(({ tag, text }, index) => {
        const show = tag && (tags?.[tag] ?? defaultTags[tag]);
        // Parts of one message never change order.
        return <Fragment key={index}>{show ? show(text) : text}</Fragment>;
      }),
    };
  }, [language]);

  // Screen readers and browser translation tools need the right language.
  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.querySelector('meta[name="description"]')
      ?.setAttribute('content', value.t('common.description'));
  }, [language, value]);

  // Match a change made in another tab.
  useEffect(() => {
    const update = (event) => {
      if (event.key === KEY && isLanguage(event.newValue)) setLanguage(event.newValue);
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);

  return <LanguageContext value={value}>{children}</LanguageContext>;
}

export const useI18n = () => use(LanguageContext);
