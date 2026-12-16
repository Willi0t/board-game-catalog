import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { Game } from '../../types/game';
import { resolveGameColors } from '../../constants/placeholderThemes';
import { withContrast } from '../../utils/coverTheme';
import BggRating from '../BggRating/BggRating';
import GameFacts from '../GameFacts/GameFacts';
import factsStyles from '../GameFacts/GameFacts.module.css';
import GameStatus from '../GameStatus/GameStatus';
import { useShowsStatus } from '../../hooks/useOwnedCollection';
import {
  getCarouselStill,
  getCoverImage,
  getHeroImage,
} from '../../utils/gameImages';
import { useGameDescription } from '../GameDescription/GameDescription';
import GameImage from '../GameImage/GameImage';
import styles from './PrintCatalog.module.css';

type CatalogFacts = Pick<
  Game,
  | 'playersMin'
  | 'playersMax'
  | 'bestWith'
  | 'minutes'
  | 'weight'
  | 'bggRating'
  | 'publishedYear'
  | 'publishers'
  | 'designers'
  | 'artists'
  | 'themes'
>;
export type BggGame = Partial<CatalogFacts> & {
  id: number;
  mechanics?: string[];
  description?: string;
};

export function getPrintFacts(game: Game, bgg?: BggGame): CatalogFacts {
  return {
    playersMin: game.playersMin ?? bgg?.playersMin ?? null,
    playersMax: game.playersMax ?? bgg?.playersMax ?? null,
    bestWith: game.bestWith ?? bgg?.bestWith ?? null,
    minutes: game.minutes ?? bgg?.minutes ?? null,
    weight: game.weight ?? bgg?.weight ?? null,
    bggRating: game.bggRating ?? bgg?.bggRating,
    // An explicit null leaves the edition's year blank even when BGG lists a year for the base game.
    publishedYear:
      game.publishedYear === undefined
        ? bgg?.publishedYear
        : game.publishedYear,
    publishers: game.publishers?.length ? game.publishers : bgg?.publishers,
    designers: game.designers?.length ? game.designers : bgg?.designers,
    artists: game.artists?.length ? game.artists : bgg?.artists,
    themes: game.themes?.length ? game.themes : bgg?.themes,
  };
}

export function needsBgg(game: Game) {
  return (
    !game.description.trim() ||
    !(game.mechanics.length || game.otherMechanics?.length) ||
    game.publishedYear === undefined ||
    [
      game.playersMin,
      game.playersMax,
      game.bestWith,
      game.minutes,
      game.weight,
      game.bggRating,
    ].some((value) => value == null) ||
    [game.publishers, game.designers, game.artists, game.themes].some(
      (values) => !values?.length,
    )
  );
}

type Entry = {
  game: Game;
  facts: CatalogFacts;
  bgg?: BggGame;
  importedBggId?: number;
};
const playerColumns = [1, 2, 3, 4, 5, 6];
const missing = '–';

function playersLabel({ playersMin, playersMax }: CatalogFacts) {
  if (playersMin == null && playersMax == null) return missing;
  if (playersMin == null) return `≤ ${playersMax}`;
  if (playersMax == null) return `≥ ${playersMin}`;
  return playersMin === playersMax
    ? String(playersMin)
    : `${playersMin}–${playersMax}`;
}

function cardTitle(game: Game) {
  return [game.title, game.edition].filter(Boolean).join(': ');
}

export function Banner({ game, className }: { game: Game; className: string }) {
  const { t } = useLanguage();
  const hero = getCarouselStill(getHeroImage(game, t));
  return (
    <div
      className={`${styles.bannerFrame} ${className}`}
      data-cover-fallback={!hero.src}
    >
      <GameImage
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
  );
}

function DetailBanner({ game }: { game: Game }) {
  const { t } = useLanguage();
  const cover = getCoverImage(game, t);
  const hero = getCarouselStill(getHeroImage(game, t));
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  // Imported BGG covers can also be stored as the hero for use in the app.
  const hasBanner =
    !!hero.src && hero.src !== cover.src && !failed.has(hero.src);
  const image = hasBanner ? hero : cover;
  const src = image.src;
  if (!src || failed.has(src)) return null;

  return (
    <div className={`${styles.bannerFrame} ${styles.banner}`}>
      <img
        key={src}
        className={styles.detailBannerImage}
        src={src}
        alt={image.alt || t('imageFor', image.title, game.title)}
        loading="eager"
        onError={() => setFailed((previous) => new Set(previous).add(src))}
      />
      {hasBanner && game.bannerLogo && (
        <img
          className={styles.logo}
          src={game.bannerLogo.src}
          alt={game.bannerLogo.alt}
        />
      )}
    </div>
  );
}

