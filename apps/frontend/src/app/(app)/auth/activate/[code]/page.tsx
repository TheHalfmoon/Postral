export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { AfterActivate } from '@postral/frontend/components/auth/after.activate';
import { CloudAccess } from '@postral/frontend/components/commercial/access';
import { headers } from 'next/headers';
import { headerName } from '@postral/react/translation/i18n.config';
export const metadata: Metadata = {
  title: `${
    'Postral'
  } - Activate your account`,
  description: '',
};
export default async function Auth({ params }: { params: Promise<{ code: string }> }) {
  if (process.env.POSTRAL_CLOUD_PREVIEW === '1') {
    return <CloudAccess
      mode="activate"
      code={(await params).code}
      ar={(await headers()).get(headerName) === 'ar'}
    />;
  }
  return <AfterActivate />;
}
