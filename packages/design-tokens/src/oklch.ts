/** A colour in OKLCH: lightness 0 to 1, chroma, hue in radians. Equal steps look equal. */
export interface Oklch {
  readonly lightness: number;
  readonly chroma: number;
  readonly hue: number;
}

function toLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function toGamma(channel: number): number {
  return channel <= 0.0031308 ? channel * 12.92 : 1.055 * channel ** (1 / 2.4) - 0.055;
}

/** The conversion of Björn Ottosson's OKLab, from an opaque `#rrggbb`. */
export function oklchOf(hex: string): Oklch {
  const channel = (start: number): number =>
    toLinear(Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  const [red, green, blue] = [channel(1), channel(3), channel(5)];
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    lightness: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    chroma: Math.hypot(a, b),
    hue: Math.atan2(b, a),
  };
}

function linearRgbOf({ lightness, chroma, hue }: Oklch): readonly [number, number, number] {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Half a step of an 8-bit channel: what rounding hides is inside the gamut. */
const TOLERANCE = 0.0005;

function isDisplayable(color: Oklch): boolean {
  return linearRgbOf(color).every((channel) => channel >= -TOLERANCE && channel <= 1 + TOLERANCE);
}

/** The nearest displayable colour of the same lightness and hue, as `#rrggbb`. */
export function hexOf(color: Oklch): string {
  let inside = isDisplayable(color) ? color.chroma : 0;
  for (let outside = color.chroma; outside - inside > 0.0005;) {
    const middle = (inside + outside) / 2;
    if (isDisplayable({ ...color, chroma: middle })) inside = middle;
    else outside = middle;
  }
  const channels = linearRgbOf({ ...color, chroma: inside }).map((channel) =>
    Math.round(255 * toGamma(Math.min(1, Math.max(0, channel))))
      .toString(16)
      .padStart(2, '0'),
  );
  return `#${channels.join('')}`;
}
