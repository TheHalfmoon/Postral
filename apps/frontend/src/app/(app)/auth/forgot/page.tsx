export const dynamic = 'force-dynamic';
import { Forgot } from '@postral/frontend/components/auth/forgot';
import { Metadata } from 'next';
import { headers } from 'next/headers';
import { headerName } from '@postral/react/translation/i18n.config';
import { CloudRecovery } from '@postral/frontend/components/commercial/access';
export const metadata: Metadata = {
  title: `${'Postral'} Forgot Password`,
  description: '',
  referrer: 'no-referrer',
};
export default async function Auth() {
  if (process.env.POSTRAL_CLOUD_PREVIEW === '1') {
    return <CloudRecovery ar={(await headers()).get(headerName) === 'ar'} />;
  }
  return <Forgot />;
}
