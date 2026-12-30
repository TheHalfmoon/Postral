import { Global, Module } from '@nestjs/common';
import { ImagesSlides } from '@postral/nestjs-libraries/videos/images-slides/images.slides';
import { VideoManager } from '@postral/nestjs-libraries/videos/video.manager';
import { Seedance } from '@postral/nestjs-libraries/videos/seedance/seedance';

@Global()
@Module({
  providers: [ImagesSlides, Seedance, VideoManager],
  get exports() {
    return this.providers;
  },
})
export class VideoModule {}
