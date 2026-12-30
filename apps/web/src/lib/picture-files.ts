import {
  getGetInstallationLogoFileUrl,
  getGetPracticePictureFileUrl,
  getGetPublicPictureFileUrl,
  type PictureDto,
} from '@medibooker/api-client';
import { breakpoints } from '@medibooker/design-tokens';

/** Which address gives the files of a picture, and with it who may see them. */
export type PictureFiles =
  /** Everybody, while it is on the practice's page and the person in it agrees (BR-22, BR-24). */
  | { readonly of: 'page'; readonly slug: string }
  /** The logo in the frame of the installation's own pages, also before its page is public. */
  | { readonly of: 'installation' }
  /** The practice's team, also before a picture is on the page. */
  | { readonly of: 'team'; readonly practiceId: string };

/** What an image needs of a picture: plain values, which a server component can hand to a client's. */
export interface PictureSource {
  readonly src: string;
  readonly srcSet: string;
  /** Pixels of the largest file, so that the page keeps its room before it is there. */
  readonly width: number;
  readonly height: number;
}

function hrefOf(files: PictureFiles, id: string, width: number): string {
  switch (files.of) {
    case 'page':
      return getGetPublicPictureFileUrl(files.slug, id, width);
    case 'installation':
      return getGetInstallationLogoFileUrl(id, width);
    case 'team':
      return getGetPracticePictureFileUrl(files.practiceId, id, width);
  }
}

export function pictureSource(
  files: PictureFiles,
  { height, id, width, widths }: PictureDto,
): PictureSource {
  return {
    src: hrefOf(files, id, width),
    srcSet: widths.map((each) => `${hrefOf(files, id, each)} ${String(each)}w`).join(', '),
    width,
    height,
  };
}

const ROOT_FONT_PX = 16;

/** How wide an image is in each layout, so that a browser takes no larger file than it shows. */
export function sizesOf({
  phone,
  tablet = phone,
  desktop = tablet,
}: {
  readonly phone: string;
  readonly tablet?: string;
  readonly desktop?: string;
}): string {
  const from = (px: number): string => `(min-width: ${String(px / ROOT_FONT_PX)}rem)`;
  return `${from(breakpoints.desktop)} ${desktop}, ${from(breakpoints.tablet)} ${tablet}, ${phone}`;
}
