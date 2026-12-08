import { describe, expect, it } from 'vitest';
import { en } from './en';
import { pl } from './pl';
import { translate } from './index';

/** Flatten a nested dictionary into dot-path keys. */
const keys = (obj: object, prefix = ''): string[] =>
  Object.entries(obj).flatMap(([k, v]) => (typeof v === 'string' ? [`${prefix}${k}`] : keys(v as object, `${prefix}${k}.`)));

describe('i18n', () => {
  it('Polish dictionary has exactly the same keys as English', () => {
    expect(keys(pl).sort()).toEqual(keys(en).sort());
  });

  it('keeps the same {placeholders} in both languages', () => {
    const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of keys(en)) {
      const get = (d: object) => k.split('.').reduce<unknown>((n, p) => (n as Record<string, unknown>)[p], d) as string;
      expect(placeholders(get(pl)), k).toEqual(placeholders(get(en)));
    }
  });

  it('translates and interpolates parameters', () => {
    expect(translate('en', 'toolbar.start')).toBe('Start');
    expect(translate('pl', 'toolbar.step')).toBe('Krok');
    expect(translate('en', 'diag.multiple-drivers', { port: 'IN1', block: 'and_1' })).toBe('Input IN1 of block and_1 has more than one source.');
    expect(translate('pl', 'canvas.slowMotion', { layer: 2, max: 4 })).toBe('slow motion · warstwa 2 / 4');
  });
});
