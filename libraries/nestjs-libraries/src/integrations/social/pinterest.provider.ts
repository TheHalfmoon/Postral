import {
  AnalyticsData,
  AuthTokenDetails,
  PendingCheckResponse,
  PostDetails,
  PostResponse,
  SocialProvider,
} from '@postral/nestjs-libraries/integrations/social/social.integrations.interface';
import { Integration } from '@prisma/client';
import { makeSecureId } from '@postral/nestjs-libraries/services/make.secure.id';
import { PinterestSettingsDto } from '@postral/nestjs-libraries/dtos/posts/providers-settings/pinterest.dto';
import FormData from 'form-data';
import { timer } from '@postral/helpers/utils/timer';
import {
  BadBody,
  RefreshToken,
  SocialAbstract,
  ValidityMedia,
} from '@postral/nestjs-libraries/integrations/social.abstract';
import dayjs from 'dayjs';
import { Tool } from '@postral/nestjs-libraries/integrations/tool.decorator';
import { Rules } from '@postral/nestjs-libraries/chat/rules.description.decorator';

// Travels through the workflow history between postPending, checkPostStatus
// and finalizePost - keep it small JSON (the media id and the pin content).
type PinterestPendingData = {
  mediaId: string; // empty for image-only pins (no asynchronous processing)
  message: string;
  settings: {
    link?: string;
    title?: string;
    dominant_color?: string;
    board: string;
  };
  imagePaths: string[];
  coverPath?: string;
  altText?: string;
  // Arm -> confirm -> publish handshake (same as the Facebook story flow):
  // finalizePost arms without mutating, checkPostStatus witnesses, and only a
  // witnessed attempt runs the create - so a create that dies with an unknown
  // outcome is detected instead of run again (Pinterest has no idempotency
  // key).
  accountId?: string; // Pinterest account verified by the read-only arm step
  attempting?: boolean;
  confirmed?: boolean;
};

