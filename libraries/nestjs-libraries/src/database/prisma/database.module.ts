import { Global, Module } from '@nestjs/common';
import { PrismaRepository, PrismaService, PrismaTransaction } from './prisma.service';
import { OrganizationRepository } from '@postral/nestjs-libraries/database/prisma/organizations/organization.repository';
import { OrganizationService } from '@postral/nestjs-libraries/database/prisma/organizations/organization.service';
import { UsersService } from '@postral/nestjs-libraries/database/prisma/users/users.service';
import { UsersRepository } from '@postral/nestjs-libraries/database/prisma/users/users.repository';
import { SubscriptionService } from '@postral/nestjs-libraries/database/prisma/subscriptions/subscription.service';
import { SubscriptionRepository } from '@postral/nestjs-libraries/database/prisma/subscriptions/subscription.repository';
import { NotificationService } from '@postral/nestjs-libraries/database/prisma/notifications/notification.service';
import { IntegrationService } from '@postral/nestjs-libraries/database/prisma/integrations/integration.service';
import { IntegrationRepository } from '@postral/nestjs-libraries/database/prisma/integrations/integration.repository';
import { PostsService } from '@postral/nestjs-libraries/database/prisma/posts/posts.service';
import { PostsRepository } from '@postral/nestjs-libraries/database/prisma/posts/posts.repository';
import { IntegrationManager } from '@postral/nestjs-libraries/integrations/integration.manager';
import { MediaService } from '@postral/nestjs-libraries/database/prisma/media/media.service';
import { MediaRepository } from '@postral/nestjs-libraries/database/prisma/media/media.repository';
import { NotificationsRepository } from '@postral/nestjs-libraries/database/prisma/notifications/notifications.repository';
import { EmailService } from '@postral/nestjs-libraries/services/email.service';
import { EncryptionService } from '@postral/nestjs-libraries/services/encryption.service';
import { StripeService } from '@postral/nestjs-libraries/services/stripe.service';
import { PaymentService } from '@postral/nestjs-libraries/services/payment/payment.service';
import { PaymentProviderManager } from '@postral/nestjs-libraries/services/payment/payment.provider.manager';
import { RevenueCatProvider } from '@postral/nestjs-libraries/services/payment/providers/revenuecat.provider';
import { AttributionService } from '@postral/nestjs-libraries/services/attribution/attribution.service';
import { AttributionProviderManager } from '@postral/nestjs-libraries/services/attribution/attribution.provider.manager';
import { LeadJourneyProvider } from '@postral/nestjs-libraries/services/attribution/providers/leadjourney.provider';
import { ExtractContentService } from '@postral/nestjs-libraries/openai/extract.content.service';
import { OpenaiService } from '@postral/nestjs-libraries/openai/openai.service';
import { DeepgramService } from '@postral/nestjs-libraries/deepgram/deepgram.service';
import { ClippingService } from '@postral/nestjs-libraries/database/prisma/clipping/clipping.service';
import { ClippingRepository } from '@postral/nestjs-libraries/database/prisma/clipping/clipping.repository';
import { AutomationService } from '@postral/nestjs-libraries/database/prisma/automations/automation.service';
import { AutomationRepository } from '@postral/nestjs-libraries/database/prisma/automations/automation.repository';
import { AgenciesService } from '@postral/nestjs-libraries/database/prisma/agencies/agencies.service';
import { AgenciesRepository } from '@postral/nestjs-libraries/database/prisma/agencies/agencies.repository';
import { TrackService } from '@postral/nestjs-libraries/track/track.service';
import { PixelProviderManager } from '@postral/nestjs-libraries/track/pixel.provider.manager';
import { FacebookPixelProvider } from '@postral/nestjs-libraries/track/providers/facebook.pixel.provider';
import { XPixelProvider } from '@postral/nestjs-libraries/track/providers/x.pixel.provider';
import { LinkedInPixelProvider } from '@postral/nestjs-libraries/track/providers/linkedin.pixel.provider';
import { ShortLinkService } from '@postral/nestjs-libraries/short-linking/short.link.service';
import { WebhooksRepository } from '@postral/nestjs-libraries/database/prisma/webhooks/webhooks.repository';
import { WebhooksService } from '@postral/nestjs-libraries/database/prisma/webhooks/webhooks.service';
import { SignatureRepository } from '@postral/nestjs-libraries/database/prisma/signatures/signature.repository';
import { SignatureService } from '@postral/nestjs-libraries/database/prisma/signatures/signature.service';
import { AutopostRepository } from '@postral/nestjs-libraries/database/prisma/autopost/autopost.repository';
import { AutopostService } from '@postral/nestjs-libraries/database/prisma/autopost/autopost.service';
import { SetsService } from '@postral/nestjs-libraries/database/prisma/sets/sets.service';
import { SetsRepository } from '@postral/nestjs-libraries/database/prisma/sets/sets.repository';
import { ThirdPartyRepository } from '@postral/nestjs-libraries/database/prisma/third-party/third-party.repository';
import { ThirdPartyService } from '@postral/nestjs-libraries/database/prisma/third-party/third-party.service';
import { VideoManager } from '@postral/nestjs-libraries/videos/video.manager';
import { FalService } from '@postral/nestjs-libraries/openai/fal.service';
import { RefreshIntegrationService } from '@postral/nestjs-libraries/integrations/refresh.integration.service';
import { OAuthRepository } from '@postral/nestjs-libraries/database/prisma/oauth/oauth.repository';
import { OAuthService } from '@postral/nestjs-libraries/database/prisma/oauth/oauth.service';
import { AnnouncementsRepository } from '@postral/nestjs-libraries/database/prisma/announcements/announcements.repository';
import { AnnouncementsService } from '@postral/nestjs-libraries/database/prisma/announcements/announcements.service';
import { ErrorsRepository } from '@postral/nestjs-libraries/database/prisma/errors/errors.repository';
import { ErrorsService } from '@postral/nestjs-libraries/database/prisma/errors/errors.service';
import { AdminStatsRepository } from '@postral/nestjs-libraries/database/prisma/admin-stats/admin-stats.repository';
import { AdminStatsService } from '@postral/nestjs-libraries/database/prisma/admin-stats/admin-stats.service';

