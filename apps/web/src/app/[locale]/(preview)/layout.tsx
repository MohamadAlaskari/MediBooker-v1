import { isLocale, messages } from '@medibooker/i18n';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { AuthProviders } from '@/features/auth/auth-providers';
import { DashboardGate } from '@/features/dashboard/dashboard-gate';
import { installationForFrame } from '@/lib/api.server';
import { installationOf } from '@/lib/installation';

export const metadata: Metadata = { robots: { index: false } };

interface LayoutProps {
  readonly children: ReactNode;
  readonly params: Promise<{ readonly locale: string }>;
}

/**
 * What the team looks at before it is public (W20): behind the same gate as the dashboard, without
 * its frame, because the page fills the window as it will for a visitor.
 */
export default async function Layout({ children, params }: LayoutProps): Promise<ReactNode> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const { a11y, auth, common, errors, dashboard, practicePage } = messages[locale];
  const practice = await installationForFrame(locale);
  return (
    <NextIntlClientProvider
      messages={{
        a11y,
        auth,
        common,
        errors,
        practicePage,
        // Of the dashboard only what the gate and the preview say.
        dashboard: {
          idle: dashboard.idle,
          pagePreview: dashboard.pagePreview,
          supportEnded: dashboard.supportEnded,
        },
      }}
    >
      <AuthProviders signedIn>
        <DashboardGate
          installation={practice === undefined ? undefined : installationOf(practice)}
          hasFrame={false}
        >
          {children}
        </DashboardGate>
      </AuthProviders>
    </NextIntlClientProvider>
  );
}
