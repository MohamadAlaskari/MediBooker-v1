import type { PublicPracticeDto } from '@medibooker/api-client';
import { isolate } from '@medibooker/i18n';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PRODUCT } from '@/components/practice-mark';
import type { PracticeFormat } from '@/lib/format';
import { safeHttpsUrl } from './practice-view';

/** Whose page it was, what the law asks for, and whose software it is (ADR 0016). */
export function PracticeFooter({
  practice,
  format,
}: {
  readonly practice: PublicPracticeDto;
  readonly format: PracticeFormat;
}): ReactNode {
  const t = useTranslations('practicePage.footer');
  const links = [
    { href: safeHttpsUrl(practice.legalNoticeUrl), label: t('legalNotice') },
    { href: safeHttpsUrl(practice.privacyPolicyUrl), label: t('privacy') },
  ];
  return (
    <footer className="border-t border-border-subtle bg-bg-surface">
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-6 text-body-small text-text-secondary">
        <div>
          <p>
            {t('copyright', {
              year: format.year(practice.today),
              name: isolate(practice.name ?? ''),
            })}
          </p>
          <ul className="flex flex-wrap gap-x-5">
            {links.map(({ href, label }) =>
              href === undefined ? null : (
                <li key={label}>
                  <a
                    className="inline-flex min-h-touch-target items-center text-text-brand hover:underline"
                    href={href}
                    rel="noopener noreferrer"
                  >
                    {label}
                  </a>
                </li>
              ),
            )}
          </ul>
        </div>
        <p className="flex items-center gap-2">
          {t('bookingWith')}
          <span dir="ltr" translate="no" className="text-label-large text-logo">
            {PRODUCT}
          </span>
        </p>
      </div>
    </footer>
  );
}
