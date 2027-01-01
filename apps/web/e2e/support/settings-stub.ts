/**
 * The practice's settings (M01) as the API answers them, in memory per staff account, so that tests
 * in parallel do not meet, and the installation's practice as the frame of every page asks for it.
 * The rules a screen shows are the API's: a name in every language offered, the legal pages before a
 * page is public, an own colour made readable (`practice-settings.int-spec.ts` proves them on real
 * databases).
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  PageItemDto,
  PageItemInputDto,
  PracticePagePatchDto,
  PracticePageSettingsDto,
  PracticeSettingsDto,
  PracticeSettingsPatchDto,
  PracticeThemeDto,
  PracticeThemePatchDto,
  PublicationDto,
  PublicInstallationDto,
  PublicPracticeDto,
} from '@medibooker/api-client';
import { generateBrandScale } from '@medibooker/design-tokens';
import { isLocale, LOCALES, negotiateLocale, practiceInitials } from '@medibooker/i18n';
import { bodyOf, problem, respond, type FieldProblem } from './answers.ts';
import { can, type DeskAccess } from './desk-stub.ts';
import { describedPicturesOf, logoOf } from './picture-stub.ts';
import { PRACTICES } from './practices.ts';
import { textsOf } from './setup-stub.ts';

const PATH =
  /^\/api\/v1\/practices\/[^/]+\/settings(?:\/(practice-page|practice-page\/preview|publication|theme))?$/;
const INITIALS = /^[\p{L}\p{N}]{1,2}$/u;
const COLOUR = /^#[\da-f]{6}$/u;
/** The practice whose team signs in, in the tests of the dashboard. */
const SLUG = 'al-noor';

type Page = Omit<PracticePageSettingsDto, 'locales' | 'defaultLocale'>;

interface Settings {
  general: PracticeSettingsDto;
  page: Page;
  theme: PracticeThemeDto;
}

/** What a change comes to, or what is wrong with it. */
type Checked<Value> = { readonly value: Value } | { readonly problems: readonly FieldProblem[] };

const changed = new Map<string, Settings>();

function practiceIn(slug: string, language: string): PublicPracticeDto {
  const answer = PRACTICES[slug];
  if (answer === undefined) throw new Error(`the stub has no practice ${slug}`);
  return answer(language);
}

function settingsOf(email: string): Settings {
  const known = changed.get(email);
  if (known !== undefined) return known;
  const practice = practiceIn(SLUG, 'en');
  const inArabic = practiceIn(SLUG, 'ar');
  const texts = (
    field: 'name' | 'address' | 'tagline' | 'about' | 'directions',
  ): Record<string, string> => ({
    ar: inArabic[field] ?? '',
    en: practice[field] ?? '',
  });
  const items = (field: 'highlights' | 'visitNotes'): PageItemDto[] =>
    practice[field].map(({ icon, title, text }, index) => {
      const arabic = inArabic[field][index];
      return {
        icon,
        title: { ar: arabic?.title ?? '', en: title },
        text: textsOf({ ar: arabic?.text, en: text }),
      };
    });
  const { phone, timeZone, weekStart, weekendDays, privacyPolicyUrl, legalNoticeUrl } = practice;
  const settings: Settings = {
    general: {
      name: texts('name'),
      address: texts('address'),
      phone,
      email: practice.email,
      supportedLocales: ['ar', 'en'],
      defaultLocale: 'ar',
      timeZone,
      weekStart,
      weekendDays,
      hourCycle: 'h23',
      numberingSystem: 'latn',
      maxHorizonDays: 90,
      minLeadTimeMinutes: 120,
      cancellationDeadlineHours: 24,
      maxFutureAppointmentsPerPatient: 2,
    },
    page: {
      published: true,
      requiredLinks: ['privacyPolicyUrl'],
      tagline: texts('tagline'),
      about: texts('about'),
      highlights: items('highlights'),
      visitNotes: items('visitNotes'),
      directions: texts('directions'),
      showServices: true,
      showOpeningHours: true,
      showTeam: true,
      showDirections: true,
      privacyPolicyUrl,
      legalNoticeUrl,
    },
    theme: { preset: 'TEAL', customColor: null, scale: [], adjusted: false, initials: 'AN' },
  };
  changed.set(email, settings);
  return settings;
}

/**
 * The installation's practice for the frame of its pages. The web server asks for it without anyone's
 * session and gets the practice as it is; a person who changed the settings asks for it again from
 * the browser, and sees the change.
 */
