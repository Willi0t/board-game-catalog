import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../i18n/LanguageContext';
import useModalDialog from '../../hooks/useModalDialog';
import type { Game } from '../../types/game';
import {
  Banner,
  CatalogIndex,
  CatalogStats,
  getPrintFacts,
  needsBgg,
  PrintCard,
  type BggGame,
} from './catalogPages';
import styles from './PrintCatalog.module.css';

type BggResponse = { game: BggGame | null; badge?: string };

interface PrintCatalogProps {
  games: Game[];
  visibleGames: Game[];
  openerRef: RefObject<HTMLElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}

export default function PrintCatalog({
  games,
  visibleGames,
  openerRef,
  fallbackRef,
  onClose,
}: PrintCatalogProps) {
  const dialog = useModalDialog({ onClose, openerRef, fallbackRef });
  const { language } = useLanguage();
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
      : (scope === 'all'
          ? games
          : games.filter((game) => game.upcoming === false)
        )
          .slice()
          .sort((a, b) => (b.bggRating ?? 0) - (a.bggRating ?? 0));
  const entries = selected.map((game) => ({
    game,
    facts: getPrintFacts(game, bgg.get(game.id)),
    bgg: bgg.get(game.id),
  }));
  const detailPages = Array.from(
    { length: Math.ceil(entries.length / 2) },
    (_, index) => entries.slice(index * 2, index * 2 + 2),
  );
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
        <section className={`${styles.sheet} ${styles.cover}`}>
          <h1 className={styles.pageTitle}>Brädspelskatalog</h1>
          <div className={styles.coverMeta}>
            <span>
              <strong>Datum</strong>{' '}
              {new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(
                new Date(),
              )}
            </span>
            <span>
              <strong>Samling</strong> Spelhyllan
            </span>
            <span>
              <strong>Spel</strong> {selected.length}
            </span>
          </div>
          <div className={styles.mosaic}>
            {selected.slice(0, 16).map((game) => (
              <Banner
                key={game.id}
                game={game}
                className={styles.coverBanner}
              />
            ))}
          </div>
        </section>
        <CatalogIndex entries={entries} />
        <CatalogStats
          entries={entries}
          badge={entries.some((entry) => entry.bgg) ? badge : undefined}
        />
        {detailPages.map((page) => (
          <section
            className={`${styles.sheet} ${styles.detailsSheet}`}
            key={page[0].game.id}
          >
            {page.map((entry) => (
              <PrintCard key={entry.game.id} {...entry} />
            ))}
          </section>
        ))}
      </div>
    </dialog>,
    document.body,
  );
}
