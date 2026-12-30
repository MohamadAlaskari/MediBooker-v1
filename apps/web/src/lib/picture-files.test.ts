import { describe, expect, it } from 'vitest';
import { pictureSource, sizesOf } from './picture-files';

const ID = '50000000-0000-4000-8000-000000000001';
const PICTURE = { id: ID, width: 1600, height: 1200, widths: [480, 960, 1600] };

describe('pictureSource (M01)', () => {
  it('asks for the files of a public page by its slug', () => {
    const base = `/api/v1/public/practices/al-noor/pictures/${ID}`;
    expect(pictureSource({ of: 'page', slug: 'al-noor' }, PICTURE)).toEqual({
      src: `${base}/1600`,
      srcSet: `${base}/480 480w, ${base}/960 960w, ${base}/1600 1600w`,
      width: 1600,
      height: 1200,
    });
  });

  it('asks for the logo of the installation without naming a practice', () => {
    const logo = { id: ID, width: 300, height: 100, widths: [300] };
    const href = `/api/v1/public/installation/logo/${ID}/300`;
    expect(pictureSource({ of: 'installation' }, logo)).toEqual({
      src: href,
      srcSet: `${href} 300w`,
      width: 300,
      height: 100,
    });
  });

  it("asks for what the team sees at the practice's own address", () => {
    const practiceId = '40000000-0000-4000-8000-000000000001';
    expect(pictureSource({ of: 'team', practiceId }, PICTURE).src).toBe(
      `/api/v1/practices/${practiceId}/pictures/${ID}/1600`,
    );
  });
});

describe('sizesOf', () => {
  it('names the width in every layout, the widest first', () => {
    expect(sizesOf({ phone: '100vw', tablet: '50vw', desktop: '20rem' })).toBe(
      '(min-width: 80rem) 20rem, (min-width: 46.5rem) 50vw, 100vw',
    );
  });

  it('goes on with the width of the smaller layout', () => {
    expect(sizesOf({ phone: '4rem' })).toBe(
      '(min-width: 80rem) 4rem, (min-width: 46.5rem) 4rem, 4rem',
    );
  });
});
