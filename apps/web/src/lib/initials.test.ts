import { describe, expect, it } from 'vitest';
import { emailInitialsOf, fullNameInitialsOf, initialsOf } from './initials';

describe('emailInitialsOf', () => {
  it('takes the first letters of the first two words before the @', () => {
    expect(emailInitialsOf('nour.khalil@example.test', 'en')).toBe('N‌K');
    expect(emailInitialsOf('dr-lina-mansour@example.test', 'ar')).toBe('D‌L');
  });

  it('makes do with one word, skips digits and has nothing to show without an address', () => {
    expect(emailInitialsOf('empfang@example.test', 'de')).toBe('E');
    expect(emailInitialsOf('2026_nour7@example.test', 'en')).toBe('N');
    expect(emailInitialsOf('', 'en')).toBe('');
  });
});

describe('initialsOf', () => {
  it('takes the first letter of each name, in capitals', () => {
    expect(initialsOf('sara', 'ahmed', 'en')).toBe('S‌A');
  });

  it('keeps two Arabic letters from joining, and leaves out an empty name', () => {
    expect(initialsOf('سارة', 'أحمد', 'ar')).toBe('س‌أ');
    expect(initialsOf('سارة', ' ', 'ar')).toBe('س');
  });

  it('shows bare letters, and the letter after the article of a family name', () => {
    // Most Arabic family names start with ال: every avatar would show an alef.
    expect(initialsOf('سَارَة', 'التَّجْرِيبِيَّة', 'ar')).toBe('س‌ت');
    expect(initialsOf('مُصْطَفَى', 'ٱلْـهَاشِمِيّ', 'ar')).toBe('م‌ه');
    expect(initialsOf('فيصل', 'آل سعود', 'ar')).toBe('ف‌س');
    // A first name keeps its letters, and ال alone is a name, not an article.
    expect(initialsOf('الياس', 'ال', 'ar')).toBe('ا‌ا');
    expect(initialsOf('Sara', 'Al-Ahmad', 'en')).toBe('S‌A');
  });
});

describe('fullNameInitialsOf', () => {
  it('takes the first word and the last of a name in one piece', () => {
    expect(fullNameInitialsOf('Nour Khalil', 'en')).toBe(initialsOf('Nour', 'Khalil', 'en'));
    expect(fullNameInitialsOf(' Anna Maria  Weber ', 'en')).toBe(initialsOf('Anna', 'Weber', 'en'));
    expect(fullNameInitialsOf('سارة أحمد', 'ar')).toBe(initialsOf('سارة', 'أحمد', 'ar'));
  });

  it('makes do with one word', () => {
    expect(fullNameInitialsOf('Nour', 'en')).toBe('N');
    expect(fullNameInitialsOf('', 'en')).toBe('');
  });
});
