import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { LanguageProvider, storedLanguage } from './i18n/LanguageContext';
import { loadLanguage, type Language } from './i18n/translations';
import './styles.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element was not found.');
}

// Load a saved non-Swedish language first, so Swedish text never flashes.
const language = storedLanguage();
void loadLanguage(language)
  .then(
    () => language,
    (): Language => 'sv',
  )
  .then((initialLanguage) =>
    createRoot(rootElement).render(
      <StrictMode>
        <LanguageProvider initialLanguage={initialLanguage}>
          <App />
        </LanguageProvider>
      </StrictMode>,
    ),
  );
