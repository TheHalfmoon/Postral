export const dynamic = 'force-dynamic';
import { LaunchesComponent } from '@postral/frontend/components/launches/launches.component';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${isGeneralServerSide() ? 'Postral Calendar' : 'Postral Launches'}`,
  description: '',
};
export default async function Index() {
  return <LaunchesComponent />;
}
