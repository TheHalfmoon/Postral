export const dynamic = 'force-dynamic';
import { Login } from '@postral/frontend/components/auth/login';
import { Metadata } from 'next';
import { CloudAccess } from '@postral/frontend/components/commercial/access';
import { headers } from 'next/headers';
import { headerName } from '@postral/react/translation/i18n.config';
export const metadata: Metadata = {
  title: `${'Postral'} Login`,
  description: '',
};
export default async function Auth({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const cloudLocal =
    process.env.POSTRAL_CLOUD_PREVIEW === '1' &&
    (!query.provider || query.provider === 'LOCAL' || query.provider === 'local') &&
    !query.code && !query.state && !query.returnUrl && query.screen !== 'standard';
  if (cloudLocal) {
    return <CloudAccess mode="login" ar={(await headers()).get(headerName) === 'ar'} />;
  }
  return <Login />;
}
