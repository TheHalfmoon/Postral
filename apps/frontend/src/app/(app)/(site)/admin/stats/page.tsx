export const dynamic = 'force-dynamic';
import { AdminStatsComponent } from '@postral/frontend/components/admin/admin-stats.component';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';

export const metadata: Metadata = {
  title: `${'Postral'} Admin Stats`,
  description: '',
};

export default async function Page() {
  return (
    <div className="bg-newBgColorInner flex-1 min-w-0 flex-col flex p-[20px] gap-[12px]">
      <AdminStatsComponent />
    </div>
  );
}
