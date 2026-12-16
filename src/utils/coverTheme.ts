// Picks a game's accent and tint from its cover. Shared by
// scripts/cover-theme.mjs, which analyses local covers, and the BGG function,
// which analyses BGG thumbnails, so it must not depend on an image library.
// It has no imports, so Node can run it directly.

export type CoverTheme = { accent: string; tint: string };
type Rgb = [number, number, number];

export function toHsl([red, green, blue]: Rgb): Rgb {
  const [r, g, b] = [red / 255, green / 255, blue / 255];
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b);
  const delta = max - min,
    lightness = (max + min) / 2;
  let hue = 0;
  if (delta) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
  }
  return [
    (hue * 60 + 360) % 360,
    delta ? delta / (1 - Math.abs(2 * lightness - 1)) : 0,
    lightness,
  ];
}

export function hexFromHsl(
  hue: number,
  saturation: number,
  lightness: number,
): string {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
  const rgb =
    hue < 60
      ? [chroma, x, 0]
      : hue < 120
        ? [x, chroma, 0]
        : hue < 180
          ? [0, chroma, x]
          : hue < 240
            ? [0, x, chroma]
            : hue < 300
              ? [x, 0, chroma]
              : [chroma, 0, x];
  return (
    '#' +
    rgb
      .map((v) =>
        Math.round((v + lightness - chroma / 2) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function luminance(hex: string): number {
  const linear = (hex.slice(1).match(/../g) ?? [])
    .map((v) => parseInt(v, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

export function contrast(first: string, second: string): number {
  const a = luminance(first),
    b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// Backgrounds the accent is shown on: the tint itself and the light surfaces.
const surfaces = ['#ffffff', '#faf9f7', '#fbfaf8', '#f7f4f0'];

/**
 * Picks a theme from RGBA pixels (four bytes per pixel, as sharp's raw output,
 * canvas ImageData and the image decoders give them). Returns null when the
 * cover has no visible pixels with a usable hue.
 */
export function themeFromPixels(
  pixels: Uint8Array | Uint8ClampedArray,
): CoverTheme | null {
  const bins = Array.from({ length: 24 }, () => ({
    weight: 0,
    rgb: [0, 0, 0],
  }));
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const rgb: Rgb = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const [h, s, l] = toHsl(rgb);
    // Alpha squared rejects invisible ink; saturation suppresses logos/greys.
    // Extreme lightness is tapered rather than abruptly discarded.
    const weight =
      (pixels[i + 3] / 255) ** 2 *
      (0.01 + s ** 2) *
      Math.min(1, l / 0.18, (1 - l) / 0.18) ** 2;
    const bin = bins[Math.floor(h / 15)];
    bin.weight += weight;
    rgb.forEach((v, c) => {
      bin.rgb[c] += v * weight;
    });
  }
  const winner = bins.reduce(
    (best, bin, i) => (bin.weight > bins[best].weight ? i : best),
    0,
  );
  if (bins[winner].weight < 1e-8) return null;
  // Merge adjacent hue buckets so a colour near a bucket edge stays representative.
  const selected = [
    bins[(winner + 23) % 24],
    bins[winner],
    bins[(winner + 1) % 24],
  ];
  const total = selected.reduce((sum, bin) => sum + bin.weight, 0);
  const average = (c: number) =>
    selected.reduce((sum, bin) => sum + bin.rgb[c], 0) / total;
  const [h, s] = toHsl([average(0), average(1), average(2)]);
  const saturation = s < 0.1 ? s : Math.min(0.7, Math.max(0.35, s));
  const tint = hexFromHsl(h, Math.min(saturation, 0.5), 0.93);
  const backgrounds = [tint, ...surfaces];
  let accent = '';
  for (let step = 0; step <= 80; step++) {
    accent = hexFromHsl(h, saturation, 0.4 - step * 0.005);
    if (backgrounds.every((bg) => contrast(accent, bg) >= 4.8)) break;
  }
  return { accent, tint };
}

/**
 * The colour, or a darker shade of the same hue when text in `text` would
 * have less than `minimum` contrast on it.
 */
export function withContrast(
  background: string,
  text = '#ffffff',
  minimum = 4.5,
): string {
  const channels = /^#[0-9a-f]{6}$/i.test(background)
    ? (background.slice(1).match(/../g) ?? []).map((v) => parseInt(v, 16))
    : [];
  if (channels.length !== 3 || contrast(background, text) >= minimum)
    return background;
  const [h, s, l] = toHsl([channels[0], channels[1], channels[2]]);
  for (let lightness = l - 0.01; lightness > 0; lightness -= 0.01) {
    const shade = hexFromHsl(h, s, lightness);
    if (contrast(shade, text) >= minimum) return shade;
  }
  return '#000000';
}

const hex = /^#[0-9a-f]{6}$/;

export function isCoverTheme(value: unknown): value is CoverTheme {
  return (
    !!value &&
    typeof value === 'object' &&
    'accent' in value &&
    'tint' in value &&
    typeof value.accent === 'string' &&
    typeof value.tint === 'string' &&
    hex.test(value.accent) &&
    hex.test(value.tint)
  );
}
