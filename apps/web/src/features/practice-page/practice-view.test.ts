import type { PageIcon, PublicDoctorDto, PublicPracticeDto } from '@medibooker/api-client';
import { isolate } from '@medibooker/i18n';
import { describe, expect, it } from 'vitest';
import { practiceFormat } from '@/lib/format';
import { initialsOf } from '@/lib/initials';
import {
  descriptionOf,
  doctorJsonLd,
  doctorsOf,
  fullNameOf,
  galleryOf,
  hasAbout,
  heroIconsOf,
  isoWeekdayOf,
  mailtoHref,
  mapsHref,
  openingRowsOf,
  openStatusOf,
  paragraphsOf,
  picturesJsonLd,
  practiceJsonLd,
  safeHttpsUrl,
  specialDayLineOf,
  spokenLanguagesOf,
  telHref,
  todayRangesOf,
} from './practice-view';

const format = practiceFormat('en', {
  numberingSystem: 'latn',
  hourCycle: 'h23',
  timeZone: 'Asia/Riyadh',
});

const ID = '50000000-0000-4000-8000-000000000001';
const PICTURE = { id: ID, alt: 'Our reception', width: 1600, height: 1200, widths: [480, 1600] };
const FILE = `/api/v1/public/practices/al-noor/pictures/${ID}/1600`;

describe('galleryOf', () => {
  it('numbers the pictures in the digits of the practice', () => {
    const arabic = practiceFormat('ar', {
      numberingSystem: 'arab',
      hourCycle: 'h23',
      timeZone: 'Asia/Riyadh',
    });
    const pictures = [PICTURE, { ...PICTURE, alt: 'Our garden' }];
    const gallery = galleryOf({ pictures }, { of: 'page', slug: 'al-noor' }, arabic);
    expect(gallery.map(({ number, description }) => [number, description])).toEqual([
      ['١', 'Our reception'],
      ['٢', 'Our garden'],
    ]);
    expect(gallery[0]?.source.src).toBe(FILE);
  });
});

describe('doctorsOf', () => {
  const member = {
    title: 'Dr.',
    firstName: 'Lina',
    lastName: 'Mansour',
    specialty: null,
    position: null,
    languages: [],
    photo: null,
    hasPage: false,
  };

  it('offers who sees patients, by name and initials', () => {
    const team = [
      { ...member, id: 'a', isProvider: true },
      { ...member, id: 'b', isProvider: false, title: null, firstName: 'Sara' },
    ];
    expect(doctorsOf({ slug: 'al-noor', team }, 'en')).toEqual([
      {
        id: 'a',
        name: 'Dr. Lina Mansour',
        initials: initialsOf('Lina', 'Mansour', 'en'),
        photo: null,
      },
    ]);
  });

  it('adds the photo a doctor agreed to (BR-24)', () => {
    const photo = { id: ID, width: 1600, height: 1600, widths: [1600] };
    const team = [{ ...member, id: 'a', isProvider: true, photo }];
    expect(doctorsOf({ slug: 'al-noor', team }, 'en')[0]?.photo?.src).toBe(FILE);
  });
});

