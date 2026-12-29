import type { PublicPracticeDto } from '@medibooker/api-client';
import { CalendarPlus, LogIn, Phone, UserPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { LinkButton } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { bookHref } from '../portal/free-times/free-times-view';
import { takesBookings, telHref } from './practice-view';

/** Which practice a booking is for: its page, or the page about one of its doctors. */
interface WayProps {
  readonly practice: Pick<PublicPracticeDto, 'slug' | 'services'>;
  readonly locale: string;
  readonly className?: string | undefined;
}

/**
 * Where to sign in or sign up, and back to the booking after it, where the practice takes any online:
 * the way of a signed-in person. The fragment carries the way back, so no server ever sees it (03 §7).
 */
export function authHrefs(
  locale: string,
  practice: WayProps['practice'],
): { readonly signIn: string; readonly signUp: string } {
  const back = takesBookings(practice)
    ? `#next=${encodeURIComponent(bookHref(locale, practice.slug))}`
    : '';
  return { signIn: `/${locale}/sign-in${back}`, signUp: `/${locale}/sign-up${back}` };
}

/** To the booking, which signs a visitor in first (B07); nothing where none is taken online. */
export function BookButton({ practice, locale, className }: WayProps): ReactNode {
  const t = useTranslations('practicePage.hero');
  if (!takesBookings(practice)) return null;
  return (
    <LinkButton size="large" href={bookHref(locale, practice.slug)} className={className}>
      <CalendarPlus aria-hidden data-icon="inline-start" />
      {t('bookAppointment')}
    </LinkButton>
  );
}

export function SignInButton({
  practice,
  locale,
  variant,
  className,
}: WayProps & { readonly variant: 'outline' | 'ghost' }): ReactNode {
  const t = useTranslations('practicePage.bookOnline');
  return (
    <LinkButton
      variant={variant}
      size="large"
      href={authHrefs(locale, practice).signIn}
      className={className}
    >
      <LogIn aria-hidden data-icon="inline-start" className="rtl:rotate-180" />
      {t('signIn')}
    </LinkButton>
  );
}

export function SignUpButton({ practice, locale, className }: WayProps): ReactNode {
  const t = useTranslations('practicePage.bookOnline');
  return (
    <LinkButton size="large" href={authHrefs(locale, practice).signUp} className={className}>
      <UserPlus aria-hidden data-icon="inline-start" />
      {t('signUp')}
    </LinkButton>
  );
}

/** Nothing where the practice names no number. */
export function CallButton({
  phone,
  iconOnly = false,
  className,
}: {
  readonly phone: string | null;
  /** In the bar of a phone, where the word has no room. */
  readonly iconOnly?: boolean;
  readonly className?: string;
}): ReactNode {
  const t = useTranslations('practicePage.hero');
  if (phone === null) return null;
  return (
    <LinkButton
      variant="outline"
      size="large"
      href={telHref(phone)}
      className={cn(iconOnly && 'min-w-12 px-3', className)}
      {...(iconOnly ? { 'aria-label': t('callUs') } : {})}
    >
      <Phone aria-hidden data-icon="inline-start" />
      {iconOnly ? null : t('callUs')}
    </LinkButton>
  );
}
