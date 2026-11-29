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

/** What an e-mail says, already in its language. */
export interface EmailParts {
  readonly locale: string;
  readonly subject: string;
  readonly heading: string;
  readonly body: string;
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
  footer,
  action,
}: EmailParts): RenderedEmail {
  const { bg, text } = createColorTheme('light');
  const direction = getDirection(locale);
  const paragraph = `margin:0 0 16px;font:16px/24px sans-serif;color:${text.secondary}`;
  const lines =
    action === undefined
      ? [heading, '', body, '', footer]
      : [heading, '', body, '', action.link, '', action.validity, '', footer];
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
${button}<p style="margin:0;font:12px/18px sans-serif;color:${text.secondary}">${escaped(footer)}</p>
</div>
</body>
</html>
`,
  };
}
