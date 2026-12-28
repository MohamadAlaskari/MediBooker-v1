import { describe, expect, it } from 'vitest';
import {
  initialsOf,
  languagesOf,
  linkOf,
  missingLinksOf,
  PHONE,
  PRACTICE_EMAIL,
  PRACTICE_NAME,
  requiredLinksOf,
  themeColorsOf,
  weekendOf,
} from './practice-settings.rules.js';

const ARABIC_AND_ENGLISH = { supportedLocales: ['ar', 'en'], defaultLocale: 'ar' };
const TEAL = { preset: 'TEAL', customColor: null } as const;
const HEX = /^#[0-9a-f]{6}$/;

describe('the name of a practice', () => {
  it.each(['عيادة النور', 'Al Noor Clinic', 'Praxis Dr. Müller & Söhne', 'Q7', 'Noor\u{200E} 2'])(
    'takes %s',
    (name) => {
      expect(PRACTICE_NAME.test(name)).toBe(true);
    },
  );

  it.each([
    ['one letter', 'A'],
    ['no letter at all', '– & –'],
    ['a second line', 'Al Noor\nClinic'],
    ['an override that turns the rest of a line', 'Al Noor\u{202E}cinilC'],
    ['an isolate', '\u{2066}Al Noor'],
    ['a control character', 'Al\u{7} Noor'],
    ['letters that show nothing', '\u{3164}\u{115F}\u{1160}\u{FFA0}'],
    ['one letter beside such a one', 'A\u{3164}'],
  ])('refuses %s', (_, name) => {
    expect(PRACTICE_NAME.test(name)).toBe(false);
  });
});

describe('the phone number and the e-mail address of a practice', () => {
  it.each(['+966 11 000 0000', '(030) 123456-0', '030/123456', '116117', '112'])(
    'takes the number %s',
    (phone) => {
      expect(PHONE.test(phone)).toBe(true);
    },
  );

  it.each(['', '12', '+--------', 'call us', '+966 11 000 0000 ', '030 1234 ext. 5', ' 112'])(
    'refuses the number "%s"',
    (phone) => {
      expect(PHONE.test(phone)).toBe(false);
    },
  );

  it.each(['info@al-noor.example', 'praxis.empfang+termin@mail.lindenhof.example'])(
    'takes the address %s',
    (email) => {
      expect(PRACTICE_EMAIL.test(email)).toBe(true);
    },
  );

  it.each([
    'info@al-noor.example?bcc=other@evil.example',
    'info@al-noor.example,other@evil.example',
    'info%40al-noor.example@evil.example',
    'info&cc=x@al-noor.example',
    'info@localhost',
    'Info <info@al-noor.example>',
    'info@al-noor.example\nBcc: x@evil.example',
  ])('refuses the address %j, which a mail program would read as more than one', (email) => {
    expect(PRACTICE_EMAIL.test(email)).toBe(false);
  });
});

describe('languagesOf', () => {
  it('keeps the languages in the order of the product, each once', () => {
    expect(languagesOf({ supportedLocales: ['en', 'de', 'ar', 'en'] }, ARABIC_AND_ENGLISH)).toEqual(
      {
        problems: [],
        value: { supportedLocales: ['ar', 'de', 'en'], defaultLocale: 'ar' },
      },
    );
  });

  it('keeps what a change leaves out', () => {
    expect(languagesOf({}, ARABIC_AND_ENGLISH).value).toEqual(ARABIC_AND_ENGLISH);
    expect(languagesOf({ defaultLocale: 'en' }, ARABIC_AND_ENGLISH)).toEqual({
      problems: [],
      value: { supportedLocales: ['ar', 'en'], defaultLocale: 'en' },
    });
  });

  it('asks for a new default with the language it takes away', () => {
    const problem = { field: 'defaultLocale', code: 'INVALID_VALUE' };
    expect(languagesOf({ supportedLocales: ['en'] }, ARABIC_AND_ENGLISH).problems).toEqual([
      problem,
    ]);
    expect(languagesOf({ defaultLocale: 'de' }, ARABIC_AND_ENGLISH).problems).toEqual([problem]);
    expect(
      languagesOf({ supportedLocales: ['de'], defaultLocale: 'de' }, ARABIC_AND_ENGLISH).problems,
    ).toEqual([]);
  });
});

describe('the legal pages (health-data-security §11c)', () => {
  it('asks for a privacy policy everywhere, and for a legal notice in DE, AT and CH', () => {
    expect(requiredLinksOf('SA')).toEqual(['privacyPolicyUrl']);
    for (const market of ['DE', 'AT', 'CH']) {
      expect(requiredLinksOf(market)).toEqual(['privacyPolicyUrl', 'legalNoticeUrl']);
    }
  });

  it('names what a page still misses', () => {
    const none = { privacyPolicyUrl: null, legalNoticeUrl: null };
    const privacy = { ...none, privacyPolicyUrl: 'https://al-noor.example/privacy' };
    expect(missingLinksOf('SA', none)).toEqual(['privacyPolicyUrl']);
    expect(missingLinksOf('SA', privacy)).toEqual([]);
    expect(missingLinksOf('DE', privacy)).toEqual(['legalNoticeUrl']);
  });
});

