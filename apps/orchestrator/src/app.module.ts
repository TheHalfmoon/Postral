import { Module } from '@nestjs/common';
import { PostActivity } from '@postral/orchestrator/activities/post.activity';
import { getTemporalModule } from '@postral/nestjs-libraries/temporal/temporal.module';
import { DatabaseModule } from '@postral/nestjs-libraries/database/prisma/database.module';
import { AutopostActivity } from '@postral/orchestrator/activities/autopost.activity';
import { EmailActivity } from '@postral/orchestrator/activities/email.activity';
import { IntegrationsActivity } from '@postral/orchestrator/activities/integrations.activity';
import { VideoActivity } from '@postral/orchestrator/activities/video.activity';
import { MediaActivity } from '@postral/orchestrator/activities/media.activity';
import { ClippingActivity } from '@postral/orchestrator/activities/clipping.activity';
import { AutomationActivity } from '@postral/orchestrator/activities/automation.activity';
import { VideoModule } from '@postral/nestjs-libraries/videos/video.module';
import { HealthController } from '@postral/orchestrator/health.controller';

import { CloudDelivery } from './cloud-delivery';

const activities = [
  PostActivity,
  AutopostActivity,
  EmailActivity,
  IntegrationsActivity,
  VideoActivity,
  MediaActivity,
  ClippingActivity,
  AutomationActivity,
];
@Module({
  imports: [
    DatabaseModule,
    VideoModule,
    getTemporalModule(true, require.resolve('./workflows'), activities),
  ],
  controllers: [HealthController],
  providers: [...activities, ...(process.env.POSTRAL_CLOUD_PREVIEW === '1' ? [CloudDelivery] : [])],
  get exports() {
    return [...this.providers, ...this.imports];
  },
})
export class AppModule {}
