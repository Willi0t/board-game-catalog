import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transpileModule, ModuleKind, JsxEmit } from 'typescript';
import games from '../src/games.json' with { type: 'json' };

const require = createRequire(import.meta.url);
const modules = new Map();
// Render these leaf components without a browser or a new test dependency.
// CSS is checked by Prettier/build and browser inspection, not by these tests.
async function loadComponent(filename) {
  const fullPath = path.resolve(filename);
  if (modules.has(fullPath)) return modules.get(fullPath);
  if (fullPath.endsWith('.json')) {
    const value = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    return `data:text/javascript;base64,${Buffer.from('export default ' + JSON.stringify(value)).toString('base64')}`;
  }
  let code = transpileModule(fs.readFileSync(fullPath, 'utf8'), {
    fileName: fullPath,
    compilerOptions: { module: ModuleKind.ESNext, jsx: JsxEmit.ReactJSX },
  }).outputText;
  code = code.replace(
    /import (\w+) from ['"][^'"]+\.module\.css['"];?/g,
    'const $1 = {};',
  );
  for (const match of [...code.matchAll(/from ["']([^"']+)["']/g)]) {
    const specifier = match[1];
    const resolved = specifier.startsWith('.')
      ? await loadComponent(
          path.resolve(
            path.dirname(fullPath),
            `${specifier}${specifier.endsWith('.json') ? '' : fs.existsSync(path.resolve(path.dirname(fullPath), `${specifier}.tsx`)) ? '.tsx' : '.ts'}`,
          ),
        )
      : pathToFileURL(require.resolve(specifier)).href;
    code = code.replace(match[0], `from ${JSON.stringify(resolved)}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
  modules.set(fullPath, url);
  return url;
}
const component = async (filename) =>
  (await import(await loadComponent(filename))).default;
const GameDescription = await component(
  'src/components/GameDescription/GameDescription.tsx',
);
const GameCard = await component('src/components/GameCard/GameCard.tsx');
const GameDetails = await component(
  'src/components/GameDetails/GameDetails.tsx',
);
const GameDetailDrawer = await component(
  'src/components/GameDetailDrawer/GameDetailDrawer.tsx',
);
const GameExpansions = await component(
  'src/components/GameExpansions/GameExpansions.tsx',
);
const GameFacts = await component('src/components/GameFacts/GameFacts.tsx');
const PickerOption = await component(
  'src/components/PickerOption/PickerOption.tsx',
);
const ExploreNavigation = await component(
  'src/components/ExploreNavigation/ExploreNavigation.tsx',
);
const ImageModal = await component('src/components/ImageModal/ImageModal.tsx');
const CollectionDialog = await component(
  'src/components/Collections/CollectionDialog.tsx',
);
const { firstView } = await import(
  await loadComponent('src/components/Collections/CollectionDialog.tsx')
);
const { getBannerCrop, getBannerMask } = await import(
  await loadComponent('src/utils/bannerMask.ts')
);
const { getCarouselNeighbors } = await import(
  await loadComponent('src/utils/carouselNeighbors.ts')
);
const render = (Component, props) =>
  renderToStaticMarkup(createElement(Component, props));

test('catalog covers reserve the image area and request assets according to priority', () => {
  const props = {
    game: games.find((game) => game.id === 'burgundy'),
    isSelected: false,
    isFavorite: false,
    onSelectGame() {},
    onOpenDetails() {},
  };
  const deferred = render(GameCard, { ...props, coverLoad: 'deferred' });
  assert.match(deferred, /data-deferred-cover="burgundy"/);
  assert.match(deferred, /data-animated="false"/);
  assert.doesNotMatch(deferred, /<img|rel="preload"/);

  const high = render(GameCard, { ...props, coverLoad: 'high' });
  assert.match(high, /loading="eager"/);
  assert.match(high, /fetchPriority="high"/i);
  assert.match(high, /srcSet="[^"]+384\.webp 384w/i);
  assert.doesNotMatch(high, /sizes="auto,/i);

  const lazy = render(GameCard, { ...props, coverLoad: 'lazy' });
  assert.match(lazy, /loading="lazy"/);
  assert.match(lazy, /fetchPriority="low"/i);
  assert.match(lazy, /sizes="auto,/i);
});

test('banner masks start at the contained image edges, on the axis with visible background', () => {
  assert.equal(
    getBannerMask(400, 300, 800, 280),
    'linear-gradient(to bottom, transparent 80px, #000 86px, #000 214px, transparent 220px)',
  );
  assert.equal(
    getBannerMask(400, 300, 200, 300),
    'linear-gradient(to right, transparent 100px, #000 106px, #000 294px, transparent 300px)',
  );
  assert.equal(getBannerMask(400, 300, 800, 600), undefined);
  assert.equal(getBannerMask(0, 300, 800, 600), undefined);
  assert.equal(getBannerMask(400, 300, 0, 0), undefined);
});

test('banner crops fit the ratio in the box and fade their own edges like a banner', () => {
  // 1200 × 680 banner, 12:5 crop: full width, centred vertically.
  assert.deepEqual(getBannerCrop(1200, 680, 12 / 5), {
    width: 1200,
    height: 500,
    mask: 'linear-gradient(to bottom, transparent 0px, #000 6px, #000 494px, transparent 500px)',
  });
  // The fade equals the banner mask, shifted to the crop's own top edge.
  assert.equal(
    getBannerMask(1200, 680, 2400, 1000),
    'linear-gradient(to bottom, transparent 90px, #000 96px, #000 584px, transparent 590px)',
  );
  assert.deepEqual(getBannerCrop(500, 100, 2), {
    width: 200,
    height: 100,
    mask: 'linear-gradient(to right, transparent 0px, #000 6px, #000 194px, transparent 200px)',
  });
  assert.deepEqual(getBannerCrop(240, 100, 2.4), { width: 240, height: 100 });
  assert.equal(getBannerCrop(0, 100, 2.4), undefined);
});

test('carousel layers select unique nearest images, including wrapping and small galleries', () => {
  for (let count = 1; count <= 8; count++) {
    for (let current = 0; current < count; current++) {
      const neighbors = getCarouselNeighbors(count, current);
      assert.equal(neighbors.length, Math.min(count - 1, 4));
      assert.equal(
        new Set(neighbors.map((item) => item.index)).size,
        neighbors.length,
      );
      assert(
        neighbors.every(
          (item) =>
            item.index !== current && item.index >= 0 && item.index < count,
        ),
      );
    }
  }
  assert.deepEqual(getCarouselNeighbors(5, 1), [
    { index: 0, offset: -1 },
    { index: 2, offset: 1 },
    { index: 4, offset: -2 },
    { index: 3, offset: 2 },
  ]);
});

test('image dialog starts on the selected thumbnail and hides navigation for a single image', () => {
  const images = ['Första', 'Andra', 'Tredje'].map((title, index) => ({
    title,
    src: `/images/test-${index}.png`,
    placeholderSrc: '/images/fallback.svg',
    kind: 'detail',
    gameId: 'any-game',
    gameTitle: 'Testspel',
    alt: `${title} motiv`,
  }));
  const props = {
    modal: images[1],
    images,
    onClose() {},
    openerRef: { current: null },
    fallbackRef: { current: null },
  };
  const html = render(ImageModal, props);
  assert(html.includes('aria-label="Andra"'));
  assert(html.includes('src="/images/test-1.png"'));
  assert(html.includes('2 of 3'));
  assert(html.includes('aria-label="Previous image"'));
  assert(html.includes('aria-label="Next image"'));
  assert(html.includes('aria-label="Show previous image: Första"'));
  assert(html.includes('aria-label="Show next image: Tredje"'));
  // Offscreen buffers support seamless animation; visible layers remain unique.
  const visibleLayers = (markup) =>
    [
      ...markup.matchAll(
        /<button\b[^>]*data-slide-offset="[^"]+"[^>]*>[\s\S]*?<\/button>/g,
      ),
    ]
      .map(([layer]) => layer)
      .filter(
        (layer) =>
          !layer.slice(0, layer.indexOf('>')).includes('aria-hidden="true"'),
      )
      .join('');
  const twoHtml = render(ImageModal, { ...props, images: images.slice(0, 2) });
  assert(!twoHtml.includes('Show previous image:'));
  assert(twoHtml.includes('aria-label="Show next image: Första"'));
  assert.equal(
    (visibleLayers(twoHtml).match(/src="\/images\/test-0.png"/g) ?? []).length,
    1,
  );
  const five = [
    ...images,
    ...['Fjärde', 'Femte'].map((title, index) => ({
      ...images[0],
      title,
      src: `/images/test-${index + 3}.png`,
    })),
  ];
  const fiveHtml = render(ImageModal, { ...props, images: five });
  assert.equal((fiveHtml.match(/data-depth="1"/g) ?? []).length, 2);
  assert.equal((fiveHtml.match(/data-depth="2"/g) ?? []).length, 2);
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        visibleLayers(fiveHtml).match(
          new RegExp(`src="/images/test-${i}.png"`, 'g'),
        ) ?? []
      ).length,
      1,
    );
  for (const single of [undefined, [], [images[1]]]) {
    const singleHtml = render(ImageModal, { ...props, images: single });
    assert(singleHtml.includes('src="/images/test-1.png"'));
    assert(!singleHtml.includes('Browse images'));
  }
});

test('mobile and full descriptions prefer long text and retain draft caveats; summaries stay short', () => {
  const game = {
    ...games[0],
    id: 'description-fixture',
    description: 'Kort text',
    longDescription: 'Lång text',
    descriptionStatus: 'draft',
  };
  for (const presentation of ['mobile', 'full']) {
    const html = render(GameDescription, { game, presentation });
    assert(html.includes('Lång text'));
    assert(!html.includes('Kort text'));
    assert(html.includes('This description is a draft.'));
  }
  assert(render(GameDescription, { game }).includes('Kort text'));
  assert(
    render(GameDescription, {
      game: { ...game, longDescription: '' },
      presentation: 'mobile',
    }).includes('Kort text'),
  );
  assert.equal(
    render(GameDescription, {
      game: { ...game, description: '', longDescription: '' },
      presentation: 'full',
    }),
    '',
  );
});

test('Grimcoven renders all five approved add-ons in order', () => {
  const game = games.find((game) => game.id === 'grimcoven');
  const expected = [
    'Terrain Add-on',
    'Personal Stories',
    'Playmat',
    'Acrylic Add-on',
    'Stretch Goal Upgrades',
  ];
  assert.deepEqual(game.expansions, expected);
  for (const panel of [false, true]) {
    const html = render(GameExpansions, { expansions: game.expansions, panel });
    const labels = [...html.matchAll(/<li[^>]*>([^<]+)<\/li>/g)].map(
      (match) => match[1],
    );
    assert.deepEqual(labels, expected);
  }
});

test('expansion counts stay compact and disappear when empty', () => {
  const renderCount = (expansions) =>
    render(GameExpansions, { expansions, compact: true });
  assert.equal(renderCount([]), '');
  assert.match(renderCount(['Expansion A']), />1 expansion</);
  assert.match(renderCount(['Expansion A', 'Expansion B']), />2 expansions</);
  assert(!renderCount(['Expansion A']).includes('Expansion A'));
});

test('difficulty uses its numeric value along the green-to-red scale', () => {
  const renderFacts = (weight) =>
    render(GameFacts, { game: { ...games[0], weight } });
  assert.match(renderFacts(1), /#286529.*1\.00/);
  assert.match(renderFacts(3), /#7a5c00.*3\.00/);
  assert.match(renderFacts(5), /#a62223 100%.*5\.00/);
  assert.match(renderFacts(null), /Complexity<\/dt><dd>Unknown/);
  assert(!renderFacts(null).includes('color-mix'));
});

test('desktop and mobile game details show the edition only once and retain expansions', () => {
  const game = {
    ...games[0],
    edition: 'Test Edition',
    expansions: ['Expansion A'],
  };
  for (const view of [GameDetails, GameDetailDrawer]) {
    const html = render(view, { game, tab: 'about', collectionIndex: 1 });
    assert.equal(html.split('>Test Edition<').length - 1, 1);
    assert(!html.includes('Min utgåva'));
    assert(html.includes('Expansion A'));
  }
});

test('banners built from an imported cover are cropped and keep the blurred backdrop', () => {
  const base = { ...games[0], hero: 'cover.jpg', cover: 'cover.jpg' };
  const backdrops = (html) =>
    html.match(/<img[^>]*alt=""[^>]*aria-hidden="true"[^>]*>/g) ?? [];
  for (const view of [GameDetails, GameDetailDrawer]) {
    const props = { tab: 'about', collectionIndex: 1 };
    const filled = render(view, {
      ...props,
      game: { ...base, heroFromCover: true },
    });
    const regular = render(view, { ...props, game: base });
    assert(filled.includes('data-banner-fit="crop"'));
    assert(!regular.includes('data-banner-fit'));
    for (const html of [filled, regular])
      assert(backdrops(html).some((img) => img.includes('src="cover.jpg"')));
    // The full-size cover is cropped to the catalog's 12:5 banner ratio.
    assert.match(filled, /<img[^>]*aspect-ratio:2\.4[^>]*src="cover\.jpg"/);
    assert.doesNotMatch(regular, /aspect-ratio:2\.4/);
  }
});

test('counted checkbox disables only unselected zero options and keeps selected zeros removable', () => {
  for (const [count, checked, disabled] of [
    [0, false, true],
    [0, true, false],
    [2, false, false],
    [2, true, false],
  ]) {
    const html = render(PickerOption, {
      label: 'Medel',
      count,
      checked,
      onChange: () => {},
    });
    assert.equal(html.includes('disabled=""'), disabled);
    assert.equal(html.includes('checked=""'), checked);
    assert(
      html.includes(
        checked && count === 0
          ? `${count} games – no match`
          : `Games: ${count}`,
      ),
    );
    assert.equal(html.includes('no match'), checked && count === 0);
    assert.equal(html.includes('aria-invalid="true"'), checked && count === 0);
  }
});

test('Explore shows five mechanics and reveals all mechanics then types for hidden selections', () => {
  const options = Array.from({ length: 7 }, (_, index) => ({
    tag: `Mechanic ${index + 1}`,
    count: 10 - index,
  }));
  const props = {
    mechanics: options,
    gameTypes: [{ tag: 'Competitive', count: 3 }],
    gameType: '',
    mechanic: '',
    onGameTypeChange: () => {},
    onMechanicChange: () => {},
  };
  const collapsed = render(ExploreNavigation, props);
  assert(collapsed.includes('>Mechanic<'));
  assert(collapsed.includes('Mechanic 5'));
  assert(!collapsed.includes('Mechanic 6'));
  assert(!collapsed.includes('>Game type<'));
  assert(collapsed.includes('aria-expanded="false"'));
  assert(collapsed.includes('Show more'));
  const listId = collapsed.match(/<div id="([^"]+)"/)[1];
  assert(collapsed.includes(`aria-controls="${listId}"`));
  const visibleSelection = render(ExploreNavigation, {
    ...props,
    mechanic: 'Mechanic 1',
  });
  assert(visibleSelection.includes('aria-expanded="false"'));
  for (const selection of [
    { mechanic: 'Mechanic 7' },
    { gameType: 'Competitive' },
  ]) {
    const expanded = render(ExploreNavigation, { ...props, ...selection });
    assert(expanded.includes('Mechanic 7'));
    assert(expanded.includes('>Competitive<'));
    assert(expanded.indexOf('>Mechanic<') < expanded.indexOf('>Game type<'));
    assert(expanded.includes('aria-expanded="true"'));
    assert(expanded.includes('aria-pressed="true"'));
    assert(expanded.includes('Show fewer'));
  }
});

test('shared game type badges show every type and omit missing types without a category fallback', async () => {
  const GameTypeBadges = await component(
    'src/components/GameTypeBadges/GameTypeBadges.tsx',
  );
  const html = render(GameTypeBadges, {
    gameTypes: ['Competitive', 'Party', 'Social'],
  });
  assert(html.includes('aria-label="Game types"'));
  for (const tag of ['Competitive', 'Party', 'Social'])
    assert(html.includes(`<li>${tag}</li>`));
  assert.equal((html.match(/<li>/g) || []).length, 3);
  assert.equal(render(GameTypeBadges, { gameTypes: [] }), '');
});

const collectionDialog = (props) =>
  render(CollectionDialog, {
    games: games.slice(0, 5),
    model: { collection: null, active: '', save() {}, startImport() {} },
    openerRef: { current: null },
    fallbackRef: { current: null },
    onClose() {},
    ...props,
  });
const checkedTitles = (html) =>
  [...html.matchAll(/<li><label><input type="checkbox"( checked="")?/g)].map(
    (match) => !!match[1],
  );

test('a new collection starts on a page with both ways, import first', () => {
  assert.equal(firstView('new'), 'start');
  const html = collectionDialog({ mode: 'new' });
  assert.match(html, /<h2[^>]*>Add your own collection<\/h2>/);
  const importAt = html.indexOf('Import from BoardGameGeek<span');
  assert(importAt > 0 && html.includes('Recommended', importAt));
  assert(html.indexOf('Choose games manually</button>') > importAt);
  assert(!html.includes('type="checkbox"'));
});

test('a collection chosen by hand starts with no games and cannot be created yet', () => {
  const html = collectionDialog({ mode: 'new', startAt: 'choose' });
  assert.equal(checkedTitles(html).length, 5);
  assert(checkedTitles(html).every((checked) => !checked));
  assert.match(html, /0 games of 5 selected/);
  assert.match(html, /<button disabled="">Create collection<\/button>/);
  assert.match(html, />Back</);
});

test('editing and copying open the manual view with the collection filled in', () => {
  const own = games.slice(0, 5);
  const collection = { name: 'Fredagsspel', games: [own[1], own[3]] };
  for (const [mode, button] of [
    ['edit', 'Save'],
    ['copy', 'Save copy'],
  ]) {
    assert.equal(firstView(mode), 'choose');
    const html = collectionDialog({
      mode,
      model: { collection, active: 'x', save() {}, startImport() {} },
    });
    assert.match(html, /value="Fredagsspel"/);
    const sorted = [...own].sort((a, b) =>
      a.title.localeCompare(b.title, 'en'),
    );
    assert.deepEqual(
      checkedTitles(html),
      sorted.map((game) => collection.games.includes(game)),
    );
    assert.match(html, /2 games of 5 selected/);
    assert.match(html, new RegExp(`<button>${button}</button>`));
    // No start page to go back to.
    assert(!html.includes('>Back<'));
  }
});

test('an imported collection offers only its own games', () => {
  const own = games.slice(0, 2).map((game) => ({ ...game, bggId: 1 }));
  const html = collectionDialog({
    mode: 'edit',
    model: {
      collection: { name: 'BGG', bggOnly: false, games: own },
      active: 'x',
      save() {},
      startImport() {},
    },
  });
  assert.equal(checkedTitles(html).length, 2);
  assert.match(html, /2 games of 2 selected/);
});

test('sharing shows the name, a read-only link and the copy button', (t) => {
  assert.equal(firstView('share'), 'share');
  // The link is built on the page's own address.
  globalThis.location = new URL('https://example.test/');
  t.after(() => delete globalThis.location);
  const html = collectionDialog({
    mode: 'share',
    model: {
      collection: { name: 'Fredagsspel', games: games.slice(0, 2) },
      active: 'x',
      save() {},
      startImport() {},
    },
  });
  assert.match(html, />Share collection</);
  assert.match(html, /Fredagsspel/);
  assert.match(html, /<input readOnly="" value="[^"]+#samling/);
  assert.match(html, /Copy link<\/button>/);
});
