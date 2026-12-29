import { describe, expect, it } from 'vitest';
import {
  isWritten,
  keptTexts,
  moved,
  oneLine,
  readIn,
  shownIn,
  untranslatedIn,
  writtenLanguagesOf,
  type Texts,
} from './written-texts';

describe('texts in the languages of a practice', () => {
  it('are kept as the API keeps them: trimmed, in one order, without the empty ones', () => {
    const kept = keptTexts({ en: ' For families ', ar: 'للعائلة', de: '  ' });
    expect(JSON.stringify(kept)).toBe(JSON.stringify({ ar: 'للعائلة', en: 'For families' }));
    expect(isWritten({ ar: ' ', en: '' })).toBe(false);
    expect(isWritten({ ar: '', en: 'For families' })).toBe(true);
  });

  it('are read in the first language that has one, or in any, before nothing', () => {
    const texts = { ar: 'للعائلة', en: 'For families' };
    expect(readIn(texts, ['en', 'ar'])).toBe('For families');
    expect(readIn(texts, ['de', 'ar'])).toBe('للعائلة');
    expect(readIn({ en: 'For families', ar: ' ' }, ['ar'])).toBe('For families');
    expect(readIn({}, ['ar', 'en'])).toBe('');
  });

  it('are all there to read: in the given languages first, then in any other', () => {
    const written: Texts[] = [
      { en: 'For families', de: 'Für Familien' },
      {},
      { ar: 'للكبار', fr: ' ' },
    ];
    expect(writtenLanguagesOf(written, ['ar', 'en', 'ar'])).toEqual(['ar', 'en', 'de']);
    // Nothing is written in a language that is only asked for.
    expect(writtenLanguagesOf([{ de: 'Für Familien' }], ['ar', 'en'])).toEqual(['de']);
    expect(writtenLanguagesOf([{ en: 'b', de: 'c', ar: 'a' }], [])).toEqual(['ar', 'de', 'en']);
    expect(writtenLanguagesOf([{}, { ar: ' ' }], ['ar'])).toEqual([]);
  });

  it('are shown in a language or in the default one, never in a third', () => {
    const texts = { ar: 'للعائلة', en: 'For families' };
    expect(shownIn(texts, 'en', 'ar')).toEqual({ language: 'en', text: 'For families' });
    expect(shownIn(texts, 'de', 'ar')).toEqual({ language: 'ar', text: 'للعائلة' });
    expect(shownIn({ en: 'For families', ar: ' ' }, 'de', 'ar')).toBeUndefined();
  });

  it('name the languages somebody still has to write one of them in', () => {
    const languages = ['ar', 'de', 'en'] as const;
    const title = { ar: 'للعائلة', en: 'For families' };
    expect(untranslatedIn([title], languages)).toEqual(['de']);
    expect(untranslatedIn([title, { ar: 'للكبار' }], languages)).toEqual(['de', 'en']);
    // Nothing is written in any language: there is nothing to translate.
    expect(untranslatedIn([title, {}, { en: ' ' }], languages)).toEqual(['de']);
    expect(untranslatedIn([], languages)).toEqual([]);
  });
});

describe('a text of one line', () => {
  it.each([
    ['one\ntwo', 'one two'],
    ['one \r\n\r\n two', 'one two'],
    ['one two ', 'one two '],
  ])('%j is %j', (typed, line) => {
    expect(oneLine(typed)).toBe(line);
  });
});

describe('an entry that takes another place', () => {
  const list = ['a', 'b', 'c'];

  it('moves the others along', () => {
    expect(moved(list, 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moved(list, 2, 0)).toEqual(['c', 'a', 'b']);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('stays at the ends of the list', () => {
    expect(moved(list, 0, -1)).toBe(list);
    expect(moved(list, 2, 3)).toBe(list);
    expect(moved(list, 5, 0)).toBe(list);
  });
});
