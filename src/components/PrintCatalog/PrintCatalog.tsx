import BggBadge from '../BggBadge/BggBadge';
import { lookupGame } from './lookupGame';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useLanguage } from '../../i18n/LanguageContext';
import useModalDialog from '../../hooks/useModalDialog';
import type { Game } from '../../types/game';
import {
  CoverCollage,
  CatalogIndex,
  CatalogStats,
  getPrintFacts,
  indexPageCount,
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
  const { language, t } = useLanguage();
  const [scope, setScope] = useState<
    'owned' | 'visible' | 'all' | 'collection'
  >(collection ? 'collection' : 'all');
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
  // Cover and statistics each occupy one page in addition to the index.
  const firstGamePage = indexPageCount(entries.length) + 3;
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
    const matchCount = (count: number) =>
      t(count === 1 ? 'catalogBggMatchesOne' : 'catalogBggMatchesMany', count);
    const list = new Intl.ListFormat(language);
    const secondsFormat = new Intl.NumberFormat(language, {
      style: 'unit',
      unit: 'second',
      unitDisplay: 'long',
    });
    let matched = selected.filter((game) => bgg.has(game.id)).length;
    const unresolved = new Map(unmatched);
    const failed: string[] = [];
    try {
      for (const [index, game] of pending.entries()) {
        if (controller.signal.aborted) return;
        const progress = t(
          'catalogBggGameProgress',
          game.title,
          index + 1,
          pending.length,
        );
        const lastFailure = failed.at(-1);
        setStatus(
          [
            t('catalogBggSearching', progress, matchCount(matched)),
            lastFailure && t('catalogBggGameFailed', lastFailure),
          ]
            .filter(Boolean)
            .join(' '),
        );
        const response = await lookupGame(
          game.id,
          controller.signal,
          (limited, seconds) =>
            setStatus(
              [
                `${progress}.`,
                t(
                  limited ? 'catalogBggWaitLimited' : 'catalogBggWaitTemporary',
                  secondsFormat.format(seconds),
                ),
                matchCount(matched),
              ].join(' '),
            ),
        );
        if (controller.signal.aborted) return;
        const result: BggResponse | undefined = await response
          ?.json()
          .catch(() => undefined);
        if (controller.signal.aborted) return;
        if (response?.status === 404 || (response?.ok && !result)) {
          setStatus(t('catalogBggRouteMissing'));
          return;
        }
        if (
          result?.error === 'bgg-authorization' ||
          result?.error === 'not-configured'
        ) {
          setStatus(
            result.error === 'bgg-authorization'
              ? t('bggAuthorization')
              : t('bggNotConfigured'),
          );
          return;
        }
        if (response?.status === 429) {
          setStatus(
            t('catalogBggStillLimited', game.title, matchCount(matched)),
          );
          return;
        }
        if (!response?.ok || !result) {
          const reason =
            result?.error === 'timeout'
              ? t('bggTimeout')
              : result?.error === 'invalid-xml'
                ? t('bggInvalidXml')
                : response
                  ? 'HTTP ' + response.status
                  : t('bggNetwork');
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
        [
          t('catalogBggComplete', matchCount(matched), missing, failed.length),
          failed.length > 0 && t('catalogBggGameFailed', list.format(failed)),
          failed.length > 0 && t('catalogBggRetryRemaining'),
          ambiguous.length > 0 &&
            t('catalogBggAmbiguous', list.format(ambiguous)),
        ]
          .filter(Boolean)
          .join(' '),
      );
    } catch {
      if (!controller.signal.aborted) setStatus(t('catalogBggInterrupted'));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const print = async () => {
    setPrinting(true);
    try {
      await document.fonts.ready;
      while (content.current) {
        const images = Array.from(content.current.querySelectorAll('img'));
        await Promise.allSettled(images.map((img) => img.decode()));
        // A failed source can be replaced by a new fallback image.
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        const currentImages = Array.from(
          content.current?.querySelectorAll('img') ?? [],
        );
        if (
          currentImages.length === images.length &&
          currentImages.every(
            (img, index) => img === images[index] && img.complete,
          )
        )
          break;
      }
      if (content.current) window.print();
    } finally {
      setPrinting(false);
    }
  };

  return createPortal(
    <dialog
      {...dialog}
      className={styles.catalog}
      aria-label={t('catalogDialog')}
    >
      <div className={styles.toolbar}>
        <div className={styles.controls}>
          <button type="button" onClick={close}>
            {t('close')}
          </button>
          <label>
            {t('catalogGames')}
            <select
              value={scope}
              disabled={loading || printing}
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
              <option value="owned">{t('catalogOwned')}</option>
              <option value="visible">{t('catalogVisible')}</option>
              <option value="all">
                {t('allGames')} ({games.length})
              </option>
            </select>
          </label>
          <div className={styles.bggAction}>
            <button
              type="button"
              disabled={!pending.length || loading || printing}
              onClick={() => void completeWithBgg()}
            >
              {t('catalogFillBgg')}
            </button>
            <BggBadge className={styles.bggBadge} />
          </div>
          {loading && (
            <button
              type="button"
              onClick={() => {
                lookup.current?.abort();
                setLoading(false);
                setStatus(t('catalogBggCanceled'));
              }}
            >
              {t('catalogCancelBgg')}
            </button>
          )}
          <button
            className={styles.primary}
            type="button"
            disabled={!selected.length || loading || printing}
            onClick={() => void print()}
          >
            {t(printing ? 'catalogPreparing' : 'catalogSavePdf')}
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
          <h1 className={styles.pageTitle}>{t('catalogTitle')}</h1>
          <div className={styles.coverMeta}>
            <span>
              <strong>{t('catalogDate')}</strong>{' '}
              {new Intl.DateTimeFormat(language, { dateStyle: 'long' }).format(
                new Date(),
              )}
            </span>
            <span>
              <strong>{t('collection')}</strong>{' '}
              {collection && (scope === 'collection' || scope === 'visible')
                ? collection.name
                : 'Spelhyllan'}
            </span>
            <span>
              <strong>{t('catalogGames')}</strong> {selected.length}
            </span>
          </div>
          <CoverCollage games={selected} />
        </section>
        <CatalogIndex entries={entries} firstGamePage={firstGamePage} />
        <CatalogStats entries={entries} />
        {entries.map((entry, index) => (
          <PrintCard
            key={entry.game.id}
            {...entry}
            page={firstGamePage + index}
          />
        ))}
      </div>
    </dialog>,
    document.body,
  );
}
