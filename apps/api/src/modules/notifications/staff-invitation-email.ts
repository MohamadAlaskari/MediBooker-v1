import { DEFAULT_LOCALE, isLocale, messages } from '@medibooker/i18n';
import { createTranslator } from 'use-intl/core';
import { isolated, laidOut, type RenderedEmail } from './email-layout.js';

/** The web page that opens an invitation to the team (M03 part 2). */
export const STAFF_INVITATION_PAGE = 'staff-invitation';

export interface StaffInvitationEmail {
  /** The language practice management chose for it. */
  readonly locale: string;
  readonly webUrl: string;
  readonly practiceId: string;
  readonly token: string;
  readonly practiceName: string;
}

/** The link names the practice and the token in its fragment: neither reaches a server log (03 §7). */
export function invitationLinkOf({
  locale,
  webUrl,
  practiceId,
  token,
}: Omit<StaffInvitationEmail, 'practiceName'>): string {
  return `${webUrl}/${locale}/${STAFF_INVITATION_PAGE}#practice=${practiceId}&token=${token}`;
}

/**
 * E09, rendered when it is sent: practice management invited this address to the team. Its link works
 * for the seven days of the invitation. It names no role and nobody of the team.
 */
export function renderStaffInvitationEmail(invitation: StaffInvitationEmail): RenderedEmail {
  const locale = isLocale(invitation.locale) ? invitation.locale : DEFAULT_LOCALE;
  const t = createTranslator({ locale, messages: messages[locale], namespace: 'emails' });
  const practice = isolated(invitation.practiceName);
  return laidOut({
    locale,
    subject: t('staffInvitation.subject', { practice }),
    heading: t('staffInvitation.heading'),
    body: t('staffInvitation.body', { practice }),
    footer: t('footerInvitation', { practice }),
    action: {
      label: t('staffInvitation.action'),
      link: invitationLinkOf({ ...invitation, locale }),
      validity: t('validityDays'),
    },
  });
}
