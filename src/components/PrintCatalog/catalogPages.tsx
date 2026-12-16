import { useState, type CSSProperties } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import type { Game } from '../../types/game';
import getTagColor from '../../utils/getTagColor';
import {
  getCarouselStill,
  getCoverImage,
  getHeroImage,
} from '../../utils/gameImages';
import { useGameDescription } from '../GameDescription/GameDescription';
import Icon from '../Icon/Icon';
import GameImage from '../GameImage/GameImage';
import styles from './PrintCatalog.module.css';

type CatalogFacts = Pick<
  Game,
  | 'playersMin'
  | 'playersMax'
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
    !game.mechanics.length ||
    game.publishedYear === undefined ||
    [
      game.playersMin,
      game.playersMax,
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

export function CatalogIndex({ entries }: { entries: Entry[] }) {
  return (
    <section className={styles.sheet}>
      <h2 className={styles.pageTitle}>Spelregister</h2>
      <table className={styles.index}>
        <thead>
          <tr>
            <th>Titel</th>
            <th>Betyg</th>
            <th>Komplexitet</th>
            <th>Spelare</th>
            <th>Tid</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(({ game, facts }) => (
            <tr key={game.id}>
              <th scope="row">
                <a href={`#print-game-${game.id}`}>{cardTitle(game)}</a>
              </th>
              <td>{facts.bggRating ?? missing}</td>
              <td>{facts.weight ?? missing}</td>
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
                {facts.minutes == null ? missing : `${facts.minutes} min`}
              </td>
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
) {
  const counts = new Map<string, number>();
  for (const { facts } of entries) {
    for (const name of new Set(facts[field] ?? []))
      counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'sv'))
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
            <span className={styles.srOnly}>{counts[index]} spel</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CatalogStats({ entries }: { entries: Entry[] }) {
  const lists = [
    ['designers', 'Vanligaste designers'],
    ['artists', 'Vanligaste illustratörer'],
    ['publishers', 'Vanligaste utgivare'],
  ] as const;
  return (
    <section className={styles.sheet}>
      <h2 className={styles.pageTitle}>Spelstatistik</h2>
      <div className={styles.stats}>
        <div>
          <h3>Antal spel</h3>
          <span className={styles.count}>{entries.length}</span>
        </div>
        {lists.map(([field, title]) => {
          const values = mostCommon(entries, field);
          return (
            <div key={field}>
              <h3>{title}</h3>
              {values.length ? (
                <ul>
                  {values.map(([name, count]) => (
                    <li key={name}>
                      {name} [{count}]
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
        title="Betygsfördelning"
        values={entries.map((e) => e.facts.bggRating)}
        limits={[4, 6, 7, 8]}
        labels={['<4', '4–<6', '6–<7', '7–<8', '8–10']}
      />
      <Distribution
        title="Komplexitetsfördelning"
        values={entries.map((e) => e.facts.weight)}
        limits={[1.5, 2.5, 3.5, 4.5]}
        labels={['Lätt', 'Medellätt', 'Medel', 'Medeltungt', 'Tungt']}
      />
    </section>
  );
}

function printCopy(text: string, language: string) {
  const sentences = new Intl.Segmenter(language, { granularity: 'sentence' });
  const first = sentences.segment(text)[Symbol.iterator]().next()
    .value?.segment;
  const lead = first?.trim();
  const body = first ? text.slice(first.length).trim() : text;
  if (!lead || lead.length > 150 || !body) return { body: excerpt(text, 410) };
  return { lead, body: excerpt(body, 350) };
}

function excerpt(text: string, limit: number) {
  return text.length > limit
    ? `${text
        .slice(0, limit + 1)
        .replace(/\s+\S*$/, '')
        .trimEnd()}…`
    : text;
}

function formatMetadata(values: string[] | undefined, limit: number) {
  return values
    ?.map((value) => value.trim())
    .filter(Boolean)
    .slice(0, limit)
    .join(', ');
}

export function PrintCard({ game, facts, bgg, importedBggId }: Entry) {
  const { tagLabel, t } = useLanguage();
  const local = useGameDescription(game, 'summary');
  const description = local.text.trim()
    ? {
        ...printCopy(local.text.trim(), local.language),
        language: local.language,
      }
    : {
        ...printCopy(bgg?.description?.replace(/\s+/g, ' ').trim() ?? '', 'en'),
        language: 'en',
      };
  const body = description.body?.trimStart() ?? '';
  const initial = new Intl.Segmenter(description.language)
    .segment(body)
    [Symbol.iterator]()
    .next().value?.segment;
  const supplemented =
    bgg &&
    (Object.entries(getPrintFacts(game)).some(
      ([key, value]) => value !== facts[key as keyof CatalogFacts],
    ) ||
      (!game.mechanics.length && !!bgg.mechanics?.length) ||
      (!local.text.trim() && !!bgg.description?.trim()));
  const sourceId =
    importedBggId ??
    (supplemented ? bgg.id : game.bggMetadata ? game.bggId : undefined);
  const gameType = game.gameTypes[0];
  const metadata = [
    ['Utgivet', facts.publishedYear],
    ['Utgivare', formatMetadata(facts.publishers, 1)],
    ['Designer', formatMetadata(facts.designers, 2)],
    ['Illustratör', formatMetadata(facts.artists, 2)],
    ['Tema', formatMetadata(facts.themes, 1)],
    [
      'Mekanik',
      (game.mechanics.length ? game.mechanics.map(tagLabel) : bgg?.mechanics)
        ?.slice(0, 3)
        .join(', '),
    ],
  ];
  return (
    <article id={`print-game-${game.id}`} className={styles.card}>
      <Banner game={game} className={styles.banner} />
      <header className={styles.cardTitle}>
        <h2>{cardTitle(game)}</h2>
        <div className={styles.quickFacts}>
          <span>
            <Icon name="people" size={16} />
            <span className={styles.srOnly}>Spelare </span>
            {playersLabel(facts)}
          </span>
          {facts.minutes != null && (
            <span>
              <Icon name="clock" size={16} />
              <span className={styles.srOnly}>Speltid </span>
              {facts.minutes} min
            </span>
          )}
        </div>
      </header>
      {description.lead && (
        <p className={styles.lead} lang={description.language}>
          {description.lead}
        </p>
      )}
      <div className={styles.cardBody}>
        <dl className={styles.metadata}>
          {metadata.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || missing}</dd>
            </div>
          ))}
        </dl>
        <div className={styles.description}>
          {initial && (
            <p className={styles.bodyCopy} lang={description.language}>
              <span className={styles.initial}>{initial}</span>
              {body.slice(initial.length)}
            </p>
          )}
          {game.descriptionStatus === 'draft' && (
            <p className={styles.source}>{t('draftDescription')}</p>
          )}
          {sourceId && (
            <p className={styles.source}>
              Kompletterande uppgifter från{' '}
              <a href={`https://boardgamegeek.com/boardgame/${sourceId}`}>
                BoardGameGeek
              </a>
            </p>
          )}
        </div>
        <aside className={styles.scorePanel} aria-label="Typ och betyg">
          {gameType && (
            <div>
              <span className={styles.scoreLabel}>Typ</span>
              <div
                className={styles.typeBadge}
                style={{ backgroundColor: getTagColor(gameType) }}
              >
                {tagLabel(gameType)}
              </div>
            </div>
          )}
          <dl className={styles.scorePair}>
            <div>
              <dt>Betyg</dt>
              <dd>{facts.bggRating ?? missing}</dd>
            </div>
            <div>
              <dt>Komplexitet</dt>
              <dd>{facts.weight ?? missing}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </article>
  );
}
