import { House, LogIn } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { MessagePage } from '@/components/message-page';
import { FrameBrand } from '@/components/practice-mark';
import { LinkButton } from '@/components/ui/button';
import { installationForFrame } from '@/lib/api.server';
import { installationOf } from '@/lib/installation';
import { pageTitle } from '@/lib/page-title';

export const generateMetadata = pageTitle('errorPage.notFoundTitle');

/**
 * An unknown or unpublished practice looks the same (P03): nothing tells them apart. The way to sign
 * in stands on every such page, because the root of an installation is one until its practice page is
 * public (M01), and its team and patients still come there. Whose installation it is, its sign-in
 * page says too; the way to the practice page is there only while that page is.
 */
export default async function LocaleNotFound(): Promise<ReactNode> {
  const t = await getTranslations('errorPage');
  const locale = await getLocale();
  const practice = await installationForFrame(locale);
  return (
    <MessagePage
      title={t('notFoundTitle')}
      body={t('notFoundBody')}
      brand={
        practice === undefined ? undefined : (
          <FrameBrand practice={installationOf(practice)} className="mb-8 text-start" />
        )
      }
    >
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {practice?.published === true ? (
          <LinkButton href={`/${locale}`}>
            <House aria-hidden data-icon="inline-start" />
            {t('backHome')}
          </LinkButton>
        ) : null}
        <LinkButton variant="outline" href={`/${locale}/sign-in`}>
          <LogIn aria-hidden data-icon="inline-start" className="rtl:rotate-180" />
          {t('signIn')}
        </LinkButton>
      </div>
    </MessagePage>
  );
}
