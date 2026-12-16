import assert from 'node:assert/strict';
import test from 'node:test';
import { messages as sv } from '../src/i18n/sv.ts';
import { messages as en } from '../src/i18n/en.ts';
import { messages as fr } from '../src/i18n/fr.ts';
import { messages as de } from '../src/i18n/de.ts';
import { messages as es } from '../src/i18n/es.ts';

const placeholders = (message) =>
  [...new Set(message.match(/\{\d+\}/g) ?? [])].sort();

test('every configured language has the same messages and format arguments', () => {
  for (const [locale, messages] of Object.entries({ sv, en, fr, de, es })) {
    assert.deepEqual(
      Object.keys(messages).sort(),
      Object.keys(sv).sort(),
      locale,
    );
    for (const [key, message] of Object.entries(messages)) {
      assert.ok(message.trim(), `${locale}.${key} is empty`);
      assert.deepEqual(
        placeholders(message),
        placeholders(sv[key]),
        `${locale}.${key}`,
      );
    }
  }
});
