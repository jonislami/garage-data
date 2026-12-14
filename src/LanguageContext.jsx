import { createContext, useContext, useState, useEffect, Fragment } from 'react';
import { translations } from './translations';
import { LANGUAGES, L, setCurrentLanguage } from './lib/i18n';

const LanguageContext = createContext();

const isKnown = code => LANGUAGES.some(l => l.code === code);

export function LanguageProvider({ children }) {
  // Check if they already picked a language before, otherwise default to English
  const saved = localStorage.getItem('app_lang');
  const [language, setLanguage] = useState(isKnown(saved) ? saved : 'en');
  setCurrentLanguage(language); // before the children render, so L() is right everywhere

  // When language changes, save it to the browser memory
  useEffect(() => {
    localStorage.setItem('app_lang', language);
    document.documentElement.lang = language === 'al' ? 'sq' : language;
  }, [language]);

  // The 't' function translates the key based on the current language
  const t = (key) => {
    return translations[language]?.[key] || translations.en[key] || key; // Falls back to English, then the key
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, L }}>
      {/* Re-render every page with the new language */}
      <Fragment key={language}>{children}</Fragment>
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
