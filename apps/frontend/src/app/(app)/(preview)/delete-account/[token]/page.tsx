export const dynamic = 'force-dynamic';
import { Metadata } from 'next';
import { isGeneralServerSide } from '@postral/helpers/utils/is.general.server.side';
import { DeleteAccountLink } from '@postral/frontend/components/settings/delete-account.link';
import { MantineWrapper } from '@postral/react/helpers/mantine.wrapper';
import { cookies } from 'next/headers';

export const metadata: Metadata = {
  title: `${'Postral'} Delete Account`,
  description: '',
};

export default async function Page(props: {
  params: Promise<{
    token: string;
  }>;
}) {
  const { token } = await props.params;
  const get = (await cookies()).get('auth');
  return (
    <MantineWrapper>
      <DeleteAccountLink token={token} logged={!!get?.name} />
    </MantineWrapper>
  );
}
