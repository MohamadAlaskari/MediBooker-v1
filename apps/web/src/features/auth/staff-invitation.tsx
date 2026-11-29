'use client';

import { isApiError, useAcceptStaffInvitation, useGetMe } from '@medibooker/api-client';
import { isolateLtr } from '@medibooker/i18n';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useSyncExternalStore, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import * as zod from 'zod';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { LinkButton } from '@/components/ui/button';
import {
  AuthForm,
  FormError,
  PageHeading,
  SecretField,
  SubmitButton,
  TEXT_LINK,
  useValidationError,
} from './form-parts';
import { SignOutButton } from './sign-out-button';

const SCHEMA = zod.object({ password: zod.string().min(1) });
type Values = zod.infer<typeof SCHEMA>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]{1,128}$/;

/** What an invitation's link names: its practice and its token. */
interface Invitation {
  readonly practiceId: string;
  readonly token: string;
}

/** Whether this page load looked at its fragment, and what it found there. */
let looked = false;
let captured: Invitation | null = null;

/**
 * Reads the link's practice and token once per page load and takes them out of the address bar and
 * the history at once, as the page of a security link does: the token works for a week. The way on
 * carries them in its own fragment. A fragment never reaches a server (03 §7).
 */
function lookOnce(onChange: () => void): () => void {
  if (!looked) {
    looked = true;
    const values = new URLSearchParams(window.location.hash.slice(1));
    const practiceId = values.get('practice') ?? '';
    const token = values.get('token') ?? '';
    captured = UUID.test(practiceId) && TOKEN.test(token) ? { practiceId, token } : null;
    if (window.location.hash !== '') {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    onChange();
  }
  return () => undefined;
}

function invitationOfThisLoad(): Invitation | null | undefined {
  return looked ? captured : undefined;
}

function notYet(): undefined {
  return undefined;
}

/** The invitation; undefined while the page has not come to life, null without a whole link. */
function useInvitationOnce(): Invitation | null | undefined {
  return useSyncExternalStore(lookOnce, invitationOfThisLoad, notYet);
}

function Waiting(): ReactNode {
  const t = useTranslations('auth.staffInvitation');
  return (
    <p role="status" className="text-body-default text-text-secondary">
      {t('loading')}
    </p>
  );
}

/** Signed out: sign in or sign up with the invited address, and come back here after it. */
function SignedOut({ next }: { readonly next: string }): ReactNode {
  const t = useTranslations('auth.staffInvitation');
  const locale = useLocale();
  return (
    <>
      <PageHeading title={t('title')} body={t('signedOutBody')} />
      <div className="flex flex-col gap-3">
        <LinkButton href={`/${locale}/sign-in${next}`}>{t('signIn')}</LinkButton>
        <LinkButton variant="outline" href={`/${locale}/sign-up${next}`}>
          {t('signUp')}
        </LinkButton>
      </div>
    </>
  );
}

/**
 * The page of an invitation's link (E09, M03 part 2). Signed out, it leads to signing in or signing
 * up, with the way back to itself; signed in, the account's password accepts the invitation with this
 * account, whose address must be the invited one: the link proves the mailbox, the password who
 * signed up (the security review of M03 part 2a), and together they confirm the address. The
 * dashboard follows in a new document, where the authenticator app is set up. Every failure of the
 * link reads the same: the API tells nobody why (02 §5).
 */
export function StaffInvitation(): ReactNode {
  const t = useTranslations('auth.staffInvitation');
  const locale = useLocale();
  const invitation = useInvitationOnce();
  const me = useGetMe({
    query: { retry: false, enabled: invitation !== undefined && invitation !== null },
  });
  const accept = useAcceptStaffInvitation();
  const auth = useTranslations('auth');
  const error = useValidationError();
  const { control, handleSubmit } = useForm<Values>({
    resolver: zodResolver(SCHEMA, { error }),
    defaultValues: { password: '' },
  });
  if (invitation === undefined) return <Waiting />;
  if (invitation === null) {
    return (
      <>
        <PageHeading title={t('incompleteTitle')} />
        <Alert>
          <AlertDescription>{t('incompleteBody')}</AlertDescription>
        </Alert>
      </>
    );
  }
  const self = `/${locale}/staff-invitation#practice=${invitation.practiceId}&token=${invitation.token}`;
  const next = `#next=${encodeURIComponent(self)}`;
  if (accept.isSuccess) {
    return (
      <>
        <PageHeading title={t('acceptedTitle')} body={t('acceptedBody')} focusOnArrival />
        <Waiting />
      </>
    );
  }
  if (me.data === undefined) {
    if (me.isPending) return <Waiting />;
    if (isApiError(me.error, 'UNAUTHENTICATED')) return <SignedOut next={next} />;
    return <FormError error={me.error} />;
  }
  const unusable = isApiError(accept.error, 'NOT_FOUND');
  const submit = handleSubmit(({ password }) => {
    accept.mutate(
      { practiceId: invitation.practiceId, data: { token: invitation.token, password } },
      {
        // A new document: the dashboard asks afresh who this person is in the practice.
        onSuccess: () => {
          window.location.replace(`/${locale}/dashboard`);
        },
      },
    );
  });
  return (
    <>
      <PageHeading
        title={t('title')}
        body={t('signedInBody', { email: isolateLtr(me.data.email) })}
      />
      {unusable ? (
        <Alert role="alert" className="mb-4">
          <AlertTitle>{t('unusableTitle')}</AlertTitle>
          <AlertDescription>{t('unusableBody')}</AlertDescription>
        </Alert>
      ) : null}
      <AuthForm onSubmit={submit}>
        <SecretField
          control={control}
          name="password"
          label={auth('passwordLabel')}
          autoComplete="current-password"
        />
        {unusable ? null : <FormError error={accept.error} />}
        <SubmitButton pending={accept.isPending}>{t('accept')}</SubmitButton>
      </AuthForm>
      <Link href={`/${locale}/forgot-password`} className={`${TEXT_LINK} mt-4 self-start`}>
        {auth('signUp.forgot')}
      </Link>
      <div className="mt-6 flex flex-col gap-3">
        <p className="text-body-small text-text-secondary">{t('notYou')}</p>
        <SignOutButton next={self} />
      </div>
    </>
  );
}
