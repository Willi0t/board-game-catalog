import { XMLParser, XMLValidator } from 'fast-xml-parser';
import games from '../../src/games.json' with { type: 'json' };

export const config = {
  path: '/api/catalog-bgg',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  processEntities: true,
  isArray: (name) => name === 'item' || name === 'name' || name === 'link',
});
const catalog = new Map(games.map((game) => [game.id, game]));

async function bggRequest(endpoint, params, token) {
  const url = new URL(endpoint, 'https://boardgamegeek.com/xmlapi2/');
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/xml' },
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok || response.status === 202)
    throw new Error('BGG unavailable');
  const xml = await response.text();
  if (xml.includes('<!DOCTYPE') || XMLValidator.validate(xml) !== true) {
    throw new Error('Invalid BGG response');
  }
  return parser.parse(xml).items?.item ?? [];
}

function positive(value) {
  const number = Number(value?.['@_value']);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

function normalize(title) {
  return title.normalize('NFKC').trim().toLowerCase();
}

function linkedNames(item, type) {
  const names = item.link
    ?.filter((link) => link['@_type'] === type)
    .map((link) => link['@_value'])
    .filter(Boolean);
  return names?.length ? names : undefined;
}

export default async function handler(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405 });
  const game = catalog.get(new URL(request.url).searchParams.get('game'));
  if (!game) return Response.json({ error: 'unknown-game' }, { status: 404 });

  const token = process.env.BGG_API_TOKEN?.trim();
  const badge = process.env.BGG_BADGE_URL?.trim();
  if (!token || !badge?.startsWith('https://')) {
    return Response.json({ error: 'not-configured' }, { status: 503 });
  }

  try {
    let id = game.bggId;
    if (!Number.isSafeInteger(id) || id < 1) {
      const results = await bggRequest(
        'search',
        {
          query: game.title,
          type: 'boardgame',
          exact: '1',
        },
        token,
      );
      const matches = results.filter((item) =>
        item.name?.some(
          (name) => normalize(name['@_value'] ?? '') === normalize(game.title),
        ),
      );
      if (matches.length !== 1) return Response.json({ game: null });
      id = Number(matches[0]['@_id']);
      if (!Number.isSafeInteger(id) || id < 1)
        return Response.json({ game: null });
    }

    const results = await bggRequest(
      'thing',
      { id: String(id), stats: '1' },
      token,
    );
    const item = results.find((result) => Number(result['@_id']) === id);
    if (!item) return Response.json({ game: null });
    const rating = item.statistics?.ratings;
    return Response.json(
      {
        badge,
        game: {
          id,
          publishedYear: positive(item.yearpublished),
          publishers: linkedNames(item, 'boardgamepublisher'),
          designers: linkedNames(item, 'boardgamedesigner'),
          artists: linkedNames(item, 'boardgameartist'),
          themes: linkedNames(item, 'boardgamecategory'),
          playersMin: positive(item.minplayers),
          playersMax: positive(item.maxplayers),
          minutes: positive(item.playingtime),
          weight: positive(rating?.averageweight),
          bggRating: positive(rating?.average),
          ...(game.description?.trim() || typeof item.description !== 'string'
            ? {}
            : { description: item.description }),
        },
      },
      { headers: { 'Cache-Control': 'public, max-age=3600' } },
    );
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 502 });
  }
}
