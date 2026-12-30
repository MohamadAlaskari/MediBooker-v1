import type { ReactNode } from 'react';
import type { PictureSource } from '@/lib/picture-files';

/**
 * A picture the practice uploaded, in the file that fits its place. No `next/image`: it would keep
 * copies on this server, which the end of a consent does not reach (BR-24).
 */
export function PictureImage({
  source,
  alt,
  sizes,
  loading = 'lazy',
  fetchPriority = 'auto',
  className,
}: {
  readonly source: PictureSource;
  /** What it shows; empty where the same words stand beside it. */
  readonly alt: string;
  /** How wide it is on the page, for the choice of the file. */
  readonly sizes: string;
  /** Eager for what the first screen shows. */
  readonly loading?: 'eager' | 'lazy';
  /** High for the one picture everybody waits for. */
  readonly fetchPriority?: 'high' | 'auto';
  readonly className?: string;
}): ReactNode {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- see above: no copies on this server.
    <img
      alt={alt}
      loading={loading}
      fetchPriority={fetchPriority}
      decoding="async"
      sizes={sizes}
      srcSet={source.srcSet}
      src={source.src}
      width={source.width}
      height={source.height}
      className={className}
    />
  );
}
