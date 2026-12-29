import type { PublicPracticeDto } from '@medibooker/api-client';
import { Clock, CreditCard, Info, Mail, MapPin, Phone, type LucideIcon } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PageIcon } from '@/components/page-icon';
import { ToneAlert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { LinkButton } from '@/components/ui/button';
import type { PracticeFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  mailtoHref,
  mapsHref,
  openingRowsOf,
  specialDayLineOf,
  telHref,
  type SpecialDayLine,
} from './practice-view';
import { CARD_CLASS, IconBox, PageSection } from './section';

interface ContactProps {
  readonly practice: PublicPracticeDto;
  readonly format: PracticeFormat;
}

function Way({
  Icon,
  label,
  value,
  hint,
  children,
}: {
  readonly Icon: LucideIcon;
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: string;
  /** The button that takes this way. */
  readonly children: ReactNode;
}): ReactNode {
  return (
    <li className="flex flex-col gap-4 rounded-lg bg-bg-canvas p-5 tablet:max-desktop:odd:last:col-span-2 desktop:p-6">
      <div className="flex gap-3 tablet:flex-col tablet:gap-4">
        <IconBox tone="brandStrong" size="large">
          <Icon aria-hidden />
        </IconBox>
        <div className="min-w-0">
          <h3 className="text-body-small text-text-secondary">{label}</h3>
          <p className="text-heading-h3 wrap-anywhere text-text-primary">{value}</p>
          {hint === undefined ? null : (
            <p className="mt-1 text-body-small text-pretty text-text-secondary">{hint}</p>
          )}
        </div>
      </div>
      <div className="mt-auto flex flex-col tablet:items-start">{children}</div>
    </li>
  );
}

function SpecialDay({ line }: { readonly line: SpecialDayLine }): ReactNode {
  const t = useTranslations('practicePage.hours');
  const { key, ...values } = line;
  return <li>{t(key, values as never)}</li>;
}

function OpeningHours({ practice, format }: ContactProps): ReactNode {
  const t = useTranslations('practicePage.hours');
  return (
    <section
      id="opening-hours"
      aria-labelledby="opening-hours-heading"
      className={cn(CARD_CLASS, 'scroll-mt-16 p-5 desktop:p-6')}
    >
      <h3
        id="opening-hours-heading"
        className="flex items-center gap-2 text-heading-h3 text-text-primary"
      >
        <Clock aria-hidden className="size-6 text-icon-brand" />
        {t('title')}
      </h3>
      <dl className="mt-3">
        {openingRowsOf(practice, format).map(({ weekday, name, ranges, isToday }) => (
          <div
            key={weekday}
            aria-current={isToday ? 'date' : undefined}
            className={cn(
              'flex items-baseline justify-between gap-4 px-3 py-2',
              isToday
                ? 'rounded-md bg-bg-brand-muted text-label-default text-text-brand'
                : 'text-body-small text-text-primary',
            )}
          >
            <dt className="flex flex-wrap items-center gap-2">
              {name}
              {isToday ? (
                <Badge className="bg-bg-surface text-text-brand">{t('today')}</Badge>
              ) : null}
            </dt>
            <dd
              className={cn(
                'tabular-times text-end',
                ranges.length === 0 && !isToday && 'text-text-secondary',
              )}
            >
              {ranges.length === 0
                ? t('closed')
                : ranges.map(({ from, to }) => (
                    <span key={from} className="block">
                      {t('range', { from, to })}
                    </span>
                  ))}
            </dd>
          </div>
        ))}
      </dl>
      {practice.specialDays.length === 0 ? null : (
        <ToneAlert title={t('specialTitle')} className="mt-4">
          <ul>
            {practice.specialDays.map((day) => (
              <SpecialDay key={day.date} line={specialDayLineOf(day, format)} />
            ))}
          </ul>
        </ToneAlert>
      )}
    </section>
  );
}

function Note({
  icon,
  title,
  text,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly text?: string | null;
}): ReactNode {
  return (
    <li className="flex gap-3 border-b border-border-subtle py-3 last:border-b-0 last:pb-0">
      <IconBox tone="neutral">{icon}</IconBox>
      <div className="min-w-0 flex-1 self-center">
        <p
          dir="auto"
          className="text-body-default text-pretty wrap-anywhere whitespace-pre-line text-text-primary"
        >
          {title}
        </p>
        {text === null || text === undefined ? null : (
          <p dir="auto" className="text-body-small text-pretty wrap-anywhere text-text-secondary">
            {text}
          </p>
        )}
      </div>
    </li>
  );
}

/** How to get there, what the practice wants people to know before, and which insurance it takes. */
function GoodToKnow({ practice }: Pick<ContactProps, 'practice'>): ReactNode {
  const t = useTranslations('practicePage.visit');
  const { list } = useFormatter();
  const { directions, insuranceTypes, visitNotes } = practice;
  return (
    <section aria-labelledby="visit-heading" className={cn(CARD_CLASS, 'p-5 desktop:p-6')}>
      <h3 id="visit-heading" className="flex items-center gap-2 text-heading-h3 text-text-primary">
        <Info aria-hidden className="size-6 text-icon-brand" />
        {t('title')}
      </h3>
      <ul className="mt-1">
        {directions === null ? null : <Note icon={<MapPin aria-hidden />} title={directions} />}
        {visitNotes.map(({ icon, title, text }, index) => (
          // The notes of one answer: they never change their order on the page.
          <Note key={index} icon={<PageIcon name={icon} />} title={title} text={text} />
        ))}
        {insuranceTypes.length === 0 ? null : (
          <Note
            icon={<CreditCard aria-hidden />}
            title={t('insurance', {
              types: list(insuranceTypes.map((type) => t('insuranceType', { type }))),
            })}
            text={insuranceTypes.every((type) => type === 'SELF_PAY') ? null : t('insuranceBody')}
          />
        )}
      </ul>
    </section>
  );
}

/** Calling, writing and coming by, then when somebody is there and what to know before. */
export function ContactSection({ practice, format }: ContactProps): ReactNode {
  const t = useTranslations('practicePage.contact');
  const a11y = useTranslations('a11y');
  const { address, email, openNow, phone } = practice;
  const mailto = email === null ? undefined : mailtoHref(email);
  return (
    <PageSection id="contact" title={t('title')} subtitle={t('subtitle')} tone="surface">
      <ul className="grid gap-4 tablet:grid-cols-2 desktop:grid-cols-3 desktop:gap-6">
        {phone === null ? null : (
          <Way Icon={Phone} label={t('call')} value={<span dir="ltr">{phone}</span>}>
            <LinkButton variant="outline" size="large" href={telHref(phone)}>
              {t('callAction')}
            </LinkButton>
          </Way>
        )}
        {email === null ? null : (
          <Way
            Icon={Mail}
            label={t('write')}
            value={<span dir="ltr">{email}</span>}
            hint={t('writeHint')}
          >
            {mailto === undefined ? null : (
              <LinkButton variant="outline" size="large" href={mailto}>
                {t('writeAction')}
              </LinkButton>
            )}
          </Way>
        )}
        {address === null ? null : (
          <Way Icon={MapPin} label={t('visit')} value={<bdi>{address}</bdi>}>
            <LinkButton
              variant="outline"
              size="large"
              href={mapsHref(address)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('visitAction')}
              <span className="sr-only">({a11y('externalLink')})</span>
            </LinkButton>
          </Way>
        )}
      </ul>
      <div
        className={cn(
          'mt-4 grid gap-4 desktop:mt-6 desktop:gap-6',
          openNow !== null && 'desktop:grid-cols-2',
        )}
      >
        {openNow === null ? null : <OpeningHours practice={practice} format={format} />}
        <GoodToKnow practice={practice} />
      </div>
    </PageSection>
  );
}
