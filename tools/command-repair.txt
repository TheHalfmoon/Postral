import { Command } from 'nestjs-command';
import { Injectable } from '@nestjs/common';
import { AgentGraphService } from '@postral/nestjs-libraries/agent/agent.graph.service';

@Injectable()
export class AgentRun {
  constructor(private _agentGraphService: AgentGraphService) {}
  @Command({
    command: 'run:agent',
    describe: 'Run an explicitly authorized research workflow on the configured host',
  })
  async agentRun() {
    const research = process.env.POSTRAL_RESEARCH?.trim();
    const orgId = process.env.POSTRAL_RESEARCH_ORG?.trim();
    if (process.env.POSTRAL_ALLOW_REMOTE_RESEARCH !== '1' || !orgId ||
        !research || research.length < 10 || !process.env.OPENAI_API_KEY) {
      throw new Error('Remote research requires explicit consent, organization, prompt and provider configuration.');
    }
    const events = await this._agentGraphService.start(orgId, {
      research, isPicture: false, format: 'one_short', tone: 'company',
    });
    // Tool events can contain draft text and organization data. Do not log the stream.
    for await (const event of events) {
      if (event.event === 'on_chain_end' && event.name === 'generate-content') {
        process.stdout.write(JSON.stringify(event.data.output?.content ?? []) + '\n');
      }
    }
  }
}
