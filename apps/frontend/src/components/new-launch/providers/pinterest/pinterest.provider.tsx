'use client';

import { FC } from 'react';
import {
  PostComment,
  withProvider,
} from '@postral/frontend/components/new-launch/providers/high.order.provider';
import { useSettings } from '@postral/frontend/components/launches/helpers/use.values';
import { PinterestBoard } from '@postral/frontend/components/new-launch/providers/pinterest/pinterest.board';
import { PinterestSettingsDto } from '@postral/nestjs-libraries/dtos/posts/providers-settings/pinterest.dto';
import { Input } from '@postral/react/form/input';
import { ColorPicker } from '@postral/react/form/color.picker';
import { PinterestPreview } from '@postral/frontend/components/new-launch/providers/pinterest/pinterest.preview';
const PinterestSettings: FC = () => {
  const { register, control } = useSettings();
  return (
    <div className="flex flex-col">
      <Input label={'Title'} {...register('title')} />
      <Input label={'Link'} {...register('link')} />
      <PinterestBoard {...register('board')} />
      <ColorPicker
        label="Select Pin Color"
        name="dominant_color"
        enabled={false}
        canBeCancelled={true}
      />
    </div>
  );
};
export default withProvider({
  postComment: PostComment.COMMENT,
  minimumCharacters: [],
  comments: false,
  SettingsComponent: PinterestSettings,
  CustomPreviewComponent: PinterestPreview,
  dto: PinterestSettingsDto,
  maximumCharacters: 500,
});