export function installationFor(
  { slug, published }: { readonly slug: string; readonly published: boolean },
  person: string | undefined,
  acceptLanguage: string | undefined,
): PublicInstallationDto {
  const own = person === undefined ? undefined : changed.get(person);
  const { id, theme, ...practice } = practiceIn(slug, 'en');
  const languages: Pick<PublicPracticeDto, 'supportedLocales' | 'defaultLocale'> =
    own?.general ?? practice;
  const { supportedLocales, defaultLocale } = languages;
  const locales = supportedLocales.filter(isLocale);
  const locale = negotiateLocale(acceptLanguage, {
    locales,
    defaultLocale: locales.find((code) => code === defaultLocale) ?? 'ar',
  });
  const inLocale = practiceIn(slug, locale);
  const name = own === undefined ? inLocale.name : (own.general.name[locale] ?? null);
  const initials = own?.theme.initials ?? (own === undefined ? theme.initials : null);
  const logo = person === undefined ? undefined : logoOf(person);
  return {
    id,
    slug,
    published: own?.page.published ?? published,
    name,
    locale,
    defaultLocale,
    supportedLocales: [...supportedLocales],
    theme: {
      ...theme,
      ...(own === undefined ? {} : own.theme),
      ...(logo === undefined ? {} : { logo }),
      initials: initials ?? practiceInitials(name ?? ''),
    },
  };
}

function generalAfter(
  general: PracticeSettingsDto,
  change: PracticeSettingsPatchDto,
): Checked<PracticeSettingsDto> {
  const wanted: readonly string[] = change.supportedLocales ?? general.supportedLocales;
  const supportedLocales = LOCALES.filter((locale) => wanted.includes(locale));
  const defaultLocale = change.defaultLocale ?? general.defaultLocale;
  const name = change.name === undefined ? general.name : textsOf(change.name);
  const problems: FieldProblem[] = supportedLocales
    .filter((locale) => name[locale] === undefined)
    .map((locale) => ({ field: `name.${locale}`, code: 'REQUIRED' }));
  if (!supportedLocales.some((locale) => locale === defaultLocale)) {
    problems.push({ field: 'defaultLocale', code: 'INVALID_VALUE' });
  }
  if (problems.length > 0) return { problems };
  return {
    value: {
      ...general,
      ...change,
      name,
      address: change.address === undefined ? general.address : textsOf(change.address),
      supportedLocales,
      defaultLocale,
    },
  };
}

/** Only https with a whole host name; an empty one is none. */
function linkOf(field: string, given: string | null): Checked<string | null> {
  const value = given?.trim() ?? '';
  if (value === '') return { value: null };
  return /^https:\/\/[^\s/]+\.[^\s/]+/u.test(value)
    ? { value }
    : { problems: [{ field, code: 'INVALID_FORMAT' }] };
}

function missingLinksOf(page: Page): readonly string[] {
  return page.requiredLinks.filter((link) => page[link] === null);
}

/** The items of a page as the API keeps them, or the first text it needs and does not get. */
function itemsOf(
  field: 'highlights' | 'visitNotes',
  items: readonly PageItemInputDto[],
  problems: FieldProblem[],
): PageItemDto[] {
  return items.map(({ icon, title, text }, index) => {
    const titles = textsOf(title);
    if (titles.ar === undefined) {
      problems.push({ field: `${field}[${String(index)}].title.ar`, code: 'REQUIRED' });
    }
    return { icon, title: titles, text: textsOf(text) };
  });
}

function pageAfter(page: Page, change: PracticePagePatchDto): Checked<Page> {
  const links = { privacyPolicyUrl: page.privacyPolicyUrl, legalNoticeUrl: page.legalNoticeUrl };
  const problems: FieldProblem[] = [];
  for (const field of ['privacyPolicyUrl', 'legalNoticeUrl'] as const) {
    const given = change[field];
    if (given === undefined) continue;
    const link = linkOf(field, given);
    if ('problems' in link) problems.push(...link.problems);
    else links[field] = link.value;
  }
  const value: Page = {
    ...page,
    ...change,
    ...links,
    tagline: change.tagline === undefined ? page.tagline : textsOf(change.tagline),
    about: change.about === undefined ? page.about : textsOf(change.about),
    highlights:
      change.highlights === undefined
        ? page.highlights
        : itemsOf('highlights', change.highlights, problems),
    visitNotes:
      change.visitNotes === undefined
        ? page.visitNotes
        : itemsOf('visitNotes', change.visitNotes, problems),
    directions: change.directions === undefined ? page.directions : textsOf(change.directions),
  };
  // A public page keeps the legal pages it needs.
  if (page.published && problems.length === 0) {
    problems.push(...missingLinksOf(value).map((field) => ({ field, code: 'REQUIRED' }) as const));
  }
  return problems.length > 0 ? { problems } : { value };
}

