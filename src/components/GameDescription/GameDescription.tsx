import { useEffect, useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import localizedDescription from '../../utils/localizedDescription';
import type { Game } from '../../types/game';
import styles from './GameDescription.module.css';

const translationLoaders = {
  de: () => import('../../data/descriptions/de.json'),
  es: () => import('../../data/descriptions/es.json'),
  fr: () => import('../../data/descriptions/fr.json'),
};

type Presentation = 'summary' | 'mobile' | 'full';

export function useGameDescription(game: Game, presentation: Presentation) {
  const { language } = useLanguage();
  const [loaded, setLoaded] = useState<{
    language: 'de' | 'es' | 'fr';
    descriptions: Readonly<Record<string, string>>;
  }>();
  useEffect(() => {
    if (language === 'sv' || language === 'en') return;
    let active = true;
    void translationLoaders[language]()
      .then(({ default: descriptions }) => {
        if (active) setLoaded({ language, descriptions });
      })
      .catch(() => {
        // Keep the source description if a translation cannot be loaded.
      });
    return () => {
      active = false;
    };
  }, [language]);
  return localizedDescription(
    game,
    language,
    presentation,
    loaded?.language === language ? loaded.descriptions : undefined,
  );
}

export default function GameDescription({
  game,
  presentation = 'summary',
}: {
  game: Game;
  presentation?: Presentation;
}) {
  const { t } = useLanguage();
  const description = useGameDescription(game, presentation);
  const text = description.text?.trim();
  if (!text) return null;
  const paragraphs = text
    .split(/\r?\n(?:[^\S\r\n]*\r?\n)+/)
    .map((paragraph, index) => (
      <p key={index} className={styles.description} lang={description.language}>
        {paragraph}
      </p>
    ));
  const draft = game.descriptionStatus === 'draft' && (
    <p className={styles.note}>{t('draftDescription')}</p>
  );
  if (presentation !== 'full')
    return (
      <div className={styles.summary}>
        {paragraphs}
        {draft}
      </div>
    );
  return (
    <section className={styles.section}>
      <h3>{t('aboutGame')}</h3>
      {draft}
      {paragraphs}
    </section>
  );
}
