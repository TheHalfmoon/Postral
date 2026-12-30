import { IntegrationValidationTool } from '@postral/nestjs-libraries/chat/tools/integration.validation.tool';
import { IntegrationTriggerTool } from '@postral/nestjs-libraries/chat/tools/integration.trigger.tool';
import { IntegrationSchedulePostTool } from './integration.schedule.post';
import { GenerateVideoOptionsTool } from '@postral/nestjs-libraries/chat/tools/generate.video.options.tool';
import { VideoFunctionTool } from '@postral/nestjs-libraries/chat/tools/video.function.tool';
import { GenerateVideoTool } from '@postral/nestjs-libraries/chat/tools/generate.video.tool';
import { VideoStatusTool } from '@postral/nestjs-libraries/chat/tools/video.status.tool';
import { ClippingTool } from '@postral/nestjs-libraries/chat/tools/clipping.tool';
import { ClippingStatusTool } from '@postral/nestjs-libraries/chat/tools/clipping.status.tool';
import { ClippingWidgetTicketTool } from '@postral/nestjs-libraries/chat/tools/clipping.widget.ticket.tool';
import { GenerateImageTool } from '@postral/nestjs-libraries/chat/tools/generate.image.tool';
import { IntegrationListTool } from '@postral/nestjs-libraries/chat/tools/integration.list.tool';
import { GroupListTool } from '@postral/nestjs-libraries/chat/tools/group.list.tool';
import { IntegrationConnectTool } from '@postral/nestjs-libraries/chat/tools/integration.connect.tool';
import { UploadFromUrlTool } from '@postral/nestjs-libraries/chat/tools/upload.from.url.tool';
import { MediaListTool } from '@postral/nestjs-libraries/chat/tools/media.list.tool';
import { MediaStatusTool } from '@postral/nestjs-libraries/chat/tools/media.status.tool';
import { PostsListTool } from '@postral/nestjs-libraries/chat/tools/posts.list.tool';
import { PostSettingsTool } from '@postral/nestjs-libraries/chat/tools/post.settings.tool';
import { PostAttachmentsTool } from '@postral/nestjs-libraries/chat/tools/post.attachments.tool';
import { PostDateTool } from '@postral/nestjs-libraries/chat/tools/post.date.tool';
import { DeletePostTool } from '@postral/nestjs-libraries/chat/tools/delete.post.tool';
import { IntegrationAnalyticsTool } from '@postral/nestjs-libraries/chat/tools/integration.analytics.tool';
import { PostAnalyticsTool } from '@postral/nestjs-libraries/chat/tools/post.analytics.tool';
import { UploadWidgetTool } from '@postral/nestjs-libraries/chat/tools/upload.widget.tool';
import { UploadWidgetTicketTool } from '@postral/nestjs-libraries/chat/tools/upload.widget.ticket.tool';
import { UploadWidgetStatusTool } from '@postral/nestjs-libraries/chat/tools/upload.widget.status.tool';

export const toolList = [
  IntegrationListTool,
  GroupListTool,
  IntegrationConnectTool,
  IntegrationValidationTool,
  IntegrationTriggerTool,
  IntegrationSchedulePostTool,
  PostsListTool,
  PostSettingsTool,
  PostAttachmentsTool,
  PostDateTool,
  DeletePostTool,
  IntegrationAnalyticsTool,
  PostAnalyticsTool,
  GenerateVideoOptionsTool,
  VideoFunctionTool,
  GenerateVideoTool,
  VideoStatusTool,
  ClippingTool,
  ClippingStatusTool,
  ClippingWidgetTicketTool,
  GenerateImageTool,
  UploadFromUrlTool,
  MediaListTool,
  MediaStatusTool,
  UploadWidgetTool,
  UploadWidgetTicketTool,
  UploadWidgetStatusTool,
];
