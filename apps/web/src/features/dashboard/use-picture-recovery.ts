'use client';

import { useEffect } from 'react';
import { sessionFetch } from '@/lib/api.client';

/** The files only the team may see: an image asks for them with the cookie of the session. */
const TEAM_FILES = '/api/v1/practices/';

/**
 * An access token lasts 15 minutes, and an image cannot refresh the session as every other request
 * does: it only stays empty. Here the API client asks for the same file, which refreshes the session
 * where that was the reason, and then the image tries again. Once for each image and address: a file
 * that is really gone stays gone.
 */
export function usePictureRecovery(): void {
  useEffect(() => {
    const tried = new WeakMap<HTMLImageElement, string>();
    const recover = async (image: HTMLImageElement): Promise<void> => {
      const { pathname } = new URL(image.currentSrc, window.location.href);
      if (!pathname.startsWith(TEAM_FILES) || tried.get(image) === pathname) return;
      tried.set(image, pathname);
      try {
        const { ok } = await sessionFetch(pathname, { credentials: 'same-origin' });
        if (!ok) return;
        // The same value again: that alone makes a browser load it anew.
        const { srcset } = image;
        image.srcset = srcset;
      } catch {
        // No connection: the image stays empty, as everything else on the page would.
      }
    };
    const onError = ({ target }: Event): void => {
      if (target instanceof HTMLImageElement) void recover(target);
    };
    // The error of an image does not bubble; on its way down it passes here, also from a dialog.
    document.addEventListener('error', onError, { capture: true });
    return () => {
      document.removeEventListener('error', onError, { capture: true });
    };
  }, []);
}
