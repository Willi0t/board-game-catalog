import { useEffect, useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import localizedDescription, {
  descriptionsFor,
  loadDescriptions,
} from '../../utils/localizedDescription';
import type { Game } from '../../types/game';
import styles from './GameDescription.module.css';

type Presentation = 'summary' | 'mobile' | 'full';

export function useGameDescription(game: Game, presentation: Presentation) {
  const { language } = useLanguage();
  const descriptions = descriptionsFor(language);
  // Render again once the language's descriptions have loaded.
  const [, setLoaded] = useState<unknown>();
  useEffect(() => {
    if (descriptions || language === 'en') return;
    let active = true;
    void loadDescriptions(language).then((loaded) => {
      if (active && loaded) setLoaded(loaded);
    });
    return () => {
      active = false;
    };
  }, [descriptions, language]);
  return localizedDescription(game, language, presentation, descriptions);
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