@Global()
@Module({
  imports: [],
  controllers: [],
  providers: [
    PrismaService,
    PrismaRepository,
    PrismaTransaction,
    UsersService,
    UsersRepository,
    OrganizationService,
    OrganizationRepository,
    SubscriptionService,
    SubscriptionRepository,
    NotificationService,
    NotificationsRepository,
    WebhooksRepository,
    WebhooksService,
    IntegrationService,
    IntegrationRepository,
    PostsService,
    PostsRepository,
    StripeService,
    PaymentService,
    PaymentProviderManager,
    RevenueCatProvider,
    AttributionService,
    AttributionProviderManager,
    LeadJourneyProvider,
    SignatureRepository,
    AutopostRepository,
    AutopostService,
    SignatureService,
    MediaService,
    MediaRepository,
    AgenciesService,
    AgenciesRepository,
    IntegrationManager,
    RefreshIntegrationService,
    ExtractContentService,
    OpenaiService,
    DeepgramService,
    ClippingService,
    ClippingRepository,
    AutomationService,
    AutomationRepository,
    FalService,
    EmailService,
    EncryptionService,
    TrackService,
    PixelProviderManager,
    FacebookPixelProvider,
    XPixelProvider,
    LinkedInPixelProvider,
    ShortLinkService,
    SetsService,
    SetsRepository,
    ThirdPartyRepository,
    ThirdPartyService,
    OAuthRepository,
    OAuthService,
    VideoManager,
    AnnouncementsRepository,
    AnnouncementsService,
    ErrorsRepository,
    ErrorsService,
    AdminStatsRepository,
    AdminStatsService,
  ],
  get exports() {
    return this.providers;
  },
})
export class DatabaseModule {}