function themeAfter(
  theme: PracticeThemeDto,
  change: PracticeThemePatchDto,
): Checked<PracticeThemeDto> {
  const typed = (change.initials ?? '').normalize('NFC').trim();
  if (typed !== '' && !INITIALS.test(typed)) {
    return { problems: [{ field: 'initials', code: 'INVALID_FORMAT' }] };
  }
  const own = typed === '' ? null : typed;
  const initials = change.initials === undefined ? theme.initials : own;
  const preset = change.preset ?? theme.preset;
  if (preset !== 'CUSTOM') {
    return { value: { preset, customColor: null, scale: [], adjusted: false, initials } };
  }
  const customColor = (change.customColor ?? theme.customColor)?.toLowerCase();
  if (customColor === undefined) {
    return { problems: [{ field: 'customColor', code: 'REQUIRED' }] };
  }
  if (!COLOUR.test(customColor)) {
    return { problems: [{ field: 'customColor', code: 'INVALID_FORMAT' }] };
  }
  const { scale, adjusted } = generateBrandScale(customColor);
  return { value: { preset, customColor, scale: Object.values(scale), adjusted, initials } };
}

/** What a visitor would read, of what this person saved: public or not. */
function previewOf({ page }: Settings, email: string, language: string): PublicPracticeDto {
  const items = (saved: readonly PageItemDto[]): PublicPracticeDto['highlights'] =>
    saved.map(({ icon, title, text }) => ({
      icon,
      title: title[language] ?? title.ar ?? '',
      text: text[language] ?? text.ar ?? null,
    }));
  const practice = practiceIn(SLUG, language);
  return {
    ...practice,
    tagline: page.tagline[language] ?? null,
    about: page.about[language] ?? null,
    highlights: items(page.highlights),
    visitNotes: page.showDirections ? items(page.visitNotes) : [],
    directions: page.showDirections ? (page.directions[language] ?? null) : null,
    services: page.showServices ? practice.services : [],
    team: page.showTeam ? practice.team : [],
    receptionTeam: page.showTeam,
    pictures: describedPicturesOf(email, language),
  };
}

function pageOf({ general, page }: Settings): PracticePageSettingsDto {
  const { supportedLocales, defaultLocale } = general;
  return { ...page, locales: supportedLocales, defaultLocale };
}

async function change(
  settings: Settings,
  part: string | undefined,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (part === 'publication') {
    const { published } = await bodyOf<PublicationDto>(request);
    const missingLinks = published ? missingLinksOf(settings.page) : [];
    if (missingLinks.length > 0) {
      problem(response, 'PRACTICE_PAGE_INCOMPLETE', { params: { missingLinks } });
      return;
    }
    settings.page = { ...settings.page, published };
    respond(response, 200, pageOf(settings));
    return;
  }
  if (part === 'practice-page') {
    const page = pageAfter(settings.page, await bodyOf<PracticePagePatchDto>(request));
    if ('problems' in page) {
      problem(response, 'VALIDATION_FAILED', { errors: page.problems });
      return;
    }
    settings.page = page.value;
    respond(response, 200, pageOf(settings));
    return;
  }
  if (part === 'theme') {
    const theme = themeAfter(settings.theme, await bodyOf<PracticeThemePatchDto>(request));
    if ('problems' in theme) {
      problem(response, 'VALIDATION_FAILED', { errors: theme.problems });
      return;
    }
    settings.theme = theme.value;
    respond(response, 200, settings.theme);
    return;
  }
  const general = generalAfter(settings.general, await bodyOf<PracticeSettingsPatchDto>(request));
  if ('problems' in general) {
    problem(response, 'VALIDATION_FAILED', { errors: general.problems });
    return;
  }
  settings.general = general.value;
  respond(response, 200, settings.general);
}

function read(
  settings: Settings,
  email: string,
  part: string | undefined,
  language: string,
):
  PracticeSettingsDto | PracticePageSettingsDto | PracticeThemeDto | PublicPracticeDto | undefined {
  switch (part) {
    case undefined:
      return settings.general;
    case 'practice-page':
      return pageOf(settings);
    case 'practice-page/preview':
      return previewOf(settings, email, language);
    case 'theme':
      return settings.theme;
    default:
      return undefined;
  }
}

/** Takes the requests of the settings, and answers whether it did. */
export function handleSettings(
  pathname: string,
  request: IncomingMessage,
  response: ServerResponse,
  access: () => DeskAccess,
): boolean {
  const match = PATH.exec(pathname);
  if (match === null) return false;
  const part = match[1];
  const who = access();
  if ('refusal' in who) {
    problem(response, who.refusal);
    return true;
  }
  const settings = settingsOf(who.email);
  if (request.method === 'GET') {
    const language = request.headers['accept-language'] ?? 'ar';
    const answer = read(settings, who.email, part, language);
    if (answer === undefined) problem(response, 'NOT_FOUND');
    else respond(response, 200, answer);
    return true;
  }
  if (request.method !== (part === 'publication' ? 'PUT' : 'PATCH')) {
    problem(response, 'NOT_FOUND');
    return true;
  }
  // Support may change the page, never publish it (M03 part 3b).
  if (can(who, part === 'publication' ? 'MANAGEMENT' : 'SETTINGS')) {
    void change(settings, part, request, response);
  } else problem(response, 'FORBIDDEN');
  return true;
}
