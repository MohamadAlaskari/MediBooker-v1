import { describe, expect, it } from 'vitest';
import { inLocale, isInvitationPath, safeReturnPath } from './safe-return-path';

describe('inLocale', () => {
  it.each([
    ['/en/book/al-noor', 'ar', '/ar/book/al-noor'],
    ['/ar/book/al-noor', 'ar', '/ar/book/al-noor'],
    ['/en', 'ar', '/ar'],
    ['/en/', 'ar', '/ar/'],
    ['/en/en/al-noor', 'ar', '/ar/en/al-noor'],
  ])('puts %s into the language %s', (path, locale, expected) => {
    expect(inLocale(path, locale)).toBe(expected);
  });
});

describe('safeReturnPath', () => {
  it.each(['/ar', '/en/', '/en/al-noor', '/de/al-noor', '/ar/al-noor/book'])(
    'accepts %s',
    (path) => {
      expect(safeReturnPath(path)).toBe(path);
    },
  );

  it.each([
    '//evil.example',
    '/\\evil.example',
    '/%2F%2Fevil.example',
    '/en/%2F%2Fevil.example',
    'https://evil.example',
    'javascript:alert(1)',
    '/fr/al-noor',
    '/en//evil.example',
    '/en/AL-NOOR',
    '/en/../evil',
    '/en?',
    '/en/al-noor?next=https://evil.example',
    '/en/al-noor#fragment',
    '/en\n',
    '/\t/evil.example',
    '/en/\uFF0Fevil',
    `/en/${'a'.repeat(512)}`,
    '',
  ])('rejects %j', (path) => {
    expect(safeReturnPath(path)).toBeUndefined();
  });

  it('rejects no value at all', () => {
    expect(safeReturnPath(null)).toBeUndefined();
    expect(safeReturnPath(undefined)).toBeUndefined();
  });
});

describe('the way back to an invitation (M03 part 2)', () => {
  const PRACTICE = '00000000-0000-4000-8000-0000000000aa';
  const INVITATION = `/ar/staff-invitation#practice=${PRACTICE}&token=Abc_09-xyz`;

  it('keeps the invitation page with exactly its practice and token, and knows it', () => {
    expect(safeReturnPath(INVITATION)).toBe(INVITATION);
    expect(isInvitationPath(INVITATION)).toBe(true);
    expect(isInvitationPath(inLocale(INVITATION, 'en'))).toBe(true);
    expect(isInvitationPath('/ar/book/al-noor')).toBe(false);
    expect(isInvitationPath(undefined)).toBe(false);
  });

  it('keeps that an invitation is for support (M03 part 3b)', () => {
    expect(safeReturnPath(`${INVITATION}&kind=support`)).toBe(`${INVITATION}&kind=support`);
    expect(isInvitationPath(`${INVITATION}&kind=support`)).toBe(true);
  });

  it.each([
    `/ar/staff-invitation#token=Abc&practice=${PRACTICE}`,
    `/ar/staff-invitation#practice=${PRACTICE}&token=Abc&next=//evil.example`,
    `/ar/staff-invitation#practice=${PRACTICE.toUpperCase()}&token=Abc`,
    `/ar/staff-invitation#practice=${PRACTICE}&token=`,
    `/ar/staff-invitation#practice=${PRACTICE}&token=a%2Fb`,
    `/ar/staff-invitation#practice=${PRACTICE}&token=Abc&kind=other`,
    `/ar/staff-invitation#practice=${PRACTICE}&token=Abc&kind=support&kind=support`,
    `/ar/book#practice=${PRACTICE}&token=Abc`,
    `/fr/staff-invitation#practice=${PRACTICE}&token=Abc`,
    `//evil.example/staff-invitation#practice=${PRACTICE}&token=Abc`,
  ])('rejects %j', (path) => {
    expect(safeReturnPath(path)).toBeUndefined();
  });
});
