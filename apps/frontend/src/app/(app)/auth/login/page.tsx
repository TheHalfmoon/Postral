export const dynamic = 'force-dynamic';
import { Login } from '@postral/frontend/components/auth/login';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${'Postral'} Login`,
  description: '',
};
export default async function Auth() {
  return <Login />;
}
