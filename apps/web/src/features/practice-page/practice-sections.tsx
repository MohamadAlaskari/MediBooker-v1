import type { PublicPracticeDto, PublicTeamMemberDto } from '@medibooker/api-client';
import { isolate } from '@medibooker/i18n';
import { ChevronRight, Globe, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PageIcon } from '@/components/page-icon';
import type { PracticeFormat } from '@/lib/format';
import { initialsOf } from '@/lib/initials';
import { cn } from '@/lib/utils';
import { BookButton, SignInButton } from './practice-links';
import { fullNameOf, paragraphsOf, telHref } from './practice-view';
import { CARD_CLASS, IconBox, OwnWords, PageSection } from './section';

interface SectionProps {
  readonly practice: PublicPracticeDto;
  readonly format: PracticeFormat;
}

/** Up to four things a practice stands for: two on a line, and an odd last one across both. */
function Highlights({ highlights }: Pick<PublicPracticeDto, 'highlights'>): ReactNode {
  return (
    <ul className="grid gap-4 tablet:grid-cols-2">
      {highlights.map(({ icon, title, text }, index) => (
        <li
          // The entries of one answer: they never change their order on the page.
          key={index}
          className="flex gap-3 rounded-lg bg-bg-canvas p-4 tablet:flex-col tablet:p-5 tablet:odd:last:col-span-2"
        >
          <PageIcon name={icon} className="size-6 shrink-0 text-icon-brand" />
          <div className="min-w-0">
            <h3 dir="auto" className="text-label-large wrap-anywhere text-text-primary">
              {title}
            </h3>
            {text === null ? null : (
              <p
                dir="auto"
                className="mt-1 text-body-small text-pretty wrap-anywhere text-text-secondary"
              >
                {text}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** What the practice says about itself, beside what it stands for (W20), or whichever it has. */
export function AboutSection({ practice }: Pick<SectionProps, 'practice'>): ReactNode {
  const t = useTranslations('practicePage.about');
  const { about, highlights } = practice;
  if (about === null) {
    return (
      <PageSection id="about" title={t('title')} tone="surface">
        <Highlights highlights={highlights} />
      </PageSection>
    );
  }
  return (
    <PageSection
      id="about"
      title={t('title')}
      tone="surface"
      aside={highlights.length === 0 ? undefined : <Highlights highlights={highlights} />}
    >
      <div className="max-w-[45rem]">
        <OwnWords paragraphs={paragraphsOf(about)} />
      </div>
    </PageSection>
  );
}

/** How booking goes, before anyone has to sign in for it (B07). */
export function StepsSection({
  practice,
  locale,
  format,
}: SectionProps & { readonly locale: string }): ReactNode {
  const t = useTranslations('practicePage.steps');
  const { cancellationDeadlineHours: deadline, team } = practice;
  const steps = [
    { title: t('serviceTitle'), body: t('serviceBody') },
    // A practice may name no doctor (BR-24): then a person sees the times of all.
    {
      title: t('timeTitle'),
      body: team.some(({ isProvider }) => isProvider) ? t('timeBody') : t('timeBodyAnyDoctor'),
    },
    {
      title: t('confirmTitle'),
      body:
        deadline === 0
          ? t('confirmBodyAnyTime')
          : t('confirmBody', { count: deadline, hours: format.number(deadline) }),
    },
  ];
  return (
    <PageSection id="steps" title={t('title')} subtitle={t('subtitle')}>
      <ol className="grid gap-4 desktop:grid-cols-3 desktop:gap-6">
        {steps.map(({ title, body }, index) => (
          <li
            key={title}
            className={cn(CARD_CLASS, 'flex gap-4 p-4 desktop:flex-col desktop:gap-3 desktop:p-6')}
          >
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-brand text-label-large text-text-on-brand"
            >
              {format.number(index + 1)}
            </span>
            <div className="min-w-0">
              <h3 className="text-heading-h3 text-text-primary">{title}</h3>
              <p className="mt-1 text-body-default text-text-secondary">{body}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-6 flex flex-col gap-3 tablet:flex-row">
        <BookButton practice={practice} locale={locale} />
        <SignInButton practice={practice} locale={locale} variant="ghost" />
      </div>
    </PageSection>
  );
}

export function ServicesSection({ practice, format }: SectionProps): ReactNode {
  const t = useTranslations('practicePage.services');
  return (
    <PageSection id="services" title={t('title')} subtitle={t('subtitle')} tone="surface">
      <ul className="grid gap-4 tablet:grid-cols-2 desktop:grid-cols-3 desktop:gap-6">
        {practice.services.map((service) => (
          <li key={service.id} className={cn(CARD_CLASS, 'flex items-start gap-4 p-4')}>
            <IconBox size="large">
              <PageIcon name={service.icon} />
            </IconBox>
            <div className="min-w-0">
              <h3 className="text-heading-h3 wrap-anywhere text-text-primary">
                <bdi>{service.name}</bdi>
              </h3>
              <p className="tabular-times text-body-small text-text-secondary">
                {t('duration', {
                  count: service.durationMinutes,
                  minutes: format.number(service.durationMinutes),
                })}
              </p>
              {service.description === null ? null : (
                <p dir="auto" className="mt-1 text-body-small wrap-anywhere text-text-secondary">
                  {service.description}
                </p>
              )}
              {service.referralRequired ? (
                <p className="mt-1 text-body-small text-text-warning">{t('referral')}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {practice.phone === null ? null : (
        <p className="mt-4 flex flex-wrap items-center gap-x-2 text-body-default text-text-secondary">
          {t('unsure')}
          <a
            href={telHref(practice.phone)}
            className="inline-flex min-h-touch-target items-center text-label-large text-text-brand hover:underline"
          >
            {t('unsureCall')}
          </a>
        </p>
      )}
    </PageSection>
  );
}

const TEAM_CARD = cn(CARD_CLASS, 'relative flex items-start gap-4 p-5');

function TeamMember({
  member,
  locale,
  format,
  pageHref,
}: {
  readonly member: PublicTeamMemberDto;
  readonly locale: string;
  readonly format: PracticeFormat;
  /** The page about the person, where they agreed to one. */
  readonly pageHref: string | undefined;
}): ReactNode {
  const t = useTranslations('practicePage.team');
  const { firstName, languages, lastName, position, specialty } = member;
  const name = fullNameOf(member);
  const job = specialty ?? position;
  return (
    <li className={cn(TEAM_CARD, pageHref !== undefined && 'hover:border-border-brand')}>
      <span
        aria-hidden
        className="flex size-16 shrink-0 items-center justify-center rounded-full bg-bg-brand-muted text-heading-h3 text-text-brand"
      >
        {initialsOf(firstName, lastName, locale)}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-heading-h3 wrap-anywhere text-text-primary">
          <bdi>{name}</bdi>
        </h3>
        {job === null ? null : (
          <p className="text-body-default wrap-anywhere text-text-secondary">
            <bdi>{job}</bdi>
          </p>
        )}
        {languages.length === 0 ? null : (
          <p className="mt-2 flex items-start gap-2 text-body-small text-text-secondary">
            <Globe aria-hidden className="h-[1lh] w-4 shrink-0 text-icon-brand" />
            {t('languages', { languages: format.languages(languages) })}
          </p>
        )}
        {pageHref === undefined ? null : (
          // The whole card is the link, so a finger hits it.
          <a
            href={pageHref}
            className="mt-2 inline-flex items-center gap-1 text-label-default text-text-brand after:absolute after:inset-0 after:rounded-lg hover:underline"
          >
            {t('about', { name: isolate(name) })}
            <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
          </a>
        )}
      </div>
    </li>
  );
}

/** Who agreed to be here (BR-24), and the reception as a team, without names (D14). */
export function TeamSection({
  practice,
  locale,
  format,
  base,
}: SectionProps & {
  readonly locale: string;
  /** The address of the practice's page: those about its doctors are behind it. */
  readonly base: string;
}): ReactNode {
  const t = useTranslations('practicePage.team');
  return (
    <PageSection id="team" title={t('title')} subtitle={t('subtitle')}>
      <ul className="grid gap-4 tablet:grid-cols-2 desktop:grid-cols-3 desktop:gap-6">
        {practice.team.map((member) => (
          <TeamMember
            key={member.id}
            member={member}
            locale={locale}
            format={format}
            pageHref={member.hasPage ? `${base}/team/${member.id}` : undefined}
          />
        ))}
        {practice.receptionTeam ? (
          <li className={TEAM_CARD}>
            <span
              aria-hidden
              className="flex size-16 shrink-0 items-center justify-center rounded-full bg-bg-brand-muted text-icon-brand"
            >
              <Users className="size-6" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-heading-h3 text-text-primary">{t('reception')}</h3>
              <p className="text-body-default text-text-secondary">{t('receptionBody')}</p>
            </div>
          </li>
        ) : null}
      </ul>
    </PageSection>
  );
}
