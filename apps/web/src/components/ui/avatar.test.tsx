import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { pictureSource } from '@/lib/picture-files';
import { Avatar } from './avatar';

const PHOTO = pictureSource(
  { of: 'team', practiceId: 'practice' },
  { id: 'photo', width: 512, height: 512, widths: [96, 256, 512] },
);

describe('Avatar', () => {
  it('has the initials while there is no photo', () => {
    const html = renderToStaticMarkup(<Avatar initials="LE" />);
    expect(html).toContain('>LE<');
    expect(html).not.toContain('<img');
  });

  it('has the photo instead of them, and leaves the name to the text beside it', () => {
    const html = renderToStaticMarkup(<Avatar initials="LE" photo={PHOTO} size="extraLarge" />);
    expect(html).not.toContain('LE');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('alt=""');
    // A browser takes the file for the size of the circle, on a sharp screen a larger one.
    expect(html).toContain('sizes="6rem"');
    expect(html).toContain('/api/v1/practices/practice/pictures/photo/256 256w');
  });
});
