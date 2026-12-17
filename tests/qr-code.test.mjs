import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

// Bundle the modules, since their own imports omit the .ts extension.
const load = (entry) =>
  import(
    `data:text/javascript;base64,${Buffer.from(
      buildSync({
        entryPoints: [entry],
        bundle: true,
        format: 'esm',
        platform: 'node',
        write: false,
      }).outputFiles[0].text,
    ).toString('base64')}`
  );
const { denseQrSize, makeQr } = await load('src/utils/qrCode.ts');

function darkModules(path) {
  const dark = new Set();
  for (const [, col, row, width] of path.matchAll(/M(\d+) (\d+)h(\d+)/g))
    for (let x = 0; x < Number(width); x++)
      dark.add(`${Number(col) + x},${row}`);
  return dark;
}

test('a short address gives a small code with its finder patterns', () => {
  const qr = makeQr('https://boardgame-catalog.netlify.app/');
  assert.ok(qr);
  assert.equal(qr.size, 29);
  const dark = darkModules(qr.path);
  // The top left finder pattern: a dark ring around a light ring and a
  // dark centre, followed by a light separator.
  for (let i = 0; i < 7; i++) {
    assert.ok(dark.has(`${i},0`) && dark.has(`0,${i}`) && dark.has(`${i},6`));
    assert.ok(!dark.has(`7,${i}`));
  }
  assert.ok(!dark.has('1,1') && dark.has('2,2') && dark.has('4,4'));
});

test('the same address always gives the same code', () => {
  assert.deepEqual(
    makeQr('https://example.org/'),
    makeQr('https://example.org/'),
  );
});

test('a collection link with many games gives a dense code', () => {
  const ids = Array.from({ length: 60 }, (_, i) => `%22bgg-${100000 + i}%22`);
  const qr = makeQr(`https://example.org/#samling=${ids.join('%2C')}`);
  assert.ok(qr && qr.size > denseQrSize);
});

test('text too long for any QR code gives no code', () => {
  assert.equal(makeQr('a'.repeat(3000)), null);
});
