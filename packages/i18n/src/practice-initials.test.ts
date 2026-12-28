import { describe, expect, it } from 'vitest';
import { practiceInitials } from './index.js';

describe('practiceInitials (M01, W19)', () => {
  it('takes the first letters of the first two words, in capitals', () => {
    expect(practiceInitials('Al Noor Clinic')).toBe('AN');
    expect(practiceInitials('praxis lindenhof')).toBe('PL');
    expect(practiceInitials('Ärztehaus am Markt')).toBe('ÄA');
    expect(practiceInitials('Dr. Lina Mansour')).toBe('DL');
    expect(practiceInitials('Al-Noor')).toBe('AN');
    expect(practiceInitials('24 Stunden Praxis')).toBe('2S');
  });

  it('takes one letter of a name of one word', () => {
    expect(practiceInitials('Lindenhof')).toBe('L');
  });

  it('takes one Arabic letter, past the article and without marks', () => {
    expect(practiceInitials('عيادة النور')).toBe('ع');
    expect(practiceInitials('النور')).toBe('ن');
    expect(practiceInitials('ٱلْـهُدَى')).toBe('ه');
    // Too short to be an article and a word.
    expect(practiceInitials('ال')).toBe('ا');
    expect(practiceInitials('الم')).toBe('ا');
  });

  it('stays with the script of the first word', () => {
    expect(practiceInitials('Noor عيادة Clinic')).toBe('NC');
    expect(practiceInitials('عيادة Noor')).toBe('ع');
  });

  it('takes no more than two marks with a letter', () => {
    // Vietnamese writes two on one letter; the rest of a pile of them stays out.
    expect(practiceInitials('Q\u{302}\u{301} Praxis')).toBe('Q\u{302}\u{301}P');
    expect(practiceInitials(`Q${'\u{301}'.repeat(60)}`)).toBe('Q\u{301}\u{301}');
  });

  it('is empty without a letter or a digit', () => {
    expect(practiceInitials('')).toBe('');
    expect(practiceInitials(' – & ')).toBe('');
  });
});
