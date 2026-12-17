import assert from 'node:assert/strict';
import test from 'node:test';
import { messages as sv } from '../src/i18n/sv.ts';
import { messages as en } from '../src/i18n/en.ts';
import { messages as fr } from '../src/i18n/fr.ts';
import { messages as de } from '../src/i18n/de.ts';
import { messages as es } from '../src/i18n/es.ts';
import { tags as svTags } from '../src/i18n/tags/sv.ts';
import { tags as enTags } from '../src/i18n/tags/en.ts';
import { tags as frTags } from '../src/i18n/tags/fr.ts';
import { tags as deTags } from '../src/i18n/tags/de.ts';
import { tags as esTags } from '../src/i18n/tags/es.ts';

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

test('every configured language labels the same tags', () => {
  for (const [locale, tags] of Object.entries({
    sv: svTags,
    en: enTags,
    fr: frTags,
    de: deTags,
    es: esTags,
  })) {
    assert.deepEqual(
      Object.keys(tags).sort(),
      Object.keys(svTags).sort(),
      locale,
    );
    for (const [tag, label] of Object.entries(tags))
      assert.ok(label.trim(), `${locale}.${tag} is empty`);
  }
});

test('simple-mode difficulty texts name the levels without weight numbers', () => {
  for (const [locale, messages] of Object.entries({ sv, en, fr, de, es })) {
    for (const key of [
      'weightLowShort',
      'weightMediumShort',
      'weightHighShort',
      'weightHelpSimple',
    ])
      assert.doesNotMatch(messages[key], /\d/, `${locale}.${key}`);
    for (const level of ['Low', 'Medium', 'High'])
      assert.match(
        messages[`weight${level}`],
        /\d/,
        `${locale}.weight${level}`,
      );
  }
});
