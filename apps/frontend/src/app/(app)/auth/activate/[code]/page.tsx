export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { AfterActivate } from '@postral/frontend/components/auth/after.activate';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${
    'Postral'
  } - Activate your account`,
  description: '',
};
export default async function Auth() {
  return <AfterActivate />;
}
