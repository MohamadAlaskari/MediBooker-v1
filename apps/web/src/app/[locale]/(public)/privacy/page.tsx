import { isLocale, isolate, type Locale } from '@medibooker/i18n';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { MessagePage } from '@/components/message-page';
import { LinkButton } from '@/components/ui/button';
import { PRODUCT } from '@/components/practice-mark';
import { safeHttpsUrl } from '@/features/practice-page/practice-view';
import { installationPractice, loadPublicPractice } from '@/lib/api.server';
import { pageTitle } from '@/lib/page-title';

interface PrivacyRouteProps {
  readonly params: Promise<{ readonly locale: string }>;
}

export async function generateMetadata(props: PrivacyRouteProps): Promise<Metadata> {
  return { ...(await pageTitle('privacyPage.title')(props)), robots: { index: false } };
}

/** The privacy policy of the installation's practice, which its page needs to be public (W20). */
async function practicePolicy(
  locale: Locale,
): Promise<{ readonly url: string; readonly practice: string } | undefined> {
  const slug = installationPractice();
  if (slug === undefined) return undefined;
  const result = await loadPublicPractice(slug, locale);
  if (result.kind !== 'found') return undefined;
  const url = safeHttpsUrl(result.practice.privacyPolicyUrl);
  return url === undefined ? undefined : { url, practice: result.practice.name ?? PRODUCT };
}

/**
 * A sign-up links here: to the practice's own policy, where it has one. The product's text comes
 * from the client's data protection officer (RT-89, RT-90).
 */
export default async function PrivacyRoute({ params }: PrivacyRouteProps): Promise<ReactNode> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: 'privacyPage' });
  const policy = await practicePolicy(locale);
  return (
    <MessagePage
      title={t('title')}
      body={
        policy === undefined ? t('body') : t('practiceBody', { practice: isolate(policy.practice) })
      }
    >
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {policy === undefined ? null : (
          <LinkButton href={policy.url} rel="noopener noreferrer">
            {t('practiceLink')}
          </LinkButton>
        )}
        <LinkButton variant="outline" href={`/${locale}/sign-up`}>
          {t('back')}
        </LinkButton>
      </div>
    </MessagePage>
  );
}
