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

interface GameDescriptionProps {
  game: Game;
  presentation?: 'summary' | 'mobile' | 'full';
  maxCharacters?: number;
}

export default function GameDescription({
  game,
  presentation = 'summary',
  maxCharacters,
}: GameDescriptionProps) {
  const { t, language } = useLanguage();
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
  const description = localizedDescription(
    game,
    language,
    presentation,
    loaded?.language === language ? loaded.descriptions : undefined,
  );
  const text = description.text?.trim();
  if (!text) return null;
  const excerpt =
    maxCharacters && text.length > maxCharacters
      ? `${text
          .slice(0, maxCharacters + 1)
          .replace(/\s+\S*$/, '')
          .trimEnd()}…`
      : text;
  const paragraphs = excerpt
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
