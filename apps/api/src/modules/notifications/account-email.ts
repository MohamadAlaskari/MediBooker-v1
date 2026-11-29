import { DEFAULT_LOCALE, isLocale, messages } from '@medibooker/i18n';
import { createTranslator } from 'use-intl/core';
import type { AccountNotificationTemplate } from '../../generated/platform/enums.js';
import { isolated, laidOut, type RenderedEmail } from './email-layout.js';

/** Where an e-mail's link leads, and how long it works. */
interface TemplateLink {
  /** The page its link leads to. */
  readonly page: string;
  /** How long its link works: the 30 minutes of ADR 0004 §8, or the week of a security link. */
  readonly validity: 'validity' | 'validityDays';
}

/** The namespace of its texts: an e-mail with a link has an action too. */
type LinkedTexts = 'verify' | 'reset' | 'newSignIn' | 'passwordChanged' | 'secondFactorEnabled';
type NoticeTexts = 'teamRoleChanged' | 'teamAccessEnded' | 'teamSecondFactorReset';

type TemplateTexts =
  | {
      readonly texts: LinkedTexts;
      readonly link: TemplateLink;
      /** A security e-mail: its footer does not tell a stranger to ignore it. */
      readonly security: boolean;
    }
  | {
      /** A notice of the team (E13 to E15): it tells, and asks nothing of the person. */
      readonly texts: NoticeTexts;
      readonly link?: undefined;
      readonly security: boolean;
    };

const TEMPLATES: Readonly<Record<AccountNotificationTemplate, TemplateTexts>> = {
  EMAIL_VERIFICATION: {
    texts: 'verify',
    link: { page: 'verify-email', validity: 'validity' },
    security: false,
  },
  PASSWORD_RESET: {
    texts: 'reset',
    link: { page: 'reset-password', validity: 'validity' },
    security: false,
  },
  NEW_SIGN_IN: {
    texts: 'newSignIn',
    link: { page: 'secure-account', validity: 'validityDays' },
    security: true,
  },
  PASSWORD_CHANGED: {
    texts: 'passwordChanged',
    link: { page: 'secure-account', validity: 'validityDays' },
    security: true,
  },
  SECOND_FACTOR_ENABLED: {
    texts: 'secondFactorEnabled',
    link: { page: 'secure-account', validity: 'validityDays' },
    security: true,
  },
  // What practice management changed (D17): no link, no role, and the security footer, because a
  // stranger is not told to ignore it.
  TEAM_ROLE_CHANGED: { texts: 'teamRoleChanged', security: true },
  TEAM_ACCESS_ENDED: { texts: 'teamAccessEnded', security: true },
  TEAM_SECOND_FACTOR_RESET: { texts: 'teamSecondFactorReset', security: true },
};

/** An e-mail with a link carries a token; a notice of the team has neither (E13 to E15). */
export function hasLink(template: AccountNotificationTemplate): boolean {
  return TEMPLATES[template].link !== undefined;
}

/** The e-mails that say when something happened to the account (A04, D17). */
export function isSecurityTemplate(template: AccountNotificationTemplate): boolean {
  return TEMPLATES[template].security;
}

/** What a security e-mail tells: when, with what, and how the practice writes a time (A04). */
export interface AccountEmailDetails {
  /** The sign-in of E10, the new password, or the app put in force. */
  readonly at: Temporal.Instant;
  /** E10: the browser or app and system, coarse; null when unknown. */
  readonly device?: string | null;
  readonly timeZone: string;
  readonly numberingSystem: string;
  readonly hourCycle: string;
}

/** A time as the practice writes it: its zone, its digits, its hours, in the account's language. */
function written(locale: string, details: AccountEmailDetails): string {
  const tag = `${locale}-u-nu-${details.numberingSystem}-hc-${details.hourCycle}`;
  return new Intl.DateTimeFormat(tag, {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: details.timeZone,
  }).format(details.at.epochMilliseconds);
}

/**
 * An account e-mail, rendered when it is sent, in the language of the account: RTL HTML and plain
 * text, inline colours and no tracking. The link names the token in its fragment, so it reaches no
 * server log (03 §7). The caller passes a link from PUBLIC_WEB_URL, never from a request, and the
 * name of the practice whose account it is (ADR 0016). A security e-mail (A04) also says when, and
 * with what device, isolated from the sentence around it. A notice of the team (E13 to E15) has no
 * link and takes no token.
 */
export function renderAccountEmail(
  template: AccountNotificationTemplate,
  accountLocale: string,
  webUrl: string,
  token: string | undefined,
  practiceName: string,
  details?: AccountEmailDetails,
): RenderedEmail {
  const locale = isLocale(accountLocale) ? accountLocale : DEFAULT_LOCALE;
  const entry = TEMPLATES[template];
  const { texts, security } = entry;
  const t = createTranslator({ locale, messages: messages[locale], namespace: 'emails' });
  if ((entry.link === undefined) !== (token === undefined)) {
    throw new Error('an account e-mail has a token exactly when it has a link');
  }
  const subject = t(`${texts}.subject`);
  const heading = t(`${texts}.heading`);
  // The client names itself, and anyone can send any name: E10 says so (the review of A04 part 2b).
  const deviceName = details?.device;
  const body = t(`${texts}.body`, {
    practice: isolated(practiceName),
    when: details === undefined ? '' : isolated(written(locale, details)),
    device:
      deviceName === undefined || deviceName === null
        ? t('unknownDevice')
        : t('deviceNamed', { name: isolated(deviceName) }),
  });
  const footer = t(security ? 'footerSecurity' : 'footer', { practice: isolated(practiceName) });
  const action =
    entry.link === undefined || token === undefined
      ? undefined
      : {
          label: t(`${entry.texts}.action`),
          link: `${webUrl}/${locale}/${entry.link.page}#token=${token}`,
          validity: t(entry.link.validity),
        };
  return laidOut({
    locale,
    subject,
    heading,
    body,
    footer,
    ...(action === undefined ? {} : { action }),
  });
}
