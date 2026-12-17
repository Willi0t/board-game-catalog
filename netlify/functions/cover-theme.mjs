import { thumbnailTheme, thumbnailUrl } from './catalog-bgg.mjs';

// One request per game, so an import of a large collection needs room for
// one colour request per game on top of the BGG requests.
export const config = {
  path: '/api/cover-theme',
  rateLimit: {
    windowLimit: 300,
    windowSize: 60,
    aggregateBy: ['ip', 'domain'],
  },
};

/**
 * Accent and tint worked out from a game's BGG thumbnail. The answer is the
 * same for as long as the thumbnail is, so browsers may keep it for a week.
 */
export default async function handler(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405 });
  const params = new URL(request.url).searchParams;
  const bggId = params.get('bggId') ?? '';
  const thumbnail = thumbnailUrl(params.get('thumbnail'));
  if (!/^[1-9]\d{0,9}$/.test(bggId) || !thumbnail)
    return Response.json({ error: 'invalid-request' }, { status: 400 });
  const coverTheme = await thumbnailTheme(thumbnail);
  // undefined: the thumbnail could not be fetched; the app tries again later.
  if (coverTheme === undefined)
    return Response.json(
      { error: 'bgg-try-again' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  return Response.json(
    { bggId: Number(bggId), coverTheme },
    { headers: { 'Cache-Control': 'public, max-age=604800' } },
  );
}
