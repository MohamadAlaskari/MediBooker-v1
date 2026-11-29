import { describe, expect, it } from 'vitest';
import { consentStepOf, doctorNameOf, LANGUAGE_CODE, titleOf } from './doctor-profile.rules.js';

const CURRENT = '2026-11';

describe('consentStepOf (BR-24: a history of consents, at most one in force)', () => {
  it('gives a consent where none is in force', () => {
    expect(consentStepOf(null, true, CURRENT)).toEqual({ kind: 'GIVE' });
  });

  it('keeps a consent to the current text, and nothing to withdraw without one', () => {
    expect(consentStepOf({ id: 'c1', textVersion: CURRENT }, true, CURRENT)).toEqual({
      kind: 'KEEP',
    });
    expect(consentStepOf(null, false, CURRENT)).toEqual({ kind: 'KEEP' });
  });

  it('closes a consent to an older text and gives one to the current', () => {
    expect(consentStepOf({ id: 'c1', textVersion: '2026-10' }, true, CURRENT)).toEqual({
      kind: 'RENEW',
      closeId: 'c1',
    });
  });

  it('withdraws the consent in force, whatever text it was given to', () => {
    expect(consentStepOf({ id: 'c1', textVersion: '2026-10' }, false, CURRENT)).toEqual({
      kind: 'WITHDRAW',
      closeId: 'c1',
    });
  });
});

describe('the parts of a profile', () => {
  it('stores a title trimmed, and an empty one as none', () => {
    expect(titleOf('  Dr.  ')).toBe('Dr.');
    expect(titleOf('   ')).toBeNull();
    expect(titleOf(null)).toBeNull();
  });

  it('names a doctor by title, first and last name, leaving out what is not there', () => {
    expect(doctorNameOf({ title: 'Dr.', firstName: 'Lina', lastName: 'Example' })).toBe(
      'Dr. Lina Example',
    );
    expect(doctorNameOf({ title: null, firstName: 'Omar', lastName: 'Example' })).toBe(
      'Omar Example',
    );
    expect(doctorNameOf({ title: '', firstName: 'Omar', lastName: 'Example' })).toBe(
      'Omar Example',
    );
  });

  it('takes ISO 639 codes as languages, nothing else', () => {
    expect(['ar', 'en', 'fil'].every((code) => LANGUAGE_CODE.test(code))).toBe(true);
    expect(['AR', 'e', 'en-US', 'arab', '<b>'].some((code) => LANGUAGE_CODE.test(code))).toBe(
      false,
    );
  });
});
