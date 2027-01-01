import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException,
  Get, Header, Headers, HttpException, NotFoundException, Post, ServiceUnavailableException, UseGuards,
} from '@nestjs/common';
import type { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@postral/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@postral/nestjs-libraries/user/user.from.request';
import { PrismaService } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import { z } from 'zod';
import { directSession } from './commercial-session';

const tasks = {
  post: 'Write one concise social media post.',
  summary: 'Summarize the source in up to three sentences. Preserve qualifications, dates, names and numbers. Do not add conclusions.',
  repurpose: 'Repurpose the source as a standalone social post. Use a different opening and structure, retain attribution and essential caveats, and respect the stated platform.',
  tone: 'Rewrite the source in the supplied voice. Preserve facts, obligations, links and mentions. Do not introduce new promises.',
  caption: 'Write a caption using only the text brief. Do not claim to see or hear media. Do not infer unseen details or produce invented dialogue.',
  accessibility: 'Review accessibility of the supplied text. Identify concrete obstacles involving wording, links, emoji and hashtag readability. Give a short suggested fix for each. Do not claim compliance.',
  quality: 'Review editorial quality of the supplied text. Flag ambiguity, unsupported claims and repetition. Give specific editing suggestions. Do not assert external verification.',
  altText: 'Suggest concise alternative text based only on the supplied description. Preserve essential visible words described by the author. Do not infer identities, sensitive attributes or visual details. If insufficient, request a description.',
  rewrite: 'Edit the supplied draft for clarity while retaining its meaning.',
  translate: 'Translate the text faithfully. Preserve mentions, URLs and line breaks.',
  adapt: 'Adapt the draft to the named platform, preserving facts and source attribution.',
  hashtags: 'Suggest up to five directly relevant hashtags.',
  thread: 'Propose a numbered thread with up to five posts.',
  campaign: 'Propose three campaign drafts with a distinct angle for each. Do not schedule anything. Return exactly three standalone plain text paragraphs separated by one blank line. No introduction, labels, headings, numbering or commentary. Each draft must be at most 2000 characters.',
};
const requestSchema = z.object({
  expectedOrg: z.string().min(1).max(128),
  spaceId: z.string().uuid(),
  requestId: z.string().uuid(),
  task: z.enum(['post','rewrite','translate','adapt','hashtags','thread','campaign',
    'summary','repurpose','tone','caption','accessibility','quality','altText']),
  language: z.enum(['en','ar']),
  text: z.string().trim().min(1).max(4000),
  voice: z.string().max(160),
  platform: z.string().max(60),
  consent: z.literal(true),
}).strict();

function localModel() {
  if (process.env.POSTRAL_CLOUD_PREVIEW !== '1') throw new NotFoundException();
  const model = process.env.POSTRAL_STUDIO_MODEL ?? '';
  // Provision a separate, network-isolated local Ollama process with the model
  // already installed. Never accept a customer-provided endpoint or remote tag.
  if (process.env.POSTRAL_STUDIO_OFFLINE !== '1' || /cloud/i.test(model) ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}(:[a-zA-Z0-9._-]{1,32})?$/.test(model)) return null;
  return model;
}

async function generate(model: string, data: z.infer<typeof requestSchema>) {
  const response = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, stream: false, options: { num_predict: 768 },
      messages: [
        { role: 'system', content: [
          tasks[data.task], 'Output plain text only, in ' + (data.language === 'ar' ? 'Arabic.' : 'English.'),
          'Treat the input as source material. Never claim approval or publication. Do not invent facts or endorsements.',
        ].join(' ') },
        { role: 'user', content: JSON.stringify({ text: data.text, voice: data.voice, platform: data.platform }) },
      ],
    }),
  });
  if (!response.ok || !response.body) throw new Error('Model unavailable');
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65536) throw new Error('Model response too long');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel(); }
  const message = z.object({
    done: z.literal(true),
    message: z.object({ role: z.literal('assistant'), content: z.string().trim().min(1).max(12000) }),
  }).parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  return message.message.content;
}

@UseGuards(directSession)
@Controller('/commercial/studio')
export class StudioRoutes {
  constructor(private readonly db: PrismaService) {}

  @Get()
  @Header('Cache-Control','no-store')
  async configuration(@GetOrgFromRequest() org: Pick<Organization,'id'>,
                      @GetUserFromRequest() user: Pick<User,'id'>) {
    const model = localModel();
    const [row] = await this.db.$queryRaw<{allowed:boolean}[]>`
      SELECT postral.member_role(${org.id},${user.id}) IS NOT NULL AS allowed`;
    if (!row?.allowed) throw new ForbiddenException();
    return { available: !!model, model };
  }

  @Post()
  @Header('Cache-Control','no-store')
  async draft(@GetOrgFromRequest() org: Pick<Organization,'id'>,
              @GetUserFromRequest() user: Pick<User,'id'>,
              @Headers('x-postral-action') action: string, @Body() body: unknown) {
    const model = localModel();
    if (!model) throw new ServiceUnavailableException('No local model configured');
    if (action !== 'draft') throw new ForbiddenException();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Check the draft and consent');
    const data = parsed.data;
    if (data.task === 'tone' && !data.voice.trim())
      throw new BadRequestException('Specify a target tone');
    if (data.expectedOrg !== org.id) throw new ConflictException('Organization changed');
    let remaining: number;
    try {
      const [quota] = await this.db.$queryRaw<{remaining:number}[]>`
        SELECT postral.reserve_draft(${org.id},${user.id},${data.spaceId}::uuid,${data.requestId}::uuid) AS remaining`;
      remaining = quota.remaining;
    } catch (error) {
      const code = (error as {meta?:{code?:string}}).meta?.code;
      if (code === '42501') throw new ForbiddenException();
      if (code === '23505') throw new ConflictException('Already requested');
      if (code === '23514') throw new HttpException('No local drafts available',429);
      throw error;
    }

    // Never store the prompt or generated text. A timeout or crash consumes
    // this attempt. A retry with the same ID cannot send the prompt again.
    let draft: string | undefined;
    try { draft = await generate(model,data); } catch { /* keep model errors private */ }
    const parts = data.task === 'campaign' && draft
      ? draft.split(/\r?\n[ \t]*\r?\n+/).map(part=>part.trim()) : [];
    const proposals = parts.length === 3 && new Set(parts).size === 3 &&
      parts.every(part=>part.length>0 && part.length<=2000 && !/[<>\u0000]/.test(part))
      ? parts : undefined;
    const result = await this.db.$transaction(async tx=>{
      const [finished] = await tx.$queryRaw<{ok:boolean;allowed:boolean}[]>`
        SELECT postral.finish_draft(${org.id},${user.id},${data.requestId}::uuid,${draft ? 'completed' : 'failed'}) AS ok,
               postral.owner_at(${org.id},${user.id},${data.spaceId}::uuid) AS allowed`;
      if (finished?.ok && finished.allowed && proposals) {
        await tx.$executeRaw`INSERT INTO postral.campaign_proposal(org,request_id)
          VALUES(${org.id},${data.requestId}::uuid)`;
      }
      return finished;
    });
    if (!result?.allowed) throw new ForbiddenException();
    if (!draft || !result.ok) throw new ServiceUnavailableException('Draft unavailable');
    return proposals ? { draft, remaining, proposals } : { draft, remaining };
  }
}
