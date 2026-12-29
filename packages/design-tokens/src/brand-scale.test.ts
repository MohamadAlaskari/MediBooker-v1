import { describe, expect, it } from 'vitest';
import { brandContrast, brandPairs } from './brand-pairs.js';
import { generateBrandScale } from './brand-scale.js';
import { createColorTheme, type BrandScale } from './color-theme.js';
import { contrastRatio } from './contrast.js';
import { BRAND_PRESETS } from './generated/tokens.js';
import { oklchOf } from './oklch.js';

function failing(scale: BrandScale): string[] {
  return (['light', 'dark'] as const).flatMap((scheme) =>
    brandPairs(createColorTheme(scheme, scale))
      .filter(
        ({ foreground, background, minimum }) => contrastRatio(foreground, background) < minimum,
      )
      .map(({ label }) => `${scheme}: ${label}`),
  );
}

const hexOfNumber = (value: number): string => `#${value.toString(16).padStart(6, '0')}`;

/** Every colour with channels at 0, 51, … 255, and 600 more from a fixed sequence. */
function sampleColors(): string[] {
  const channels = [0, 51, 102, 153, 204, 255];
  const grid = channels.flatMap((r) =>
    channels.flatMap((g) => channels.map((b) => hexOfNumber(r * 65536 + g * 256 + b))),
  );
  let state = 20261228;
  const random = Array.from({ length: 600 }, () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return hexOfNumber(Math.floor(state / 256));
  });
  return [...grid, ...random];
}

describe('generateBrandScale (BR-23)', () => {
  it('makes a readable scale of eleven steps from any colour, light and dark', () => {
    const problems = sampleColors().flatMap((hex) => {
      const { scale } = generateBrandScale(hex);
      const steps = Object.values(scale);
      const found = failing(scale);
      return steps.length === 11 && steps.every((step) => /^#[0-9a-f]{6}$/.test(step))
        ? found.map((label) => `${hex} ${label}`)
        : [`${hex} ${steps.join(',')}`];
    });
    expect(problems).toEqual([]);
    // 816 colours, each with every pair: a busy CI runner needs more than the default five seconds.
  }, 60_000);

  it.each(Object.entries(BRAND_PRESETS))('keeps the colour of %s as it is', (_, preset) => {
    const { scale, adjusted } = generateBrandScale(preset[600]);
    expect(adjusted).toBe(false);
    expect(scale[600]).toBe(preset[600]);
    for (const step of [50, 100, 200, 300, 400, 700, 800, 900, 950] as const) {
      const apart = Math.abs(oklchOf(scale[step]).lightness - oklchOf(preset[step]).lightness);
      expect(apart).toBeLessThan(0.05);
    }
  });

  it('darkens a colour that white text could not be read on, and says so', () => {
    const { scale, adjusted } = generateBrandScale('#A375E5');
    expect(contrastRatio('#a375e5', '#ffffff')).toBeLessThan(4.5);
    expect(adjusted).toBe(true);
    expect(contrastRatio(scale[600], '#ffffff')).toBeGreaterThanOrEqual(4.5);
    // The nearest one, so still the practice's violet and no darker than it must be.
    expect(contrastRatio(scale[600], '#ffffff')).toBeLessThan(4.8);
    expect(oklchOf(scale[600]).hue).toBeCloseTo(oklchOf('#a375e5').hue, 1);
  });

  it('takes a hex code in capitals as the same colour', () => {
    expect(generateBrandScale('#0B7A6E')).toEqual(generateBrandScale('#0b7a6e'));
    expect(generateBrandScale('#0B7A6E').adjusted).toBe(false);
  });

  it('gives a very dark button lighter states, so that they can be told apart', () => {
    const { scale } = generateBrandScale('#101418');
    const own = oklchOf(scale[600]).lightness;
    expect(oklchOf(scale[700]).lightness).toBeGreaterThan(own + 0.03);
    expect(oklchOf(scale[800]).lightness).toBeGreaterThan(oklchOf(scale[700]).lightness);
  });

  it('keeps a grey grey', () => {
    for (const step of Object.values(generateBrandScale('#777777').scale)) {
      expect(oklchOf(step).chroma).toBeLessThan(0.01);
    }
  });

  it.each(['#fff', '0b7a6e', '#0b7a6e80', 'red', '#0b7a6g', ''])('refuses %j', (hex) => {
    expect(() => generateBrandScale(hex)).toThrow(RangeError);
  });
});

describe('brandContrast', () => {
  it('names the weaker of light and dark (W19)', () => {
    const teal = brandContrast(BRAND_PRESETS.teal);
    expect(teal.button).toBeCloseTo(5.22, 1);
    expect(teal.link).toBeCloseTo(6.72, 1);
    // Violet reads better in light than in dark.
    expect(brandContrast(BRAND_PRESETS.violet).button).toBeCloseTo(5.62, 1);
  });
});
