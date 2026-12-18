import { XMLParser, XMLValidator } from 'fast-xml-parser';
import jpeg from 'jpeg-js';
import { convertIndexedToRgb, decode as decodePng } from 'fast-png';
import { themeFromPixels } from '../../src/utils/coverTheme.ts';
import games from '../../src/games.json' with { type: 'json' };

export const config = {
  path: '/api/catalog-bgg',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  processEntities: true,
  // Repeated elements stay arrays even when BGG returns only one of them.
  isArray: (name) =>
    ['item', 'name', 'link', 'poll', 'results', 'result'].includes(name),
});
// Fewer community votes than this leave "best with" unknown.
export const MIN_BEST_WITH_VOTES = 10;
const catalog = new Map(games.map((game) => [game.id, game]));

export class BggResponseError extends Error {
  constructor(status, retryAfter) {
    super(`BGG HTTP ${status}`);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export async function bggRequest(endpoint, params, token, gameId) {
  const started = Date.now();
  let response;
  let failure = null;
  let retryAfter = null;
  try {
    const url = new URL(endpoint, 'https://boardgamegeek.com/xmlapi2/');
    url.search = new URLSearchParams(params);
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/xml' },
      signal: AbortSignal.timeout(15000),
    });
    const header = response.headers.get('retry-after');
    if (
      header &&
      (/^\d{1,10}$/.test(header) || Number.isFinite(Date.parse(header)))
    )
      retryAfter = header;
    if (!response.ok || response.status === 202)
      throw new BggResponseError(response.status, retryAfter);
    const xml = await response.text();
    failure = 'invalid-xml';
    if (xml.includes('<!DOCTYPE') || XMLValidator.validate(xml) !== true) {
      throw new Error('Invalid BGG response');
    }
    const parsed = parser.parse(xml);
    if (endpoint === 'collection' && (parsed.errors || parsed.error))
      throw new BggResponseError(404);
    const items = parsed.items;
    if (items === undefined) throw new Error('Invalid BGG items');
    failure = null;
    return items?.item ?? [];
  } catch (error) {
    failure =
      error instanceof BggResponseError
        ? 'http'
        : error.name === 'TimeoutError'
          ? 'timeout'
          : (failure ?? 'network');
    if (gameId && !(error instanceof BggResponseError))
      throw new Error(failure, { cause: error });
    throw error;
  } finally {
    if (gameId)
      console.info(
        JSON.stringify({
          gameId,
          endpoint,
          status: response?.status ?? null,
          ms: Date.now() - started,
          retryAfter,
          failure,
        }),
      );
  }
}

