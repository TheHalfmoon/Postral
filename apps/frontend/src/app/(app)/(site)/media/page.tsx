import { MediaLayoutComponent } from '@postral/frontend/components/new-layout/layout.media.component';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';

export const metadata: Metadata = {
  title: `${'Postral'} Media`,
  description: '',
};

export default async function Page() {
  return <MediaLayoutComponent />
}
