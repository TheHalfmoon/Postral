'use client';

import { FC } from 'react';
import {
  PostComment,
  withProvider,
} from '@postral/frontend/components/new-launch/providers/high.order.provider';
import { DevToSettingsDto } from '@postral/nestjs-libraries/dtos/posts/providers-settings/dev.to.settings.dto';
import { Input } from '@postral/react/form/input';
import { MediaComponent } from '@postral/frontend/components/media/media.component';
import { SelectOrganization } from '@postral/frontend/components/new-launch/providers/devto/select.organization';
import { DevtoTags } from '@postral/frontend/components/new-launch/providers/devto/devto.tags';
import { useMediaDirectory } from '@postral/react/helpers/use.media.directory';
import clsx from 'clsx';
import { Canonical } from '@postral/react/form/canonical';
import { useIntegration } from '@postral/frontend/components/launches/helpers/use.integration';
import { useSettings } from '@postral/frontend/components/launches/helpers/use.values';

const DevtoSettings: FC = () => {
  const form = useSettings();
  const { date } = useIntegration();
  return (
    <>
      <Input label="Title" {...form.register('title')} />
      <Canonical
        date={date}
        label="Canonical Link"
        {...form.register('canonical')}
      />
      <MediaComponent
        label="Cover picture"
        description="Add a cover picture"
        {...form.register('main_image')}
      />
      <div className="mt-[20px]">
        <SelectOrganization {...form.register('organization')} />
      </div>
      <div>
        <DevtoTags
          label="Tags (Maximum 4)"
          {...form.register('tags', {
            value: [],
          })}
        />
      </div>
    </>
  );
};
export default withProvider({
  postComment: PostComment.COMMENT,
  minimumCharacters: [],
  SettingsComponent: DevtoSettings,
  CustomPreviewComponent: undefined, // DevtoPreview,
  dto: DevToSettingsDto,
  maximumCharacters: 100000,
});
