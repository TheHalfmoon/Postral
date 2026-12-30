import { LayoutComponent } from '@postral/frontend/components/new-layout/layout.component';

export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <LayoutComponent cloudPreview={process.env.POSTRAL_CLOUD_PREVIEW === '1'}>{children}</LayoutComponent>;
}
