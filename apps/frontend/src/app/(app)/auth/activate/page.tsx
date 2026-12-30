export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { Activate } from '@postral/frontend/components/auth/activate';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${
    'Postral'
  } - Activate your account`,
  description: '',
};
export default async function Auth() {
  return <Activate />;
}
