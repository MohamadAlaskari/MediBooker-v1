'use client';

import { isApiError, useAcceptStaffInvitation, useGetMe } from '@medibooker/api-client';
import { isolateLtr } from '@medibooker/i18n';
import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { useSyncExternalStore, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import * as zod from 'zod';
import { ToneAlert } from '@/components/ui/alert';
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

/** What an invitation's link names: its practice and its token, and whether it is for support. */
interface Invitation {
  readonly practiceId: string;
  readonly token: string;
  /** A temporary access for support (E16). It only chooses the words: the API knows what it opens. */
  readonly isSupport: boolean;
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
    captured =
      UUID.test(practiceId) && TOKEN.test(token)
        ? { practiceId, token, isSupport: values.get('kind') === 'support' }
        : null;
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
function SignedOut({ title, next }: { readonly title: string; readonly next: string }): ReactNode {
  const t = useTranslations('auth.staffInvitation');
  const locale = useLocale();
  return (
    <>
      <PageHeading title={title} body={t('signedOutBody')} />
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
 * link reads the same: the API tells nobody why (02 §5). For support (W26, M03 part 3b) it says before
 * the password that the access ends and is recorded.
 */
export function StaffInvitation(): ReactNode {
  const t = useTranslations('auth.staffInvitation');
  const support = useTranslations('auth.supportInvitation');
  const locale = useLocale();
  const invitation = useInvitationOnce();
  const me = useGetMe({
    query: { retry: false, enabled: invitation !== undefined && invitation !== null },
  });
  // Its request holds the password: kept no longer than the page shows it.
  const accept = useAcceptStaffInvitation({ mutation: { gcTime: 0 } });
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
        <ToneAlert>{t('incompleteBody')}</ToneAlert>
      </>
    );
  }
  const { practiceId, token, isSupport } = invitation;
  const self = `/${locale}/staff-invitation#practice=${practiceId}&token=${token}${isSupport ? '&kind=support' : ''}`;
  const next = `#next=${encodeURIComponent(self)}`;
  const title = isSupport ? support('title') : t('title');
  if (accept.isSuccess) {
    return (
      <>
        <PageHeading
          title={isSupport ? support('acceptedTitle') : t('acceptedTitle')}
          body={t('acceptedBody')}
          focusOnArrival
        />
        <Waiting />
      </>
    );
  }
  if (me.data === undefined) {
    if (me.isPending) return <Waiting />;
    if (isApiError(me.error, 'UNAUTHENTICATED')) return <SignedOut title={title} next={next} />;
    return <FormError error={me.error} />;
  }
  const unusable = isApiError(accept.error, 'NOT_FOUND');
  const submit = handleSubmit(({ password }) => {
    accept.mutate(
      { practiceId, data: { token, password } },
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
      <PageHeading title={title} body={t('signedInBody', { email: isolateLtr(me.data.email) })} />
      {isSupport && !unusable ? (
        <ToneAlert title={support('alertTitle')} className="mb-6">
          {support('alertBody')}
        </ToneAlert>
      ) : null}
      {unusable ? (
        <ToneAlert tone="danger" role="alert" title={t('unusableTitle')} className="mb-6">
          {t('unusableBody')}
        </ToneAlert>
      ) : null}
      <AuthForm onSubmit={submit}>
        <div className="flex flex-col">
          <SecretField
            control={control}
            name="password"
            label={auth('passwordLabel')}
            autoComplete="current-password"
          />
          <Link href={`/${locale}/forgot-password`} className={`${TEXT_LINK} self-end`}>
            {auth('signIn.forgot')}
          </Link>
        </div>
        {unusable ? null : <FormError error={accept.error} />}
        <SubmitButton pending={accept.isPending}>
          {isSupport ? support('accept') : t('accept')}
        </SubmitButton>
      </AuthForm>
      <div className="mt-6 flex flex-col gap-3">
        <p className="text-center text-body-small text-text-secondary">{t('notYou')}</p>
        <SignOutButton next={self} />
      </div>
    </>
  );
}
