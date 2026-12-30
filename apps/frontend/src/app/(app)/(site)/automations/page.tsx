export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { Automations } from '@postral/frontend/components/automations/automations';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';
import { automationsEnabled } from '@postral/helpers/utils/automations.enabled';
import { redirect } from 'next/navigation';
export const metadata: Metadata = {
  title: `${'Postral'} Automations`,
  description: '',
};
export default async function Index() {
  // hidden from the menu while automations are off or only the webhooks are
  // answered
  if (!automationsEnabled()) {
    return redirect('/launches');
  }
  return <Automations />;
}
