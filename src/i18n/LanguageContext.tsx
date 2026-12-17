import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  getTranslations,
  isLanguage,
  loadLanguage,
  englishTexts,
  type Language,
} from './translations';

const storageKey = 'spelhyllan-language';

type LanguageContextValue = ReturnType<typeof getTranslations> & {
  language: Language;
  setLanguage: (language: Language) => void;
};

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  setLanguage: () => {},
  ...englishTexts,
});

export function storedLanguage(): Language {
  try {
    const stored = localStorage.getItem(storageKey);
    if (isLanguage(stored)) return stored;
  } catch {
    // The selector still works when storage is unavailable.
  }
  return 'en';
}

/** The initial language must already be loaded with loadLanguage. */
export function LanguageProvider({
  initialLanguage = 'en',
  children,
}: {
  initialLanguage?: Language;
  children: ReactNode;
}) {
  const [language, setActiveLanguage] = useState(initialLanguage);
  const requested = useRef(initialLanguage);
  // Switch once the language's texts have loaded, so no mixed text is shown.
  const setLanguage = useCallback((next: Language) => {
    requested.current = next;
    loadLanguage(next).then(
      () => {
        if (requested.current === next) setActiveLanguage(next);
      },
      () => {
        // Keep the current language if the texts could not be loaded.
      },
    );
  }, []);

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      ...getTranslations(language),
    }),
    [language, setLanguage],
  );

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = value.t('documentTitle');
    try {
      localStorage.setItem(storageKey, language);
    } catch {
      // The current language remains active for this visit.
    }
  }, [language, value]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
