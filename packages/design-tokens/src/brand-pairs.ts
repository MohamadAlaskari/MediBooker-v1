import { createColorTheme, type BrandScale, type ColorTheme } from './color-theme.js';
import { contrastRatio } from './contrast.js';

/** Two colours of the interface that meet, and the contrast they need (WCAG 2.2 AA). */
export interface ColorPair {
  readonly label: string;
  readonly foreground: string;
  readonly background: string;
  readonly minimum: 3 | 4.5;
}

const TEXT = 4.5;
const GRAPHIC = 3;

/** Every pair a practice's colour takes part in (BR-23): the presets' tests and the generator. */
export function brandPairs(theme: ColorTheme): readonly ColorPair[] {
  const { bg, border, icon, text } = theme;
  const surfaces = [
    ['bg/canvas', bg.canvas],
    ['bg/surface', bg.surface],
    ['bg/surface-raised', bg.surfaceRaised],
    ['bg/subtle', bg.subtle],
  ] as const;
  const onSurfaces = (name: string, foreground: string, minimum: 3 | 4.5): ColorPair[] =>
    surfaces.map(([surface, background]) => ({
      label: `${name} on ${surface}`,
      foreground,
      background,
      minimum,
    }));
  return [
    ...onSurfaces('text/brand', text.brand, TEXT),
    ...onSurfaces('icon/brand', icon.brand, GRAPHIC),
    ...onSurfaces('border/brand', border.brand, GRAPHIC),
    ...onSurfaces('border/focus', border.focus, GRAPHIC),
    pair('text/brand on bg/brand-subtle', text.brand, bg.brandSubtle, TEXT),
    pair('text/brand on bg/brand-muted', text.brand, bg.brandMuted, TEXT),
    pair('icon/brand on bg/brand-subtle', icon.brand, bg.brandSubtle, GRAPHIC),
    pair('border/brand on bg/brand-subtle', border.brand, bg.brandSubtle, GRAPHIC),
    pair('text/on-brand on bg/brand', text.onBrand, bg.brand, TEXT),
    pair('text/on-brand on bg/brand-hover', text.onBrand, bg.brandHover, TEXT),
    pair('text/on-brand on bg/brand-pressed', text.onBrand, bg.brandPressed, TEXT),
    pair('icon/on-brand on bg/brand', icon.onBrand, bg.brand, GRAPHIC),
  ];
}

function pair(label: string, foreground: string, background: string, minimum: 3 | 4.5): ColorPair {
  return { label, foreground, background, minimum };
}

/**
 * How well a practice's colour reads: the weaker value of the light and the dark theme, for the
 * text on its buttons and for its links on the page.
 */
export function brandContrast(scale: BrandScale): {
  readonly button: number;
  readonly link: number;
} {
  const themes = [createColorTheme('light', scale), createColorTheme('dark', scale)];
  return {
    button: Math.min(...themes.map(({ bg, text }) => contrastRatio(text.onBrand, bg.brand))),
    link: Math.min(...themes.map(({ bg, text }) => contrastRatio(text.brand, bg.canvas))),
  };
}
