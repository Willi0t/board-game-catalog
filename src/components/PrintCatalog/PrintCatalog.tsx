import BggBadge from '../BggBadge/BggBadge';
import { lookupGame } from './lookupGame';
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
  reason?: string;
  error?: string;
};

export interface PrintProgress {
  bgg: ReadonlyMap<string, BggGame>;
  unmatched: ReadonlyMap<string, string>;
}

interface PrintCatalogProps {
  progress?: PrintProgress;
  collection: {
    name: string;
    games: Game[];
    bggOnly?: boolean;
  } | null;
  games: Game[];
  visibleGames: Game[];
  openerRef: RefObject<HTMLElement | null>;
  fallbackRef: RefObject<HTMLElement | null>;
  onClose: (progress: PrintProgress) => void;
}

function usesImportedData(game: Game, local?: Game) {
  if (!local) return true;
  return (
    JSON.stringify([
      getPrintFacts(game),
      game.description,
      game.mechanics,
      game.hero,
      game.cover,
      game.title,
      game.edition,
      game.gameTypes,
    ]) !==
    JSON.stringify([
      getPrintFacts(local),
      local.description,
      local.mechanics,
      local.hero,
      local.cover,
      local.title,
      local.edition,
      local.gameTypes,
    ])
  );
}

export default function PrintCatalog({
  collection,
  games,
  visibleGames,
  openerRef,
  fallbackRef,
  progress,
  onClose,
}: PrintCatalogProps) {
  const { language } = useLanguage();
  const [scope, setScope] = useState<
    'owned' | 'visible' | 'all' | 'collection'
  >(collection ? 'collection' : 'owned');
  const [bgg, setBgg] = useState<ReadonlyMap<string, BggGame>>(
    () => progress?.bgg ?? new Map(),
  );
  const [unmatched, setUnmatched] = useState<ReadonlyMap<string, string>>(
    () => progress?.unmatched ?? new Map(),
  );
  const close = () => onClose({ bgg, unmatched });
  const dialog = useModalDialog({ onClose: close, openerRef, fallbackRef });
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
  const localById = imported
    ? new Map(games.map((game) => [game.id, game]))
    : undefined;
  const entries = selected.map((game) => ({
    game,
    facts: getPrintFacts(game, imported ? undefined : bgg.get(game.id)),
    bgg: imported ? undefined : bgg.get(game.id),
    importedBggId:
      imported && usesImportedData(game, localById?.get(game.id))
        ? game.bggId
        : undefined,
  }));
  const detailPages = Array.from(
    { length: Math.ceil(entries.length / 2) },
    (_, index) => entries.slice(index * 2, index * 2 + 2),
  );
  const pending = selected.filter(
    (game) =>
      !imported &&
      needsBgg(game) &&
      !bgg.has(game.id) &&
      !unmatched.has(game.id),
  );

  useEffect(() => () => lookup.current?.abort(), []);

  const completeWithBgg = async () => {
    const controller = new AbortController();
    lookup.current = controller;
    setLoading(true);
    let matched = selected.filter((game) => bgg.has(game.id)).length;
    const unresolved = new Map(unmatched);
    const failed: string[] = [];
    try {
      for (const [index, game] of pending.entries()) {
        if (controller.signal.aborted) return;
        const progress = `${game.title} (${index + 1} av ${pending.length})`;
        const lastFailure = failed.at(-1);
        setStatus(
          `Söker på BoardGameGeek – ${progress}. ${matched} träffar.${lastFailure ? ' Kunde inte hämta ' + lastFailure + '.' : ''}`,
        );
        const response = await lookupGame(
          game.id,
          controller.signal,
          (reason) => setStatus(`${progress}. ${reason} ${matched} träffar.`),
        );
        if (controller.signal.aborted) return;
        const result: BggResponse | undefined = await response
          ?.json()
          .catch(() => undefined);
        if (controller.signal.aborted) return;
        if (response?.status === 404 || (response?.ok && !result)) {
          setStatus(
            'BGG-rutten saknas. Kör npm run dev lokalt eller öppna appen på Netlify.',
          );
          return;
        }
        if (
          result?.error === 'bgg-authorization' ||
          result?.error === 'not-configured'
        ) {
          setStatus(
            result.error === 'bgg-authorization'
              ? 'BoardGameGeek avvisade API-token. Kontrollera att token är godkänd och uppdaterad.'
              : 'BGG saknar inställningar. Ange BGG_API_TOKEN och BGG_BADGE_URL i .env.local eller Netlify.',
          );
          return;
        }
        if (response?.status === 429) {
          setStatus(
            `BGG begränsar fortfarande trafiken för ${game.title}. ${matched} träffar finns kvar. Försök igen senare för att fortsätta.`,
          );
          return;
        }
        if (!response?.ok || !result) {
          const reason =
            result?.error === 'timeout'
              ? 'tidsgränsen överskreds'
              : result?.error === 'invalid-xml'
                ? 'ogiltigt XML-svar'
                : response
                  ? 'HTTP ' + response.status
                  : 'nätverksfel';
          failed.push(`${game.title} (${reason})`);

          continue;
        }
        if (result.game) {
          const data = result.game;
          setBgg((previous) => new Map(previous).set(game.id, data));
          matched++;
        } else {
          unresolved.set(game.id, result.reason ?? 'missing');
          setUnmatched(new Map(unresolved));
        }
      }
      const ambiguous = selected
        .filter((g) => unresolved.get(g.id) === 'ambiguous')
        .map((g) => g.title);
      const missing = selected.filter(
        (g) => unresolved.get(g.id) === 'missing',
      ).length;
      setStatus(
        `BGG klart. ${matched} träffar, ${missing} utan träff och ${failed.length} hämtningsfel.${failed.length ? ' Kunde inte hämta ' + failed.join(', ') + '. Försök igen för att hämta dessa spel.' : ''}${ambiguous.length ? ' Flera träffar för ' + ambiguous.join(', ') + '.' : ''}`,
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
          <button type="button" onClick={close}>
            Stäng
          </button>
          <label>
            Spel
            <select
              value={scope}
              disabled={loading}
              onChange={(event) => {
                setStatus('');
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
          <div className={styles.bggAction}>
            <button
              type="button"
              disabled={!pending.length || loading || printing}
              onClick={() => void completeWithBgg()}
            >
              Fyll i från BGG
            </button>
            <BggBadge className={styles.bggBadge} />
          </div>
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
        <CatalogStats entries={entries} />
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
