import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AuthController } from '@postral/backend/api/routes/auth.controller';
import { AuthService } from '@postral/backend/services/auth/auth.service';
import { UsersController } from '@postral/backend/api/routes/users.controller';
import { AuthMiddleware } from '@postral/backend/services/auth/auth.middleware';
import { StripeService } from '@postral/nestjs-libraries/services/stripe.service';
import { PaymentController } from '@postral/backend/api/routes/payment.controller';
import { PaymentService } from '@postral/nestjs-libraries/services/payment/payment.service';
import { PaymentProviderManager } from '@postral/nestjs-libraries/services/payment/payment.provider.manager';
import { RevenueCatProvider } from '@postral/nestjs-libraries/services/payment/providers/revenuecat.provider';
import { AnalyticsController } from '@postral/backend/api/routes/analytics.controller';
import { PoliciesGuard } from '@postral/backend/services/auth/permissions/permissions.guard';
import { PermissionsService } from '@postral/backend/services/auth/permissions/permissions.service';
import { IntegrationsController } from '@postral/backend/api/routes/integrations.controller';
import { IntegrationManager } from '@postral/nestjs-libraries/integrations/integration.manager';
import { SettingsController } from '@postral/backend/api/routes/settings.controller';
import { PostsController } from '@postral/backend/api/routes/posts.controller';
import { MediaController } from '@postral/backend/api/routes/media.controller';
import { ClippingController } from '@postral/backend/api/routes/clipping.controller';
import { MediaWidgetController } from '@postral/backend/api/routes/media.widget.controller';
import { UploadWidgetAuthMiddleware } from '@postral/backend/services/auth/upload.widget.auth.middleware';
import { ClippingWidgetController } from '@postral/backend/api/routes/clipping.widget.controller';
import { ClippingWidgetAuthMiddleware } from '@postral/backend/services/auth/clipping.widget.auth.middleware';
import { UploadModule } from '@postral/nestjs-libraries/upload/upload.module';
import { BillingController } from '@postral/backend/api/routes/billing.controller';
import { NotificationsController } from '@postral/backend/api/routes/notifications.controller';
import { OpenaiService } from '@postral/nestjs-libraries/openai/openai.service';
import { ExtractContentService } from '@postral/nestjs-libraries/openai/extract.content.service';
import { CodesService } from '@postral/nestjs-libraries/services/codes.service';
import { CopilotController } from '@postral/backend/api/routes/copilot.controller';
import { PublicController } from '@postral/backend/api/routes/public.controller';
import { RootController } from '@postral/backend/api/routes/root.controller';
import { TrackService } from '@postral/nestjs-libraries/track/track.service';
import { ShortLinkService } from '@postral/nestjs-libraries/short-linking/short.link.service';
import { WebhookController } from '@postral/backend/api/routes/webhooks.controller';
import { AutomationsController } from '@postral/backend/api/routes/automations.controller';
import { SignatureController } from '@postral/backend/api/routes/signature.controller';
import { AutopostController } from '@postral/backend/api/routes/autopost.controller';
import { SetsController } from '@postral/backend/api/routes/sets.controller';
import { ThirdPartyController } from '@postral/backend/api/routes/third-party.controller';
import { MonitorController } from '@postral/backend/api/routes/monitor.controller';
import { NoAuthIntegrationsController } from '@postral/backend/api/routes/no.auth.integrations.controller';
import { EnterpriseController } from '@postral/backend/api/routes/enterprise.controller';
import { OAuthAppController } from '@postral/backend/api/routes/oauth-app.controller';
import { ApprovedAppsController } from '@postral/backend/api/routes/approved-apps.controller';
import {
  OAuthController,
  OAuthAuthorizedController,
} from '@postral/backend/api/routes/oauth.controller';
import { AnnouncementsController } from '@postral/backend/api/routes/announcements.controller';
import { AdminController } from '@postral/backend/api/routes/admin.controller';
import { AuthProviderManager } from '@postral/backend/services/auth/providers/providers.manager';
import { GithubProvider } from '@postral/backend/services/auth/providers/github.provider';
import { GoogleProvider } from '@postral/backend/services/auth/providers/google.provider';
import { AppleProvider } from '@postral/backend/services/auth/providers/apple.provider';
import { FarcasterProvider } from '@postral/backend/services/auth/providers/farcaster.provider';
import { WalletProvider } from '@postral/backend/services/auth/providers/wallet.provider';
import { OauthProvider } from '@postral/backend/services/auth/providers/oauth.provider';
import { StripeController } from '@postral/backend/api/routes/stripe.controller';

import { CommercialRoutes } from './routes/commercial.routes';

import { CommercialBillingRoutes } from './routes/commercial-billing.routes';
import { CommercialMediaRoutes } from './routes/commercial-media.routes';
import { CommercialRc5Routes } from './routes/commercial-rc5.routes';
import { StudioRoutes } from './routes/studio.routes';

const authenticatedController = [
  ...(process.env.POSTRAL_CLOUD_PREVIEW === '1' ? [CommercialRoutes, CommercialBillingRoutes, CommercialMediaRoutes, CommercialRc5Routes, StudioRoutes] : []),
  UsersController,
  AnalyticsController,
  IntegrationsController,
  SettingsController,
  PostsController,
  MediaController,
  ClippingController,
  BillingController,
  NotificationsController,
  CopilotController,
  WebhookController,
  AutomationsController,
  SignatureController,
  AutopostController,
  SetsController,
  ThirdPartyController,
  OAuthAppController,
  ApprovedAppsController,
  OAuthAuthorizedController,
  AnnouncementsController,
  AdminController,
];
@Module({
  imports: [UploadModule],
  controllers: process.env.MCP_ONLY
    ? [
        RootController,
        OAuthController,
        MediaWidgetController,
        ClippingWidgetController,
      ]
    : [
        RootController,
        PaymentController,
        StripeController,
        AuthController,
        PublicController,
        MonitorController,
        EnterpriseController,
        NoAuthIntegrationsController,
        OAuthController,
        MediaWidgetController,
        ClippingWidgetController,
        ...authenticatedController,
      ],
  providers: [
    AuthService,
    StripeService,
    PaymentService,
    PaymentProviderManager,
    RevenueCatProvider,
    OpenaiService,
    ExtractContentService,
    AuthMiddleware,
    UploadWidgetAuthMiddleware,
    PoliciesGuard,
    PermissionsService,
    CodesService,
    IntegrationManager,
    TrackService,
    ShortLinkService,
    AuthProviderManager,
    GithubProvider,
    GoogleProvider,
    AppleProvider,
    FarcasterProvider,
    WalletProvider,
    OauthProvider,
  ],
  get exports() {
    return [...this.imports, ...this.providers];
  },
})
export class ApiModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(AuthMiddleware).forRoutes(...authenticatedController);
    consumer.apply(UploadWidgetAuthMiddleware).forRoutes(MediaWidgetController);
    consumer
      .apply(ClippingWidgetAuthMiddleware)
      .forRoutes(ClippingWidgetController);
  }
}
