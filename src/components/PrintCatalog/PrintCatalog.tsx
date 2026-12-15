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

type BggResponse = {
  game: BggGame | null;
  badge?: string;
  reason?: string;
  error?: string;
};

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));

async function lookupGame(id: string, signal: AbortSignal) {
  const url = `/api/catalog-bgg?game=${encodeURIComponent(id)}`;
  const options = { signal, headers: { Accept: 'application/json' } };
  let response = await fetch(url, options);
  if (response.status === 429 || response.status === 502) {
    await wait(1400);
    if (!signal.aborted) response = await fetch(url, options);
  }
  return response;
}

interface PrintCatalogProps {
  collection: { name: string; games: Game[]; bggOnly?: boolean } | null;
  games: Game[];
  visibleGames: Game[];
  openerRef: RefObject<HTMLElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}

export default function PrintCatalog({
  collection,
  games,
  visibleGames,
  openerRef,
  fallbackRef,
  onClose,
}: PrintCatalogProps) {
  const dialog = useModalDialog({ onClose, openerRef, fallbackRef });
  const { language } = useLanguage();
  const [scope, setScope] = useState<
    'owned' | 'visible' | 'all' | 'collection'
  >(collection ? 'collection' : 'owned');
  const [bgg, setBgg] = useState<ReadonlyMap<string, BggGame>>(() => new Map());
  const [badge, setBadge] = useState<string>();
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [printing, setPrinting] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  const content = useRef<HTMLDivElement>(null);
  const selected =
    scope === 'collection' && collection
      ? collection.games
      : scope === 'visible'
        ? visibleGames
        : (scope === 'all'
            ? games
            : games.filter((game) => game.upcoming === false)
          )
            .slice()
            .sort((a, b) => (b.bggRating ?? 0) - (a.bggRating ?? 0));
  const imported =
    collection?.bggOnly !== undefined &&
    (scope === 'collection' || scope === 'visible');
  const entries = selected.map((game) => ({
    game,
    facts: getPrintFacts(game, imported ? undefined : bgg.get(game.id)),
    bgg: imported ? undefined : bgg.get(game.id),
  }));
  const detailPages = Array.from(
    { length: Math.ceil(entries.length / 2) },
    (_, index) => entries.slice(index * 2, index * 2 + 2),
  );
  const pending = selected.filter(
    (game) => !imported && needsBgg(game) && !bgg.has(game.id),
  );

  useEffect(() => () => lookup.current?.abort(), []);

  const completeWithBgg = async () => {
    const controller = new AbortController();
    lookup.current = controller;
    setLoading(true);
    let matched = 0;
    let missing = 0;
    const ambiguous: string[] = [];
    let failed = 0;
    let consecutiveFailures = 0;
    try {
      for (const [index, game] of pending.entries()) {
        if (controller.signal.aborted) return;
        setStatus(
          `Söker på BoardGameGeek (${index + 1} av ${pending.length})…`,
        );
        const response = await lookupGame(game.id, controller.signal);
        if (controller.signal.aborted) return;
        const isJson = response.headers
          .get('content-type')
          ?.includes('application/json');
        if (response.status === 404 || (response.ok && !isJson)) {
          setStatus(
            'BGG-routen saknas. Kör npm run dev lokalt eller öppna appen på Netlify.',
          );
          return;
        }
        if (response.status === 503 && isJson) {
          const result: BggResponse = await response.json();
          if (result.error === 'bgg-authorization') {
            setStatus(
              'BoardGameGeek avvisade API-token. Kontrollera att token är godkänd och uppdaterad.',
            );
            return;
          }
          if (result.error === 'not-configured') {
            setStatus(
              'BGG saknar inställningar. Ange BGG_API_TOKEN och BGG_BADGE_URL i .env.local eller Netlify.',
            );
            return;
          }
        }
        if (response.ok) {
          const result: BggResponse = await response.json();
          if (controller.signal.aborted) return;
          consecutiveFailures = 0;
          if (result.game && result.badge) {
            const data = result.game;
            setBgg((previous) => new Map(previous).set(game.id, data));
            setBadge(result.badge);
            matched++;
          } else if (result.reason === 'ambiguous') {
            ambiguous.push(game.title);
          } else {
            missing++;
          }
        } else {
          failed++;
          consecutiveFailures++;
          if (consecutiveFailures === 3) {
            setStatus(
              `BGG svarade inte efter flera försök. ${matched} träffar. Försök igen senare.`,
            );
            return;
          }
        }
        if (index < pending.length - 1) await wait(750);
      }
      setStatus(
        `BGG klart. ${matched} träffar, ${missing} utan träff och ${failed} hämtningsfel. Tomma fält saknades i svaret.${ambiguous.length ? ` Flera träffar för ${ambiguous.join(', ')}.` : ''}`,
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
                  value === 'collection' ||
                    value === 'all' ||
                    value === 'visible'
                    ? value
                    : 'owned',
                );
              }}
            >
              {collection && (
                <option value="collection">{collection.name}</option>
              )}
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
              <strong>Samling</strong>{' '}
              {collection && (scope === 'collection' || scope === 'visible')
                ? collection.name
                : 'Spelhyllan'}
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
