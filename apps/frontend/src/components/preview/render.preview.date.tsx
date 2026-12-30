'use client';

import { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { fromUtc, getTimezone, isTimezone } from '@postral/frontend/components/layout/set.timezone';
import { useUser } from '@postral/frontend/components/layout/user.context';

export const RenderPreviewDate: FC<{ date: string }> = ({ date }) => {
  const { i18n } = useTranslation();
  const profileZone = useUser()?.timezoneName;
  const instant = fromUtc(date);
  if (!instant.isValid()) return <span>—</span>;
  const formatted = new Intl.DateTimeFormat(i18n.resolvedLanguage || 'en', {
    calendar: 'gregory', dateStyle: 'long', timeStyle: 'short',
    timeZone: profileZone && isTimezone(profileZone) ? profileZone : getTimezone(),
  }).format(instant.valueOf());
  return <bdi>{formatted}</bdi>;
};
