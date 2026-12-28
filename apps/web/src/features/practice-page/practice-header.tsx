import type { PublicPracticeDto } from '@medibooker/api-client';
import { LOCALES } from '@medibooker/i18n';
import { LogIn } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PracticeMark } from '@/components/practice-mark';
import { LinkButton } from '@/components/ui/button';
import { LanguageSwitch } from '../auth/language-switch';
import { authHrefs } from './book-online-section';
import { takesBookings } from './practice-view';

interface PracticeHeaderProps {
  readonly practice: PublicPracticeDto;
  readonly locale: string;
  readonly showHours: boolean;
}

/** Name, section links, the practice's languages and the ways to sign in or up (PW13, B07). */
export function PracticeHeader({ practice, locale, showHours }: PracticeHeaderProps): ReactNode {
  const t = useTranslations('practicePage');
  const a11y = useTranslations('a11y');
  const auth = authHrefs(locale, practice);
  // The menu offers the practice's own languages, in the product's order (Figma Language Menu).
  const locales = LOCALES.filter((code) => practice.supportedLocales.includes(code));
  const links = [
    ...(takesBookings(practice) ? [{ href: '#services', label: t('nav.services') }] : []),
    ...(practice.team.length === 0 ? [] : [{ href: '#team', label: t('nav.team') }]),
    ...(showHours ? [{ href: '#opening-hours', label: t('nav.openingHours') }] : []),
    { href: '#find-us', label: t('nav.findUs') },
  ];
  return (
    <header className="sticky top-0 z-10 border-b border-border-subtle bg-bg-surface">
      <div className="mx-auto flex max-w-page flex-wrap items-center gap-2 px-4 py-3">
        <a
          href="#main"
          className="flex min-h-touch-target min-w-0 flex-1 items-center gap-3 desktop:flex-none"
        >
          {practice.theme.initials === null ? null : (
            <PracticeMark initials={practice.theme.initials} />
          )}
          <bdi className="min-w-0 text-label-large wrap-anywhere text-text-primary">
            {practice.name}
          </bdi>
        </a>
        <nav aria-label={a11y('sectionNavigation')} className="hidden flex-1 desktop:block">
          <ul className="flex justify-end gap-6 px-4">
            {links.map(({ href, label }) => (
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
        <LanguageSwitch locales={locales} />
        {/* A row of their own on a phone, half of it each: German labels are long. */}
        <div className="flex w-full gap-2 tablet:w-auto">
          <LinkButton variant="outline" href={auth.signIn} className="flex-1 tablet:flex-none">
            <LogIn aria-hidden data-icon="inline-start" className="rtl:rotate-180" />
            {t('bookOnline.signIn')}
          </LinkButton>
          <LinkButton href={auth.signUp} className="flex-1 tablet:flex-none">
            {t('bookOnline.signUp')}
          </LinkButton>
        </div>
      </div>
    </header>
  );
}
