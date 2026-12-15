const interval = 2100;
let nextRequest = 0;

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

export function retryDelay(value: string | null, now = Date.now()) {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  return Math.max(0, Date.parse(value) - now) || 0;
}

export async function lookupGame(
  id: string,
  signal: AbortSignal,
  onWait: (reason: string) => void,
) {
  const url = '/api/catalog-bgg?game=' + encodeURIComponent(id);
  for (let attempt = 0; ; attempt++) {
    while (nextRequest > Date.now())
      await wait(Math.min(nextRequest - Date.now(), 60000), signal);
    signal.throwIfAborted();
    const response = await fetch(url, {
      signal,
      headers: { Accept: 'application/json' },
    }).catch(() => undefined);
    signal.throwIfAborted();
    const limited = response?.status === 429;
    const delay = Math.max(
      interval,
      retryDelay(response?.headers.get('Retry-After') ?? null),
    );
    nextRequest = Date.now() + delay;
    if (response && ![429, 502, 503, 504].includes(response.status))
      return response;
    if (response?.status === 503) {
      const data = await response
        .clone()
        .json()
        .catch(() => null);
      if (['not-configured', 'bgg-authorization'].includes(data?.error))
        return response;
    }
    const pause = Math.max(delay, (limited ? 10000 : 3000) * 2 ** attempt);
    if (attempt >= (limited ? 3 : 1)) return response;
    nextRequest = Date.now() + pause;
    onWait(
      `${limited ? 'BGG begränsar trafiken' : 'Tillfälligt hämtningsfel'}. Nytt försök om ${Math.ceil(pause / 1000)} sekunder.`,
    );
  }
}
