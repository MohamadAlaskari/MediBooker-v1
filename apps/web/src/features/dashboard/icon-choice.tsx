'use client';

import { PageIcon as PAGE_ICONS, type PageIcon as PageIconName } from '@medibooker/api-client';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { PageIcon } from '@/components/page-icon';
import { RadioGroup, RadioTile } from '@/components/ui/radio-group';

const ICONS = Object.values(PAGE_ICONS);

/** The icons a practice chooses from for a service (W13) and for its page (W20). */
export function IconChoice({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: PageIconName;
  readonly onChange: (icon: PageIconName) => void;
}): ReactNode {
  const t = useTranslations('dashboard.pageIcons');
  return (
    <RadioGroup
      label={label}
      value={value}
      orientation="horizontal"
      onChange={(chosen) => {
        const icon = ICONS.find((each) => each === chosen);
        if (icon !== undefined) onChange(icon);
      }}
    >
      <div className="mt-1 flex flex-wrap gap-2">
        {ICONS.map((icon) => (
          <RadioTile key={icon} value={icon} label={t(icon)}>
            <PageIcon name={icon} />
          </RadioTile>
        ))}
      </div>
    </RadioGroup>
  );
}
