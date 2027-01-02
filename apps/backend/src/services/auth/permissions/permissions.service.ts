import { Ability, AbilityBuilder, AbilityClass } from '@casl/ability';
import { PrismaService } from '@postral/nestjs-libraries/database/prisma/prisma.service';
import { cloudProfile } from '@postral/backend/services/auth/permissions/cloud.profile';
import { Injectable } from '@nestjs/common';
import { pricing } from '@postral/nestjs-libraries/database/prisma/subscriptions/pricing';
import { SubscriptionService } from '@postral/nestjs-libraries/database/prisma/subscriptions/subscription.service';
import { PostsService } from '@postral/nestjs-libraries/database/prisma/posts/posts.service';
import { IntegrationService } from '@postral/nestjs-libraries/database/prisma/integrations/integration.service';
import dayjs from 'dayjs';
import { WebhooksService } from '@postral/nestjs-libraries/database/prisma/webhooks/webhooks.service';
import { AuthorizationActions, Sections } from './permission.exception.class';

export type AppAbility = Ability<[AuthorizationActions, Sections]>;

@Injectable()
export class PermissionsService {
  constructor(
    private _subscriptionService: SubscriptionService,
    private _postsService: PostsService,
    private _integrationService: IntegrationService,
    private _webhooksService: WebhooksService,
    private readonly db: PrismaService
  ) {}
  async getPackageOptions(orgId: string) {
    if (process.env.POSTRAL_CLOUD_PREVIEW === '1') {
      const { options } = await cloudProfile(this.db, orgId);
      return { subscription: null, options };
    }
    const subscription =
      await this._subscriptionService.getSubscriptionByOrganizationId(orgId);

    const tier =
      subscription?.subscriptionTier ||
      (!process.env.STRIPE_PUBLISHABLE_KEY ? 'PRO' : 'FREE');

    const { channel, ...all } = pricing[tier];
    return {
      subscription,
      options: {
        ...all,
        ...{ channel: tier === 'FREE' ? channel : -10 },
      },
    };
  }

  // how many more channels the plan takes, counted like the CHANNEL check
  // below; undefined when there is no limit
  async channelsLeft(orgId: string) {
    if (process.env.POSTRAL_CLOUD_PREVIEW === '1') {
      const { options, used } = await cloudProfile(this.db, orgId);
      return Math.max(0, options.channel - used);
    }
    if (!process.env.STRIPE_PUBLISHABLE_KEY) {
      return undefined;
    }
    const { subscription, options } = await this.getPackageOptions(orgId);
    const used = (
      await this._integrationService.getIntegrationsList(orgId)
    ).filter((f) => !f.refreshNeeded).length;
    return (
      Math.max(options.channel || 0, subscription?.totalChannels || 0) - used
    );
  }

  async check(
    orgId: string,
    created_at: Date,
    permission: 'USER' | 'ADMIN' | 'SUPERADMIN',
    requestedPermission: Array<[AuthorizationActions, Sections]>,
    refreshChannelId?: string
  ) {
    const { can, build } = new AbilityBuilder<
      Ability<[AuthorizationActions, Sections]>
    >(Ability as AbilityClass<AppAbility>);

    const isAdmin = ['ADMIN', 'SUPERADMIN'].includes(permission);

    if (process.env.POSTRAL_CLOUD_PREVIEW === '1' && requestedPermission.length) {
      const { options, used, scheduled } = await cloudProfile(this.db, orgId);
      for (const [action, section] of requestedPermission) {
        if (section === Sections.ADMIN && isAdmin) can(action, section);
        if (section === Sections.TEAM_MEMBERS && options.team_members && isAdmin) can(action, section);
        if (section === Sections.AUTO_POST && options.autoPost) can(action, section);
        if (section === Sections.WEBHOOKS && options.webhooks > 0) can(action, section);
        if (section === Sections.AI && options.ai) can(action, section);
        // Admission counts approved scheduled roots in the Cloud trigger.
        if (section === Sections.POSTS_PER_MONTH && scheduled > 0) can(action, section);
        if (section === Sections.CHANNEL && options.channel > 0) {
          if (used < options.channel || (refreshChannelId &&
            await this._integrationService.getIntegrationByInternalId(orgId, refreshChannelId))) {
            can(action, section);
          }
        }
      }
      return build();
    }

    if (
      requestedPermission.length === 0 ||
      !process.env.STRIPE_PUBLISHABLE_KEY
    ) {
      for (const [action, section] of requestedPermission) {
        if (section === Sections.ADMIN && !isAdmin) {
          continue;
        }
        can(action, section);
      }
      return build({
        detectSubjectType: (item) =>
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore
          item.constructor,
      });
    }

    const { subscription, options } = await this.getPackageOptions(orgId);
    for (const [action, section] of requestedPermission) {
      // check for the amount of channels
      if (section === Sections.CHANNEL) {
        // Refreshing an existing channel doesn't add a new one, so skip the limit check
        // but only if the channel actually belongs to this org
        if (refreshChannelId) {
          const existingIntegration =
            await this._integrationService.getIntegrationByInternalId(
              orgId,
              refreshChannelId
            );
          if (existingIntegration) {
            can(action, section);
            continue;
          }
        }

        const totalChannels = (
          await this._integrationService.getIntegrationsList(orgId)
        ).filter((f) => !f.refreshNeeded).length;

        if (
          (options.channel && options.channel > totalChannels) ||
          (subscription?.totalChannels || 0) > totalChannels
        ) {
          can(action, section);
          continue;
        }
      }

      if (section === Sections.WEBHOOKS) {
        const totalWebhooks = await this._webhooksService.getTotal(orgId);
        if (totalWebhooks < options.webhooks) {
          can(AuthorizationActions.Create, section);
          continue;
        }
      }

      // check for posts per month
      if (section === Sections.POSTS_PER_MONTH) {
        const createdAt =
          (await this._subscriptionService.getSubscription(orgId))?.createdAt ||
          created_at;
        const totalMonthPast = Math.abs(
          dayjs(createdAt).diff(dayjs(), 'month')
        );
        const checkFrom = dayjs(createdAt).add(totalMonthPast, 'month');
        const count = await this._postsService.countPostsFromDay(
          orgId,
          checkFrom.toDate()
        );

        if (count < options.posts_per_month) {
          can(action, section);
          continue;
        }
      }

      if (section === Sections.TEAM_MEMBERS && options.team_members) {
        can(action, section);
        continue;
      }

      if (section === Sections.ADMIN && isAdmin) {
        can(action, section);
        continue;
      }

      if (
        section === Sections.COMMUNITY_FEATURES &&
        options.community_features
      ) {
        can(action, section);
        continue;
      }

      if (
        section === Sections.FEATURED_BY_GITROOM &&
        options.featured_by_gitroom
      ) {
        can(action, section);
        continue;
      }

      if (section === Sections.AUTO_POST && options.autoPost) {
        can(action, section);
        continue;
      }

      if (section === Sections.AI && options.ai) {
        can(action, section);
        continue;
      }

      if (
        section === Sections.IMPORT_FROM_CHANNELS &&
        options.import_from_channels
      ) {
        can(action, section);
      }
    }

    return build({
      detectSubjectType: (item) =>
        // eslint-disable-next-line @typescript-eslint/ban-ts-comment
        // @ts-ignore
        item.constructor,
    });
  }
}