function CollageCover({ game }: { game: Game }) {
  const { t } = useLanguage();
  const [aspect, setAspect] = useState(0.78);
  const image = getCoverImage(game, t);
  return (
    <div
      className={styles.mosaicTile}
      data-orientation="cover"
      style={{ '--tile-ratio': aspect } as CSSProperties}
      onLoadCapture={({ target }) => {
        if (target instanceof HTMLImageElement && target.naturalHeight) {
          setAspect(
            Math.min(
              1.25,
              Math.max(0.55, target.naturalWidth / target.naturalHeight),
            ),
          );
        }
      }}
    >
      <GameImage image={image} loading="eager" />
    </div>
  );
}

function CollageEdge({
  rows,
  side,
}: {
  rows: { tiles: Game[] }[];
  side: 'left' | 'right';
}) {
  return rows.slice(2).map(({ tiles }, index) => {
    const sourceRow = index + 2;
    const game =
      side === 'right' ? tiles[0] : (tiles[1] ?? rows[sourceRow + 1]?.tiles[0]);
    if (!game) return null;
    return (
      <div
        key={sourceRow}
        className={styles.mosaicEdge}
        data-side={side}
        style={{ '--source-row': sourceRow } as CSSProperties}
        aria-hidden="true"
      >
        <CollageCover game={game} />
      </div>
    );
  });
}

