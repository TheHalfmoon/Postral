import {
  AuthTokenDetails,
  PostDetails,
  PostResponse,
  SocialProvider,
} from '@postral/nestjs-libraries/integrations/social/social.integrations.interface';
import { makeSecureId } from '@postral/nestjs-libraries/services/make.secure.id';
import {
  BadBody,
  SocialAbstract,
} from '@postral/nestjs-libraries/integrations/social.abstract';
import { Integration } from '@prisma/client';
import { DiscordDto } from '@postral/nestjs-libraries/dtos/posts/providers-settings/discord.dto';
import { Tool } from '@postral/nestjs-libraries/integrations/tool.decorator';
import FormDataUpload from 'form-data';

export class DiscordProvider extends SocialAbstract implements SocialProvider {
  override maxConcurrentJob = 5; // Discord has generous rate limits for webhook posting
  identifier = 'discord';
  name = 'Discord';
  isBetweenSteps = false;
  editor = 'markdown' as const;
  scopes = ['identify', 'guilds'];
  maxLength() {
    return 1980;
  }
  dto = DiscordDto;

  async refreshToken(refreshToken: string): Promise<AuthTokenDetails> {
    const { access_token, expires_in, refresh_token } = await (
      await this.fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        body: new URLSearchParams({
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(
            process.env.DISCORD_CLIENT_ID +
              ':' +
              process.env.DISCORD_CLIENT_SECRET
          ).toString('base64')}`,
        },
      })
    ).json();

    const { application } = await (
      await this.fetch('https://discord.com/api/oauth2/@me', {
        headers: {
          Authorization: `Bearer ${access_token}`,
        },
      })
    ).json();

    return {
      refreshToken: refresh_token,
      expiresIn: expires_in,
      accessToken: access_token,
      id: '',
      name: application.name,
      picture: '',
      username: '',
    };
  }
  async generateAuthUrl() {
    const state = makeSecureId(6);
    return {
      url: `https://discord.com/oauth2/authorize?client_id=${
        process.env.DISCORD_CLIENT_ID
      }&permissions=377957124096&response_type=code&redirect_uri=${encodeURIComponent(
        `${process.env.FRONTEND_URL}/integrations/social/discord`
      )}&integration_type=0&scope=bot+identify+guilds&state=${state}`,
      codeVerifier: makeSecureId(10),
      state,
    };
  }

  async authenticate(params: {
    code: string;
    codeVerifier: string;
    refresh?: string;
  }) {
    const { access_token, expires_in, refresh_token, scope, guild } = await (
      await this.fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        body: new URLSearchParams({
          code: params.code,
          grant_type: 'authorization_code',
          redirect_uri: `${process.env.FRONTEND_URL}/integrations/social/discord`,
        }),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(
            process.env.DISCORD_CLIENT_ID +
              ':' +
              process.env.DISCORD_CLIENT_SECRET
          ).toString('base64')}`,
        },
      })
    ).json();

    this.checkScopes(this.scopes, scope.split(' '));

    const { application } = await (
      await this.fetch('https://discord.com/api/oauth2/@me', {
        headers: {
          Authorization: `Bearer ${access_token}`,
        },
      })
    ).json();

    return {
      id: guild.id,
      name: application.name,
      accessToken: access_token,
      refreshToken: refresh_token,
      expiresIn: expires_in,
      picture: `https://cdn.discordapp.com/avatars/${application.bot.id}/${application.bot.avatar}.png`,
      username: application.bot.username,
    };
  }

  private botAuthorization() {
    return `Bot ${process.env.DISCORD_BOT_TOKEN_ID}`;
  }

  // Discord snowflakes are unsigned 64-bit values represented as strings.
  private discordId(value: unknown): value is string {
    return (
      typeof value === 'string' &&
      /^[1-9][0-9]{0,19}$/.test(value) &&
      (value.length < 20 || value <= '18446744073709551615')
    );
  }

  @Tool({ description: 'Channels', dataSchema: [] })
  async channels(accessToken: string, params: any, id: string) {
    return this.discordChannels(id);
  }

  private async discordChannels(id: string) {
    if (!this.discordId(id)) {
      throw new BadBody(this.identifier, '{}', '{}', 'Invalid Discord server');
    }
    const list = await (
      await this.fetch(`https://discord.com/api/guilds/${id}/channels`, {
        headers: { Authorization: this.botAuthorization() },
      })
    ).json();

    if (!Array.isArray(list)) {
      throw new BadBody(
        this.identifier,
        '{}',
        '{}',
        'Discord channels unavailable'
      );
    }
    return list
      .filter(
        (p) =>
          this.discordId(p?.id) &&
          (p.guild_id === undefined || p.guild_id === id) &&
          (p.type === 0 || p.type === 5)
      )
      .map((p) => ({ id: p.id, name: p.name }));
  }

  private async sendMessageWithMedia(
    guildId: string,
    channel: string,
    message: string,
    media: PostDetails['media']
  ) {
    // Use the same basename in both parts. Signed URL parameters must never
    // become part of the visible filename or the multipart metadata.
    const files = (media || []).map((item, index) => ({
      ...item,
      filename:
        item.path
          .split(/[?#]/, 1)[0]
          .split(/[\\/]/)
          .pop()
          ?.replace(/[\r\n"]/g, '_') || `attachment-${index}`,
    }));
    return this.runStreamedUpload(async () => {
      const form = new FormDataUpload();
      form.append(
        'payload_json',
        JSON.stringify({
          content: message.replace(
            /\[\[\[(@.*?)]]]/g,
            (_, handle) => `<${handle}>`
          ),
          attachments:
            media &&
            files.map((file, index) => ({
              id: index,
              description: file.alt || `Picture ${index}`,
              filename: file.filename,
            })),
        })
      );

      for (const [index, item] of files.entries()) {
        const fileSize = await this.mediaSize(item.path, this.identifier);
        const stream = await this.mediaStream(item.path, this.identifier);
        form.append(`files[${index}]`, stream, {
          filename: item.filename,
          knownLength: fileSize,
        });
      }

      const { data } = await this.getSsrfSafeAxios()
        .post(`https://discord.com/api/channels/${channel}/messages`, form, {
          maxRedirects: 0,
          headers: {
            ...form.getHeaders(),
            Authorization: this.botAuthorization(),
          },
        })
        .catch((error) => {
          // Only an explicit rate rejection is replayable. A timeout or 5xx
          // can follow a successful create, even if no receipt reached us.
          const status = error?.response?.status;
          if (status === 429) {
            // Preserve the bounded backoff without retaining request headers
            // or server diagnostics in the terminal workflow error.
            throw { response: { status, data: { code: 20028 } } };
          }
          const code = error?.response?.data?.code;
          const issue = this.handleErrors(
            status === 401 ? '401: Unauthorized' : String(code)
          );
          throw new BadBody(
            this.identifier,
            '{}',
            '{}',
            issue?.value ||
              'Discord did not confirm the message. Check the channel before retrying.'
          );
        });

      const attachments = data?.attachments;
      if (
        !this.discordId(data?.id) ||
        data.channel_id !== channel ||
        (data.guild_id !== undefined && data.guild_id !== guildId) ||
        data.error ||
        data.code !== undefined ||
        (files.length &&
          (!Array.isArray(attachments) ||
            attachments.length !== files.length ||
            attachments.some((file) => !this.discordId(file?.id)) ||
            new Set(attachments.map((file) => file.id)).size !== files.length))
      ) {
        throw new BadBody(
          this.identifier,
          '{}',
          '{}',
          'Discord did not return a matching message receipt. Check the channel before retrying.'
        );
      }
      return data;
    }, this.identifier);
  }

  private async assertChannelInGuild(guildId: string, channel: string) {
    if (!this.discordId(channel)) {
      throw new BadBody(this.identifier, '{}', '{}', 'Invalid Discord channel');
    }
    const allowed = await this.discordChannels(guildId);
    if (!allowed.some((p) => p.id === channel)) {
      throw new BadBody(
        this.identifier,
        '{}',
        '{}',
        'The selected channel does not belong to the connected Discord server'
      );
    }
  }

  async post(
    id: string,
    accessToken: string,
    postDetails: PostDetails[]
  ): Promise<PostResponse[]> {
    const [firstPost] = postDetails;
    const channel = firstPost.settings.channel;
    await this.assertChannelInGuild(id, channel);

    const data = await this.sendMessageWithMedia(
      id,
      channel,
      firstPost.message,
      firstPost.media
    );

    return [
      {
        id: firstPost.id,
        releaseURL: `https://discord.com/channels/${id}/${channel}/${data.id}`,
        postId: data.id,
        status: 'success',
      },
    ];
  }

  async comment(
    id: string,
    postId: string,
    lastCommentId: string | undefined,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]> {
    const [commentPost] = postDetails;
    const channel = commentPost.settings.channel;
    await this.assertChannelInGuild(id, channel);

    // Discord threads started from a message have the original message ID.
    // Recheck the thread on later replies, never fall back to the parent
    // channel or trust a previous comment ID as a destination.
    if (!this.discordId(postId)) {
      throw new BadBody(
        this.identifier,
        '{}',
        '{}',
        'Invalid Discord parent message'
      );
    }
    const base = 'https://discord.com/api/channels/';
    const headers = {
      Authorization: this.botAuthorization(),
      'Content-Type': 'application/json',
    };
    const thread = await this.fetch(
      lastCommentId
        ? base + postId
        : `${base}${channel}/messages/${postId}/threads`,
      lastCommentId
        ? { headers, redirect: 'error' }
        : {
            method: 'POST',
            redirect: 'error',
            headers,
            body: JSON.stringify({
              name: 'Thread',
              auto_archive_duration: 1440,
            }),
          }
    )
      .then((response) => response.json())
      .catch((error) => {
        if (error instanceof BadBody) throw error;
        return null;
      });
    if (
      thread?.id !== postId ||
      thread.parent_id !== channel ||
      thread.guild_id !== id ||
      ![10, 11].includes(thread.type) ||
      thread.error ||
      thread.code !== undefined
    ) {
      throw new BadBody(
        this.identifier,
        '{}',
        '{}',
        'Discord did not confirm the thread. Check the original message before retrying.'
      );
    }
    const threadChannel = thread.id;

    const data = await this.sendMessageWithMedia(
      id,
      threadChannel,
      commentPost.message,
      commentPost.media
    );

    return [
      {
        id: commentPost.id,
        releaseURL: `https://discord.com/channels/${id}/${threadChannel}/${data.id}`,
        postId: data.id,
        status: 'success',
      },
    ];
  }

  async changeNickname(id: string, accessToken: string, name: string) {
    await (
      await this.fetch(`https://discord.com/api/guilds/${id}/members/@me`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN_ID}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nick: name,
        }),
      })
    ).json();

    return {
      name,
    };
  }

  override async mention(
    token: string,
    data: { query: string },
    id: string,
    integration: Integration
  ) {
    const allRoles = await (
      await this.fetch(`https://discord.com/api/guilds/${id}/roles`, {
        headers: {
          Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN_ID}`,
          'Content-Type': 'application/json',
        },
      })
    ).json();

    const matching = allRoles
      .filter((role: any) =>
        role.name.toLowerCase().includes(data.query.toLowerCase())
      )
      .filter((f: any) => f.name !== '@everyone' && f.name !== '@here');

    const list = await (
      await this.fetch(
        `https://discord.com/api/guilds/${id}/members/search?query=${data.query}`,
        {
          headers: {
            Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN_ID}`,
            'Content-Type': 'application/json',
          },
        }
      )
    ).json();

    return [
      ...[
        {
          id: String('here'),
          label: 'here',
          image: '',
          doNotCache: true,
        },
        {
          id: String('everyone'),
          label: 'everyone',
          image: '',
          doNotCache: true,
        },
      ].filter((role: any) => {
        return role.label.toLowerCase().includes(data.query.toLowerCase());
      }),
      ...matching.map((p: any) => ({
        id: String('&' + p.id),
        label: p.name.split('@')[1],
        image: '',
        doNotCache: true,
      })),
      ...list.map((p: any) => ({
        id: String(p.user.id),
        label: p.user.global_name || p.user.username,
        image: `https://cdn.discordapp.com/avatars/${p.user.id}/${p.user.avatar}.png`,
      })),
    ];
  }

  mentionFormat(idOrHandle: string, name: string) {
    if (name === '@here' || name === '@everyone') {
      return name;
    }
    return `[[[@${idOrHandle.replace('@', '')}]]]`;
  }

  override handleErrors(
    body: string
  ):
    | { type: 'refresh-token' | 'bad-body' | 'retry'; value: string }
    | undefined {
    if (body.includes('50001')) {
      return {
        type: 'bad-body',
        value: "Bot doesn't have access to this channel",
      };
    }

    if (body.includes('50013')) {
      return {
        type: 'bad-body',
        value: 'Bot lacks permission to send messages in this channel',
      };
    }

    if (body.includes('10003')) {
      return {
        type: 'bad-body',
        value: 'Channel no longer exists',
      };
    }

    if (body.includes('40005')) {
      return {
        type: 'bad-body',
        value: "Attachment exceeds Discord's size limit",
      };
    }

    if (body.includes('20028')) {
      return {
        type: 'retry',
        value: 'Rate limited by Discord',
      };
    }

    if (body.includes('401: Unauthorized')) {
      return {
        type: 'bad-body',
        value:
          'Discord rejected the Postral bot token, reconnecting will not help',
      };
    }

    return undefined;
  }
}
