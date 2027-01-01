import { DEFAULT_LOCALE, isLocale, messages } from '@medibooker/i18n';
import { createTranslator } from 'use-intl/core';
import { isolated, laidOut, type RenderedEmail } from './email-layout.js';
import { type PracticeWriting, writtenTime } from './practice-writing.js';
import { invitationLinkOf, type StaffInvitationEmail } from './staff-invitation-email.js';

export interface SupportInvitationEmail extends StaffInvitationEmail {
  /** When the access ends by itself, accepted or not. */
  readonly endsAt: Temporal.Instant;
  readonly writing: PracticeWriting;
}

/**
 * E16, rendered when it is sent: practice management lets this address in for a time, as support
 * (ADR 0005 §9.4). It says when that ends and what is recorded. It names neither the reason
 * nor who granted it: the reason is for practice management only.
 */
export function renderSupportInvitationEmail({
  endsAt,
  writing,
  ...invitation
}: SupportInvitationEmail): RenderedEmail {
  const locale = isLocale(invitation.locale) ? invitation.locale : DEFAULT_LOCALE;
  const t = createTranslator({ locale, messages: messages[locale], namespace: 'emails' });
  const practice = isolated(invitation.practiceName);
  return laidOut({
    locale,
    subject: t('supportInvitation.subject', { practice }),
    heading: t('supportInvitation.heading'),
    body: t('supportInvitation.body', { practice }),
    details: [
      {
        label: t('supportInvitation.ends'),
        value: t('supportInvitation.endsAt', { when: writtenTime(locale, endsAt, writing) }),
      },
      { label: t('supportInvitation.recorded'), value: t('supportInvitation.recordedWhat') },
    ],
    footer: t('footerSupport', { practice }),
    action: {
      label: t('supportInvitation.action'),
      // The page says what it is about before anyone signs in; the API goes by the grant alone.
      link: `${invitationLinkOf({ ...invitation, locale })}&kind=support`,
      validity: t('supportInvitation.endedEarlier'),
    },
  });
}
