import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';
import games from '../src/games.json' with { type: 'json' };
import { tags as sv } from '../src/i18n/tags/sv.ts';
import { tags as en } from '../src/i18n/tags/en.ts';
import { tags as fr } from '../src/i18n/tags/fr.ts';
import { tags as de } from '../src/i18n/tags/de.ts';
import { tags as es } from '../src/i18n/tags/es.ts';

const code = buildSync({
  entryPoints: ['src/constants/bggTagMap.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const {
  deriveBggTags,
  bggMechanicTags,
  bggCategoryMechanicTags,
  bggMechanicGameTypes,
  bggCategoryGameTypes,
} = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
);

// Mechanics and categories as BGG's XML API returned them.
const spiritIsland = {
  mechanics: [
    'Action Retrieval',
    'Area Majority / Influence',
    'Automatic Resource Growth',
    'Campaign / Battle Card Driven',
    'Cooperative Game',
    'Deck, Bag, and Pool Building',
    'Hand Management',
    'Modular Board',
    'Solo / Solitaire Game',
    'Tags',
    'Variable Player Powers',
    'Variable Set-up',
  ],
  categories: ['Environmental', 'Fantasy', 'Mythology', 'Territory Building'],
};
const wavelength = {
  mechanics: ['Race', 'Targeted Clues', 'Team-Based Game'],
  categories: ['Party Game'],
};
const chess = {
  mechanics: [
    'Grid Movement',
    'Once-Per-Game Abilities',
    'Pattern Movement',
    'Square Grid',
    'Static Capture',
    'Sudden Death Ending',
  ],
  categories: ['Abstract Strategy'],
};

test('a cooperative BGG game maps to Cooperative and catalog mechanics', () => {
  const { mechanics, gameTypes, otherMechanics } = deriveBggTags(
    spiritIsland.mechanics,
    spiritIsland.categories,
    4,
  );
  assert.deepEqual(gameTypes, ['Cooperative']);
  assert.deepEqual(mechanics, [
    'Area control',
    'Deckbuilding',
    'Hand management',
  ]);
  // Unmatched mechanics stay for the details; game-type mechanics do not.
  assert.ok(otherMechanics.includes('Variable Player Powers'));
  assert.ok(otherMechanics.includes('Solo / Solitaire Game'));
  assert.ok(!otherMechanics.includes('Cooperative Game'));
  assert.ok(!otherMechanics.includes('Hand Management'));
});

test('a party game is competitive, team-based and Party', () => {
  const { mechanics, gameTypes, otherMechanics } = deriveBggTags(
    wavelength.mechanics,
    wavelength.categories,
    12,
  );
  assert.deepEqual(gameTypes, ['Competitive', 'Team-based', 'Party']);
  assert.deepEqual(mechanics, []);
  assert.deepEqual(otherMechanics, ['Race', 'Targeted Clues']);
});

test('a game without matches gets no mechanic tags and is competitive', () => {
  const result = deriveBggTags(chess.mechanics, chess.categories, 2);
  assert.deepEqual(result, {
    mechanics: [],
    gameTypes: ['Competitive'],
    otherMechanics: chess.mechanics,
  });
  assert.deepEqual(deriveBggTags(), {
    mechanics: [],
    gameTypes: ['Competitive'],
    otherMechanics: [],
  });
});

test('Cooperative and Team-Based together are both kept, without Competitive', () => {
  assert.deepEqual(
    deriveBggTags(
      ['Team-Based Game', 'Hand Management', 'Cooperative Game'],
      [],
    ).gameTypes,
    ['Cooperative', 'Team-based'],
  );
  assert.deepEqual(
    deriveBggTags(['Semi-Cooperative Game', 'Legacy Game']).gameTypes,
    ['Semi-cooperative', 'Campaign'],
  );
});

test('one-player games are Solo instead of Competitive, solo variants are not', () => {
  assert.deepEqual(deriveBggTags(['Solo / Solitaire Game'], [], 1).gameTypes, [
    'Solo',
  ]);
  assert.deepEqual(deriveBggTags(['Solo / Solitaire Game'], [], 4).gameTypes, [
    'Competitive',
  ]);
});

test('mapped tags are catalog tags with labels in every language', () => {
  const catalogMechanics = new Set(games.flatMap((game) => game.mechanics));
  const catalogTypes = new Set(games.flatMap((game) => game.gameTypes));
  for (const tag of [
    ...Object.values(bggMechanicTags),
    ...Object.values(bggCategoryMechanicTags),
  ])
    assert.ok(catalogMechanics.has(tag), tag);
  for (const tag of [
    ...Object.values(bggMechanicGameTypes),
    ...Object.values(bggCategoryGameTypes),
    'Competitive',
    'Solo',
  ])
    assert.ok(catalogTypes.has(tag), tag);
  for (const tag of [...catalogMechanics, ...catalogTypes])
    for (const [locale, labels] of Object.entries({ sv, en, fr, de, es }))
      assert.ok(labels[tag]?.trim(), `${locale}: ${tag}`);
});
