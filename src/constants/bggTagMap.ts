import type { tags } from '../i18n/tags/sv';

/** A catalog tag; every one has a label in all five languages. */
type CatalogTag = keyof typeof tags;

/**
 * BGG mechanic names, exactly as the XML API returns them, mapped to the
 * catalog's own mechanics. Mechanics without an entry are not filter tags;
 * imported games keep them as otherMechanics for their details.
 *
 * Left out on purpose: "Auction: …" variants (Ark Nova and Concordia list
 * "Auction: Dutch" without being auction games; real ones also list
 * "Auction / Bidding"), "Deck Construction" (building a deck before play,
 * not deckbuilding), "Follow" and "Simultaneous Action Selection" (most
 * games with it are not action-selection games). BGG has no
 * engine-building or tactical-combat mechanic.
 */
export const bggMechanicTags: Readonly<Record<string, CatalogTag>> = {
  'Action Points': 'Action points',
  'Action Drafting': 'Action selection',
  'Area Majority / Influence': 'Area control',
  'Auction / Bidding': 'Auction & bidding',
  Deduction: 'Bluff & deduction',
  'Hidden Roles': 'Bluff & deduction',
  'Deck, Bag, and Pool Building': 'Deckbuilding',
  'Worker Placement with Dice Workers': 'Dice allocation',
  'Dice Rolling': 'Dice rolling',
  'Open Drafting': 'Drafting',
  'Closed Drafting': 'Drafting',
  'Hand Management': 'Hand management',
  Negotiation: 'Negotiation',
  'Pattern Building': 'Pattern building',
  'Push Your Luck': 'Push your luck',
  'Paper-and-Pencil': 'Roll/Flip & Write',
  'Network and Route Building': 'Route building',
  'Set Collection': 'Set collection',
  'Tile Placement': 'Tile placement',
  'Trick-taking': 'Trick-taking',
  'Worker Placement': 'Worker placement',
  'Worker Placement, Different Worker Types': 'Worker placement',
};

/** BGG categories that describe one of the catalog's mechanics. */
export const bggCategoryMechanicTags: Readonly<Record<string, CatalogTag>> = {
  Bluffing: 'Bluff & deduction',
};

/**
 * BGG mechanics that name a catalog game type. "Solo / Solitaire Game" marks
 * any solo variant, while the catalog's Solo means a one-player game, so Solo
 * comes from the player count instead. "Variable Player Powers" does not say
 * whether a game is asymmetric, so no BGG data gives Asymmetric.
 */
export const bggMechanicGameTypes: Readonly<Record<string, CatalogTag>> = {
  'Cooperative Game': 'Cooperative',
  'Semi-Cooperative Game': 'Semi-cooperative',
  'Team-Based Game': 'Team-based',
  'Legacy Game': 'Campaign',
  'Scenario / Mission / Campaign Game': 'Campaign',
};

/** BGG categories that name a catalog game type. */
export const bggCategoryGameTypes: Readonly<Record<string, CatalogTag>> = {
  'Party Game': 'Party',
  Adventure: 'Adventure',
  Racing: 'Racing',
};

/** Game types that rule out Competitive, which applies to every other game. */
const sharedGoalTypes: readonly CatalogTag[] = [
  'Cooperative',
  'Semi-cooperative',
];
/** Like the catalog, the way of winning comes first, then the other types. */
const gameTypeOrder: readonly CatalogTag[] = [
  'Competitive',
  'Cooperative',
  'Semi-cooperative',
  'Team-based',
  'Party',
  'Campaign',
  'Adventure',
  'Racing',
  'Solo',
];

function mapped(
  names: readonly string[],
  table: Readonly<Record<string, CatalogTag>>,
) {
  return names.flatMap((name) =>
    Object.hasOwn(table, name) ? [table[name]] : [],
  );
}

/**
 * Catalog mechanics and game types for BGG's mechanics and categories, in
 * table order without duplicates, plus the mechanics with no catalog match.
 */
export function deriveBggTags(
  mechanics: readonly string[] = [],
  categories: readonly string[] = [],
  playersMax?: number | null,
): { mechanics: string[]; gameTypes: string[]; otherMechanics: string[] } {
  const gameTypes = new Set<CatalogTag>([
    ...mapped(mechanics, bggMechanicGameTypes),
    ...mapped(categories, bggCategoryGameTypes),
  ]);
  if (playersMax === 1) gameTypes.add('Solo');
  else if (!sharedGoalTypes.some((type) => gameTypes.has(type)))
    gameTypes.add('Competitive');
  return {
    mechanics: [
      ...new Set([
        ...mapped(mechanics, bggMechanicTags),
        ...mapped(categories, bggCategoryMechanicTags),
      ]),
    ],
    gameTypes: gameTypeOrder.filter((type) => gameTypes.has(type)),
    otherMechanics: mechanics.filter(
      (name) =>
        !Object.hasOwn(bggMechanicTags, name) &&
        !Object.hasOwn(bggMechanicGameTypes, name),
    ),
  };
}
