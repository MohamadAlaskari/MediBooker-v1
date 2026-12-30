import type { PublicPracticeDto } from '@medibooker/api-client';
import { LOCALES } from '@medibooker/i18n';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { FrameMenu, MenuSectionLink } from '@/components/frame-menu';
import { PRODUCT, PracticeMark } from '@/components/practice-mark';
import { pictureSource, type PictureFiles } from '@/lib/picture-files';
import { LanguageSwitch } from '../auth/language-switch';
import { BookButton, SignInButton, SignUpButton } from './practice-links';
import { hasAbout, takesBookings } from './practice-view';

interface PracticeHeaderProps {
  readonly practice: PublicPracticeDto;
  readonly locale: string;
  /** Where the file of its logo is. */
  readonly files: PictureFiles;
  /** Where the practice's page is, from a page behind it; undefined on the page itself. */
  readonly home?: string;
}

/**
 * Whose page it is, its sections, its languages and the ways in (PW13, B07). From a desktop on in one
 * line; below it, the sections and signing in are in a menu, and a phone books from the page itself.
 */
export function PracticeHeader({ practice, locale, files, home }: PracticeHeaderProps): ReactNode {
  const t = useTranslations('practicePage.nav');
  const a11y = useTranslations('a11y');
  const { name, supportedLocales, theme, team } = practice;
  const initials = theme.initials ?? '';
  const logo = theme.logo === null ? null : pictureSource(files, theme.logo);
  const sections = [
    ...(hasAbout(practice) ? [{ id: 'about', label: t('about') }] : []),
    ...(takesBookings(practice) ? [{ id: 'services', label: t('services') }] : []),
    ...(team.length === 0 ? [] : [{ id: 'team', label: t('team') }]),
    { id: 'contact', label: t('contact') },
  ].map(({ id, label }) => ({ href: `${home ?? ''}#${id}`, label }));
  return (
    <header className="z-10 border-b border-border-subtle bg-bg-surface tall:sticky tall:top-0">
      <div className="mx-auto flex max-w-page items-center gap-2 px-4 py-2 desktop:gap-3 desktop:py-3">
        <div className="min-w-0 flex-1">
          <a
            href={home ?? '#top'}
            className="inline-flex min-h-touch-target max-w-full items-center gap-3"
          >
            {logo === null && initials === '' ? null : (
              <PracticeMark initials={initials} logo={logo} />
            )}
            <bdi className="min-w-0 text-label-large wrap-anywhere text-text-primary">
              {name ?? PRODUCT}
            </bdi>
          </a>
        </div>
        <nav aria-label={a11y('sectionNavigation')} className="hidden desktop:block">
          <ul className="flex gap-8 px-4">
            {sections.map(({ href, label }) => (
              <li key={href}>
                <a
                  href={href}
                  className="inline-flex min-h-touch-target items-center text-label-default text-text-brand hover:underline"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {/* The menu offers the practice's own languages, in the product's order. */}
        <LanguageSwitch locales={LOCALES.filter((code) => supportedLocales.includes(code))} />
        <SignInButton
          practice={practice}
          locale={locale}
          variant="outline"
          className="hidden desktop:inline-flex"
        />
        <BookButton practice={practice} locale={locale} className="hidden tablet:inline-flex" />
        <FrameMenu practice={{ name, initials, logo }} className="desktop:hidden">
          <nav aria-label={a11y('sectionNavigation')}>
            <ul className="flex flex-col gap-1">
              {sections.map(({ href, label }) => (
                <li key={href}>
                  <MenuSectionLink
                    href={href}
                    className="flex min-h-touch-target items-center rounded-md px-3 text-label-large text-text-primary hover:bg-bg-subtle"
                  >
                    {label}
                  </MenuSectionLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-auto flex flex-col gap-3 pt-4">
            {takesBookings(practice) ? <SignUpButton practice={practice} locale={locale} /> : null}
            <SignInButton practice={practice} locale={locale} variant="outline" />
          </div>
        </FrameMenu>
      </div>
    </header>
  );
}
