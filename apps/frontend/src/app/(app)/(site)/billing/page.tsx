export const dynamic = 'force-dynamic';
import { AccountConsole } from '@postral/frontend/components/commercial/console';
import { BillingComponent } from '@postral/frontend/components/billing/billing.component';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';
export const metadata: Metadata = {
  title: `${'Postral'} Billing`,
  description: '',
};
export default async function Page() {
  if (process.env.POSTRAL_CLOUD_PREVIEW === '1') return <AccountConsole />;
  return (
    <div className="bg-newBgColorInner flex-1 flex-col flex p-[20px] gap-[12px]">
      <BillingComponent />
    </div>
  );
}
