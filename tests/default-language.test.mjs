import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildSync } from 'esbuild';

// Bundle with code splitting, as the app is built: languages that load on
// demand end up in chunks of their own.
const outdir = fs.mkdtempSync(path.join(os.tmpdir(), 'language-'));
const { metafile } = buildSync({
  entryPoints: ['src/i18n/LanguageContext.tsx'],
  bundle: true,
  splitting: true,
  format: 'esm',
  platform: 'node',
  outdir,
  metafile: true,
  jsx: 'automatic',
});
const entry = Object.entries(metafile.outputs).find(
  ([, output]) => output.entryPoint === 'src/i18n/LanguageContext.tsx',
);
const { storedLanguage } = await import(path.resolve(entry[0]));
// The translations on their own, with every language in one module.
const { getTranslations, loadLanguage } = await import(
  `data:text/javascript;base64,${Buffer.from(
    buildSync({
      entryPoints: ['src/i18n/translations.ts'],
      bundle: true,
      format: 'esm',
      platform: 'node',
      write: false,
    }).outputFiles[0].text,
  ).toString('base64')}`
);

function memoryStorage(items = {}) {
  const stored = new Map(Object.entries(items));
  return {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
  };
}

test('new visitors get English', () => {
  globalThis.localStorage = memoryStorage();
  assert.equal(storedLanguage(), 'en');
  // Unreadable storage and unknown values fall back to English as well.
  globalThis.localStorage = memoryStorage({ 'spelhyllan-language': 'xx' });
  assert.equal(storedLanguage(), 'en');
  globalThis.localStorage = {
    getItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(storedLanguage(), 'en');
});

test('a language chosen before is kept', () => {
  for (const language of ['sv', 'en', 'fr', 'de', 'es']) {
    globalThis.localStorage = memoryStorage({
      'spelhyllan-language': language,
    });
    assert.equal(storedLanguage(), language);
  }
});

test('English is ready at startup and Swedish loads when chosen', async () => {
  assert.equal(
    getTranslations('en').t('documentTitle'),
    'Spelhyllan · William’s board game collection',
  );
  assert.throws(() => getTranslations('sv'), /not loaded/);
  await loadLanguage('sv');
  assert.equal(
    getTranslations('sv').t('documentTitle'),
    'Spelhyllan · Williams samling',
  );
});

test('Swedish texts are not part of the startup code', () => {
  const [, output] = entry;
  const startup = new Set(Object.keys(output.inputs));
  // Follow the entry's static imports to every chunk loaded with it.
  const pending = output.imports
    .filter(({ kind }) => kind === 'import-statement')
    .map(({ path: file }) => file);
  while (pending.length) {
    const file = pending.pop();
    for (const input of Object.keys(metafile.outputs[file].inputs))
      startup.add(input);
    for (const { path: next, kind } of metafile.outputs[file].imports)
      if (kind === 'import-statement') pending.push(next);
  }
  assert.ok(startup.has('src/i18n/en.ts'));
  for (const file of [
    'src/i18n/sv.ts',
    'src/i18n/fr.ts',
    'src/i18n/de.ts',
    'src/i18n/es.ts',
    'src/data/descriptions/sv.json',
  ])
    assert.ok(!startup.has(file), file);
});
