import { notFound } from 'next/navigation';
import { WritingStudio } from '@postral/frontend/components/commercial/studio';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Postral AI Studio' };

export default function StudioPage() {
  if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') notFound();
  return <WritingStudio />;
}
