'use client';

import { Menu, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useContext, type ReactNode } from 'react';
import {
  Dialog as DialogPrimitive,
  Modal,
  ModalOverlay,
  OverlayTriggerStateContext,
} from 'react-aria-components';
import type { Installation } from '@/lib/installation';
import { cn } from '@/lib/utils';
import { FrameBrand } from './practice-mark';
import { Button } from './ui/button';
import { DialogTrigger } from './ui/dialog';
import { DRAWER_MOTION, OVERLAY_MOTION } from './ui/sheet';

/** Whose page it is, by mark and name. */
type Brand = Pick<Installation, 'name' | 'initials' | 'logo'> | undefined;

const ROW = 'flex items-center gap-1 px-4 py-2';

/**
 * The menu button of Figma's compact headers. The menu is a drawer over the page, and closes where
 * it was opened; its links load a new page, which takes it away, or are a `MenuSectionLink`.
 */
export function FrameMenu({
  practice,
  className,
  children,
}: {
  readonly practice: Brand;
  readonly className?: string;
  /** What the menu holds. */
  readonly children: ReactNode;
}): ReactNode {
  const t = useTranslations('common');
  return (
    <DialogTrigger>
      <Button variant="ghost" size="icon" aria-label={t('menu')} className={cn('-me-2', className)}>
        <Menu aria-hidden />
      </Button>
      <ModalOverlay
        isDismissable
        className={cn('fixed inset-0 z-50 bg-bg-overlay', OVERLAY_MOTION)}
      >
        <Modal
          className={cn(
            'fixed inset-y-0 end-0 w-full max-w-[20rem] overflow-y-auto bg-bg-surface shadow-elevation-3',
            DRAWER_MOTION,
          )}
        >
          <DialogPrimitive
            aria-label={t('menu')}
            data-slot="frame-menu"
            className="flex min-h-full flex-col outline-none"
          >
            <div className={ROW}>
              <FrameBrand practice={practice} className="me-auto" />
              <Button
                slot="close"
                variant="ghost"
                size="icon"
                aria-label={t('closeMenu')}
                className="-me-2"
              >
                <X aria-hidden />
              </Button>
            </div>
            <div className="flex flex-1 flex-col gap-1 p-4">{children}</div>
          </DialogPrimitive>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  );
}

/** A section of the page below the menu: the menu closes, and the browser goes there. */
export function MenuSectionLink({
  href,
  className,
  children,
}: {
  readonly href: string;
  readonly className?: string;
  readonly children: ReactNode;
}): ReactNode {
  const menu = useContext(OverlayTriggerStateContext);
  return (
    <a
      href={href}
      className={className}
      onClick={() => {
        menu?.close();
      }}
    >
      {children}
    </a>
  );
}

/** The bar of a frame that has no room for the way through it: the practice, and the menu button. */
export function FrameBar({
  practice,
  className,
  action,
  children,
}: {
  readonly practice: Brand;
  readonly className?: string;
  /** What stays in the bar beside the menu button. */
  readonly action?: ReactNode;
  /** What the menu holds. */
  readonly children: ReactNode;
}): ReactNode {
  return (
    <header className={cn(ROW, 'border-b border-border-subtle bg-bg-surface', className)}>
      <FrameBrand practice={practice} className="me-auto" />
      {action}
      <FrameMenu practice={practice}>{children}</FrameMenu>
    </header>
  );
}
