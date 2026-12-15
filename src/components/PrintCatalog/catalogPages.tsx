import { useLanguage } from '../../i18n/LanguageContext';
import type { Game } from '../../types/game';
import {
  getCarouselStill,
  getCoverImage,
  getHeroImage,
} from '../../utils/gameImages';
import GameDescription from '../GameDescription/GameDescription';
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
  description?: string;
};

export function getPrintFacts(game: Game, bgg?: BggGame): CatalogFacts {
  return {
    playersMin: game.playersMin ?? bgg?.playersMin ?? null,
    playersMax: game.playersMax ?? bgg?.playersMax ?? null,
    minutes: game.minutes ?? bgg?.minutes ?? null,
    weight: game.weight ?? bgg?.weight ?? null,
    bggRating: game.bggRating ?? bgg?.bggRating,
    publishedYear: game.publishedYear ?? bgg?.publishedYear,
    publishers: game.publishers?.length ? game.publishers : bgg?.publishers,
    designers: game.designers?.length ? game.designers : bgg?.designers,
    artists: game.artists?.length ? game.artists : bgg?.artists,
    themes: game.themes?.length ? game.themes : bgg?.themes,
  };
}

export function needsBgg(game: Game) {
  return (
    !game.description.trim() ||
    [
      game.playersMin,
      game.playersMax,
      game.minutes,
      game.weight,
      game.bggRating,
      game.publishedYear,
    ].some((value) => value == null) ||
    [game.publishers, game.designers, game.artists, game.themes].some(
      (values) => !values?.length,
    )
  );
}

type Entry = { game: Game; facts: CatalogFacts; bgg?: BggGame };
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

export function CatalogIndex({ entries }: { entries: Entry[] }) {
  const perPage = 25;
  return Array.from(
    { length: Math.ceil(entries.length / perPage) },
    (_, page) => {
      const rows = entries.slice(page * perPage, (page + 1) * perPage);
      return (
        <section className={styles.sheet} key={rows[0].game.id}>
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
              {rows.map(({ game, facts }) => (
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
    },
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

export function CatalogStats({
  entries,
  badge,
}: {
  entries: Entry[];
  badge?: string;
}) {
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
      {badge && (
        <footer className={styles.credit}>
          <a href="https://boardgamegeek.com/">
            <img src={badge} alt="Powered by BoardGameGeek" />
          </a>
        </footer>
      )}
    </section>
  );
}

export function PrintCard({ game, facts, bgg }: Entry) {
  const { tagLabel } = useLanguage();
  const metadata = [
    ['Utgivet', facts.publishedYear],
    ['Utgivare', facts.publishers?.slice(0, 2).join(', ')],
    ['Designer', facts.designers?.slice(0, 2).join(', ')],
    ['Illustratör', facts.artists?.slice(0, 2).join(', ')],
    ['Tema', facts.themes?.slice(0, 2).join(', ')],
    ['Mekanik', game.mechanics.slice(0, 2).map(tagLabel).join(', ')],
  ];
  return (
    <article id={`print-game-${game.id}`} className={styles.card}>
      <Banner game={game} className={styles.banner} />
      <header className={styles.cardTitle}>
        <h2>{cardTitle(game)}</h2>
        <p>Spelare {playersLabel(facts)}</p>
      </header>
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
          {game.description.trim() ? (
            <GameDescription game={game} maxCharacters={390} />
          ) : (
            bgg?.description && (
              <p className={styles.bggDescription} lang="en">
                {bgg.description}
              </p>
            )
          )}
          {bgg && (
            <p className={styles.source}>
              Källa till kompletterande uppgifter:{' '}
              <a href={`https://boardgamegeek.com/boardgame/${bgg.id}`}>
                BoardGameGeek
              </a>
            </p>
          )}
        </div>
        <dl className={styles.scores}>
          <div>
            <dt>Betyg</dt>
            <dd>{facts.bggRating ?? missing}</dd>
          </div>
          <div>
            <dt>Komplexitet</dt>
            <dd>{facts.weight ?? missing}</dd>
          </div>
          <div>
            <dt>Speltid</dt>
            <dd>{facts.minutes == null ? missing : `${facts.minutes} min`}</dd>
          </div>
        </dl>
      </div>
    </article>
  );
}
