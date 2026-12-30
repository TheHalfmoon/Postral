import { Injectable } from '@nestjs/common';
import { Activity, ActivityMethod } from 'nestjs-temporal-core';
import { PostsService } from '@postral/nestjs-libraries/database/prisma/posts/posts.service';
import {
  NotificationService,
  NotificationType,
} from '@postral/nestjs-libraries/database/prisma/notifications/notification.service';
import { Integration, Post, State } from '@prisma/client';
import { stripHtmlValidation } from '@postral/helpers/utils/strip.html.validation';
import { IntegrationManager } from '@postral/nestjs-libraries/integrations/integration.manager';
import { AuthTokenDetails } from '@postral/nestjs-libraries/integrations/social/social.integrations.interface';
import { RefreshIntegrationService } from '@postral/nestjs-libraries/integrations/refresh.integration.service';
import { timer } from '@postral/helpers/utils/timer';
import { IntegrationService } from '@postral/nestjs-libraries/database/prisma/integrations/integration.service';
import { WebhooksService } from '@postral/nestjs-libraries/database/prisma/webhooks/webhooks.service';
import { AutopostService } from '@postral/nestjs-libraries/database/prisma/autopost/autopost.service';

@Injectable()
@Activity()
export class AutopostActivity {
  constructor(private _autoPostService: AutopostService) {}

  @ActivityMethod()
  async autoPost(id: string) {
    return this._autoPostService.startAutopost(id)
  }
}
