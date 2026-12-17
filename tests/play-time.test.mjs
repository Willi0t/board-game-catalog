import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSync } from 'esbuild';

const load = (file) =>
  import(
    `data:text/javascript;base64,${Buffer.from(
      buildSync({
        entryPoints: [file],
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false,
      }).outputFiles[0].text,
    ).toString('base64')}`
  );
const { formatPlayTime } = await load('src/utils/playTime.ts');
const translator =
  (messages) =>
  (key, ...values) =>
    messages[key].replace(/\{(\d+)\}/g, (_, index) => values[index]);
const en = translator((await load('src/i18n/en.ts')).messages);
const de = translator((await load('src/i18n/de.ts')).messages);

test('play time shows a range, a single value or nothing', () => {
  const time = (minutes, minMinutes, maxMinutes) => ({
    minutes,
    minMinutes,
    maxMinutes,
  });
  assert.equal(formatPlayTime(time(60, 30, 60), en, 'en'), '30–60 min');
  assert.equal(formatPlayTime(time(90, 90, 90), en, 'en'), '90 min');
  assert.equal(formatPlayTime(time(120, 120, 120), en, 'en'), '120 min');
  assert.equal(formatPlayTime(time(45, null, null), en, 'en'), '45 min');
  assert.equal(formatPlayTime(time(null, null, 40), en, 'en'), '40 min');
  assert.equal(formatPlayTime(time(null, 15, null), en, 'en'), '15 min');
  assert.equal(formatPlayTime(time(null, null, null), en, 'en'), null);
  assert.equal(formatPlayTime({}, en, 'en'), null);
  assert.equal(formatPlayTime(time(60, 30, 60), de, 'de'), '30–60 Min.');
  // Numbers follow the active language.
  assert.equal(formatPlayTime(time(1200, null, null), en, 'en'), '1,200 min');
  assert.equal(formatPlayTime(time(1200, null, null), de, 'de'), '1.200 Min.');
});
