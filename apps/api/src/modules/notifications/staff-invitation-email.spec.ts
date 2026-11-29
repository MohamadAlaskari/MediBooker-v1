import { describe, expect, it } from 'vitest';
import { renderStaffInvitationEmail, STAFF_INVITATION_PAGE } from './staff-invitation-email.js';

const FSI = String.fromCodePoint(0x2068);
const PDI = String.fromCodePoint(0x2069);
const PRACTICE_ID = '00000000-0000-4000-8000-0000000000aa';
const EMAIL = {
  webUrl: 'https://practice.example',
  practiceId: PRACTICE_ID,
  token: 'derived-token_value',
  practiceName: 'Al Noor Medical Center',
};

describe('renderStaffInvitationEmail (E09)', () => {
  it('writes Arabic right to left, with the practice isolated and the link in the fragment', () => {
    const email = renderStaffInvitationEmail({ ...EMAIL, locale: 'ar' });
    const link = `https://practice.example/ar/${STAFF_INVITATION_PAGE}#practice=${PRACTICE_ID}&token=derived-token_value`;
    expect(email.subject).toBe(`انضم إلى فريق ${FSI}Al Noor Medical Center${PDI}`);
    expect(email.html).toContain('<html lang="ar" dir="rtl">');
    expect(email.html).toContain(`href="${link.replaceAll('&', '&amp;')}"`);
    expect(email.text).toContain(link);
    expect(email.text).toContain('الرابط صالح لمدة 7 أيام.');
    expect(email.text).toContain('لا يحدث شيء دون موافقتك');
  });

  it('writes English left to right, and names no role and nobody of the team', () => {
    const email = renderStaffInvitationEmail({ ...EMAIL, locale: 'en' });
    expect(email.subject).toBe(`Join the team of ${FSI}Al Noor Medical Center${PDI}`);
    expect(email.html).toContain('<html lang="en" dir="ltr">');
    expect(email.text).toContain('The link is valid for 7 days.');
    expect(email.text).not.toMatch(/doctor|DOCTOR|STAFF|management role/);
  });

  it('falls back to the default language for one it does not know', () => {
    const email = renderStaffInvitationEmail({ ...EMAIL, locale: 'xx' });
    expect(email.html).toContain('<html lang="ar" dir="rtl">');
    expect(email.text).toContain(`/ar/${STAFF_INVITATION_PAGE}#practice=`);
  });
});
