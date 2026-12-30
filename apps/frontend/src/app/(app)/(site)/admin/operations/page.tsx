import { notFound } from 'next/navigation';
import { AccountConsole } from '@postral/frontend/components/commercial/console';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Postral Operations' };

export default function OperationsPage() {
  if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') notFound();
  return <AccountConsole operator />;
}
