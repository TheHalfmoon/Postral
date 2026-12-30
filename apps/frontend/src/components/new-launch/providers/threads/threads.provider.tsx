'use client';

import {
  PostComment,
  withProvider,
} from '@postral/frontend/components/new-launch/providers/high.order.provider';
import { ThreadFinisher } from '@postral/frontend/components/new-launch/finisher/thread.finisher';
import { useT } from '@postral/react/translation/get.transation.service.client';
import { useSettings } from '@postral/frontend/components/launches/helpers/use.values';
import { ThreadsDto } from '@postral/nestjs-libraries/dtos/posts/providers-settings/threads.dto';
import { Checkbox } from '@postral/react/form/checkbox';
const SettingsComponent = () => {
  const t = useT();
  const { register } = useSettings();

  return (
    <>
      <div className="mb-5">
        <Checkbox
          label={t('label_made_with_ai', 'Made with AI')}
          {...register('made_with_ai')}
        />
      </div>

      <ThreadFinisher />
    </>
  );
};

export default withProvider({
  postComment: PostComment.POST,
  minimumCharacters: [],
  SettingsComponent: SettingsComponent,
  CustomPreviewComponent: undefined,
  dto: ThreadsDto,
  maximumCharacters: 500,
});
