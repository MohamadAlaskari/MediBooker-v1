import { brandPairs } from './brand-pairs.js';
import { createColorTheme, type BrandScale, type BrandStep } from './color-theme.js';
import { contrastRatio } from './contrast.js';
import { hexOf, oklchOf } from './oklch.js';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

interface StepTarget {
  readonly step: BrandStep;
  /** The presets' lightness; undefined where it depends on the practice's own colour. */
  readonly lightness?: number;
  /** The step's chroma as a part of the own colour's, and at most this. */
  readonly chroma: number;
  readonly limit: number;
  /** Where the lightness goes while a pair fails: darker in light, lighter in dark. */
  readonly towards: -1 | 1;
}

/**
 * The curve of the five presets, measured in OKLCH. In this order, because a step is checked
 * against the ones before it: a link (700) also stands on the tints (50, 100) of its own colour.
 */
const TARGETS: readonly StepTarget[] = [
  { step: '50', lightness: 0.97, chroma: 0.1, limit: 0.016, towards: 1 },
  { step: '100', lightness: 0.929, chroma: 0.25, limit: 0.04, towards: 1 },
  { step: '900', lightness: 0.323, chroma: 0.6, limit: 0.11, towards: -1 },
  { step: '950', lightness: 0.229, chroma: 0.4, limit: 0.075, towards: -1 },
  { step: '700', chroma: 0.86, limit: 0.2, towards: -1 },
  { step: '800', chroma: 0.72, limit: 0.17, towards: -1 },
  { step: '400', lightness: 0.665, chroma: 0.96, limit: 0.17, towards: 1 },
  { step: '300', lightness: 0.766, chroma: 0.75, limit: 0.13, towards: 1 },
  { step: '200', lightness: 0.858, chroma: 0.47, limit: 0.08, towards: 1 },
];

/** How much darker than the button its hover (700) and its pressed state (800) are. */
const DARKER: Readonly<Partial<Record<BrandStep, number>>> = { 700: 0.066, 800: 0.122 };
/** A button darker than this gets lighter states: there is no room below. */
const DARKEST = 0.3;
const LIGHTNESS_STEP = 0.005;

type PartialScale = Partial<Record<BrandStep, string>>;

/** Whether every pair whose two colours are known has the contrast it needs, light and dark. */
function passes(scale: PartialScale): boolean {
  return (['light', 'dark'] as const).every((scheme) =>
    brandPairs(createColorTheme(scheme, scale as BrandScale)).every(
      ({ foreground, background, minimum }) =>
        // A step still to come has no colour yet, whatever the type says.
        (foreground as string | undefined) === undefined ||
        (background as string | undefined) === undefined ||
        contrastRatio(foreground, background) >= minimum,
    ),
  );
}

/**
 * The eleven steps of a practice's own colour (BR-23, 05 §3.2). The colour itself is the button
 * (600) when every text on it can be read; else the nearest lightness that can, and `adjusted`
 * says so. The other steps follow the presets' curve in the colour's hue. The API decides with it,
 * and the preview of W19 shows the same.
 */
export function generateBrandScale(hex: string): {
  readonly scale: BrandScale;
  readonly adjusted: boolean;
} {
  if (!HEX_COLOR.test(hex)) throw new RangeError(`Not an opaque hex colour: ${hex}`);
  const own = hex.toLowerCase();
  const color = oklchOf(own);
  const scale: PartialScale = { 600: own };
  let button = color.lightness;
  while (!passes(scale)) {
    button -= LIGHTNESS_STEP;
    scale[600] = hexOf({ ...color, lightness: button });
  }
  for (const { step, lightness, chroma, limit, towards } of TARGETS) {
    const apart = DARKER[step] ?? 0;
    let value = lightness ?? (button < DARKEST ? button + apart : button - apart);
    const toned = { ...color, chroma: Math.min(color.chroma * chroma, limit) };
    do {
      scale[step] = hexOf({ ...toned, lightness: value });
      value += towards * LIGHTNESS_STEP;
    } while (!passes(scale) && value > 0 && value < 1);
  }
  // Used by no token of the interface: halfway between its neighbours.
  const above = oklchOf(scale[400] ?? own);
  scale[500] = hexOf({
    lightness: (above.lightness + button) / 2,
    chroma: Math.min(color.chroma, 0.19),
    hue: color.hue,
  });
  return { scale: scale as BrandScale, adjusted: scale[600] !== own };
}
