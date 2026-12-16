import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSync } from 'esbuild';

const code = buildSync({
  entryPoints: ['src/utils/pickerMode.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
}).outputFiles[0].text;
const { readPickerMode, savePickerMode } = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`
);

function useStorage(t, storage) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: storage,
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
}

test('the picker mode is remembered and ignores unknown values', (t) => {
  const values = new Map();
  useStorage(t, {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
  assert.equal(readPickerMode(), null);
  savePickerMode('advanced');
  assert.equal(readPickerMode(), 'advanced');
  savePickerMode('simple');
  assert.equal(readPickerMode(), 'simple');
  values.set([...values.keys()][0], 'ai');
  assert.equal(readPickerMode(), null);
});

test('unavailable storage neither throws nor restores a mode', (t) => {
  useStorage(t, {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('full');
    },
  });
  assert.doesNotThrow(() => savePickerMode('advanced'));
  assert.equal(readPickerMode(), null);
});
