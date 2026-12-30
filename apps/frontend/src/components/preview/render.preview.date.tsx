'use client';

import { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { fromUtc, getTimezone } from '@postral/frontend/components/layout/set.timezone';

export const RenderPreviewDate: FC<{ date: string }> = ({ date }) => {
  const { i18n } = useTranslation();
  const instant = fromUtc(date);
  if (!instant.isValid()) return <span>—</span>;
  const formatted = new Intl.DateTimeFormat(i18n.resolvedLanguage || 'en', {
    calendar: 'gregory', dateStyle: 'long', timeStyle: 'short', timeZone: getTimezone(),
  }).format(instant.valueOf());
  return <bdi>{formatted}</bdi>;
};
