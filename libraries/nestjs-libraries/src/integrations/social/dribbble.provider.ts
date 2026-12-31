import {
  AnalyticsData,
  AuthTokenDetails,
  PostDetails,
  PostResponse,
  SocialProvider,
} from '@postral/nestjs-libraries/integrations/social/social.integrations.interface';
import { makeSecureId } from '@postral/nestjs-libraries/services/make.secure.id';
import FormData from 'form-data';
import {
  BadBody,
  Disconnect,
  SocialAbstract,
  ValidityMedia,
} from '@postral/nestjs-libraries/integrations/social.abstract';
import { DribbbleDto } from '@postral/nestjs-libraries/dtos/posts/providers-settings/dribbble.dto';
import mime from 'mime-types';
import { DiscordDto } from '@postral/nestjs-libraries/dtos/posts/providers-settings/discord.dto';
import { Tool } from '@postral/nestjs-libraries/integrations/tool.decorator';

export class DribbbleProvider extends SocialAbstract implements SocialProvider {
  override maxConcurrentJob = 3; // Dribbble has moderate API limits
  identifier = 'dribbble';
  name = 'Dribbble';
  isBetweenSteps = false;
  scopes = ['public', 'upload'];
  editor = 'normal' as const;
  maxLength() {
    return 40000;
  }
  dto = DribbbleDto;

  override async checkValidity([firstItem]: Array<ValidityMedia[]>): Promise<
    string | true
  > {
    const isMp4 = firstItem?.find(
      (item) => (item?.path?.indexOf?.('mp4') ?? -1) > -1
    );
    if (firstItem?.length !== 1) {
      return 'Requires one item';
    }
    if (isMp4) {
      return 'Does not support mp4 files';
    }
    const details = await this.getImageDimensions(firstItem?.[0]?.path);
    if (
      (details?.width === 400 && details?.height === 300) ||
      (details?.width === 800 && details?.height === 600)
    ) {
      return true;
    }
    return 'Invalid image size. Requires 400x300 or 800x600 px images.';
  }

  async refreshToken(_refreshToken: string): Promise<AuthTokenDetails> {
    // The Dribbble authorization below issues no refresh grant.
    throw new Disconnect(this.identifier, '{}', '{}', 'Reconnect the Dribbble account.');
  }

  @Tool({ description: 'Teams list', dataSchema: [] })
  async teams(accessToken: string) {
    const { teams } = await (
      await this.fetch('https://api.dribbble.com/v2/user', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      })
    ).json();

