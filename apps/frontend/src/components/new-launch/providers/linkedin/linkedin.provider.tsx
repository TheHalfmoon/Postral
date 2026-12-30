'use client';

import {
  PostComment,
  withProvider,
} from '@postral/frontend/components/new-launch/providers/high.order.provider';
import { Checkbox } from '@postral/react/form/checkbox';
import { Input } from '@postral/react/form/input';
import { useT } from '@postral/react/translation/get.transation.service.client';
import { useSettings } from '@postral/frontend/components/launches/helpers/use.values';
import { LinkedinDto } from '@postral/nestjs-libraries/dtos/posts/providers-settings/linkedin.dto';
import { LinkedinPreview } from '@postral/frontend/components/new-launch/providers/linkedin/linkedin.preview';
import {
  AutoLinkPreviewNote,
  useAutoLinkPreviewUrl,
} from '@postral/frontend/components/new-launch/providers/link.preview.card';

const LinkedInSettings = () => {
  const t = useT();
  const { watch, register, formState, control } = useSettings();
  const isCarousel = watch('post_as_images_carousel');
  const autoLink = useAutoLinkPreviewUrl(!isCarousel);

  return (
    <div className="mb-[20px]">
      <Checkbox
        variant="hollow"
        label={t('post_as_images_carousel', 'Post as images carousel')}
        {...register('post_as_images_carousel', {
          value: false,
        })}
      />
      {!isCarousel && (
        <div className="mt-[10px]">
          <Input
            label={t(
              'link_preview_url',
              'Link preview URL (only for posts without media)'
            )}
            placeholder="https://"
            {...register('url')}
          />
          {autoLink && <AutoLinkPreviewNote />}
        </div>
      )}
      {isCarousel && (
        <div className="mt-[10px]">
          <Input
            label={t('carousel_name', 'Carousel slide name')}
            placeholder="slides"
            {...register('carousel_name')}
          />
        </div>
      )}
    </div>
  );
};
export default withProvider<LinkedinDto>({
  postComment: PostComment.COMMENT,
  minimumCharacters: [],
  SettingsComponent: LinkedInSettings,
  CustomPreviewComponent: LinkedinPreview,
  dto: LinkedinDto,
  maximumCharacters: 3000,
});
