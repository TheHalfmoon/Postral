import { internalFetch } from '@postral/helpers/utils/internal.fetch';
export const dynamic = 'force-dynamic';
import { Register } from '@postral/frontend/components/auth/register';
import { Metadata } from 'next';
import { CloudAccess } from '@postral/frontend/components/commercial/access';
import { headers } from 'next/headers';
import { headerName } from '@postral/react/translation/i18n.config';
import Link from 'next/link';
import { getT } from '@postral/react/translation/get.translation.service.backend';
import { LoginWithOidc } from '@postral/frontend/components/auth/login.with.oidc';
export const metadata: Metadata = {
  title: `${'Postral'} Register`,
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
  const t = await getT();
  if (process.env.DISABLE_REGISTRATION === 'true') {
    const canRegister = (
      await (await internalFetch('/auth/can-register')).json()
    ).register;
    if (!canRegister && (!query.provider || cloudLocal)) {
      return (
        <>
          <LoginWithOidc />
          <div className="text-center">
            {t('registration_is_disabled', 'Registration is disabled')}
            <br />
            <Link className="underline hover:font-bold" href="/auth/login">
              {t('login_instead', 'Login instead')}
            </Link>
          </div>
        </>
      );
    }
  }
  if (cloudLocal) {
    return <CloudAccess
      mode="register"
      ar={(await headers()).get(headerName) === 'ar'}
      termsUrl={process.env.NEXT_PUBLIC_POSTRAL_TERMS_URL}
      privacyUrl={process.env.NEXT_PUBLIC_POSTRAL_PRIVACY_URL}
    />;
  }
  return <Register />;
}
