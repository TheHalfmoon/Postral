export const dynamic = 'force-dynamic';
import { Forgot } from '@postral/frontend/components/auth/forgot';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${'Postral'} Forgot Password`,
  description: '',
};
export default async function Auth() {
  return <Forgot />;
}
