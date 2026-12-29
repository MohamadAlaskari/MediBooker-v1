import type { PublicPracticeDto } from '@medibooker/api-client';
import { Clock, Globe, MapPin, Phone, type LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PageIcon } from '@/components/page-icon';
import { PracticeMark } from '@/components/practice-mark';
import { Badge } from '@/components/ui/badge';
import type { PracticeFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BookButton, CallButton } from './practice-links';
import {
  heroIconsOf,
  openStatusOf,
  spokenLanguagesOf,
  takesBookings,
  telHref,
  todayRangesOf,
} from './practice-view';
import { IconBox } from './section';

interface PracticeHeroProps {
  readonly practice: PublicPracticeDto;
  readonly format: PracticeFormat;
}

function OpenBadge({ practice, format }: PracticeHeroProps): ReactNode {
  const t = useTranslations('practicePage.status');
  const status = openStatusOf(practice, format);
  if (status === undefined) return null;
  const { key, ...values } = status;
  return (
    <Badge
      dot
      variant={practice.openNow === true ? 'success' : 'neutral'}
      className="bg-bg-surface px-3"
    >
      {t(key, values as never)}
    </Badge>
  );
}

const TILE_TONES = {
  surface: 'bg-bg-surface text-icon-brand',
  brand: 'bg-bg-brand text-icon-on-brand',
  muted: 'bg-bg-brand-muted text-icon-brand',
} as const;

/** The tiles in reading order: which icon each holds, or the practice's mark, and four on a phone. */
const TILES: readonly {
  readonly icon: number | 'mark';
  readonly tone: keyof typeof TILE_TONES;
  readonly onPhone?: true;
}[] = [
  { icon: 0, tone: 'surface', onPhone: true },
  { icon: 1, tone: 'brand', onPhone: true },
  { icon: 2, tone: 'muted', onPhone: true },
  { icon: 3, tone: 'muted' },
  { icon: 'mark', tone: 'surface' },
  { icon: 4, tone: 'surface', onPhone: true },
  { icon: 5, tone: 'brand' },
  { icon: 6, tone: 'surface' },
  { icon: 7, tone: 'muted' },
];

/** What the practice does, in pictures: they repeat what the page says, so only eyes need them. */
function HeroPictures({ practice }: Pick<PracticeHeroProps, 'practice'>): ReactNode {
  const icons = heroIconsOf(practice);
  return (
    <div aria-hidden className="grid grid-cols-4 gap-3 tablet:grid-cols-3 desktop:gap-4">
      {TILES.map(({ icon, tone, onPhone }) => {
        const name = icon === 'mark' ? undefined : icons[icon];
        return (
          <span
            key={icon}
            className={cn(
              'aspect-square items-center justify-center rounded-lg desktop:rounded-xl',
              TILE_TONES[tone],
              onPhone === true ? 'flex' : 'hidden tablet:flex',
            )}
          >
            {name === undefined ? (
              <PracticeMark size="large" initials={practice.theme.initials ?? ''} />
            ) : (
              <PageIcon name={name} strokeWidth={1.5} className="size-8 desktop:size-10" />
            )}
          </span>
        );
      })}
    </div>
  );
}

/**
 * The first screen: who the practice is, whether it is open, and booking (PW13). Booking starts on
 * its own page, which signs a visitor in first (B07).
 */
export function PracticeHero({
  practice,
  locale,
  format,
}: PracticeHeroProps & { readonly locale: string }): ReactNode {
  const t = useTranslations('practicePage.hero');
  return (
    <div className="bg-bg-brand-subtle">
      <div className="mx-auto grid max-w-page items-center gap-8 px-4 py-10 tablet:grid-cols-[minmax(0,1fr)_18rem] tablet:py-12 desktop:grid-cols-[minmax(0,1fr)_27.5rem] desktop:gap-16 desktop:py-16">
        <div className="flex flex-col items-start gap-5">
          <OpenBadge practice={practice} format={format} />
          <h1 className="text-display text-balance wrap-anywhere text-text-primary desktop:text-display-large">
            <bdi>{practice.name}</bdi>
          </h1>
          {practice.tagline === null ? null : (
            <p dir="auto" className="w-full text-start text-body-large text-text-secondary">
              {practice.tagline}
            </p>
          )}
          <div
            data-slot="first-booking"
            className="flex w-full flex-col gap-3 tablet:flex-row tablet:flex-wrap"
          >
            <BookButton practice={practice} locale={locale} />
            <CallButton phone={practice.phone} />
          </div>
          {takesBookings(practice) ? (
            <p className="text-body-small text-text-secondary">{t('note')}</p>
          ) : null}
        </div>
        <HeroPictures practice={practice} />
      </div>
    </div>
  );
}

function Fact({
  Icon,
  label,
  children,
}: {
  readonly Icon: LucideIcon;
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <li className="relative flex min-h-touch-target items-center gap-3">
      <IconBox>
        <Icon aria-hidden />
      </IconBox>
      <span className="min-w-0">
        <span className="block text-body-small text-text-secondary">{label}</span>
        <span className="block text-label-default wrap-anywhere text-text-primary">{children}</span>
      </span>
    </li>
  );
}

/** What most people come for, on one line: today's hours, the number, the address, the languages. */
export function PracticeFacts({ practice, format }: PracticeHeroProps): ReactNode {
  const t = useTranslations('practicePage.facts');
  const hours = useTranslations('practicePage.hours');
  const { address, openNow, phone } = practice;
  const today = todayRangesOf(practice, format);
  return (
    <section aria-label={t('title')} className="border-b border-border-subtle bg-bg-surface">
      <ul className="mx-auto grid max-w-page gap-4 px-4 py-6 tablet:grid-cols-2 desktop:grid-cols-4">
        {openNow === null ? null : (
          <Fact Icon={Clock} label={t('today')}>
            {today.length === 0
              ? t('closedToday')
              : today.map((range) => (
                  <span key={range.from} className="block tabular-times">
                    {hours('range', { from: range.from, to: range.to })}
                  </span>
                ))}
          </Fact>
        )}
        {phone === null ? null : (
          <Fact Icon={Phone} label={t('phone')}>
            {/* The whole fact is the link, so a finger hits it. */}
            <a href={telHref(phone)} className="after:absolute after:inset-0 hover:underline">
              <span dir="ltr">{phone}</span>
            </a>
          </Fact>
        )}
        {address === null ? null : (
          <Fact Icon={MapPin} label={t('address')}>
            <bdi>{address}</bdi>
          </Fact>
        )}
        <Fact Icon={Globe} label={t('languages')}>
          {format.languages(spokenLanguagesOf(practice))}
        </Fact>
      </ul>
    </section>
  );
}
