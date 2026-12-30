/** What an uploaded picture may be. The header only announces it: its own first bytes decide. */
export const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type UploadType = (typeof UPLOAD_TYPES)[number];

/**
 * The routes whose body is a picture as its bytes, and never JSON (ADR 0018). The body is checked
 * before a route is found, so they are named here by method and address; a test compares them with
 * the routes that say in the contract that they take one.
 */
export const PICTURE_ROUTES: readonly { readonly method: string; readonly path: RegExp }[] = [
  { method: 'POST', path: /^\/api\/v1\/practices\/[^/]+\/settings\/pictures$/ },
  { method: 'PUT', path: /^\/api\/v1\/practices\/[^/]+\/settings\/logo$/ },
  { method: 'PUT', path: /^\/api\/v1\/practices\/[^/]+\/staff\/doctors\/[^/]+\/photo$/ },
  { method: 'PUT', path: /^\/api\/v1\/practices\/[^/]+\/me\/public-profile\/photo$/ },
];

/** Whether a request goes to a route that takes a picture; `url` may have a query string. */
export function isPictureUpload(method: string | undefined, url: string | undefined): boolean {
  const path = (url ?? '').split('?')[0] ?? '';
  return PICTURE_ROUTES.some((route) => route.method === method && route.path.test(path));
}
