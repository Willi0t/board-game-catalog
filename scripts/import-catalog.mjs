import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import matches from './catalog-matches.json' with { type: 'json' };
import { bggFillFields } from '../src/types/game.ts';

const importedFields = [
  'playersMin',
  'playersMax',
  'bestWith',
  'weight',
  'playerInteraction',
  'mechanics',
  'gameTypes',
  'upcoming',
];

const playTimeFields = ['minutes', 'minMinutes', 'maxMinutes'];
const isPlayTime = (value) => Number.isFinite(value) && value > 0;
const isEmpty = (value) => value == null || value === '';

/** The fields scripts/bgg-fill.mjs filled from BGG. */
function bggFields(game) {
  const metadata = game?.bggMetadata;
  return new Set(
    typeof metadata === 'object' && metadata !== null ? metadata.fields : [],
  );
}

export function normalizeGameTypes(tags) {
  return [
    ...new Set(
      tags.map((tag) =>
        ['party', 'paty'].includes(tag.toLowerCase())
          ? 'Party'
          : tag.toLowerCase() === 'social'
            ? 'Social'
            : tag,
      ),
    ),
  ];
}

export function mergeCatalog(existing, source) {
  if (source.games.length !== matches.length)
    throw new Error('Importen och matchningslistan har olika antal poster.');
  const ids = new Set();
  const sourceRows = new Set();
  const originalById = new Map(existing.map((game) => [game.id, game]));
  const imported = source.games.map((row) => {
    const match = matches.find((match) => match.sourceTitle === row.title);
    if (
      !match ||
      match.sourceRow !== row.sourceRow ||
      ids.has(match.id) ||
      sourceRows.has(row.sourceRow)
    )
      throw new Error(`Ogiltig eller dubbel matchning: ${row.title}`);
    ids.add(match.id);
    sourceRows.add(row.sourceRow);
    const original = originalById.get(match.id);
    const game = original
      ? { ...original }
      : {
          id: match.id,
          title: match.displayTitle ?? row.title,
          edition: '',
          category: 'Övrigt',
          accent: '#815467',
          tint: '#eadce2',
          description: '',
          placeholderTheme: 'castle-rose',
        };
    if (match.displayTitle) game.title = match.displayTitle;
    if (match.displayEdition !== undefined) game.edition = match.displayEdition;
    // Values filled from BGG survive an empty Sheets cell; a real Sheets
    // value wins and is no longer counted as a BGG value.
    const fromBgg = bggFields(original);
    const keepsBgg = (field, value) =>
      fromBgg.has(field) &&
      isEmpty(value) &&
      !isEmpty(original[field]) &&
      original.metadataStatus !== 'placeholder';
    for (const field of importedFields)
      if (keepsBgg(field, row[field])) game[field] = original[field];
      else {
        game[field] = row[field];
        if (!isEmpty(row[field])) fromBgg.delete(field);
      }
    // Terraforming Mars has a locally approved score; an empty Sheets cell must not erase it.
    if (
      match.id === 'terraforming' &&
      row.playerInteraction == null &&
      original?.playerInteraction != null
    )
      game.playerInteraction = original.playerInteraction;
    game.gameTypes = normalizeGameTypes(row.gameTypes);
    // A real Sheets time wins, but an empty cell never erases a known time
    // (such as one fetched from BGG). Legacy placeholder times were demo
    // content and are never promoted to facts.
    const knownTimes = original && original.metadataStatus !== 'placeholder';
    for (const field of playTimeFields) {
      if (isPlayTime(row[field])) fromBgg.delete(field);
      game[field] = isPlayTime(row[field])
        ? row[field]
        : knownTimes && isPlayTime(original[field])
          ? original[field]
          : null;
    }
    game.descriptionStatus =
      original?.descriptionStatus ??
      (original?.description ? 'draft' : 'missing');
    if (row.description !== undefined && !original?.description) {
      game.description = row.description;
      if (row.description) {
        game.descriptionLanguage = 'en';
        game.descriptionStatus = 'complete';
      }
    }
    if (row.bggRating !== undefined && !keepsBgg('bggRating', row.bggRating)) {
      if (isEmpty(row.bggRating)) delete game.bggRating;
      else {
        game.bggRating = row.bggRating;
        fromBgg.delete('bggRating');
      }
    }
    if (typeof original?.bggMetadata === 'object')
      game.bggMetadata = fromBgg.size
        ? { fields: bggFillFields.filter((field) => fromBgg.has(field)) }
        : true;
    game.metadataStatus = 'catalog-import';
    if (row.expansions !== undefined) {
      if (row.expansions.length) game.expansions = [...new Set(row.expansions)];
      else delete game.expansions;
    }
    game.catalogMetadata = {
      sourceRow: row.sourceRow,
      sourceTitle: row.title,
      importedAt: row.importedAt ?? source.source.exportedAt,
      // Preserve existing edition/data caveats when availability alone changes.
      preliminary:
        original?.catalogMetadata?.preliminary ??
        (row.upcoming || row.title === 'Parlay'),
      editionMatch:
        row.title === 'Parlay' ? 'provisional' : 'not-independently-verified',
    };
    return game;
  });
  const byId = new Map(imported.map((game) => [game.id, game]));
  // Preserve collection order and local content for entries outside the export.
  const result = existing.map((game) => {
    if (byId.has(game.id)) return byId.get(game.id);
    if (game.metadataStatus !== 'placeholder') return { ...game };
    return {
      ...game,
      playersMin: null,
      playersMax: null,
      weight: null,
      minutes: null,
      minMinutes: null,
      maxMinutes: null,
      bestWith: null,
      playerInteraction: null,
      mechanics: [],
      gameTypes: [],
      descriptionStatus: 'draft',
    };
  });
  for (const game of imported)
    if (!originalById.has(game.id)) result.push(game);
  if (new Set(result.map((game) => game.id)).size !== result.length)
    throw new Error('Dubbla katalog-id:n.');
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = JSON.parse(
    fs.readFileSync(process.argv[2] ?? 'catalog-data.json', 'utf8'),
  );
  const existing = JSON.parse(fs.readFileSync('src/games.json', 'utf8'));
  const games = mergeCatalog(existing, source);
  fs.writeFileSync('src/games.json', JSON.stringify(games, null, 2) + '\n');
  fs.writeFileSync(
    'src/catalogMetadata.json',
    JSON.stringify(
      { source: source.source, dataQuality: source.dataQuality },
      null,
      2,
    ) + '\n',
  );
  console.log(
    `${source.games.length} importerade poster; ${source.games.filter((game) => game.upcoming).length} kommande; ${games.length} katalogposter totalt.`,
  );
}
