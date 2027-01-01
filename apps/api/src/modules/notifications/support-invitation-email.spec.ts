import { LOCALES } from '@medibooker/i18n';
import { describe, expect, it } from 'vitest';
import { renderSupportInvitationEmail } from './support-invitation-email.js';

const FSI = String.fromCodePoint(0x2068);
const PDI = String.fromCodePoint(0x2069);
const PRACTICE_ID = '00000000-0000-4000-8000-0000000000aa';
const EMAIL = {
  webUrl: 'https://practice.example',
  practiceId: PRACTICE_ID,
  token: 'derived-token_value',
  practiceName: 'Al Noor Medical Center',
  endsAt: Temporal.Instant.from('2026-12-03T15:00:00Z'),
  writing: { timeZone: 'Asia/Riyadh', numberingSystem: 'latn', hourCycle: 'h23' },
};

describe('renderSupportInvitationEmail (E16)', () => {
  it('says when the access ends, in the zone of the practice, and what is recorded', () => {
    const email = renderSupportInvitationEmail({ ...EMAIL, locale: 'en' });
    expect(email.subject).toBe(`Support access to ${FSI}Al Noor Medical Center${PDI}`);
    expect(email.text).toContain(
      'The access ends: Thursday, December 3, 2026 at 18:00 at the latest\nRecorded: Every change, and every patient and appointment you open\n',
    );
    expect(email.text).toContain('Practice management can end the access at any time.');
    expect(email.text).toContain('nothing happens without you');
    expect(email.html).toContain('<html lang="en" dir="ltr">');
    expect(email.html).toContain('Thursday, December 3, 2026 at 18:00 at the latest</strong>');
  });

  it('leads to the same page as an invitation to the team, which then speaks of support', () => {
    const link = `https://practice.example/ar/staff-invitation#practice=${PRACTICE_ID}&token=derived-token_value&kind=support`;
    const email = renderSupportInvitationEmail({ ...EMAIL, locale: 'ar' });
    expect(email.html).toContain('<html lang="ar" dir="rtl">');
    expect(email.html).toContain(`href="${link.replaceAll('&', '&amp;')}"`);
    expect(email.text).toContain(link);
  });

  it.each(LOCALES)('names no reason, no area and nobody of the practice in %s', (locale) => {
    const { html, text } = renderSupportInvitationEmail({ ...EMAIL, locale });
    for (const part of [html, text]) {
      expect(part).not.toMatch(/SETTINGS|DESK|SUPPORT|undefined|\{/);
    }
  });

  it('falls back to the default language for one it does not know', () => {
    const email = renderSupportInvitationEmail({ ...EMAIL, locale: 'xx' });
    expect(email.text).toContain('/ar/staff-invitation#practice=');
  });
});