@Rules(
  'Pinterest requires at least one media, if posting a video, you must have two attachment, one for video, one for the cover picture, When posting a video, there can be only one, if posting images, there can be maximum 5'
)
export class PinterestProvider
  extends SocialAbstract
  implements SocialProvider
{
  identifier = 'pinterest';
  name = 'Pinterest';
  isBetweenSteps = false;
  scopes = [
    'boards:read',
    'boards:write',
    'pins:read',
    'pins:write',
    'user_accounts:read',
  ];
  override maxConcurrentJob = 10; // Pinterest limits are per user
  maxLength() {
    return 500;
  }

  dto = PinterestSettingsDto;

  private pinterestVideo(path?: string): boolean {
    return /\.mp4$/i.test(path?.split(/[?#]/, 1)[0] || '');
  }

  override async checkValidity([firstItem]: Array<ValidityMedia[]>): Promise<
    string | true
  > {
    if (!firstItem?.length || firstItem.some((item) => !item?.path?.trim())) {
      return 'Requires at least one media';
    }
    const videos = firstItem.filter((item) => this.pinterestVideo(item.path));
    if ((firstItem?.length ?? 0) > 5) {
      return 'You can only have up to 5 media items';
    }
    if (videos.length && (videos.length !== 1 || firstItem.length !== 2)) {
      return 'If posting a video, include exactly one video and one cover image';
    }

    if (firstItem.length > 1 && !videos.length) {
      const loadAll = await Promise.all(
        firstItem?.map((p) => this.getImageDimensions(p?.path)) ?? []
      );
      const checkAllTheSameWidthHeight = loadAll?.every((p, i, arr) => {
        return p?.width === arr?.[0]?.width && p?.height === arr?.[0]?.height;
      });
      if (!checkAllTheSameWidthHeight) {
        return 'Requires all images to have the same width and height';
      }
    }
    return true;
  }

  editor = 'normal' as const;

  public override handleErrors(body: string):
    | {
        type: 'refresh-token' | 'bad-body' | 'retry';
        value: string;
      }
    | undefined {
    if (body.indexOf('constraint: maxItems=5') > -1) {
      return {
        type: 'bad-body' as const,
        value: 'You can upload a maximum of 5 images per post on Pinterest.',
      };
    }
    if (body.indexOf('Something went wrong on our end') > -1) {
      return {
        type: 'retry' as const,
        value:
          'Pinterest reported a temporary error on their side. Please try posting again.',
      };
    }
    if (body.indexOf('Unable to reach the URL') > -1) {
      return {
        type: 'retry' as const,
        value:
          'Pinterest was unable to reach the URL provided. Please check the link and try again.',
      };
    }
    if (
      body.indexOf("does not match '^") > -1 &&
      body.indexOf("d+$'") > -1
    ) {
      return {
        type: 'bad-body' as const,
        value:
          'The board ID must be a numeric string. Please check the board ID format.',
      };
    }
    if (body.indexOf('Board not found') > -1) {
      return {
        type: 'bad-body' as const,
        value: 'The specified board was not found. Please check the board ID.',
      };
    }
    if (body.indexOf('You are not permitted to access that resource') > -1) {
      return {
        type: 'bad-body' as const,
        value:
          'The connected Pinterest account is not permitted to post to this board. Please check the board ID and that the account owns or can write to the board.',
      };
    }
    if (body.indexOf('We blocked this link because it may lead to spam') > -1) {
      return {
        type: 'bad-body' as const,
        value:
          'Pinterest blocked the link of this pin because it may lead to spam. Please check the link, or contact Pinterest about your website.',
      };
    }
    if (body.indexOf('cover_image_url or cover_image_content_type') > -1) {
      return {
        type: 'bad-body' as const,
        value:
          'When uploading a video, you must add also an image to be used as a cover image.',
      };
    }

    return undefined;
  }

  async refreshToken(refreshToken: string): Promise<AuthTokenDetails> {
    const { access_token, expires_in } = await (
      await fetch('https://api.pinterest.com/v5/oauth/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(
            `${process.env.PINTEREST_CLIENT_ID}:${process.env.PINTEREST_CLIENT_SECRET}`
          ).toString('base64')}`,
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          scope: this.scopes.join(','),
          redirect_uri: `${process.env.FRONTEND_URL}/integrations/social/pinterest`,
        }),
      })
    ).json();

    const { id, profile_image, username } = await (
      await fetch('https://api.pinterest.com/v5/user_account', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${access_token}`,
        },
      })
    ).json();

    return {
      id: id,
      name: username,
      accessToken: access_token,
      refreshToken: refreshToken,
      expiresIn: expires_in,
      picture: profile_image || '',
      username,
    };
  }

  async generateAuthUrl() {
    const state = makeSecureId(6);
    return {
      url: `https://www.pinterest.com/oauth/?client_id=${
        process.env.PINTEREST_CLIENT_ID
      }&redirect_uri=${encodeURIComponent(
        `${process.env.FRONTEND_URL}/integrations/social/pinterest`
      )}&response_type=code&scope=${encodeURIComponent(
        'boards:read,boards:write,pins:read,pins:write,user_accounts:read'
      )}&state=${state}`,
      codeVerifier: makeSecureId(10),
      state,
    };
  }

  async authenticate(params: {
    code: string;
    codeVerifier: string;
    refresh: string;
  }) {
    const { access_token, refresh_token, expires_in, scope } = await (
      await fetch('https://api.pinterest.com/v5/oauth/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(
            `${process.env.PINTEREST_CLIENT_ID}:${process.env.PINTEREST_CLIENT_SECRET}`
          ).toString('base64')}`,
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: params.code,
          redirect_uri: `${process.env.FRONTEND_URL}/integrations/social/pinterest`,
        }),
      })
    ).json();

    this.checkScopes(this.scopes, scope);

    const { id, profile_image, username } = await (
      await fetch('https://api.pinterest.com/v5/user_account', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${access_token}`,
        },
      })
    ).json();

    return {
      id: id,
      name: username,
      accessToken: access_token,
      refreshToken: refresh_token,
      expiresIn: expires_in,
      picture: profile_image,
      username,
    };
  }

  @Tool({ description: 'List of boards', dataSchema: [] })
  async boards(accessToken: string) {
    const { items } = await (
      await fetch('https://api.pinterest.com/v5/boards?page_size=250', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      })
    ).json();

    return (
      items?.map((item: any) => ({
        name: item.name,
        id: item.id,
      })) || []
    );
  }

  async postPending(
    id: string,
    accessToken: string,
    postDetails: PostDetails<PinterestSettingsDto>[]
  ): Promise<PostResponse[]> {
    let mediaId = '';
    const media = postDetails?.[0]?.media || [];
    const videos = media.filter((item) => this.pinterestVideo(item.path));
    const [findMp4] = videos;
    const picture = media.find((item) => !this.pinterestVideo(item.path));
    if (
      !media.length || media.length > 5 || media.some((item) => !item.path?.trim()) ||
      (findMp4 && (media.length !== 2 || !picture)) ||
      !/^\d+$/.test(postDetails[0].settings?.board || '')
    ) {
      throw new BadBody(this.identifier, '{}', '{}', 'Check the Pinterest board and media.');
    }

    // Upload the video now; the processing wait moves to checkPostStatus and
    // the pin itself is only created by finalizePost, so nothing here is
    // irreversible - a failure leaves only an orphaned media upload.
    if (findMp4) {
      const registration = await (
        await this.fetch('https://api.pinterest.com/v5/media', {
          method: 'POST',
          body: JSON.stringify({
            media_type: 'video',
          }),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
        })
      ).json();

      const { upload_url, media_id, upload_parameters } = registration || {};
      if (
        typeof media_id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(media_id) ||
        typeof upload_url !== 'string' || !/^https:\/\/[^/\s@]+(?:\/|$)/i.test(upload_url) ||
        !upload_parameters || typeof upload_parameters !== 'object' ||
        Array.isArray(upload_parameters) || !Object.keys(upload_parameters).length ||
        Object.keys(upload_parameters).some((key) => !key || key === 'file' ||
          typeof upload_parameters[key] !== 'string')
      ) {
        throw new BadBody(this.identifier, '{}', '{}', 'Invalid Pinterest media registration.');
      }

      const { data } = await this.getSsrfSafeAxios().get(findMp4.path, {
        responseType: 'stream',
      });

      const formData = Object.keys(upload_parameters)
        .filter((f) => f)
        .reduce((acc, key) => {
          acc.append(key, upload_parameters[key]);
          return acc;
        }, new FormData());

      formData.append('file', data);
      await this.getSsrfSafeAxios().post(upload_url, formData, { maxRedirects: 0 });

      mediaId = media_id;
    }

    return [
      {
        id: postDetails?.[0]?.id,
        releaseURL: '',
        postId: '',
        status: 'pending',
        pendingData: {
          mediaId,
          message: postDetails?.[0]?.message,
          settings: {
            link: postDetails?.[0]?.settings.link,
            title: postDetails?.[0]?.settings.title,
            dominant_color: postDetails?.[0]?.settings.dominant_color,
            board: postDetails?.[0]?.settings.board,
          },
          imagePaths: (postDetails?.[0]?.media || []).map((m) => m.path),
          coverPath: picture?.path,
          altText: (findMp4 || picture)?.alt?.slice(0, 500) || undefined,
        } as PinterestPendingData,
      },
    ];
  }

  override async checkPostStatus(
    accessToken: string,
    pendingData: PinterestPendingData,
    integration: Integration
  ): Promise<PendingCheckResponse> {
    // A confirmed create attempt died without reporting its result: Pinterest
    // gives no way to ask whether that pin was created, so never run the
    // create again - stop with an explicit warning instead.
    if (pendingData.attempting && pendingData.confirmed) {
      throw new BadBody(
        'pinterest',
        JSON.stringify({}),
        {} as any,
        'Pinterest may have already published this pin, please check your account before posting again to avoid duplicates'
      );
    }

    if (pendingData.attempting &&
        (!pendingData.accountId || pendingData.accountId !== integration.internalId)) {
      throw new BadBody(this.identifier, '{}', '{}', 'The Pinterest account changed. Review the pin again.');
    }

    // witness the armed create so finalizePost knows the attempt is uniquely
    // accounted for before it mutates anything
    const witness = (): PendingCheckResponse =>
      pendingData.attempting && !pendingData.confirmed
        ? {
            status: 'ready',
            pendingData: { ...pendingData, confirmed: true },
          }
        : { status: 'ready', pendingData };

    // Image-only pins have no asynchronous processing step.
    if (!pendingData.mediaId) {
      return witness();
    }

    let mediafile: { status?: string; media_id?: string };
    try {
      mediafile = await (
        await this.fetch(
          'https://api.pinterest.com/v5/media/' + pendingData.mediaId,
          {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
          '',
          0,
          true
        )
      ).json();
    } catch (err) {
      if (err instanceof RefreshToken) {
        throw err;
      }

      // Transient status-check error: the media may finish processing just
      // fine, keep polling - if Pinterest stays broken the workflow exhausts
      // its checks and warns the user properly.
      return { status: 'pending', pendingData };
    }

    if (mediafile?.media_id != null && mediafile.media_id !== pendingData.mediaId) {
      throw new BadBody(this.identifier, '{}', '{}', 'Unexpected Pinterest media identifier.');
    }
    if (mediafile?.status === 'failed') {
      throw new BadBody(
        'pinterest',
        JSON.stringify({}),
        {} as any,
        'The file is corrupted and cannot be uploaded'
      );
    }

    if (mediafile?.status !== 'succeeded') {
      return { status: 'pending', pendingData };
    }

    return witness();
  }

  override async finalizePost(
    accessToken: string,
    pendingData: PinterestPendingData,
    integration: Integration
  ): Promise<PendingCheckResponse> {
    // A reconnect between activities can replace the account. Recheck the
    // witnessed identity here, even if the status activity just checked it.
    // Pre-binding workflow state has no trustworthy account to create under.
    if (pendingData.attempting &&
        (!pendingData.accountId || pendingData.accountId !== integration.internalId)) {
      throw new BadBody(this.identifier, '{}', '{}', 'The Pinterest account changed. Review the pin again.');
    }

    // Create with an arm -> confirm -> publish handshake: the create only runs
    // after checkPostStatus witnessed the intent, so a run that dies
    // mid-create is detectable and the pin is never published twice.
    if (!pendingData.attempting || !pendingData.confirmed) {
      // Image pins make no API call before the create, so an expired token
      // would 401 there and the refresh retry would hit the armed state as a
      // false duplicate: probe the token read-only before arming instead.
      const account = await this.fetch('https://api.pinterest.com/v5/user_account', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const owner = await account.json().catch(() => null);
      if (!owner?.id || owner.id !== integration.internalId) {
        throw new BadBody(this.identifier, '{}', '{}', 'Check the connected Pinterest account.');
      }
      return {
        status: 'pending',
        pendingData: { ...pendingData, accountId: owner.id, attempting: true, confirmed: false },
      };
    }

    const mapImages = (pendingData.imagePaths || []).map((path) => ({ path }));

    const receipt = await this.fetch('https://api.pinterest.com/v5/pins', {
        method: 'POST',
        redirect: 'error',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...(pendingData.settings.link
            ? { link: pendingData.settings.link }
            : {}),
          ...(pendingData.settings.title
            ? { title: pendingData.settings.title }
            : {}),
          description: pendingData.message,
          ...(pendingData.settings.dominant_color
            ? { dominant_color: pendingData.settings.dominant_color }
            : {}),
          ...(pendingData.altText ? { alt_text: pendingData.altText } : {}),
          board_id: pendingData.settings.board,
          media_source: pendingData.mediaId
            ? {
                source_type: 'video_id',
                media_id: pendingData.mediaId,
                cover_image_url: pendingData.coverPath,
              }
            : mapImages?.length === 1
            ? {
                source_type: 'image_url',
                url: mapImages?.[0]?.path,
              }
            : {
                source_type: 'multiple_image_urls',
                items: mapImages.map((m) => ({
                  url: m.path,
                })),
              },
        }),
      }, this.identifier)
      .then((response) => response.json())
      .catch((err) => {
        if (err instanceof RefreshToken || err instanceof BadBody) throw err;
        // A transport or decoding failure can happen after the pin was created.
        // The old blocking activity must not start the create again.
        return null;
      });
    const pId = receipt?.id;
    if (
      typeof pId !== 'string' || !/^\d+$/.test(pId) || receipt.error ||
      (receipt.board_id != null && receipt.board_id !== pendingData.settings.board)
    ) {
      throw new BadBody(
        this.identifier, '{}', '{}',
        'Missing or invalid Pinterest receipt. Check the board before posting again.'
      );
    }

    return {
      status: 'completed',
      postId: pId,
      releaseURL: `https://www.pinterest.com/pin/${pId}`,
    };
  }

  // Old blocking behavior, kept for workflow versions before v1.0.6 that still
  // run and don't know how to resolve a `pending` response - they wait for the
  // processing and create the pin inside the activity like before.
  async post(
    id: string,
    accessToken: string,
    postDetails: PostDetails<PinterestSettingsDto>[],
    integration: Integration
  ): Promise<PostResponse[]> {
    const [response] = await this.postPending(id, accessToken, postDetails);

    let pendingData = response.pendingData;
    const started = Date.now();

    // eslint-disable-next-line no-constant-condition
    while (true) {
      // Cap below the 10-minute activity timeout of the old workflows using
      // this method: failing here is safe (the pin is only created once the
      // media is ready), timing the activity out is not - a retried activity
      // would upload and publish again.
      if (Date.now() - started > 8 * 60 * 1000) {
        throw new BadBody(
          'pinterest',
          JSON.stringify({}),
          {} as any,
          'The file took too long to process, please try again'
        );
      }

      const check = await this.checkPostStatus(
        accessToken,
        pendingData,
        integration
      );

      if (check.status === 'pending') {
        pendingData = check.pendingData;
        await timer(20000);
        continue;
      }

      const result =
        check.status === 'ready'
          ? await this.finalizePost(accessToken, check.pendingData, integration)
          : check;

      if (result.status === 'completed') {
        return [
          {
            id: response.id,
            postId: result.postId,
            releaseURL: result.releaseURL,
            status: 'success',
          },
        ];
      }

      // finalize only armed the handshake (nothing to wait for), loop straight
      // into the witnessing check
      pendingData = result.pendingData;
    }
  }

  private pinterestNumber(value: unknown, ratio = false): string | undefined {
    if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value)) value = Number(value);
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return undefined;
    if (ratio ? value > 1 : !Number.isSafeInteger(value)) return undefined;
    return String(value);
  }

  analyticsDays() {
    return [7, 30, 90];
  }

  async analytics(
    id: string,
    accessToken: string,
    date: number,
    offset = 0
  ): Promise<AnalyticsData[]> {
    // offset moves the window back. analyticsPreviousPeriod stays off:
    // Pinterest analytics only cover the last 90 days (89 for a UTC safety
    // margin), the previous 90 days would start 180 days back, so a window
    // reaching past the limit is cut there
    const end = dayjs().subtract(offset, 'day');
    const limit = dayjs().subtract(89, 'day');
    const start = end.subtract(date - 1, 'day');
    if (end.isBefore(limit)) {
      return [];
    }
    const until = end.format('YYYY-MM-DD');
    const since = (start.isBefore(limit) ? limit : start).format('YYYY-MM-DD');

    const response = await this.fetch(
      'https://api.pinterest.com/v5/user_account/analytics?start_date=' + since + '&end_date=' + until,
      { headers: { Authorization: 'Bearer ' + accessToken } },
      this.identifier
    );
    const daily = (await response.json())?.all?.daily_metrics;
    if (!Array.isArray(daily)) return [];
    const observed = daily.filter(row => {
      if (typeof row?.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
          row.date < since || row.date > until ||
          (row.data_status && row.data_status !== 'READY')) return false;
      const parsed = new Date(row.date + 'T00:00:00.000Z');
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === row.date;
    });

    // Pinterest can withhold individual metrics. Missing click rate must not
    // erase other observations, and unavailable counts must not become zero.
    const result: AnalyticsData[] = [];
    for (const [key, label] of [
      ['PIN_CLICK_RATE', 'Pin click rate'],
      ['IMPRESSION', 'Impressions'],
      ['PIN_CLICK', 'Pin Clicks'],
      ['ENGAGEMENT', 'Engagement'],
      ['SAVE', 'Saves'],
    ]) {
      const ratio = key === 'PIN_CLICK_RATE';
      // Repeated pages can contain the same day. Count agreeing values
      // once and omit only the disputed measure when observations differ.
      const byDay = new Map<string, string | null>();
      for (const row of observed) {
        const total = this.pinterestNumber(row.metrics?.[key], ratio);
        if (total === undefined) continue;
        const prior = byDay.get(row.date);
        byDay.set(row.date, prior === undefined || prior === total ? total : null);
      }
      const points: AnalyticsData['data'] = [];
      for (const date of [...byDay.keys()].sort()) {
        const total = byDay.get(date);
        if (total != null) points.push({ total, date });
      }
      if (points.length) result.push({
        label,
        ...(ratio ? { average: true, ratio: true } : { aggregation: 'sum' as const }),
        data: points,
      });
    }
    return result;
  }

  async postAnalytics(
    integrationId: string,
    accessToken: string,
    postId: string,
    date: number
  ): Promise<AnalyticsData[]> {
    const today = dayjs().format('YYYY-MM-DD');
    // Pinterest only serves pin analytics for the last 90 days (89 for a UTC safety margin)
    if (!/^\d+$/.test(postId)) return [];
    const days = Number.isInteger(date) && date > 0 ? Math.min(date, 90) : 90;
    const since = dayjs().subtract(days - 1, 'day').format('YYYY-MM-DD');

    try {
      const response = await this.fetch(
        'https://api.pinterest.com/v5/pins/' + postId + '/analytics?start_date=' + since +
          '&end_date=' + today + '&metric_types=IMPRESSION,PIN_CLICK,OUTBOUND_CLICK,SAVE',
        { headers: { Authorization: 'Bearer ' + accessToken } },
        this.identifier
      );
      const data = await response.json();

      if (!data || !data.all) {
        return [];
      }

      const result: AnalyticsData[] = [];
      const metrics = data.all;

      // The requested metric types are period metrics: Pinterest returns them
      // in summary_metrics, never in lifetime_metrics (that only ever carries
      // TOTAL_COMMENTS / TOTAL_REACTIONS).
      for (const [key, label] of [
        ['IMPRESSION', 'Impressions'],
        ['PIN_CLICK', 'Pin Clicks'],
        ['OUTBOUND_CLICK', 'Outbound Clicks'],
        ['SAVE', 'Saves'],
      ]) {
        const total = this.pinterestNumber(metrics.summary_metrics?.[key]);
        if (total !== undefined) result.push({ label, data: [{ total, date: today }] });
      }

      return result;
    } catch (err) {
      if (err instanceof RefreshToken) throw err;
      return [];
    }
  }
}