describe('what the practice says about itself', () => {
  it('has an empty line between two paragraphs', () => {
    expect(paragraphsOf(' One.\nStill one.\n \n\nTwo. \n')).toEqual(['One.\nStill one.', 'Two.']);
    expect(paragraphsOf(' \n\n ')).toEqual([]);
  });

  it('is a section of its own only when something was written', () => {
    const highlight = { icon: 'users', title: 'For families', text: null } as const;
    expect(hasAbout({ about: null, highlights: [] })).toBe(false);
    expect(hasAbout({ about: 'About', highlights: [] })).toBe(true);
    expect(hasAbout({ about: null, highlights: [highlight] })).toBe(true);
  });

  it('describes it to search engines: its own sentence, or the start of its text', () => {
    expect(descriptionOf({ tagline: 'For families.', about: 'About' })).toBe('For families.');
    expect(descriptionOf({ tagline: null, about: ' One.\n\nTwo. ' })).toBe('One. Two.');
    expect(descriptionOf({ tagline: null, about: null })).toBeUndefined();
    const long = descriptionOf({ tagline: null, about: 'word '.repeat(60) }) ?? '';
    // Up to a word's end, and the mark that it goes on.
    expect(long.endsWith('word…')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(161);
  });

  it('names the languages of its page and of the team it shows, each once', () => {
    const speaks = (languages: string[]): PublicPracticeDto['team'][number] => ({
      id: 'a',
      title: null,
      firstName: 'Lina',
      lastName: 'Mansour',
      specialty: null,
      position: null,
      languages,
      isProvider: true,
      photo: null,
      hasPage: false,
    });
    expect(
      spokenLanguagesOf({
        supportedLocales: ['ar', 'en'],
        team: [speaks(['en', 'fr']), speaks(['fr', 'tr'])],
      }),
    ).toEqual(['ar', 'en', 'fr', 'tr']);
  });
});

describe('the pictures of the first screen', () => {
  const service = (icon: PageIcon): PublicPracticeDto['services'][number] => ({
    id: icon,
    icon,
    name: icon,
    description: null,
    referralRequired: false,
    durationMinutes: 15,
  });

  it('are eight different ones, those of the practice first', () => {
    const icons = heroIconsOf({
      services: [service('syringe'), service('stethoscope'), service('syringe')],
      highlights: [{ icon: 'users', title: 'For families', text: null }],
    });
    expect(icons).toHaveLength(8);
    expect(new Set(icons).size).toBe(8);
    expect(icons.slice(0, 3)).toEqual(['syringe', 'stethoscope', 'users']);
  });

  it('are there before the practice wrote anything', () => {
    expect(heroIconsOf({ services: [], highlights: [] })).toHaveLength(8);
  });
});

describe('openStatusOf', () => {
  const today = '2026-11-08';

  it('says nothing when the practice hides its hours', () => {
    expect(openStatusOf({ openNow: null, nextChangeAt: null, today }, format)).toBeUndefined();
  });

  it('says until when an open practice closes, in its own zone', () => {
    expect(
      openStatusOf({ openNow: true, nextChangeAt: '2026-11-08T13:00:00Z', today }, format),
    ).toEqual({ key: 'openUntil', time: '16:00' });
  });

  it('says when a closed practice opens: today by the time, later with the day', () => {
    expect(
      openStatusOf({ openNow: false, nextChangeAt: '2026-11-08T17:00:00Z', today }, format),
    ).toEqual({ key: 'closedUntilToday', time: '20:00' });
    expect(
      openStatusOf({ openNow: false, nextChangeAt: '2026-11-09T05:00:00Z', today }, format),
    ).toEqual({ key: 'closedUntilDay', day: 'Monday', time: '08:00' });
  });

  it('uses the local day, not the UTC day, to tell today from tomorrow', () => {
    // 21:30 UTC is already 00:30 on the next day in Riyadh.
    expect(
      openStatusOf({ openNow: false, nextChangeAt: '2026-11-08T21:30:00Z', today }, format),
    ).toEqual({ key: 'closedUntilDay', day: 'Monday', time: '00:30' });
  });

  it('says only open or closed when nothing changes soon', () => {
    expect(openStatusOf({ openNow: true, nextChangeAt: null, today }, format)).toEqual({
      key: 'open',
    });
    expect(openStatusOf({ openNow: false, nextChangeAt: null, today }, format)).toEqual({
      key: 'closed',
    });
  });
});

describe('isoWeekdayOf', () => {
  it.each([
    ['2026-11-09', 1],
    ['2026-11-13', 5],
    ['2026-11-08', 7],
  ])('%s is %i', (date, weekday) => {
    expect(isoWeekdayOf(date)).toBe(weekday);
  });
});

describe('openingRowsOf', () => {
  const practice = {
    weekStart: 7,
    today: '2026-11-09',
    openingHours: [
      { weekday: 1, opensAt: '14:00', closesAt: '18:00' },
      { weekday: 1, opensAt: '08:00', closesAt: '12:00' },
      { weekday: 7, opensAt: '08:00', closesAt: '16:00' },
    ],
  };

  it('starts on the first day of the practice and has seven days', () => {
    const rows = openingRowsOf(practice, format);
    expect(rows.map(({ weekday }) => weekday)).toEqual([7, 1, 2, 3, 4, 5, 6]);
    expect(openingRowsOf({ ...practice, weekStart: 1 }, format)[0]?.weekday).toBe(1);
  });

  it('marks today only, and sorts the ranges of a day', () => {
    const rows = openingRowsOf(practice, format);
    expect(rows.filter(({ isToday }) => isToday).map(({ name }) => name)).toEqual(['Monday']);
    expect(rows[1]?.ranges).toEqual([
      { from: '08:00', to: '12:00' },
      { from: '14:00', to: '18:00' },
    ]);
  });

  it('gives a day without hours no ranges', () => {
    expect(openingRowsOf(practice, format)[2]?.ranges).toEqual([]);
  });
});

describe('todayRangesOf', () => {
  const practice = {
    weekStart: 7,
    today: '2026-11-19',
    openingHours: [{ weekday: 4, opensAt: '08:00', closesAt: '16:00' }],
    specialDays: [],
  };
  const special = {
    date: '2026-11-19',
    closed: false,
    opensAt: '10:00',
    closesAt: '12:00',
    label: null,
  };

  it('are those of the weekday, and none on a day without hours', () => {
    expect(todayRangesOf(practice, format)).toEqual([{ from: '08:00', to: '16:00' }]);
    expect(todayRangesOf({ ...practice, today: '2026-11-20' }, format)).toEqual([]);
  });

  it('are those of a special day instead, on that day only', () => {
    const on = (day: object) =>
      todayRangesOf({ ...practice, specialDays: [{ ...special, ...day }] }, format);
    expect(on({})).toEqual([{ from: '10:00', to: '12:00' }]);
    expect(on({ closed: true, opensAt: null, closesAt: null })).toEqual([]);
    expect(on({ date: '2026-11-26', closed: true })).toEqual([{ from: '08:00', to: '16:00' }]);
  });
});

describe('specialDayLineOf', () => {
  const base = { date: '2026-11-19', closed: true, opensAt: null, closesAt: null, label: null };
  const date = 'Thu, Nov 19';

  it('covers closed and open days, with and without a label', () => {
    expect(specialDayLineOf(base, format)).toEqual({ key: 'specialClosed', date });
    expect(specialDayLineOf({ ...base, label: 'Training' }, format)).toEqual({
      key: 'specialClosedLabel',
      date,
      label: isolate('Training'),
    });
    const open = { ...base, closed: false, opensAt: '09:00', closesAt: '12:00' };
    expect(specialDayLineOf(open, format)).toEqual({
      key: 'specialOpen',
      date,
      from: '09:00',
      to: '12:00',
    });
    expect(specialDayLineOf({ ...open, label: 'Eve' }, format)).toEqual({
      key: 'specialOpenLabel',
      date,
      from: '09:00',
      to: '12:00',
      label: isolate('Eve'),
    });
  });

  it('treats an open day without times as closed', () => {
    expect(specialDayLineOf({ ...base, closed: false }, format).key).toBe('specialClosed');
  });
});

describe('team member names', () => {
  it('writes the title only when there is one', () => {
    expect(fullNameOf({ title: 'Dr.', firstName: 'Lina', lastName: 'Mansour' })).toBe(
      'Dr. Lina Mansour',
    );
    expect(fullNameOf({ title: null, firstName: 'Lina', lastName: 'Mansour' })).toBe(
      'Lina Mansour',
    );
  });
});

describe('link targets', () => {
  it.each([
    ['https://example.test/legal', 'https://example.test/legal'],
    ['http://example.test/legal', undefined],
    ['javascript:alert(1)', undefined],
    ['data:text/html,x', undefined],
    ['not a url', undefined],
    [null, undefined],
  ])('safeHttpsUrl(%j) is %j', (value, expected) => {
    expect(safeHttpsUrl(value)).toBe(expected);
  });

  it('keeps only what dialling uses', () => {
    expect(telHref('+966 11 (000) 00-00')).toBe('tel:+96611000 0000'.replace(' ', ''));
    expect(telHref('javascript:alert(1)')).toBe('tel:1');
  });

  it('encodes the address for the map link', () => {
    expect(mapsHref('12 Al Noor & Co')).toBe(
      'https://www.openstreetmap.org/search?query=12%20Al%20Noor%20%26%20Co',
    );
  });
});

describe('practiceJsonLd', () => {
  const practice = {
    name: '</script><script>alert(1)</script>',
    tagline: null,
    about: null,
    phone: null,
    email: null,
    address: null,
    slug: 'al-noor',
    theme: { logo: null },
    pictures: [],
    openingHours: [{ weekday: 7, opensAt: '08:00', closesAt: '16:00' }],
  } as unknown as PublicPracticeDto;

  it('escapes every angle bracket that could end the script', () => {
    const text = practiceJsonLd(practice, 'https://example.test/en/x');
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toMatchObject({ name: practice.name });
  });

  it('leaves out what is unknown and names the days for search engines', () => {
    expect(JSON.parse(practiceJsonLd(practice, 'https://example.test'))).toEqual({
      '@context': 'https://schema.org',
      '@type': 'MedicalClinic',
      name: practice.name,
      url: 'https://example.test',
      openingHoursSpecification: [
        {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: 'Sunday',
          opens: '08:00',
          closes: '16:00',
        },
      ],
    });
  });

  it('includes what is known', () => {
    const full = {
      ...practice,
      about: 'About',
      phone: '+1',
      email: 'a@example.test',
      address: 'Street 1',
    };
    expect(JSON.parse(practiceJsonLd(full, 'https://example.test'))).toMatchObject({
      description: 'About',
      telephone: '+1',
      email: 'a@example.test',
      address: { '@type': 'PostalAddress', streetAddress: 'Street 1' },
    });
  });

  it('names its pictures and its logo by their whole address', () => {
    const own = { ...practice, pictures: [PICTURE], theme: { ...practice.theme, logo: PICTURE } };
    expect(JSON.parse(practiceJsonLd(own, 'https://example.test/en'))).toMatchObject({
      image: [`https://example.test${FILE}`],
      logo: `https://example.test${FILE}`,
    });
  });
});

describe('picturesJsonLd', () => {
  it('is a gallery about the practice, with what each picture shows', () => {
    const urls = {
      pictures: 'https://example.test/en/pictures',
      practice: 'https://example.test/en',
    };
    const alt = '</script>Our reception';
    const practice = { name: 'Al Noor', slug: 'al-noor', pictures: [{ ...PICTURE, alt }] };
    const text = picturesJsonLd(practice, 'A look around', urls);
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'ImageGallery',
      name: 'A look around',
      url: urls.pictures,
      about: { '@type': 'MedicalClinic', name: 'Al Noor', url: urls.practice },
      image: [{ '@type': 'ImageObject', contentUrl: `https://example.test${FILE}`, caption: alt }],
    });
  });
});