function positive(value) {
  const number = Number(value?.['@_value']);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

/** BGG's typical play time and its range; 0 or a missing value stays unknown. */
export function playTime(item) {
  return {
    minutes: positive(item.playingtime),
    minMinutes: positive(item.minplaytime),
    maxMinutes: positive(item.maxplaytime),
  };
}

function normalize(title) {
  return title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function linkedNames(item, type) {
  const names = item.link
    ?.filter((link) => link['@_type'] === type)
    .map((link) => link['@_value'])
    .filter(Boolean);
  return names?.length ? names : undefined;
}

// Player counts where "Best" outvotes both "Recommended" and "Not Recommended",
// formatted like the catalog: "4", "2–3" or "1, 3".
export function bestWith(item, playersMin, playersMax) {
  return bestWithPoll(item, playersMin, playersMax).value;
}

/**
 * The "best with" counts and how many people voted. The value is undefined
 * when there is no poll, no count wins, or fewer than MIN_BEST_WITH_VOTES voted.
 */
export function bestWithPoll(item, playersMin, playersMax) {
  const poll = item.poll?.find(
    (entry) => entry['@_name'] === 'suggested_numplayers',
  );
  if (!poll) return { voters: 0, value: undefined };
  let voters = Number(poll['@_totalvotes']) || 0;
  const best = [];
  for (const results of poll.results ?? []) {
    const votes = Object.fromEntries(
      (results.result ?? []).map((result) => [
        result['@_value'],
        Number(result['@_numvotes']) || 0,
      ]),
    );
    const { Best = 0, Recommended = 0, 'Not Recommended': not = 0 } = votes;
    voters = Math.max(voters, Best + Recommended + not);
    // "N+" means more players than the box lists, so it is never a count to show.
    const count = results['@_numplayers'];
    if (!/^[1-9]\d*$/.test(count ?? '')) continue;
    const players = Number(count);
    if (playersMin && players < playersMin) continue;
    if (playersMax && players > playersMax) continue;
    if (Best > Recommended && Best > not) best.push(players);
  }
  if (voters < MIN_BEST_WITH_VOTES || !best.length)
    return { voters, value: undefined };
  const ranges = [];
  for (const players of best.sort((a, b) => a - b)) {
    const last = ranges.at(-1);
    if (last && players === last[1] + 1) last[1] = players;
    else ranges.push([players, players]);
  }
  const value = ranges
    .map(([first, last]) => (first === last ? `${first}` : `${first}–${last}`))
    .join(', ');
  return { voters, value };
}

/** The catalog facts BGG gives for a thing; unknown values are undefined. */
export function thingMetadata(item) {
  const rating = item.statistics?.ratings;
  const playersMin = positive(item.minplayers);
  const playersMax = positive(item.maxplayers);
  return {
    publishedYear: positive(item.yearpublished),
    publishers: linkedNames(item, 'boardgamepublisher'),
    designers: linkedNames(item, 'boardgamedesigner'),
    artists: linkedNames(item, 'boardgameartist'),
    themes: linkedNames(item, 'boardgamecategory'),
    mechanics: linkedNames(item, 'boardgamemechanic'),
    playersMin,
    playersMax,
    bestWith: bestWith(item, playersMin, playersMax),
    ...playTime(item),
    weight: positive(rating?.averageweight),
    bggRating: positive(rating?.average),
    minimumAge: positive(item.minage),
  };
}

function imageUrl(value) {
  return typeof value === 'string' && value.startsWith('https://')
    ? value
    : undefined;
}

// BGG's image server sends no CORS headers, so browsers cannot read cover
// pixels. The cover colours are worked out here from the small thumbnail.
const THUMBNAIL_HOST = 'cf.geekdo-images.com';
const MAX_THUMBNAIL_BYTES = 1024 * 1024;

// Grey, grey + alpha, RGB or RGBA samples of 8 or 16 bits to 8-bit RGBA.
function toRgba(data, channels, max) {
  const rgba = new Uint8Array((data.length / channels) * 4);
  const grey = channels < 3;
  for (let i = 0, p = 0; i < data.length; i += channels, p += 4) {
    const value = (c) => Math.round((data[i + c] * 255) / max);
    rgba[p] = value(0);
    rgba[p + 1] = grey ? rgba[p] : value(1);
    rgba[p + 2] = grey ? rgba[p] : value(2);
    rgba[p + 3] = channels === 2 ? value(1) : channels === 4 ? value(3) : 255;
  }
  return rgba;
}

function decodeThumbnail(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8)
    return jpeg.decode(bytes, {
      useTArray: true,
      formatAsRGBA: true,
      maxResolutionInMP: 4,
      maxMemoryUsageInMB: 64,
    }).data;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e) {
    const png = decodePng(bytes);
    if (png.width * png.height > 4_000_000) return null;
    if (png.palette) {
      const data = convertIndexedToRgb(png);
      return toRgba(data, data.length / (png.width * png.height), 255);
    }
    return png.depth === 8 || png.depth === 16
      ? toRgba(png.data, png.channels, 2 ** png.depth - 1)
      : null;
  }
  return null;
}

// Returns the theme, null when the thumbnail cannot give one (missing,
// unsupported or without a usable hue), or undefined when it could not be
// fetched, so that the app can try again later.
/** A BGG thumbnail address the colour request may fetch, or undefined. */
export function thumbnailUrl(value) {
  const url = imageUrl(value);
  return url && URL.parse(url)?.hostname === THUMBNAIL_HOST ? url : undefined;
}

export async function thumbnailTheme(url) {
  if (!url || URL.parse(url)?.hostname !== THUMBNAIL_HOST) return null;
  let bytes;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return response.status === 404 ? null : undefined;
    if (Number(response.headers.get('content-length')) > MAX_THUMBNAIL_BYTES)
      return null;
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    return undefined;
  }
  if (bytes.length > MAX_THUMBNAIL_BYTES) return null;
  try {
    const pixels = decodeThumbnail(bytes);
    return pixels ? themeFromPixels(pixels) : null;
  } catch {
    return null;
  }
}

