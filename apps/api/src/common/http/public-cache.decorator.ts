import { SetMetadata } from '@nestjs/common';

/** The metadata key of the two decorators below, which the NoStoreInterceptor reads. */
export const PUBLIC_CACHE = 'medibooker:publicCache';

/** For how many seconds a cache may answer by itself, or `ask`: a browser asks every time. */
export type PublicCacheRule = number | 'ask';

/**
 * Opens one route's answer for browsers and shared caches, for that many seconds: only for an
 * answer without anything personal. Every other answer stays `no-store`, errors included.
 */
export function PublicCache(seconds: number): MethodDecorator {
  return SetMetadata(PUBLIC_CACHE, seconds satisfies PublicCacheRule);
}

/**
 * Lets the browser of one person keep a route's answer and ask each time whether it still may: a
 * picture is not sent twice, and one taken away is gone at the next look (BR-24). No shared cache
 * keeps it. The route answers with an `ETag`, and 304 to a browser that names it.
 */
export function PublicRevalidated(): MethodDecorator {
  return SetMetadata(PUBLIC_CACHE, 'ask' satisfies PublicCacheRule);
}
