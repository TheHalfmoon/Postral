'use client';

import React from 'react';
import { useT } from '@postral/react/translation/get.transation.service.client';
import dynamic from 'next/dynamic';
import AuthenticationComponent from '@postral/frontend/components/settings/authentication.component';
import EmailNotificationsComponent from '@postral/frontend/components/settings/email-notifications.component';
import ShortlinkPreferenceComponent from '@postral/frontend/components/settings/shortlink-preference.component';
import AutoLinkPreviewComponent from '@postral/frontend/components/settings/auto-link-preview.component';
import DeleteAccountComponent from '@postral/frontend/components/settings/delete-account.component';

const MetricComponent = dynamic(
  () => import('@postral/frontend/components/settings/metric.component'),
  {
    ssr: false,
  }
);

export const GlobalSettings = () => {
  const t = useT();
  return (
    <div className="flex flex-col">
      <h3 className="text-[20px]">{t('global_settings', 'Global Settings')}</h3>
      <AuthenticationComponent />
      <MetricComponent />
      <EmailNotificationsComponent />
      <ShortlinkPreferenceComponent />
      <AutoLinkPreviewComponent />
      <DeleteAccountComponent />
    </div>
  );
};