describe('linkOf', () => {
  it.each([
    'https://al-noor.example/privacy',
    'HTTPS://al-noor.example/privacy?lang=ar#top',
    'https://praxis-müller.example/datenschutz',
    'https://al-noor.example/سياسة-الخصوصية',
  ])('keeps %s as it was typed', (link) => {
    expect(linkOf('privacyPolicyUrl', ` ${link} `)).toEqual({ problems: [], value: link });
  });

  it('takes an empty field as none', () => {
    expect(linkOf('legalNoticeUrl', '  ')).toEqual({ problems: [], value: null });
    expect(linkOf('legalNoticeUrl', null)).toEqual({ problems: [], value: null });
  });

  it.each([
    'http://al-noor.example/privacy',
    'javascript:alert(1)',
    'data:text/html,hi',
    '//al-noor.example/privacy',
    'al-noor.example/privacy',
    'https:/al-noor.example',
    'https://bank.example@evil.example/',
    'https://user:secret@al-noor.example/',
    'https://privacy',
    'https://al-noor.example/a b',
    'https://al-noor.example\\@evil.example',
    'https://al-noor.example/\u{202E}gnp',
    'https://',
  ])('refuses %j', (link) => {
    expect(linkOf('privacyPolicyUrl', link)).toEqual({
      problems: [{ field: 'privacyPolicyUrl', code: 'INVALID_FORMAT' }],
      value: null,
    });
  });

  it('refuses an address longer than the page keeps', () => {
    const link = `https://al-noor.example/${'a'.repeat(500)}`;
    expect(linkOf('legalNoticeUrl', link).problems).toEqual([
      { field: 'legalNoticeUrl', code: 'TOO_LONG' },
    ]);
  });
});

describe('themeColorsOf (BR-23)', () => {
  it('takes a preset without a colour of its own', () => {
    expect(themeColorsOf({ preset: 'OCEAN' }, TEAL)).toEqual({
      problems: [],
      value: { preset: 'OCEAN', customColor: null, scale: [], adjusted: false },
    });
    // From an own colour back to a preset: the colour goes.
    expect(
      themeColorsOf({ preset: 'TEAL' }, { preset: 'CUSTOM', customColor: '#8b5cd6' }).value,
    ).toMatchObject({ customColor: null, scale: [] });
  });

  it('makes the eleven steps of an own colour, in lower case', () => {
    const { problems, value } = themeColorsOf({ preset: 'CUSTOM', customColor: '#0B7A6E' }, TEAL);
    expect(problems).toEqual([]);
    expect(value).toMatchObject({ preset: 'CUSTOM', customColor: '#0b7a6e', adjusted: false });
    expect(value.scale).toHaveLength(11);
    expect(value.scale.every((step) => HEX.test(step))).toBe(true);
    // 600, the button, is the colour itself.
    expect(value.scale[6]).toBe('#0b7a6e');
  });

  it('makes a colour darker that nobody could read text on, and says so', () => {
    const { value } = themeColorsOf({ preset: 'CUSTOM', customColor: '#ffcc00' }, TEAL);
    expect(value).toMatchObject({ customColor: '#ffcc00', adjusted: true });
    expect(value.scale[6]).not.toBe('#ffcc00');
  });

  it('keeps the own colour when a change leaves it out, and needs one', () => {
    const own = { preset: 'CUSTOM', customColor: '#8b5cd6' } as const;
    expect(themeColorsOf({}, own).value.customColor).toBe('#8b5cd6');
    const problem = { field: 'customColor', code: 'REQUIRED' };
    expect(themeColorsOf({ preset: 'CUSTOM' }, TEAL).problems).toEqual([problem]);
    expect(themeColorsOf({ customColor: null }, own).problems).toEqual([problem]);
  });

  it('refuses a colour beside a preset, which nobody would see', () => {
    expect(themeColorsOf({ customColor: '#8b5cd6' }, TEAL).problems).toEqual([
      { field: 'customColor', code: 'INVALID_VALUE' },
    ]);
    expect(themeColorsOf({ preset: 'TEAL', customColor: null }, TEAL).problems).toEqual([]);
  });
});

describe('initialsOf', () => {
  it.each(['AN', 'ن', 'نع', 'ä', 'M2'])('takes %s', (initials) => {
    expect(initialsOf(` ${initials} `)).toEqual({ problems: [], value: initials });
  });

  it('composes a letter typed with its mark apart', () => {
    expect(initialsOf('A\u{308}').value).toBe('Ä');
  });

  it('takes an empty field as none', () => {
    expect(initialsOf('')).toEqual({ problems: [], value: null });
    expect(initialsOf(null)).toEqual({ problems: [], value: null });
  });

  it.each(['ANC', 'A.', '<b', '\u{202E}A', '🦷', '\u{3164}', 'A\u{115F}'])(
    'refuses %j',
    (initials) => {
      expect(initialsOf(initials).problems).toEqual([
        { field: 'initials', code: 'INVALID_FORMAT' },
      ]);
    },
  );
});

describe('weekendOf', () => {
  it('keeps each day once, in the order of the week', () => {
    expect(weekendOf([6, 5, 6])).toEqual([5, 6]);
    expect(weekendOf([])).toEqual([]);
  });
});