describe('doctorJsonLd', () => {
  const urls = { doctor: 'https://example.test/en/team/a', practice: 'https://example.test/en' };
  const doctor: PublicDoctorDto = {
    id: 'a',
    title: 'Dr.',
    firstName: 'Lina',
    lastName: '</script>Mansour',
    position: null,
    specialty: null,
    languages: ['ar', 'en'],
    photo: { id: ID, width: 1600, height: 1600, widths: [1600] },
    about: null,
    focusAreas: [],
    career: [],
    locale: 'en',
  };

  it('is a person who works at the practice, without the photo and what is unknown', () => {
    const text = doctorJsonLd(doctor, { name: 'Al Noor' }, urls);
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Person',
      name: 'Dr. Lina </script>Mansour',
      url: urls.doctor,
      knowsLanguage: ['ar', 'en'],
      worksFor: { '@type': 'MedicalClinic', name: 'Al Noor', url: urls.practice },
    });
  });

  it('includes the specialty before the position, and the start of the introduction', () => {
    const full = { ...doctor, specialty: 'General practice', position: 'Head', about: 'Hello.' };
    expect(JSON.parse(doctorJsonLd(full, { name: 'Al Noor' }, urls))).toMatchObject({
      jobTitle: 'General practice',
      description: 'Hello.',
    });
  });
});

describe('mailtoHref (security review of B06)', () => {
  it('links a plain address', () => {
    expect(mailtoHref('info@al-noor.example')).toBe('mailto:info@al-noor.example');
  });

  it.each([
    'info@al-noor.example?bcc=someone@else.example',
    'info@al-noor.example&body=x',
    'info@al-noor.example#x',
    'a,b@al-noor.example',
    'a b@al-noor.example',
    'no-at-sign',
    'a@b@c.example',
  ])('links nothing else: %s', (email) => {
    expect(mailtoHref(email)).toBeUndefined();
  });
});