async function ownedGames(username, token, badge) {
  if (!username || username.length > 60 || /\p{Cc}/u.test(username))
    return Response.json({ error: 'invalid-username' }, { status: 400 });
  const items = await bggRequest(
    'collection',
    { username, own: '1', brief: '0' },
    token,
  );
  const owned = new Map();
  for (const item of items) {
    const bggId = Number(item['@_objectid']);
    if (
      !Number.isSafeInteger(bggId) ||
      bggId <= 0 ||
      item.status?.['@_own'] !== '1'
    )
      continue;
    const name = item.name?.[0];
    owned.set(bggId, {
      bggId,
      title: typeof name === 'string' ? name : (name?.['#text'] ?? ''),
      cover: imageUrl(item.image) ?? imageUrl(item.thumbnail),
    });
  }
  return Response.json(
    { badge, games: [...owned.values()] },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

async function gameDetails(ids, token, badge) {
  if (!/^[1-9]\d{0,9}(,[1-9]\d{0,9}){0,19}$/.test(ids))
    return Response.json({ error: 'invalid-ids' }, { status: 400 });
  const items = await bggRequest('thing', { id: ids, stats: '1' }, token);
  // Colours come from /api/cover-theme, one game at a time, so the details
  // never wait for thumbnails.
  return Response.json(
    {
      badge,
      games: items.map((item) => ({
        bggId: Number(item['@_id']),
        title: item.name?.find((name) => name['@_type'] === 'primary')?.[
          '@_value'
        ],
        cover: imageUrl(item.image) ?? imageUrl(item.thumbnail),
        description:
          typeof item.description === 'string'
            ? item.description.replaceAll('&#10;', '\n')
            : undefined,
        thumbnail: thumbnailUrl(item.thumbnail),
        ...thingMetadata(item),
      })),
    },
    { headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}

export default function handler(request) {
  return handleCatalogBgg(request, process.env);
}

export async function handleCatalogBgg(request, env) {
  if (request.method !== 'GET') return new Response(null, { status: 405 });
  const params = new URL(request.url).searchParams;
  const badge = env.BGG_BADGE_URL?.trim();
  if (params.get('badge') === '1')
    return Response.json({
      badge: badge?.startsWith('https://') ? badge : null,
    });

  const username = params.get('username')?.trim();
  const ids = params.get('ids');
  const game = catalog.get(params.get('game'));
  if (username === undefined && ids === null && !game)
    return Response.json({ error: 'unknown-game' }, { status: 404 });

  const token = env.BGG_API_TOKEN?.trim();
  if (!token || !badge?.startsWith('https://')) {
    return Response.json({ error: 'not-configured' }, { status: 503 });
  }

  try {
    if (username !== undefined) return await ownedGames(username, token, badge);
    if (ids !== null) return await gameDetails(ids, token, badge);
    // A single print lookup may need multiple searches and a thing request.
    let first = true;
    async function lookup(endpoint, query) {
      if (!first) await new Promise((resolve) => setTimeout(resolve, 2100));
      first = false;
      return bggRequest(endpoint, query, token, game.id);
    }
    let id = game.bggId;
    if (!Number.isSafeInteger(id) || id < 1) {
      const titles = new Set(
        [game.title, game.catalogMetadata?.sourceTitle].filter(Boolean),
      );
      for (const title of titles) {
        const results = await lookup('search', {
          query: title,
          type: 'boardgame,boardgameexpansion',
          exact: '1',
        });
        const matches = results.filter((item) =>
          item.name?.some(
            (name) => normalize(name['@_value'] ?? '') === normalize(title),
          ),
        );
        if (matches.length > 1)
          return Response.json({ game: null, reason: 'ambiguous' });
        if (matches.length === 1) {
          id = Number(matches[0]['@_id']);
          break;
        }
      }
      if (!Number.isSafeInteger(id) || id < 1)
        return Response.json({ game: null });
    }

    const results = await lookup('thing', { id: String(id), stats: '1' });
    const item = results.find((result) => Number(result['@_id']) === id);
    if (!item) return Response.json({ game: null });

    return Response.json(
      {
        badge,
        game: {
          id,
          ...thingMetadata(item),
          ...(game.description?.trim() || typeof item.description !== 'string'
            ? {}
            : { description: item.description }),
        },
      },
      { headers: { 'Cache-Control': 'public, max-age=3600' } },
    );
  } catch (error) {
    if (error instanceof BggResponseError) {
      if (username !== undefined && error.status === 404)
        return Response.json({ error: 'no-collection' }, { status: 404 });
      if (error.status === 401 || error.status === 403)
        return Response.json({ error: 'bgg-authorization' }, { status: 503 });
      if ([202, 429, 503].includes(error.status)) {
        const headers = error.retryAfter
          ? { 'Retry-After': error.retryAfter }
          : {};
        return Response.json(
          { error: 'bgg-try-again' },
          { status: game && error.status !== 429 ? 503 : 429, headers },
        );
      }
    }
    const reason = ['timeout', 'invalid-xml', 'network'].includes(error.message)
      ? error.message
      : 'unavailable';
    return Response.json({ error: reason }, { status: 502 });
  }
}
