import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../i18n/LanguageContext';
import useModalDialog from '../../hooks/useModalDialog';
import type { Game } from '../../types/game';
import {
  getCarouselStill,
  getCoverImage,
  getHeroImage,
} from '../../utils/gameImages';
import GameDescription from '../GameDescription/GameDescription';
import GameImage from '../GameImage/GameImage';
import styles from './PrintCatalog.module.css';

type BggGame = Partial<
  Pick<
    Game,
    | 'playersMin'
    | 'playersMax'
    | 'minutes'
    | 'weight'
    | 'bggRating'
    | 'description'
  >
> & { id: number };
type BggResponse = { game: BggGame | null; badge?: string };

interface PrintCatalogProps {
  games: Game[];
  visibleGames: Game[];
  openerRef: RefObject<HTMLElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}

function needsBgg(game: Game) {
  return (
    !game.description.trim() ||
    [
      game.playersMin,
      game.playersMax,
      game.minutes,
      game.weight,
      game.bggRating,
    ].some((value) => value == null)
  );
}

function PrintCard({ game, bgg }: { game: Game; bgg?: BggGame }) {
  const { t, tagLabel } = useLanguage();
  const hero = getCarouselStill(getHeroImage(game, t));
  const playersMin = game.playersMin ?? bgg?.playersMin;
  const playersMax = game.playersMax ?? bgg?.playersMax;
  const players =
    playersMin != null && playersMax != null
      ? playersMin === playersMax
        ? String(playersMin)
        : `${playersMin}–${playersMax}`
      : undefined;
  const minutes = game.minutes ?? bgg?.minutes;
  const weight = game.weight ?? bgg?.weight;
  const rating = game.bggRating ?? bgg?.bggRating;
  const facts = [
    [t('players'), players],
    ['Speltid', minutes == null ? undefined : `${minutes} min`],
    ['Komplexitet', weight == null ? undefined : `${weight} / 5`],
    ['BGG', rating == null ? undefined : `${rating} / 10`],
  ];
  const hasBggData =
    bgg &&
    ((!game.description.trim() && bgg.description) ||
      (game.playersMin == null && bgg.playersMin != null) ||
      (game.playersMax == null && bgg.playersMax != null) ||
      (game.minutes == null && bgg.minutes != null) ||
      (game.weight == null && bgg.weight != null) ||
      (game.bggRating == null && bgg.bggRating != null));

  return (
    <article className={styles.card}>
      <div className={styles.cardHeader}>
        <div className={styles.bannerFrame}>
          <GameImage
            className={styles.banner}
            image={hero.src ? hero : getCoverImage(game, t)}
            loading="eager"
          />
          {hero.src && game.bannerLogo && (
            <img
              className={styles.logo}
              src={game.bannerLogo.src}
              alt={game.bannerLogo.alt}
            />
          )}
        </div>
        <h2>{game.title}</h2>
        {(game.edition || game.gameTypes.length > 0) && (
          <p className={styles.details}>
            {[game.edition, ...game.gameTypes.map(tagLabel)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
        <dl className={styles.facts}>
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
        </dl>
      </div>
      {game.description.trim() ? (
        <GameDescription game={game} maxCharacters={420} />
      ) : (
        bgg?.description && (
          <p className={styles.bggDescription} lang="en">
            {bgg.description}
          </p>
        )
      )}
      {hasBggData && (
        <p className={styles.source}>
          Kompletterande speldata från{' '}
          <a href={`https://boardgamegeek.com/boardgame/${bgg.id}`}>
            BoardGameGeek
          </a>
        </p>
      )}
    </article>
  );
}

export default function PrintCatalog({
  games,
  visibleGames,
  openerRef,
  fallbackRef,
  onClose,
}: PrintCatalogProps) {
  const dialog = useModalDialog({ onClose, openerRef, fallbackRef });
  const { t } = useLanguage();
  const [scope, setScope] = useState<'owned' | 'visible' | 'all'>('owned');
  const [bgg, setBgg] = useState<ReadonlyMap<string, BggGame>>(() => new Map());
  const [badge, setBadge] = useState<string>();
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const selected =
    scope === 'visible'
      ? visibleGames
      : scope === 'all'
        ? games
        : games.filter((game) => game.upcoming === false);
  const pending = selected.filter(
    (game) => needsBgg(game) && !bgg.has(game.id),
  );

  useEffect(() => () => lookup.current?.abort(), []);

  const completeWithBgg = async () => {
    const controller = new AbortController();
    lookup.current = controller;
    setLoading(true);
    let matched = 0;
    try {
      for (const [index, game] of pending.entries()) {
        if (controller.signal.aborted) return;
        setStatus(
          `Söker på BoardGameGeek (${index + 1} av ${pending.length})…`,
        );
        const response = await fetch(
          `/api/catalog-bgg?game=${encodeURIComponent(game.id)}`,
          { signal: controller.signal },
        );
        if (response.status === 503 || response.status === 404) {
          setStatus(
            'BGG-åtkomst behöver konfigureras. Katalogen kan skrivas ut med speldata från Spelhyllan.',
          );
          return;
        }
        if (!response.ok) throw new Error('BGG request failed');
        const result: BggResponse = await response.json();
        if (result.game && result.badge) {
          const data = result.game;
          setBgg((previous) => new Map(previous).set(game.id, data));
          setBadge(result.badge);
          matched++;
        }
        if (index < pending.length - 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 750));
        }
      }
      setStatus(
        `BGG-sökningen är klar. ${matched} av ${pending.length} spel matchade.`,
      );
    } catch {
      if (!controller.signal.aborted)
        setStatus(
          'BGG kunde inte svara. Redan hämtade uppgifter finns kvar i katalogen.',
        );
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const print = async () => {
    setPrinting(true);
    try {
      const images = Array.from(content.current?.querySelectorAll('img') ?? []);
      await Promise.allSettled([
        document.fonts.ready,
        ...images.map((img) => img.decode()),
      ]);
      // Let GameImage apply a fallback if a source failed while decoding.
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      if (content.current) window.print();
    } finally {
      setPrinting(false);
    }
  };

  return createPortal(
    <dialog
      {...dialog}
      className={styles.catalog}
      aria-label="Utskriftskatalog"
    >
      <div className={styles.toolbar}>
        <div className={styles.controls}>
          <button type="button" onClick={onClose}>
            Stäng
          </button>
          <label>
            Spel
            <select
              value={scope}
              disabled={loading}
              onChange={(event) => {
                const value = event.target.value;
                setScope(
                  value === 'all' || value === 'visible' ? value : 'owned',
                );
              }}
            >
              <option value="owned">Ägda spel</option>
              <option value="visible">Aktuellt urval</option>
              <option value="all">Alla spel</option>
            </select>
          </label>
          <button
            type="button"
            disabled={!pending.length || loading || printing}
            onClick={() => void completeWithBgg()}
          >
            Fyll i från BGG
          </button>
          {loading && (
            <button
              type="button"
              onClick={() => {
                lookup.current?.abort();
                setLoading(false);
                setStatus(
                  'Sökningen avbröts. Redan hämtade uppgifter finns kvar.',
                );
              }}
            >
              Avbryt BGG-sökning
            </button>
          )}
          <button
            className={styles.primary}
            type="button"
            disabled={!selected.length || loading || printing}
            onClick={() => void print()}
          >
            {printing ? 'Förbereder…' : 'Skriv ut / spara PDF'}
          </button>
        </div>
        {status && (
          <p className={styles.status} role="status">
            {status}
          </p>
        )}
      </div>
      <div ref={content} className={styles.document}>
        <section className={styles.cover}>
          <div className={styles.heading}>
            <p>Spelhyllan</p>
            <h1>Brädspelskatalog</h1>
            <span>{selected.length} spel</span>
          </div>
          <div className={styles.mosaic}>
            {selected.slice(0, 6).map((game) => (
              <GameImage
                key={game.id}
                image={getCoverImage(game, t)}
                loading="eager"
              />
            ))}
          </div>
        </section>
        {selected.map((game) => (
          <PrintCard key={game.id} game={game} bgg={bgg.get(game.id)} />
        ))}
        {badge && selected.some((game) => bgg.has(game.id)) && (
          <footer className={styles.credit}>
            <a href="https://boardgamegeek.com/">
              <img src={badge} alt="Powered by BoardGameGeek" />
            </a>
          </footer>
        )}
      </div>
    </dialog>,
    document.body,
  );
}
