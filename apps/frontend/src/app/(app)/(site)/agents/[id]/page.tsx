import { Metadata } from 'next';
import { Agent } from '@postral/frontend/components/agents/agent';
import { AgentChat } from '@postral/frontend/components/agents/agent.chat';
export const metadata: Metadata = {
  title: 'Postral - Agent',
  description: '',
};
export default async function Page() {
  return (
    <AgentChat />
  );
}