    return (
      teams?.map((team: any) => ({
        id: team.id,
        name: team.name,
      })) || []
    );
  }

  async generateAuthUrl() {
    const state = makeSecureId(6);
    return {
      url: `https://dribbble.com/oauth/authorize?client_id=${
        process.env.DRIBBBLE_CLIENT_ID
      }&redirect_uri=${encodeURIComponent(
        `${process.env.FRONTEND_URL}/integrations/social/dribbble`
      )}&response_type=code&scope=${this.scopes.join('+')}&state=${state}`,
      codeVerifier: makeSecureId(10),
      state,
    };
  }

  async authenticate(params: {
    code: string;
    codeVerifier: string;
    refresh: string;
  }) {
    return this.exchangeAuthorization(
      params.code,
      process.env.DRIBBBLE_CLIENT_ID,
      process.env.DRIBBBLE_CLIENT_SECRET,
      `${process.env.FRONTEND_URL}/integrations/social/dribbble`
    );
  }

  private async exchangeAuthorization(
    code: string, clientId: string | undefined, clientSecret: string | undefined, redirectUri: string
  ): Promise<AuthTokenDetails> {
    const deny = () => new BadBody(this.identifier, '{}', '{}', 'Dribbble authorization failed.');
    if (!clientId || !clientSecret || !code) throw deny();
    let authorization;
    try {
      authorization = await (await this.fetch('https://dribbble.com/oauth/token', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri,
        }),
      })).json();
    } catch {
      // Never propagate the token form or the vendor error body to workflow logs.
      throw deny();
    }
    const token = authorization?.access_token;
    if (typeof token !== 'string' || !token.trim() ||
        !(typeof authorization.scope === 'string' || Array.isArray(authorization.scope))) throw deny();
    this.checkScopes(this.scopes, authorization.scope);
    let profile;
    try {
      profile = await (await this.fetch('https://api.dribbble.com/v2/user', {
        method: 'GET', redirect: 'error', headers: { Authorization: `Bearer ${token}` },
      })).json();
    } catch {
      throw deny();
    }
    if (!Number.isSafeInteger(profile?.id) || profile.id <= 0 ||
        typeof profile.login !== 'string' || !profile.login.trim()) throw deny();
    return {
      id: String(profile.id), name: profile.name || profile.login, accessToken: token,
      refreshToken: '', expiresIn: 999999999, picture: profile.avatar_url || '', username: profile.login,
    };
  }

  private shotId(location: unknown) {
    const match = typeof location === 'string' &&
      /^https:\/\/(?:api\.dribbble\.com\/v2|dribbble\.com)\/shots\/([1-9][0-9]{0,39})\/?$/.exec(location);
    if (!match) throw new BadBody(this.identifier, '{}', '{}', 'Check the Dribbble account before retrying the shot.');
    return match[1];
  }

  async post(
    id: string,
    accessToken: string,
    postDetails: PostDetails<DribbbleDto>[]
  ): Promise<PostResponse[]> {
    const source = postDetails?.[0]?.media?.[0]?.path;
    if (!source) throw new BadBody(this.identifier, '{}', '{}', 'Choose a shot image.');
    const response = await this.getSsrfSafeAxios().get(source, { responseType: 'stream' }).catch(() => {
      throw new BadBody(this.identifier, '{}', '{}', 'Unable to read the shot image.');
    });
    const data = response.data;
    // A source path may include an expiring grant. Never forward it as a filename.
    const suffix = /\.(jpe?g|png|gif|webp)$/i.exec(source.split(/[?#]/, 1)[0]);
    const format = /^image\/(jpeg|png|gif|webp)(?:;|$)/i.exec(String(response.headers?.['content-type'] || ''));
    const extension = (format?.[1] || suffix?.[1])?.toLowerCase();
    if (!extension) {
      data?.destroy?.();
      throw new BadBody(this.identifier, '{}', '{}', 'Choose a supported shot image.');
    }
    const filename = 'shot.' + extension;

    const formData = new FormData();
    formData.append('image', data, {
      filename,
      contentType: mime.lookup(filename) || 'application/octet-stream',
    });

    formData.append('title', postDetails[0].settings.title);
    formData.append('description', postDetails[0].message);

    let data2;
    try {
      data2 = await this.getSsrfSafeAxios().post(
        'https://api.dribbble.com/v2/shots',
        formData,
        {
          maxRedirects: 0,
          headers: {
            ...formData.getHeaders(),
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );
    } catch (err: any) {
      const status = err?.response?.status;
      if (status >= 400 && status < 500 && status !== 429) {
        throw new BadBody(
          this.identifier,
          '{}',
          '{}',
          `Dribbble rejected the shot with status ${status}`
        );
      }
      throw new BadBody(this.identifier, '{}', '{}', 'Dribbble outcome unknown. Check the account before retrying.');
    }

    const newId = this.shotId(data2?.headers?.location);
    const uncertain = () => new BadBody(
      this.identifier, '{}', '{}', 'Shot unconfirmed. Check the Dribbble account before retrying.'
    );
    if (data2.status === 202) {
      // Acceptance may precede processing. Never replay an unkeyed create.
      // Confirm only a published object bound to this account and receipt.
      try {
        const response = await this.getSsrfSafeAxios().get(
          `https://api.dribbble.com/v2/shots/${newId}`,
          { maxRedirects: 0, headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const shot = response.data;
        const published = typeof shot?.published_at === 'string' ? Date.parse(shot.published_at) : NaN;
        const identifier = (value: unknown) => {
          if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
          return typeof value === 'string' && /^[1-9][0-9]{0,39}$/.test(value) ? value : null;
        };
        if (response.status !== 200 || identifier(shot?.id) !== newId || !identifier(id) ||
            identifier(shot?.user?.id) !== identifier(id) || !Number.isFinite(published) || published > Date.now()) {
          throw uncertain();
        }
      } catch {
        throw uncertain();
      }
    } else if (data2.status !== 201) {
      throw uncertain();
    }

    return [
      {
        id: postDetails?.[0]?.id,
        status: 'completed',
        postId: newId,
        releaseURL: `https://dribbble.com/shots/${newId}`,
      },
    ];
  }

  analytics(
    id: string,
    accessToken: string,
    date: number
  ): Promise<AnalyticsData[]> {
    return Promise.resolve([]);
  }

  async postAnalytics(
    integrationId: string,
    accessToken: string,
    postId: string,
    date: number
  ): Promise<AnalyticsData[]> {
    // Dribbble doesn't provide detailed post-level analytics via their API
    return [];
  }
}
