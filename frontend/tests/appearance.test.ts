import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { defaultPalette, isPalette, paletteGroups, palettes, paletteScript } from '../features/appearance/palettes.ts';
import { messages } from '../shared/i18n/messages.ts';
import { japanese } from '../shared/i18n/messages-ja.ts';

const css = readFileSync(new URL('../app/console/console.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map(([, selector, body]) => ({ selector, values: Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/gu)].map(([, name, value]) => [name, value.trim()])) }));

/** The colours one palette ends up with, following the order of the stylesheet. */
function colours(palette: string, inMenu = false) {
  const values: Record<string, string> = {};
  for (const rule of rules) if (/^\s*\.console-root, \.palette-sample\s*$/u.test(rule.selector) || rule.selector.includes(`html[data-palette="${palette}"] .console-root`) || (inMenu && rule.selector.includes(`html[data-palette="${palette}"] .console-sidebar`))) Object.assign(values, rule.values);
  const read = (name: string): string => values[name].replace(/var\(--([\w-]+)\)/gu, (_, inner) => read(inner));
  return (name: string) => { const [h, s, l] = read(name).split(/\s+/u).map(Number.parseFloat); return { h, s: s / 100, l: l / 100 }; };
}
function luminance({ h, s, l }: { h: number; s: number; l: number }) {
  const channel = (n: number) => { const k = (n + h / 30) % 12, value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}
const contrast = (a: Parameters<typeof luminance>[0], b: Parameters<typeof luminance>[0]) => { const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (light + 0.05) / (dark + 0.05); };

test('every palette has its own colours and readable text', () => {
  for (const palette of palettes) {
    if (palette !== defaultPalette) assert.ok(css.includes(`html[data-palette="${palette}"]`), `${palette} has no colours`);
    const colour = colours(palette), menu = colours(palette, true);
    // The original colours are kept value for value, faint secondary text on grey included.
    const pairs: [string, string, number][] = [['foreground', 'background', 7], ['foreground', 'accent', 7], ['muted-foreground', 'background', 4.5], ['primary-foreground', 'primary', 4.5], ['sidebar-foreground', 'sidebar-background', 4.5],
      ...(palette === 'classic' ? [] : [['muted-foreground', 'accent', 4.5], ['sidebar-accent-foreground', 'sidebar-accent', 7], ['primary', 'background', 4.5], ['destructive', 'background', 4.5], ['primary', 'card', 4.5], ['muted-foreground', 'card-tint', 4.5], ['ai', 'ai-soft', 4.5], ['ai', 'card', 4.5]] as [string, string, number][])];
    for (const [text, surface, least] of pairs) assert.ok(contrast(colour(text), colour(surface)) >= least, `${palette}: ${text} on ${surface} is ${contrast(colour(text), colour(surface)).toFixed(2)}`);
    // These two write their buttons in the main colour on a soft patch.
    if (palette === 'paper' || palette === 'planet') assert.ok(contrast(colour('primary'), colour('accent')) >= 4.5, `${palette}: buttons`);
    // The menu can be dark, with its own text colours.
    if (palette !== 'classic') for (const [text, surface, least] of [['muted-foreground', 'sidebar-background', 4.5], ['foreground', 'sidebar-background', 7], ['muted-foreground', 'accent', 3]] as const) assert.ok(contrast(menu(text), menu(surface)) >= least, `${palette}, menu: ${text} on ${surface} is ${contrast(menu(text), menu(surface)).toFixed(2)}`);
  }
});

test('the first-paint script takes only known palettes and survives blocked storage', () => {
  const run = (getItem: () => string | null) => { const dataset: Record<string, string> = {}; runInNewContext(paletteScript, { localStorage: { getItem }, document: { documentElement: { dataset } } }); return dataset.palette; };
  assert.equal(run(() => 'sage'), 'sage');
  assert.equal(run(() => 'no-such'), defaultPalette);
  assert.equal(run(() => null), defaultPalette);
  assert.equal(run(() => { throw new Error('blocked'); }), undefined);
  assert.equal(isPalette('toString'), false);
});

test('palette names are translated', () => {
  for (const name of paletteGroups.flatMap(group => [group.name, ...group.palettes.map(palette => palette.name)])) assert.ok(messages[name] && japanese[name], name);
});
