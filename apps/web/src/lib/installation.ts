import type { PublicInstallationDto } from '@medibooker/api-client';
import { DEFAULT_LOCALE, LOCALES, type OfferedLocales } from '@medibooker/i18n';
import { offeredLocalesOf } from './offered-locales';
import { pictureSource, type PictureSource } from './picture-files';

/** The installation's practice as the frame of every page shows it (ADR 0016, M01). */
export interface Installation extends OfferedLocales {
  readonly id: string;
  /** In the language of the page; null for a practice without a name. */
  readonly name: string | null;
  /** The letters of its mark: its own, or those of its name; empty for a practice without either. */
  readonly initials: string;
  /** Its logo, which stands there instead of the letters. */
  readonly logo: PictureSource | null;
  /** Whether its practice page is public: only then do patients book online. */
  readonly published: boolean;
}

/** What the frames need of the API's answer. */
export function installationOf(practice: PublicInstallationDto): Installation {
  const { id, name, published, theme } = practice;
  const offered = offeredLocalesOf(practice) ?? { locales: LOCALES, defaultLocale: DEFAULT_LOCALE };
  const logo = theme.logo === null ? null : pictureSource({ of: 'installation' }, theme.logo);
  return { id, name, initials: theme.initials ?? '', logo, published, ...offered };
}
