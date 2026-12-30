import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Reveal } from './reveal';

interface PageSectionProps {
  readonly id: string;
  readonly title: string;
  readonly subtitle?: string;
  /** The sections alternate between the page's ground and a card's surface. */
  readonly tone?: 'canvas' | 'surface';
  /** Goes on in the band of the section above, which has the same tone. */
  readonly continues?: boolean;
  /** At the end of the heading's line, level with its words. */
  readonly action?: ReactNode;
  /** What stands beside the heading and its words on a desktop, and below them elsewhere. */
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}

/**
 * One band of the page: its width, its spacing and its heading (PW13). A link of the menu gives it
 * the focus, so that a keyboard goes on from here; it is no control, so it shows no ring.
 */
export function PageSection({
  id,
  title,
  subtitle,
  tone = 'canvas',
  continues = false,
  action,
  aside,
  children,
}: PageSectionProps): ReactNode {
  const headingId = `${id}-heading`;
  const hasAside = aside !== undefined;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      tabIndex={-1}
      className={cn(
        'scroll-mt-16 pb-12 outline-none desktop:pb-16',
        !continues && 'pt-12 desktop:pt-16',
        tone === 'surface' && 'bg-bg-surface',
      )}
    >
      <Reveal>
        <div
          className={cn(
            'mx-auto max-w-page px-4',
            hasAside && 'grid items-center gap-8 desktop:grid-cols-2 desktop:gap-16',
          )}
        >
          <div>
            <div className="flex items-end justify-between gap-6">
              <div className="min-w-0">
                <h2 id={headingId} className="text-heading-h1 text-balance text-text-primary">
                  {title}
                </h2>
                {subtitle === undefined ? null : (
                  <p className="mt-2 text-body-default text-text-secondary">{subtitle}</p>
                )}
              </div>
              {action}
            </div>
            <div className={hasAside ? 'mt-4' : 'mt-6'}>{children}</div>
          </div>
          {aside}
        </div>
      </Reveal>
    </section>
  );
}

/** The surface of a card: every card of the page looks the same. */
export const CARD_CLASS = 'rounded-lg border border-border-default bg-bg-surface';

const BOX_TONES = {
  brand: 'bg-bg-brand-subtle text-icon-brand',
  brandStrong: 'bg-bg-brand-muted text-icon-brand',
  neutral: 'bg-bg-subtle text-icon-secondary',
} as const;

/** The square an icon stands in, beside what it stands for. */
export function IconBox({
  tone = 'brand',
  size = 'medium',
  children,
}: {
  readonly tone?: keyof typeof BOX_TONES;
  readonly size?: 'medium' | 'large';
  readonly children: ReactNode;
}): ReactNode {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md',
        size === 'large' ? 'size-12 [&_svg]:size-6' : 'size-10 [&_svg]:size-5',
        BOX_TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

/** What a practice or a doctor wrote, in paragraphs, each in the direction of its own language. */
export function OwnWords({ paragraphs }: { readonly paragraphs: readonly string[] }): ReactNode {
  return (
    <div className="flex flex-col gap-4 text-body-large text-text-secondary">
      {paragraphs.map((paragraph, index) => (
        // The words of one answer: they never change their order on the page.
        <p key={index} dir="auto" className="wrap-anywhere whitespace-pre-line">
          {paragraph}
        </p>
      ))}
    </div>
  );
}
