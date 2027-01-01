import { createColorTheme } from '@medibooker/design-tokens';
import { getDirection } from '@medibooker/i18n';

export interface RenderedEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

/** The button of an e-mail: what it says, where it leads, and how long its link works. */
export interface EmailAction {
  readonly label: string;
  readonly link: string;
  readonly validity: string;
}

/** One line of the box below the text: what it is about, and what is the case. */
export interface EmailDetail {
  readonly label: string;
  readonly value: string;
}

/** What an e-mail says, already in its language. */
export interface EmailParts {
  readonly locale: string;
  readonly subject: string;
  readonly heading: string;
  readonly body: string;
  readonly details?: readonly EmailDetail[];
  readonly footer: string;
  readonly action?: EmailAction;
}

/** FIRST STRONG ISOLATE and POP DIRECTIONAL ISOLATE, as numbers: no such character in this file. */
const FSI = String.fromCodePoint(0x2068);
const PDI = String.fromCodePoint(0x2069);

/**
 * A name the practice chose, isolated from the sentence around it: Latin in Arabic and the other
 * way round keep their order, and the name cannot turn the rest of the line (the security review
 * of A04 part 2a).
 */
export function isolated(text: string): string {
  return `${FSI}${text}${PDI}`;
}

function escaped(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * The one layout of every e-mail (A02, E09): RTL or LTR HTML by its language and plain text, inline
 * colours of the light theme and no tracking. The texts arrive translated; the link of the action
 * comes from PUBLIC_WEB_URL, never from a request.
 */
export function laidOut({
  locale,
  subject,
  heading,
  body,
  details = [],
  footer,
  action,
}: EmailParts): RenderedEmail {
  const { bg, text } = createColorTheme('light');
  const direction = getDirection(locale);
  const paragraph = `margin:0 0 16px;font:16px/24px sans-serif;color:${text.secondary}`;
  const facts = details.map(({ label, value }) => `${label}: ${value}`);
  const lines = [
    heading,
    '',
    body,
    '',
    ...(facts.length === 0 ? [] : [...facts, '']),
    ...(action === undefined ? [] : [action.link, '', action.validity, '']),
    footer,
  ];
  const box =
    details.length === 0
      ? ''
      : `<div style="margin:0 0 16px;padding:16px 16px 8px;background:${bg.subtle};border-radius:8px">
${details
  .map(
    ({ label, value }) =>
      `<p style="margin:0 0 8px;font:14px/20px sans-serif;color:${text.secondary}">${escaped(label)}<br><strong style="font:bold 16px/24px sans-serif;color:${text.primary}">${escaped(value)}</strong></p>`,
  )
  .join('\n')}
</div>
`;
  const button =
    action === undefined
      ? ''
      : `<p style="margin:0 0 16px"><a href="${escaped(action.link)}" style="display:inline-block;padding:12px 24px;background:${bg.brand};color:${text.onBrand};border-radius:8px;font:bold 16px/24px sans-serif;text-decoration:none">${escaped(action.label)}</a></p>
<p style="${paragraph}">${escaped(action.validity)}</p>
`;
  return {
    subject,
    text: lines.join('\n'),
    html: `<!doctype html>
<html lang="${locale}" dir="${direction}">
<body style="margin:0;padding:24px;background:${bg.canvas}">
<div style="max-width:560px;margin:0 auto;padding:24px;background:${bg.surface};border-radius:12px;text-align:start">
<h1 style="margin:0 0 16px;font:bold 24px/32px sans-serif;color:${text.primary}">${escaped(heading)}</h1>
<p style="${paragraph}">${escaped(body)}</p>
${box}${button}<p style="margin:0;font:12px/18px sans-serif;color:${text.secondary}">${escaped(footer)}</p>
</div>
</body>
</html>
`,
  };
}
