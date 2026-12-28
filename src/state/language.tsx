import {
  createContext, Fragment, use, useEffect, useLayoutEffect, useMemo, useState,
  type ReactNode,
} from 'react';
import { toast } from 'sonner';
import { config } from '../config.ts';
import { hasMessages } from '../i18n/messages.js';
import {
  createI18n, isLanguage, loadLanguage, pickLanguage,
} from '../i18n/translate.js';

const KEY = 'transpohub.language';

type Values = Record<string, unknown>;
type TagRenderer = (text: string) => ReactNode;

export type I18n = ReturnType<typeof createI18n> & {
  /** Gives false when the texts could not be loaded, and the language stays as it was. */
  changeLanguage: (next: string) => Promise<boolean>;
  /** Translate a message that has <tags>. `tags` says how to show each one. */
  rich: (key: string, values?: Values, tags?: Record<string, TagRenderer>) => ReactNode[];
};

const LanguageContext = createContext<I18n | null>(null);

// Some browsers block storage. The site still works, but won't remember the choice.
function readChoice() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function saveChoice(language: string) {
  try {
    localStorage.setItem(KEY, language);
  } catch {
    // The language still changes for this visit.
  }
}

const defaultTags: Record<string, TagRenderer> = {
  b: (text) => <strong className="text-ink">{text}</strong>,
};

/** The language to start in. Its texts must be loaded before the first render. */
export const startingLanguage = () => pickLanguage(readChoice(), [...navigator.languages]);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<string>(startingLanguage);

  const value = useMemo<I18n>(() => {
    const i18n = createI18n(language);
    return {
      ...i18n,
      async changeLanguage(next) {
        try {
          if (!hasMessages(next)) await loadLanguage(next);
        } catch {
          toast.error(i18n.t('apiError.UNKNOWN'));
          return false;
        }
        saveChoice(next);
        setLanguage(next);
        return true;
      },
      rich: (key, values, tags) => i18n.parts(key, values)
        .map(({ tag, text }: { tag?: string; text: string }, index: number) => {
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
      ?.setAttribute('content', value.t(config.payOnline ? 'common.description' : 'common.descriptionCash'));
  }, [language, value]);

  // Match a change made in another tab.
  useEffect(() => {
    const update = (event: StorageEvent) => {
      const next = event.newValue;
      if (event.key !== KEY || !isLanguage(next)) return;
      // If its texts can't be loaded, this tab keeps its language.
      loadLanguage(next).then(() => setLanguage(next!), () => {});
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);

  return <LanguageContext value={value}>{children}</LanguageContext>;
}

export function useI18n(): I18n {
  const i18n = use(LanguageContext);
  if (!i18n) throw new Error('useI18n must be used inside LanguageProvider');
  return i18n;
}
