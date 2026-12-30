export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { PlatformAnalytics } from '@postral/frontend/components/platform-analytics/platform.analytics';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${'Postral'} Analytics`,
  description: '',
};
export default async function Index() {
  return <PlatformAnalytics />;
}
