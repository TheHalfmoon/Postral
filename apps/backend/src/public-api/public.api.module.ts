import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AuthService } from '@postral/backend/services/auth/auth.service';
import { StripeService } from '@postral/nestjs-libraries/services/stripe.service';
import { PoliciesGuard } from '@postral/backend/services/auth/permissions/permissions.guard';
import { PermissionsService } from '@postral/backend/services/auth/permissions/permissions.service';
import { IntegrationManager } from '@postral/nestjs-libraries/integrations/integration.manager';
import { UploadModule } from '@postral/nestjs-libraries/upload/upload.module';
import { OpenaiService } from '@postral/nestjs-libraries/openai/openai.service';
import { ExtractContentService } from '@postral/nestjs-libraries/openai/extract.content.service';
import { CodesService } from '@postral/nestjs-libraries/services/codes.service';
import { PublicIntegrationsController } from '@postral/backend/public-api/routes/v1/public.integrations.controller';
import { PublicAuthMiddleware } from '@postral/backend/services/auth/public.auth.middleware';
import { SuperAdminGuard } from '@postral/backend/services/auth/super.admin.guard';

const authenticatedController = [PublicIntegrationsController];
@Module({
  imports: [UploadModule],
  controllers: process.env.MCP_ONLY ? [] : [...authenticatedController],
  providers: [
    AuthService,
    StripeService,
    OpenaiService,
    ExtractContentService,
    PoliciesGuard,
    PermissionsService,
    CodesService,
    IntegrationManager,
    SuperAdminGuard,
  ],
  get exports() {
    return [...this.imports, ...this.providers];
  },
})
export class PublicApiModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(PublicAuthMiddleware).forRoutes(...authenticatedController);
  }
}