export function CoverCollage({ games }: { games: Game[] }) {
  const rows: { banner: boolean; tiles: Game[] }[] = [];
  for (let start = 0; start < games.length;) {
    const remaining = games.length - start;
    const banner =
      (rows.length % 2 === 0 || remaining <= 3) &&
      !!games[start].hero &&
      games[start].hero !== games[start].cover;
    const capacity = banner
      ? rows.length % 4 === 2
        ? 2
        : 3
      : rows.length % 4 === 1
        ? 5
        : 4;
    // Leave at least two games for the last row when a full row would leave one.
    const size =
      capacity > 2 && remaining === capacity + 1 ? capacity - 1 : capacity;
    const tiles = games.slice(start, start + size);
    rows.push({ banner, tiles });
    start += tiles.length;
  }

  return (
    <div className={styles.mosaicSpace}>
      <div className={styles.mosaic}>
        {rows.map(({ banner, tiles }, index) => (
          <div className={styles.mosaicRow} key={tiles[0].id}>
            {tiles.map((game, index) =>
              banner && index === 0 ? (
                <Banner
                  className={`${styles.mosaicTile} ${styles.mosaicBanner}`}
                  game={game}
                  key={game.id}
                />
              ) : (
                <CollageCover game={game} key={game.id} />
              ),
            )}
            {index === 1 && <CollageEdge rows={rows} side="right" />}
            {index === 3 && <CollageEdge rows={rows} side="left" />}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The catalog's first page: title, date, collection and the collage. */
export function CatalogCover({
  games,
  count = games.length,
  collectionName,
}: {
  games: Game[];
  /** The number of games in the catalog, when only some are drawn. */
  count?: number;
  collectionName: string;
}) {
  const { language, t } = useLanguage();
  return (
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
          <strong>{t('collection')}</strong> {collectionName}
        </span>
        <span>
          <strong>{t('catalogGames')}</strong>{' '}
          {new Intl.NumberFormat(language).format(count)}
        </span>
      </div>
      <CoverCollage games={games} />
    </section>
  );
}

const indexRowMm = 8;
const indexHeadingMm = 16;

export function indexPageCount(count: number) {
  // A4 height less two 16 mm margins. Every page includes the table header.
  const bodyMm = 297 - 2 * 16;
  const first = Math.floor((bodyMm - indexHeadingMm - indexRowMm) / indexRowMm);
  const continuation = Math.floor((bodyMm - indexRowMm) / indexRowMm);
  return 1 + Math.max(0, Math.ceil((count - first) / continuation));
}

export function CatalogIndex({
  entries,
  firstGamePage,
}: {
  entries: Entry[];
  firstGamePage: number;
}) {
  const { t, language } = useLanguage();
  const format = new Intl.NumberFormat(language);
  return (
    <section
      className={`${styles.sheet} ${styles.indexPage}`}
      aria-labelledby="print-index-title"
      style={
        {
          '--index-row-height': `${indexRowMm}mm`,
          '--index-heading-height': `${indexHeadingMm}mm`,
        } as CSSProperties
      }
    >
      <h2 className={styles.pageTitle} id="print-index-title">
        {t('catalogIndex')}
      </h2>
      <table className={styles.index}>
        <thead>
          <tr>
            <th>{t('catalogGameTitle')}</th>
            <th>{t('catalogRating')}</th>
            <th>{t('complexity')}</th>
            <th>{t('players')}</th>
            <th>{t('catalogTime')}</th>
            <th>{t('catalogPage')}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(({ game, facts }, index) => (
            <tr key={game.id}>
              <th scope="row">
                <a href={`#print-game-${game.id}`}>{cardTitle(game)}</a>
              </th>
              <td>
                {facts.bggRating == null
                  ? missing
                  : format.format(facts.bggRating)}
              </td>
              <td>
                {facts.weight == null ? missing : format.format(facts.weight)}
              </td>
              <td>
                <span className={styles.srOnly}>{playersLabel(facts)}</span>
                <span className={styles.playerColumns} aria-hidden="true">
                  {playerColumns.map((number) => (
                    <span
                      key={number}
                      data-available={
                        facts.playersMin != null &&
                        facts.playersMax != null &&
                        number >= facts.playersMin &&
                        number <= facts.playersMax
                      }
                    >
                      {number}
                    </span>
                  ))}
                  {facts.playersMax != null && facts.playersMax > 6 && (
                    <strong>+</strong>
                  )}
                </span>
              </td>
              <td>
                {facts.minutes == null
                  ? missing
                  : t('minutesValue', format.format(facts.minutes))}
              </td>
              <td>{format.format(firstGamePage + index)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function mostCommon(
  entries: Entry[],
  field: 'designers' | 'artists' | 'publishers',
  language: string,
) {
  const counts = new Map<string, number>();
  for (const { facts } of entries) {
    for (const name of new Set(facts[field] ?? []))
      counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], language))
    .slice(0, 5);
}

function Distribution({
  title,
  values,
  limits,
  labels,
}: {
  title: string;
  values: (number | null | undefined)[];
  limits: number[];
  labels: string[];
}) {
  const { t, language } = useLanguage();
  const format = new Intl.NumberFormat(language);
  const counts = labels.map(() => 0);
  for (const value of values) {
    if (value == null || value <= 0) continue;
    const index = limits.findIndex((limit) => value < limit);
    counts[index < 0 ? counts.length - 1 : index]++;
  }
  const ceiling = Math.max(1, ...counts);
  return (
    <section className={styles.distribution}>
      <h3>{title}</h3>
      <ul>
        {labels.map((label, index) => (
          <li key={label}>
            <div className={styles.barSlot}>
              <span
                className={styles.bar}
                style={{ height: `${(100 * counts[index]) / ceiling}%` }}
              />
            </div>
            <span>{label}</span>
            <span className={styles.srOnly}>
              {t(
                counts[index] === 1 ? 'catalogGamesOne' : 'catalogGamesMany',
                format.format(counts[index]),
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CatalogStats({ entries }: { entries: Entry[] }) {
  const { t, language } = useLanguage();
  const format = new Intl.NumberFormat(language);
  const lists = [
    ['designers', t('catalogTopDesigners')],
    ['artists', t('catalogTopArtists')],
    ['publishers', t('catalogTopPublishers')],
  ] as const;
  return (
    <section className={styles.sheet}>
      <h2 className={styles.pageTitle}>{t('catalogStats')}</h2>
      <div className={styles.stats}>
        <div>
          <h3>{t('catalogGameCount')}</h3>
          <span className={styles.count}>{format.format(entries.length)}</span>
        </div>
        {lists.map(([field, title]) => {
          const values = mostCommon(entries, field, language);
          return (
            <div key={field}>
              <h3>{title}</h3>
              {values.length ? (
                <ul>
                  {values.map(([name, count]) => (
                    <li key={name}>
                      {name} [{format.format(count)}]
                    </li>
                  ))}
                </ul>
              ) : (
                <span>{missing}</span>
              )}
            </div>
          );
        })}
      </div>
      <Distribution
        title={t('catalogRatingDistribution')}
        values={entries.map((e) => e.facts.bggRating)}
        limits={[4, 6, 7, 8]}
        labels={['<4', '4–<6', '6–<7', '7–<8', '8–10']}
      />
      <Distribution
        title={t('catalogComplexityDistribution')}
        values={entries.map((e) => e.facts.weight)}
        limits={[1.5, 2.5, 3.5, 4.5]}
        labels={(
          [
            'complexityLight',
            'complexityMediumLight',
            'complexityMedium',
            'complexityMediumHeavy',
            'complexityHeavy',
          ] as const
        ).map((key) => t(key))}
      />
    </section>
  );
}

function PrintDescription({
  text,
  language,
}: {
  text: string;
  language: string;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const box = frame.current;
    const paragraph = copy.current;
    if (!box || !paragraph) return;
    const lead =
      new Intl.Segmenter(language).segment(text)[Symbol.iterator]().next().value
        ?.segment ?? '';
    const dropCap = document.createElement('span');
    dropCap.className = styles.initial;
    dropCap.textContent = lead;
    const remainder = document.createTextNode('');
    paragraph.replaceChildren(dropCap, remainder);
    const setCopy = (end: number) => {
      dropCap.hidden = end === 0;
      remainder.data = text.slice(lead.length, end).trimEnd();
    };
    const boundaries = Array.from(
      new Intl.Segmenter(language, { granularity: 'sentence' }).segment(text),
      ({ segment, index }) => index + segment.length,
    );

    function fit() {
      if (!box || !paragraph) return;
      const available =
        box.clientHeight - parseFloat(getComputedStyle(box).paddingBlockStart);
      setCopy(text.length);
      if (paragraph.getBoundingClientRect().height <= available) return;
      // The paragraph is balanced across columns. Measure complete sentence
      // prefixes in place so the same font and column widths determine the cut.
      let low = 0;
      let high = boundaries.length;
      while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        setCopy(boundaries[middle - 1]);
        if (paragraph.getBoundingClientRect().height <= available) low = middle;
        else high = middle - 1;
      }
      setCopy(low ? boundaries[low - 1] : 0);
    }

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    observer.observe(paragraph);
    window.addEventListener('beforeprint', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('beforeprint', fit);
    };
  }, [text, language]);

  return (
    <div
      ref={frame}
      className={`${styles.descriptionFrame} ${factsStyles.divider}`}
    >
      <p
        className={styles.bodyCopy}
        ref={copy}
        lang={language}
        data-columns={text.length >= 650}
      />
    </div>
  );
}

export function PrintCard({
  game,
  facts,
  bgg,
  importedBggId,
  page,
}: Entry & { page: number }) {
  const { tagLabel, t, language: locale } = useLanguage();
  const showsStatus = useShowsStatus(game);
  const local = useGameDescription(game, 'full');
  const text = local.text.trim() || bgg?.description?.trim() || '';
  const language = local.text.trim() ? local.language : 'en';
  const ownMechanics = [
    ...game.mechanics.map(tagLabel),
    ...(game.otherMechanics ?? []),
  ];
  const supplemented =
    bgg &&
    (Object.entries(getPrintFacts(game)).some(
      ([key, value]) => value !== facts[key as keyof CatalogFacts],
    ) ||
      (!ownMechanics.length && !!bgg.mechanics?.length) ||
      (!local.text.trim() && !!bgg.description?.trim()));
  const sourceId =
    importedBggId ??
    (supplemented ? bgg.id : game.bggMetadata ? game.bggId : undefined);
  const playerCount = playersLabel(facts);
  const titleFacts = [
    playerCount !== missing
      ? t(
          playerCount === '1' ? 'playerCountSingle' : 'playerCountMany',
          playerCount,
        )
      : undefined,
    facts.publishedYear ?? undefined,
  ].filter((value) => value !== undefined);
  const mechanics = (ownMechanics.length ? ownMechanics : bgg?.mechanics)
    ?.map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(', ');
  const [sourceBefore, sourceAfter] = t('catalogBggSource').split('{0}');
  const pageLabel = new Intl.NumberFormat(locale).format(page);
  const { accent } = resolveGameColors(game);
  // The white initial needs 4.5:1 on its background; light accents get a
  // darker shade of their own hue there.
  const initial = withContrast(accent);
  return (
    <article
      id={`print-game-${game.id}`}
      className={`${styles.sheet} ${styles.card}`}
      style={
        {
          '--accent': accent,
          ...(initial === accent ? {} : { '--initial-background': initial }),
        } as CSSProperties
      }
    >
      <DetailBanner game={game} />
      <header className={styles.cardHeader}>
        <p className={styles.edition}>{game.edition || t('retailEdition')}</p>
        <div className={styles.cardTitle}>
          <h2>{game.title}</h2>
          <BggRating value={facts.bggRating} inline />
        </div>
        <div className={styles.quickFacts}>
          <GameStatus game={game} />
          {titleFacts.map((value, index) => (
            <span className={styles.headerFact} key={index}>
              {(showsStatus || index > 0) && <span aria-hidden="true">·</span>}
              {value}
            </span>
          ))}
        </div>
      </header>
      <GameFacts game={{ ...game, ...facts }} printLayout />
      <PrintDescription text={text} language={language} />
      {mechanics && (
        <dl className={styles.mechanics}>
          <dt>{t('mechanic')}</dt>
          <dd>{mechanics}</dd>
        </dl>
      )}
      <footer className={styles.cardFooter}>
        <div className={styles.source}>
          {game.descriptionStatus === 'draft' && <p>{t('draftDescription')}</p>}
          {sourceId && (
            <p>
              {sourceBefore}
              <a href={`https://boardgamegeek.com/boardgame/${sourceId}`}>
                BoardGameGeek
              </a>
              {sourceAfter}
            </p>
          )}
        </div>
        <span aria-label={t('catalogPageNumber', pageLabel)}>{pageLabel}</span>
      </footer>
    </article>
  );
}
