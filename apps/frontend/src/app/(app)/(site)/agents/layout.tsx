import { Metadata } from 'next';
import { Agent } from '@postral/frontend/components/agents/agent';
export const metadata: Metadata = {
  title: 'Postral - Agent',
  description: 'agents',
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <Agent>{children}</Agent>;
}
